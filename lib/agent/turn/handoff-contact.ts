import { applyExtractedIdentity, extractIdentity, looksLikePersonName, type ExtractedIdentity } from '@/lib/ai/customer-identification'
import { customerAuthoredText } from '@/lib/ai/handoff'
import { normalizeSalesText } from '@/lib/ai/sales-intelligence'
import type { StartChatParams } from '@/lib/ai/chat-types'
import { isGreetingOnlyMessage } from '@/lib/channels/greeting'
import { bareReplyKind } from '@/lib/conversations/short-replies'
import { readInboundSource } from '@/lib/conversations/source'
import { cleanContactName } from '@/lib/crm/display'
import { normalizeContactPhone, toEnglishDigits } from '@/lib/phone'
import { prisma } from '@/lib/prisma'
import { persistHandoff, persistHandoffContactReply, persistInboundTurnMessage } from '@/lib/agent/turn/persist'
import type { HandoffContactRequest } from '@/lib/agent/turn/handoff-contact-state'

type Turn = { reply: string; messageId?: string; awaitingContact?: boolean }
type Contact = ExtractedIdentity & { id: string | null }
type Notice = Pick<Parameters<typeof persistHandoff>[0], 'reason' | 'replyText' | 'skillPlan' | 'turnCost'>
type Language = 'en' | 'formal' | 'fa'

const PHONE_SHAPE = /(?:\+|00)?\d(?:[\d ().-]*\d)?/g
const NAME_SHAPE = /^[\p{L}\p{M}][\p{L}\p{M}\s.'’-]{1,59}$/u
const NUMBER_OTHER_PURPOSES = ['شماره سفارش', 'کد سفارش', 'کد پیگیری', 'کد ملی', 'شماره کارت', 'order number', 'order id', 'tracking code']
const CONTACT_DECLINES = [
  'تماس نگیرید', 'شماره نمی دم', 'شماره نمیدم', 'شماره نمی دهم',
  'همینجا ادامه', 'همین جا ادامه', 'همینجا جواب', 'همین جا جواب',
  'do not call', 'don t call', 'continue here', 'keep it in chat',
]
const NAME_FILLER = new Set(['اپراتور', 'پشتیبانی', 'کارشناس', 'ادمین', 'ندارم', 'صبر کنید', 'الو', 'سلامت باشید', 'کسی هست'])
const CUSTOM_CONTACT_FIELDS = ['نام و شماره', 'اسم و شماره', 'شماره تماس', 'name and phone', 'phone number']
const CUSTOM_CONTACT_REQUESTS = ['بفرست', 'ارسال کنید', 'بفرمایید', 'send', 'provide']
const emptyTurn: Turn = { reply: '' }

function contactName(value: string | null | undefined): string | null {
  const name = cleanContactName(value)
  const shape = name?.replaceAll('\u200c', ' ') ?? ''
  if (!name || !NAME_SHAPE.test(shape) || !looksLikePersonName(name, { contextual: true }) ||
    bareReplyKind(name) || isGreetingOnlyMessage(name) ||
    NAME_FILLER.has(normalizeSalesText(name))) return null
  return name
}

export function extractHandoffIdentity(text: string, pending = false) {
  const message = customerAuthoredText(text)
  const numberText = toEnglishDigits(message)
  const normalized = normalizeSalesText(message)
  const otherNumber = NUMBER_OTHER_PURPOSES.some((phrase) => normalized.includes(phrase))
  const candidates = [...numberText.matchAll(PHONE_SHAPE)]
  const phones = new Set(candidates.map(([number]) => normalizeContactPhone(number.trim())).filter(Boolean))
  const phone = otherNumber || phones.size !== 1 ? null : [...phones][0] ?? null
  const explicitName = contactName(extractIdentity(message).name)
  const remainder = pending && !otherNumber
    ? numberText.replace(PHONE_SHAPE, '').trim().replaceAll('،', ',').replace(/^[,:]+|[,:]+$/g, '').trim()
    : null
  const name = explicitName ?? contactName(remainder)
  return { name, phone, invalidNumber: !phone && !otherNumber && candidates.length > 0 }
}

function language(params: StartChatParams): Language {
  return params.agent.language?.toLowerCase().startsWith('en') ? 'en'
    : params.agent.promptConfig?.conversation?.formality === 'formal' ? 'formal'
      : 'fa'
}

function ask(lang: Language, contact: Contact, required: boolean): string {
  const missing = !contact.name && !contact.phone ? 'both' : !contact.name ? 'name' : 'phone'
  if (lang === 'en') {
    const fields = { both: 'your name and phone number', name: 'your name', phone: 'your phone number' }[missing]
    if (required) return `To connect you with a colleague, please send ${fields}.`
    return missing === 'name'
      ? 'If you’d like, please tell me what name I should put on your request.'
      : `If you’d prefer a phone follow-up, please send ${fields}.`
  }
  if (lang === 'formal') {
    const fields = { both: 'نام و شمارهٔ تماس خود', name: 'نام خود', phone: 'شمارهٔ تماس خود' }[missing]
    if (required) return `برای ارجاع گفتگو به همکارم، لطفاً ${fields} را بفرستید.`
    return missing === 'name' ? 'اگر مایلید، لطفاً نام خود را برای ثبت در درخواست بفرستید.'
      : `اگر پیگیری تلفنی را ترجیح می‌دهید، لطفاً ${fields} را بفرستید.`
  }
  const fields = { both: 'نام و شمارهٔ تماس‌تون', name: 'اسم‌تون', phone: 'شمارهٔ تماس‌تون' }[missing]
  if (required) return `برای اینکه گفتگو رو به همکارم بسپارم، لطفاً ${fields} رو بفرستید.`
  return missing === 'name' ? 'اگه مایلید، اسم‌تون رو هم بفرستید تا به درخواست اضافه کنم.'
    : `اگه پیگیری تلفنی رو ترجیح می‌دید، لطفاً ${fields} رو بفرستید.`
}

function declined(text: string): boolean {
  const value = normalizeSalesText(customerAuthoredText(text)).replaceAll('؟', '').replace(/[?!]+/g, '').trim()
  return bareReplyKind(value) === 'no' || value === 'همینجا' || value === 'همین جا' ||
    CONTACT_DECLINES.some((phrase) => value.includes(phrase))
}

export function isPublicHandoffInput(params: Pick<StartChatParams, 'channel' | 'inboundMetadata'>): boolean {
  return params.channel === 'INSTAGRAM' && readInboundSource(params.inboundMetadata)?.kind === 'COMMENT'
}

async function loadContact(params: StartChatParams, conversationId: string, state?: HandoffContactRequest): Promise<Contact> {
  if (params.playground) return {
    id: null,
    name: contactName(state?.previewContact?.name),
    phone: normalizeContactPhone(state?.previewContact?.phone),
  }
  const row = await prisma.conversation.findFirst({
    where: { id: conversationId, workspaceId: params.workspaceId, agentId: params.agent.id },
    select: { contact: { select: { id: true, name: true, phone: true } } },
  })
  return {
    id: row?.contact?.id ?? null,
    name: contactName(row?.contact?.name),
    phone: normalizeContactPhone(row?.contact?.phone),
  }
}

async function capture(
  params: StartChatParams,
  conversationId: string,
  known: Contact,
  offered: ExtractedIdentity,
): Promise<Contact> {
  const incoming = { name: known.name ? null : offered.name, phone: known.phone ? null : offered.phone }
  if (!incoming.name && !incoming.phone) return known
  if (params.playground) return { id: null, name: known.name ?? incoming.name, phone: known.phone ?? incoming.phone }
  await applyExtractedIdentity({
    workspaceId: params.workspaceId,
    conversationId,
    contactId: known.id,
    extracted: incoming,
  })
  return loadContact(params, conversationId)
}

function pendingRequest(mode: HandoffContactRequest['mode'], notice: Notice): HandoffContactRequest {
  return { id: crypto.randomUUID(), mode, reason: notice.reason, reply: notice.replyText, startedAt: new Date().toISOString() }
}

function previewContact(params: StartChatParams, next: HandoffContactRequest | null, contact?: Contact) {
  return params.playground && next && contact
    ? { ...next, previewContact: { name: contact.name, phone: contact.phone } }
    : next
}

function transferNotice(params: StartChatParams, text: string): string {
  if (!text || !params.agent.handoffMessage) return text
  const sentences = text.split(/(?<=[.!?])\s+|\n+/u)
  const kept = sentences.filter((sentence) => {
    const words = normalizeSalesText(sentence)
    return !CUSTOM_CONTACT_FIELDS.some((field) => words.includes(field)) ||
      !CUSTOM_CONTACT_REQUESTS.some((request) => words.includes(request))
  })
  if (kept.length === sentences.length) return text
  return kept.join(' ').trim() || (language(params) === 'en'
    ? 'I’ve sent your request to a colleague.'
    : language(params) === 'formal' ? 'درخواست شما را به همکارم ارجاع دادم.' : 'درخواستتون رو برای همکارم فرستادم.')
}

async function saveReply(params: StartChatParams, conversationId: string, options: {
  expected: HandoffContactRequest | null
  next: HandoffContactRequest | null
  reply: string
  contact?: Contact
}): Promise<Turn> {
  const saved = await persistHandoffContactReply({
    workspaceId: params.workspaceId,
    agentId: params.agent.id,
    conversationId,
    expected: options.expected,
    next: previewContact(params, options.next, options.contact),
    replyText: options.reply,
    inboundEventId: params.inboundEventId,
    inboundAlreadyPersisted: params.inboundAlreadyPersisted ?? false,
    contact: options.contact,
  })
  return saved ? { reply: options.reply, messageId: saved.messageId } : emptyTurn
}

async function handOff(
  params: StartChatParams,
  conversationId: string,
  contact: Contact,
  notice: Notice,
  expected: HandoffContactRequest | null,
  optional: boolean,
): Promise<Turn> {
  const next = optional ? pendingRequest('optional', notice) : null
  const acknowledgement = transferNotice(params, notice.replyText)
  const replyText = optional ? `${acknowledgement}\n\n${ask(language(params), contact, false)}` : acknowledgement
  const saved = await persistHandoff({
    ...notice,
    workspaceId: params.workspaceId,
    agent: params.agent,
    conversationId,
    channel: params.channel,
    contactId: contact.id,
    contactName: contact.name,
    contactPhone: contact.phone,
    replyText,
    inboundEventId: params.inboundEventId,
    inboundAlreadyPersisted: params.inboundAlreadyPersisted,
    contactTransition: { expected, next: previewContact(params, next, contact) },
  })
  return saved ? { reply: replyText, messageId: saved.messageId } : emptyTurn
}

export async function beginContactHandoff(
  params: StartChatParams,
  conversationId: string,
  notice: Notice,
  options: { silent?: boolean } = {},
): Promise<Turn> {
  const publicComment = isPublicHandoffInput(params)
  const known = await loadContact(params, conversationId)
  const contact = publicComment ? known : await capture(params, conversationId, known, extractHandoffIdentity(params.message))
  const missing = !contact.name || !contact.phone
  if (params.agent.promptConfig?.requireHandoffContact && missing) {
    const reply = options.silent ? '' : publicComment
      ? language(params) === 'en'
        ? 'Please message us in Direct to continue your request privately.'
        : 'برای ادامهٔ درخواستتون، لطفاً در دایرکت پیام بدید.'
      : ask(language(params), contact, true)
    const result = await saveReply(params, conversationId, {
      expected: null, next: publicComment ? null : pendingRequest('required', notice), reply, contact,
    })
    return { ...result, awaitingContact: true }
  }
  if (options.silent) return handOff(params, conversationId, contact, { ...notice, replyText: '' }, null, false)
  return handOff(params, conversationId, contact, notice, null, !publicComment && missing && !declined(params.message))
}

/** Take a contact reply before the plan/model gates or a messenger automation can consume it. */
export async function continueContactHandoff(
  params: StartChatParams,
  conversationId: string,
  state: HandoffContactRequest,
  humanOwned: boolean,
  mayReply: boolean,
): Promise<Turn | null> {
  if (isPublicHandoffInput(params) || (state.mode === 'optional') !== humanOwned) return null
  const current = await loadContact(params, conversationId, state)
  const offered = extractHandoffIdentity(params.message, true)
  const required = state.mode === 'required' && params.agent.promptConfig?.requireHandoffContact === true
  const refused = !required && declined(params.message)
  const provided = !refused && ((!current.name && offered.name) || (!current.phone && offered.phone))
  const invalid = !current.phone && offered.invalidNumber
  if (state.mode === 'optional' && !provided && !refused && (!invalid || state.reminded)) return null

  if (!params.inboundAlreadyPersisted) await persistInboundTurnMessage(params, conversationId, true, humanOwned)
  const input = { ...params, inboundAlreadyPersisted: true }
  const contact = provided ? await capture(input, conversationId, current, offered) : current
  const missing = !contact.name || !contact.phone
  if (state.mode === 'required' && (!missing || !required)) {
    return handOff(input, conversationId, contact, { reason: state.reason, replyText: state.reply },
      state, missing && !refused)
  }
  // An operator who already took over sees the customer's new details in CRM
  // and in the chat. Only the waiting assistant may send a contact receipt.
  if (!mayReply) return emptyTurn
  const lang = language(input)
  if (refused) {
    const reply = lang === 'en' ? 'Of course. We can continue here.'
      : lang === 'formal' ? 'حتماً. پیگیری در همین گفتگو ادامه دارد.'
        : 'حتماً، پیگیری توی همین گفتگو ادامه پیدا می‌کنه.'
    return saveReply(input, conversationId, { expected: state, next: null, reply })
  }
  if (missing && (required || !state.reminded)) {
    const invalidNote = !contact.phone && invalid
      ? lang === 'en' ? 'The phone number looks incomplete. '
        : lang === 'formal' ? 'شمارهٔ ارسالی کامل به نظر نمی‌رسد. ' : 'شماره‌ای که فرستادید کامل به نظر نمی‌رسه. '
      : ''
    return saveReply(input, conversationId, {
      expected: state,
      next: { ...state, reminded: true },
      reply: invalidNote + ask(lang, contact, required),
      contact,
    })
  }
  const reply = missing ? '' : lang === 'en' ? 'I’ve added your contact details to your request.'
    : lang === 'formal' ? 'اطلاعات تماس به درخواست شما اضافه شد.'
      : 'اطلاعات تماس به درخواستتون اضافه شد.'
  return saveReply(input, conversationId, { expected: state, next: missing ? state : null, reply, contact })
}
