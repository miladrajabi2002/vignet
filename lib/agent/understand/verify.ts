/**
 * Verification of a model reading against the closed candidate list and the
 * customer's actual words. Nothing the model reports is trusted on its own:
 *   • every reference must be a candidate ref of this turn;
 *   • numbers, phones, prices, order refs and codes must appear in the message;
 *   • names and addresses must be (mostly) the customer's own words;
 *   • search terms must come from the message, the recent turns or the
 *     tenant's catalog vocabulary (spelling fixes like «پوف»→«پاف»);
 *   • capabilities the agent lacks are reported, never executed;
 *   • a low-confidence reading never changes a cart, an order or a booking.
 */
import { findIranianCity } from '@/lib/ai/fact-capture'
import { looksLikePersonName } from '@/lib/ai/customer-identification'
import { bareReplyKind } from '@/lib/conversations/short-replies'
import {
  digitsAppearIn,
  mentionsPerson,
  normalizeEvidenceText,
  phraseAppearsIn,
  priceAppearsIn,
  tokensMostlyIn,
  verifiedMobile,
} from '@/lib/agent/parsers/evidence'
import { resolvePersianDateTime } from '@/lib/agent/parsers/persian-datetime'
import type {
  Act,
  ActType,
  CandidateRef,
  Capability,
  CartOpInput,
  ProductAttributes,
  ResolvedRef,
  TurnCandidates,
  TurnUnderstanding,
  VerificationNote,
  VerifiedUnderstanding,
} from '@/lib/agent/understand/types'

/** Below this confidence no act may change a cart, an order or a booking. */
export const ACTION_CONFIDENCE_FLOOR = 0.35

const STATE_CHANGING: ReadonlySet<ActType> = new Set([
  'order_start', 'cart_edit', 'order_confirm', 'order_cancel', 'restock_subscribe',
])

export function buildRefMap(candidates: TurnCandidates): Record<CandidateRef, ResolvedRef> {
  const refs: Record<CandidateRef, ResolvedRef> = {}
  for (const card of candidates.shownCards) refs[card.ref] = { kind: 'product', ref: card.ref, id: card.id, name: card.name, source: 'card' }
  if (candidates.active) refs[candidates.active.ref] = { kind: 'product', ref: candidates.active.ref, id: candidates.active.id, name: candidates.active.name, source: 'active' }
  for (const item of candidates.seen) refs[item.ref] = { kind: 'product', ref: item.ref, id: item.id, name: item.name, source: 'seen' }
  for (const line of candidates.cart) refs[line.ref] = { kind: 'cart', ref: line.ref, line: line.line, productId: line.productId, name: line.name }
  for (const service of candidates.services) refs[service.ref] = { kind: 'service', ref: service.ref, id: service.id, name: service.name }
  for (const course of candidates.courses) refs[course.ref] = { kind: 'course', ref: course.ref, id: course.id, name: course.name }
  return refs
}

export interface VerifyInput {
  understanding: TurnUnderstanding
  candidates: TurnCandidates
  message: string
  /** Recent turns' text (customer + agent), evidence for carried terms. */
  recentText: string
  /** Full catalog identity vocabulary (normalized tokens). */
  vocabulary?: ReadonlySet<string> | null
}

export function verifyUnderstanding(input: VerifyInput): VerifiedUnderstanding {
  const { understanding, candidates, message } = input
  const refs = buildRefMap(candidates)
  const notes: VerificationNote[] = []
  const unavailable = new Set<Capability>()
  const has = (capability: Capability) => candidates.capabilities.includes(capability)
  const usedRefs: Record<CandidateRef, ResolvedRef> = {}

  const resolve = (ref: CandidateRef | undefined, act: ActType, kinds: ResolvedRef['kind'][]): ResolvedRef | null => {
    if (!ref) return null
    const key = ref === 'entity' ? 'active' : ref
    const hit = refs[key]
    if (!hit || !kinds.includes(hit.kind)) {
      notes.push({ code: 'UNKNOWN_REF', act, detail: ref })
      return null
    }
    usedRefs[hit.ref] = hit
    return hit
  }
  const productRef = (ref: CandidateRef | undefined, act: ActType) => resolve(ref, act, ['product', 'cart'])

  const termEvidence = (term: string): boolean => {
    if (phraseAppearsIn(term, message, input.recentText)) return true
    const normalized = normalizeEvidenceText(term)
    if (input.vocabulary?.has(normalized)) return true
    // One-letter joiners («و») carry no identity: «سرویس قاشق و چنگال» is
    // backed by «سرویس قاشق چنگال».
    const tokens = normalized.split(' ').filter((token) => token.length >= 2)
    return tokens.length > 0 && tokens.every((token) => input.vocabulary?.has(token) || phraseAppearsIn(token, message, input.recentText))
  }

  const verifiedActs: Act[] = []
  for (const act of understanding.acts) {
    const kept = verifyAct(act)
    if (kept) verifiedActs.push(kept)
  }

  function verifyAct(act: Act): Act | null {
    switch (act.type) {
      case 'product_search': {
        if (!has('products')) { unavailable.add('products'); notes.push({ code: 'CAPABILITY_OFF', act: act.type }); return null }
        // «ضدآفتاب بی رنک SPF 50» for «ضدافتاب بی رنک اس پی اف ۵۰»: the
        // words the customer did write stay, only the rewritten ones go.
        const terms = act.terms.flatMap((term) => {
          if (termEvidence(term)) return [term]
          notes.push({ code: 'TERM_NOT_IN_EVIDENCE', act: act.type, detail: term })
          // A short leftover names something only when it is the store's
          // own word («ضد»); a hanging «بی» or «50» at the end names nothing.
          const backed = term.split(/\s+/u).filter((word) => termEvidence(word)
            && (word.length > 2 || input.vocabulary?.has(normalizeEvidenceText(word)) === true))
          while (backed.length && backed[backed.length - 1].length <= 2) backed.pop()
          return backed.length ? [backed.join(' ')] : []
        })
        let attributes: ProductAttributes | undefined
        if (act.attributes) {
          const entries = Object.entries(act.attributes).filter(([, value]) => value && phraseAppearsIn(value, message, input.recentText))
          attributes = entries.length ? Object.fromEntries(entries) : undefined
        }
        const code = act.code && (digitsAppearIn(act.code, message) || phraseAppearsIn(act.code, message)) ? act.code : undefined
        const maxPrice = act.maxPrice != null && priceAppearsIn(act.maxPrice, message) ? act.maxPrice : undefined
        const minPrice = act.minPrice != null && priceAppearsIn(act.minPrice, message) ? act.minPrice : undefined
        if (act.maxPrice != null && maxPrice == null) notes.push({ code: 'NUMBER_NOT_IN_MESSAGE', act: act.type, detail: String(act.maxPrice) })
        if (act.minPrice != null && minPrice == null) notes.push({ code: 'NUMBER_NOT_IN_MESSAGE', act: act.type, detail: String(act.minPrice) })
        // The need is kept only in the customer's own words.
        const need = act.need && act.need.split(/\s+/u).some((word) => word.length > 1 && phraseAppearsIn(word, message, input.recentText)) ? act.need : undefined
        if (!terms.length && !attributes && !code && !need && act.display !== 'browse' && maxPrice == null && minPrice == null && !act.sort) {
          notes.push({ code: 'EMPTY_ACT', act: act.type })
          return null
        }
        return {
          type: act.type,
          terms,
          display: act.display,
          ...(need ? { need } : {}),
          ...(attributes ? { attributes } : {}),
          ...(code ? { code } : {}),
          ...(maxPrice != null ? { maxPrice } : {}),
          ...(minPrice != null ? { minPrice } : {}),
          ...(act.sort ? { sort: act.sort } : {}),
          ...(act.count ? { count: act.count } : {}),
        }
      }
      case 'product_question':
      case 'variants':
      case 'cheaper_alternative': {
        if (!has('products')) { unavailable.add('products'); notes.push({ code: 'CAPABILITY_OFF', act: act.type }); return null }
        return productRef(act.target, act.type) ? act : null
      }
      case 'compare': {
        if (!has('products')) { unavailable.add('products'); return null }
        const targets = act.targets.filter((target) => productRef(target, act.type))
        return targets.length >= 2 ? { ...act, targets } : null
      }
      case 'order_start': {
        if (!has('order_capture')) { unavailable.add('order_capture'); notes.push({ code: 'CAPABILITY_OFF', act: act.type }); return null }
        const items = act.items.filter((item) => productRef(item.target, act.type))
        return { ...act, items }
      }
      case 'cart_edit': {
        if (!has('order_capture')) { unavailable.add('order_capture'); return null }
        if (!candidates.cart.length) { notes.push({ code: 'EMPTY_ACT', act: act.type, detail: 'empty cart' }); return null }
        const ops = act.ops.filter((op: CartOpInput) => op.op === 'add'
          ? productRef(op.target, act.type)
          : resolve(op.line, act.type, ['cart']))
        if (ops.length) return { ...act, ops }
        // «یه پد ایپک هم اضافه کن»: the model searched for the pad and wrote
        // the add against a product that is not a candidate yet. The wish to
        // add it is real; the order flow adds what the search finds.
        const searched = understanding.acts.some((other) => other.type === 'product_search' && other.terms.length > 0)
        return searched && act.ops.some((op: CartOpInput) => op.op === 'add') ? { type: 'order_start', items: [] } : null
      }
      case 'order_details': {
        if (!has('order_capture')) { unavailable.add('order_capture'); return null }
        const out: Extract<Act, { type: 'order_details' }> = { type: 'order_details' }
        if (act.name) {
          if (phraseAppearsIn(act.name, message) && looksLikePersonName(act.name)) out.name = act.name
          else notes.push({ code: 'NAME_NOT_IN_MESSAGE', act: act.type })
        }
        if (act.phone) {
          const phone = verifiedMobile(act.phone, message)
          if (phone) out.phone = phone
          else notes.push({ code: 'PHONE_INVALID', act: act.type })
        }
        if (act.city) {
          const city = findIranianCity(act.city) ?? (phraseAppearsIn(act.city, message) ? act.city : null)
          if (city && (phraseAppearsIn(city, message) || phraseAppearsIn(act.city, message))) out.city = city
          else notes.push({ code: 'CITY_UNKNOWN', act: act.type, detail: act.city })
        }
        if (act.address) {
          if (tokensMostlyIn(act.address, message)) out.address = act.address
          else notes.push({ code: 'ADDRESS_NOT_IN_MESSAGE', act: act.type })
        }
        if (act.postalCode) {
          const digits = act.postalCode.replace(/\D/g, '')
          if (digits.length === 10 && digitsAppearIn(digits, message)) out.postalCode = digits
          else notes.push({ code: 'NUMBER_NOT_IN_MESSAGE', act: act.type, detail: 'postal code' })
        }
        if (act.coupon && phraseAppearsIn(act.coupon, message)) out.coupon = act.coupon
        if (act.shipping && phraseAppearsIn(act.shipping, message)) out.shipping = act.shipping
        return Object.keys(out).length > 1 ? out : null
      }
      case 'order_confirm': case 'order_decline': case 'order_cancel':
      case 'payment_claim': case 'payment_link_request': case 'card_transfer_request': case 'shipping_change':
        if (has('order_capture')) return act
        // No order is taken in this chat, so the customer talks about one made
        // elsewhere (the store's site): «پرداخت کردم ولی سفارشم ثبت نشده» is a
        // question for the business, not a request to place an order here.
        if (act.type === 'order_confirm' || act.type === 'order_decline') return null
        return { type: 'knowledge_question', query: message.replace(/\s+/g, ' ').trim().slice(0, 200) }
      case 'order_status': {
        if (!has('order_tracking')) unavailable.add('order_tracking')
        if (act.orderRef && !digitsAppearIn(act.orderRef, message) && !phraseAppearsIn(act.orderRef, message)) {
          notes.push({ code: 'NUMBER_NOT_IN_MESSAGE', act: act.type, detail: 'order ref' })
          return { type: act.type }
        }
        return act
      }
      case 'restock_subscribe': {
        if (!has('restock')) { unavailable.add('restock'); notes.push({ code: 'CAPABILITY_OFF', act: act.type }); return null }
        if (act.target && !productRef(act.target, act.type)) return { type: act.type }
        return act
      }
      case 'booking': {
        if (!has('bookings')) { unavailable.add('bookings'); notes.push({ code: 'CAPABILITY_OFF', act: act.type }); return null }
        // A day the customer never mentioned is dropped: the words (or a date
        // the parser reads in them, typos included) must be in the
        // conversation, not only in the model's reading.
        const dateBacked = !act.date
          || phraseAppearsIn(act.date, message, input.recentText)
          || resolvePersianDateTime(message).dateKey != null
          || resolvePersianDateTime(input.recentText).dateKey != null
        if (!dateBacked) notes.push({ code: 'DATE_NOT_IN_EVIDENCE', act: act.type, detail: act.date })
        const kept = { ...act }
        if (!dateBacked) delete kept.date
        if (act.service && !resolve(act.service, act.type, ['service'])) {
          return { type: act.type, action: act.action, ...(kept.date ? { date: kept.date } : {}), ...(act.time ? { time: act.time } : {}) }
        }
        return kept
      }
      case 'course': {
        if (!has('courses')) { unavailable.add('courses'); notes.push({ code: 'CAPABILITY_OFF', act: act.type }); return null }
        if (act.course && !resolve(act.course, act.type, ['course'])) {
          return { type: act.type, action: act.action }
        }
        return act
      }
      case 'human_request': {
        // The customer's own word for a person («اپراتور», «یه آدم»), or a
        // bare yes to the agent's offer of one. «یعنی هیچی نمی‌دونی؟ حدودی
        // بگو» next to another act is a customer pushing for an answer.
        const asked = mentionsPerson(message)
          || (understanding.acts.length === 1 && bareReplyKind(message) === 'yes' && mentionsPerson(input.recentText))
        if (!asked) { notes.push({ code: 'PERSON_NOT_IN_EVIDENCE', act: act.type }); return null }
        if (!has('handoff')) unavailable.add('handoff')
        return act
      }
      default:
        return act
    }
  }

  // «شامپو مو چرب کوانتوم بیوکسین چنده؟»: the model searches for the product
  // and asks its question against a ref that does not exist yet. The search is
  // for that one product and the customer wants an answer, not a vitrine.
  const asksAboutNamed = understanding.acts.some((act) =>
    (act.type === 'product_question' || act.type === 'variants') && !refs[act.target === 'entity' ? 'active' : act.target])
  let acts = asksAboutNamed
    ? verifiedActs.map((act) => act.type === 'product_search' && act.display === 'showcase' ? { ...act, display: 'consult' as const } : act)
    : verifiedActs
  if (understanding.confidence < ACTION_CONFIDENCE_FLOOR) {
    const informational = acts.filter((act) => {
      const changes = STATE_CHANGING.has(act.type)
        || (act.type === 'booking' && act.action !== 'inquire' && act.action !== 'list')
        || (act.type === 'course' && (act.action === 'enroll' || act.action === 'cancel'))
      if (changes) notes.push({ code: 'LOW_CONFIDENCE_ACTION', act: act.type })
      return !changes
    })
    acts = informational
  }
  if (!acts.length) acts = [{ type: 'other' }]
  const answersPending = understanding.answersPending && Boolean(candidates.pending)
  if (understanding.answersPending && !candidates.pending) notes.push({ code: 'NO_PENDING', act: acts[0].type })
  const clarify = understanding.clarify
    ?? (notes.some((note) => note.code === 'LOW_CONFIDENCE_ACTION') ? { reason: 'missing_info' as const } : undefined)

  return {
    ...understanding,
    acts,
    answersPending,
    ...(clarify ? { clarify } : {}),
    refs: usedRefs,
    notes,
    unavailable: [...unavailable],
  }
}
