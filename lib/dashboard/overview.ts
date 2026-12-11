/**
 * What the overview reads beyond the live-stage modules (lib/dashboard/stage-modules):
 * the business's main focus, the hero lists, the KPI strip, the channel
 * health, the busy hours, the 30-day trend and the «چه گذشت» feed. Every
 * value comes from a table that already exists; anything the design asks
 * for that has no data yet (an event log, a day forecast, free slots) is
 * left out rather than invented. Each loader fails to an empty value so one
 * broken table never hides the page.
 */
import { prisma } from '@/lib/prisma'
import { conversationsAwaitingOwner } from '@/lib/conversations/awaiting-owner'
import { stockFilterWhere } from '@/lib/products/stock-filter'
import type { CapabilityKey } from '@/lib/verticals/registry'
import { awaitingHandlingWhere } from '@/lib/payments/card/fulfilment'
import { NOT_TEST } from '@/lib/payments/card/dashboard'
import { channelAvatarFor, channelHandleFor, contactDisplayName } from '@/lib/crm/display'
import { contactAvatarSrc } from '@/lib/crm/avatar'
import { summaryHeadline } from '@/lib/conversations/summary-view'
import { bankByKey } from '@/lib/payments/card/bins'
import type { ChannelKey } from '@/components/ui/channel-mark'
import { channelLabel } from '@/components/crm/channel-badge'
import { contactPhoneLookupVariants, normalizeContactPhone } from '@/lib/phone'
import { panelName } from '@/lib/agent/parsers/digits'

export type OverviewLang = 'fa' | 'en'

function overviewBankName(bankKey: string, lang: OverviewLang): string {
  const bank = bankByKey(bankKey)
  if (lang === 'en') return bank.en
  const prefix = 'بانک '
  return bank.fa.startsWith(prefix) ? bank.fa.slice(prefix.length) : bank.fa
}

/** The business's main work: what the hero at the top of the page is about. */
export type OverviewFocus = 'bookings' | 'products' | 'courses' | 'chats'

export const TEHRAN_TZ = 'Asia/Tehran'
const TEHRAN_OFFSET_MS = 3.5 * 3_600_000
const DAY_MS = 86_400_000
const MINUTE_MS = 60_000

export function pickFocus(capabilities: readonly CapabilityKey[], businessType: string | null): OverviewFocus {
  const has = (key: CapabilityKey) => capabilities.includes(key)
  if (businessType === 'COMMERCE' && has('products')) return 'products'
  if (businessType === 'EDUCATION' && has('courses')) return 'courses'
  if (has('bookings')) return 'bookings'
  if (has('courses')) return 'courses'
  if (has('products')) return 'products'
  return 'chats'
}

// ─── Time and number formatting ────────────────────────────────────────────

/** Start of the Tehran calendar day `offset` days from `now` (0 = today). */
export function tehranDayStart(now: Date, offset = 0): Date {
  const local = new Date(now.getTime() + TEHRAN_OFFSET_MS)
  return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()) - TEHRAN_OFFSET_MS + offset * DAY_MS)
}

export function numberFormat(lang: OverviewLang) {
  return new Intl.NumberFormat(lang === 'fa' ? 'fa-IR' : 'en-US')
}

/** «۱۰:۴۰» in Tehran time. */
export function clock(at: Date | string, lang: OverviewLang): string {
  return new Date(at).toLocaleTimeString(lang === 'fa' ? 'fa-IR' : 'en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: TEHRAN_TZ })
}

/** «۲۳ آبان» in the Persian calendar (or «Nov 14»). */
export function dayMonth(at: Date | string, lang: OverviewLang): string {
  return new Intl.DateTimeFormat(lang === 'fa' ? 'fa-IR-u-ca-persian' : 'en-US', { day: 'numeric', month: lang === 'fa' ? 'long' : 'short', timeZone: TEHRAN_TZ }).format(new Date(at))
}

/** «شنبه ۲۳ آبان». */
export function weekdayDate(at: Date, lang: OverviewLang): string {
  return new Intl.DateTimeFormat(lang === 'fa' ? 'fa-IR-u-ca-persian' : 'en-US', { weekday: 'long', day: 'numeric', month: lang === 'fa' ? 'long' : 'short', timeZone: TEHRAN_TZ }).format(at)
}

/** «امروز ۱۰:۴۰», «دیروز ۰۹:۴۰», «فردا ۱۷:۰۰» or «۲۰ آبان ۰۹:۴۰». */
export function dayClock(at: Date | string, now: Date, lang: OverviewLang): string {
  const date = new Date(at)
  const fa = lang === 'fa'
  if (date >= tehranDayStart(now, 2)) return `${dayMonth(date, lang)} ${clock(date, lang)}`
  if (date >= tehranDayStart(now, 1)) return `${fa ? 'فردا' : 'tomorrow'} ${clock(date, lang)}`
  if (date >= tehranDayStart(now)) return `${fa ? 'امروز' : 'today'} ${clock(date, lang)}`
  if (date >= tehranDayStart(now, -1)) return `${fa ? 'دیروز' : 'yesterday'} ${clock(date, lang)}`
  return `${dayMonth(date, lang)} ${clock(date, lang)}`
}

/** «۴ دقیقه پیش», «۲ ساعت پیش», «۳ روز پیش». */
export function ago(at: Date | string, now: Date, lang: OverviewLang): string {
  const nf = numberFormat(lang)
  const fa = lang === 'fa'
  const minutes = Math.max(0, Math.round((now.getTime() - new Date(at).getTime()) / MINUTE_MS))
  if (minutes < 1) return fa ? 'همین الان' : 'just now'
  if (minutes < 60) return fa ? `${nf.format(minutes)} دقیقه پیش` : `${minutes} min ago`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return fa ? `${nf.format(hours)} ساعت پیش` : `${hours} h ago`
  const days = Math.round(hours / 24)
  return fa ? `${nf.format(days)} روز پیش` : `${days} d ago`
}

/** Whole tomans: «۲۸۰٬۰۰۰ تومان». */
export function toman(value: number, lang: OverviewLang): string {
  return `${numberFormat(lang).format(Math.round(value))} ${lang === 'fa' ? 'تومان' : 'toman'}`
}

/** Short tomans for tight spots: «۲٫۹۵ میلیون», «۲۰۰ هزار». */
export function tomanShort(value: number, lang: OverviewLang): string {
  const fa = lang === 'fa'
  const short = new Intl.NumberFormat(fa ? 'fa-IR' : 'en-US', { maximumFractionDigits: 2 })
  if (value >= 1_000_000) return `${short.format(value / 1_000_000)} ${fa ? 'میلیون' : 'M'}`
  if (value >= 1_000) return `${short.format(Math.round(value / 1_000))} ${fa ? 'هزار' : 'K'}`
  return short.format(Math.round(value))
}

const quiet = <T>(promise: Promise<T>, fallback: T, label: string): Promise<T> =>
  promise.catch((error) => {
    console.error(`[overview:${label}]`, error)
    return fallback
  })

// ─── Channels ──────────────────────────────────────────────────────────────

export interface OverviewChannel {
  id: string
  type: ChannelKey
  agentId: string
  /** 'down' | 'degraded' | 'ok' | 'unknown' (AgentChannel.healthStatus). */
  health: string
  error: string | null
  checkedAt: string | null
  lastInboundAt: string | null
  createdAt: string
}

export async function loadOverviewChannels(workspaceId: string): Promise<OverviewChannel[]> {
  const rows = await quiet(prisma.agentChannel.findMany({
    where: { active: true, agent: { workspaceId } },
    orderBy: { createdAt: 'asc' },
    select: { id: true, type: true, agentId: true, healthStatus: true, healthError: true, healthCheckedAt: true, lastInboundAt: true, createdAt: true },
  }), [], 'channels')
  return rows.map((row) => ({
    id: row.id,
    type: row.type as ChannelKey,
    agentId: row.agentId,
    health: row.healthStatus,
    error: row.healthError,
    checkedAt: row.healthCheckedAt?.toISOString() ?? null,
    lastInboundAt: row.lastInboundAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
  }))
}

export async function loadLatestWidgetMessageAt(workspaceId: string, agentIds: string[]): Promise<string | null> {
  if (agentIds.length === 0) return null

  const latest = await quiet(prisma.message.findFirst({
    where: {
      role: 'USER',
      conversation: {
        workspaceId,
        agentId: { in: agentIds },
        channel: 'WEB_WIDGET',
        isPlayground: false,
        deletedAt: null,
      },
    },
    orderBy: { createdAt: 'desc' },
    select: { createdAt: true },
  }), null, 'widget-last-message')
  return latest?.createdAt.toISOString() ?? null
}

// ─── The top of the page: waiting, KPI and hero extras ──────────────────────

export interface OverviewPulse {
  /** Conversations started today (Tehran) and yesterday up to this hour. */
  today: number
  yesterdaySoFar: number
  /** Open chats with a message in the last ten minutes. */
  talkingNow: number
  /** The oldest chat handed to the owner, by its last message. */
  oldestHandoff: string | null
  /** Bookings / sign-ups made in the last seven days and how many of them the agent took. */
  week: { total: number; byAgent: number } | null
}

export async function loadOverviewPulse(workspaceId: string, focus: OverviewFocus, now: Date): Promise<OverviewPulse> {
  const todayStart = tehranDayStart(now)
  const yesterdayStart = tehranDayStart(now, -1)
  const weekAgo = new Date(now.getTime() - 7 * DAY_MS)
  const [today, yesterdaySoFar, talkingNow, oldest, week] = await Promise.all([
    quiet(prisma.conversation.count({ where: { workspaceId, createdAt: { gte: todayStart } } }), 0, 'today'),
    quiet(prisma.conversation.count({ where: { workspaceId, createdAt: { gte: yesterdayStart, lt: new Date(now.getTime() - DAY_MS) } } }), 0, 'yesterday'),
    quiet(prisma.conversation.count({ where: { workspaceId, status: 'OPEN', lastMessageAt: { gte: new Date(now.getTime() - 10 * MINUTE_MS) } } }), 0, 'talking'),
    quiet(conversationsAwaitingOwner(workspaceId).then((ids) => prisma.conversation.findFirst({ where: { workspaceId, id: { in: ids } }, orderBy: [{ lastMessageAt: 'asc' }, { updatedAt: 'asc' }], select: { lastMessageAt: true, updatedAt: true } })), null, 'oldest'),
    focus === 'bookings'
      ? quiet(Promise.all([
          prisma.appointment.count({ where: { workspaceId, createdAt: { gte: weekAgo }, status: { not: 'CANCELLED' } } }),
          prisma.appointment.count({ where: { workspaceId, createdAt: { gte: weekAgo }, status: { not: 'CANCELLED' }, source: 'agent' } }),
        ]).then(([total, byAgent]) => ({ total, byAgent })), null, 'week-bookings')
      : focus === 'courses'
        ? quiet(Promise.all([
            prisma.courseEnrollment.count({ where: { workspaceId, createdAt: { gte: weekAgo }, status: { not: 'CANCELLED' } } }),
            prisma.courseEnrollment.count({ where: { workspaceId, createdAt: { gte: weekAgo }, status: { not: 'CANCELLED' }, source: 'agent' } }),
          ]).then(([total, byAgent]) => ({ total, byAgent })), null, 'week-courses')
        : Promise.resolve(null),
  ])
  return {
    today,
    yesterdaySoFar,
    talkingNow,
    oldestHandoff: (oldest?.lastMessageAt ?? oldest?.updatedAt)?.toISOString() ?? null,
    week,
  }
}

export interface HeroOrder {
  id: string
  code: string
  who: string | null
  amount: number
  at: string
  items: string
  conversationId: string | null
}

export interface HeroProducts {
  awaiting: HeroOrder[]
  awaitingCount: number
  awaitingAmount: number
  /** Card transfers a customer says they made; the bank SMS has not matched yet. */
  claimed: (HeroOrder & { card: string })[]
  claimedCount: number
  /** The latest orders already sent, for a day with nothing waiting. */
  recent: HeroSentOrder[]
  /** Kept-in-Vigent products at or under their low-stock level (the band's «رو به اتمام»). */
  low: { id: string; name: string; stock: number }[]
}

/**
 * What a sent order's row leads with: the most specific thing known about it.
 * The section title already says these were sent, so the mark is never a
 * status check; it is, in this order, the product's photo, the customer as
 * the inbox draws them, what Vigent itself sold (its own billing), or where
 * the order came from.
 */
export type HeroSentLead =
  | { kind: 'photo'; src: string }
  | { kind: 'person'; channel: ChannelKey; src: string | null }
  | { kind: 'credit' | 'plan' | 'site' | 'link' | 'chat' }

export interface HeroSentOrder {
  id: string
  /** What was bought, short: the first line and how many more. */
  title: string
  /** The product's category, or «اعتبار» / «اشتراک» for Vigent's own sales. */
  tag: string | null
  /** Who bought it and how it came in («نگار رضایی · اینستاگرام»). */
  who: string
  /** The order code's tail, for telling rows apart; long ids are cut. */
  code: string
  amount: number
  at: string
  lead: HeroSentLead
}

function itemNames(value: unknown, description: string | null): string {
  if (Array.isArray(value)) {
    const names = value.flatMap((raw) => {
      if (!raw || typeof raw !== 'object') return []
      const name = (raw as Record<string, unknown>).name
      return typeof name === 'string' && name.trim() ? [name.trim()] : []
    })
    if (names.length) return names.slice(0, 3).join('، ')
  }
  return description?.trim() ?? ''
}

type SentLine = { name: string; quantity: number; productId: string | null }

/** The lines of an order (its own, or its chat draft's), in order. */
function sentLines(value: unknown): SentLine[] {
  if (!Array.isArray(value)) return []
  return value.flatMap((raw) => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return []
    const row = raw as Record<string, unknown>
    const name = typeof row.name === 'string' ? row.name.trim() : ''
    if (!name) return []
    const variant = typeof row.variant === 'string' ? row.variant.trim() : ''
    return [{
      name: variant ? `${name}، ${variant}` : name,
      quantity: typeof row.quantity === 'number' && row.quantity >= 1 ? Math.round(row.quantity) : 1,
      productId: typeof row.productId === 'string' && row.productId ? row.productId : null,
    }]
  })
}

const PLAN_NAME: Record<string, { fa: string; en: string }> = {
  STARTER: { fa: 'استارتر', en: 'Starter' },
  PRO: { fa: 'حرفه‌ای', en: 'Pro' },
  BUSINESS: { fa: 'سازمانی', en: 'Business' },
}

/** «۰۹۱۲•••۴۴۰۷»: enough of a number to recognise, not to copy. */
function maskedPhone(phone: string | null, lang: OverviewLang): string | null {
  const canonical = normalizeContactPhone(phone)
  if (!canonical || canonical.length < 8) return null
  const masked = `${canonical.slice(0, 4)}•••${canonical.slice(-4)}`
  const digits = lang === 'fa' ? masked.replace(/\d/g, (digit) => '۰۱۲۳۴۵۶۷۸۹'[Number(digit)]) : masked
  // Isolated left to right: after Persian text the two halves would swap places.
  return `\u2066${digits}\u2069`
}

/** The tail of an order code: a site's «1048» stays whole, a 25-letter id keeps its last 8. */
function codeTail(reference: string): string {
  return reference.length > 10 ? reference.slice(-8) : reference
}

/**
 * Each sent order with what its row shows. A few small reads, all keyed by
 * the four rows: their chat drafts, their conversations' customers, the
 * products they name, the contacts whose number paid outside a chat and, on
 * Vigent's own workspace, the subscription or credit each one bought.
 */
async function sentOrders(
  workspaceId: string,
  lang: OverviewLang,
  rows: {
    id: string
    reference: string
    authority: string
    source: string
    orderDraftId: string | null
    conversationId: string | null
    customerName: string | null
    customerPhone: string | null
    items: unknown
    description: string | null
    baseAmount: number
    paidAt: Date | null
    createdAt: Date
  }[],
): Promise<HeroSentOrder[]> {
  if (!rows.length) return []
  const fa = lang === 'fa'
  const unique = (values: (string | null)[]) => [...new Set(values.filter((value): value is string => Boolean(value)))]
  const draftIds = unique(rows.map((row) => row.orderDraftId))
  const conversationIds = unique(rows.map((row) => row.conversationId))
  const site = rows.filter((row) => row.source === 'API')
  const [drafts, conversations, billing] = await Promise.all([
    draftIds.length
      ? quiet(prisma.orderDraft.findMany({ where: { id: { in: draftIds }, workspaceId }, select: { id: true, items: true, customerName: true } }), [], 'sent-drafts')
      : [],
    conversationIds.length
      ? quiet(prisma.conversation.findMany({ where: { id: { in: conversationIds }, workspaceId }, select: { id: true, channel: true, contact: { select: CONTACT_SELECT } } }), [], 'sent-chats')
      : [],
    // Vigent's own sales go through its gateway as a site order whose code is
    // the billing Payment's id. Both the id and the gateway's authority must
    // match, so no other site can name a payment that is not its own.
    site.length
      ? quiet(prisma.payment.findMany({
          where: { OR: site.map((row) => ({ id: row.reference, authority: row.authority })) },
          select: { id: true, kind: true, plan: true, workspace: { select: { name: true, businessProfile: true, owner: { select: { name: true } } } } },
        }), [], 'sent-billing')
      : [],
  ])
  const draftById = new Map(drafts.map((draft) => [draft.id, draft]))
  const chatById = new Map(conversations.map((chat) => [chat.id, chat]))
  const billingById = new Map(billing.map((payment) => [payment.id, payment]))

  const linesOf = (row: (typeof rows)[number]) => {
    const own = sentLines(row.items)
    if (own.length) return own
    const draft = row.orderDraftId ? draftById.get(row.orderDraftId) : null
    return draft ? sentLines(draft.items) : []
  }
  const productIds = unique(rows.map((row) => linesOf(row).find((line) => line.productId)?.productId ?? null))
  // Outside a chat, the paying number may belong to a known customer.
  const loose = rows.filter((row) => !chatById.has(row.conversationId ?? '') && !billingById.has(row.reference) && row.customerPhone)
  const phones = unique(loose.flatMap((row) => contactPhoneLookupVariants(row.customerPhone)))
  const [products, contacts] = await Promise.all([
    productIds.length
      ? quiet(prisma.product.findMany({ where: { id: { in: productIds }, workspaceId }, select: { id: true, images: true, category: { select: { name: true } } } }), [], 'sent-products')
      : [],
    phones.length
      ? quiet(prisma.contact.findMany({ where: { workspaceId, deletedAt: null, phone: { in: phones } }, select: { name: true, phone: true } }), [], 'sent-contacts')
      : [],
  ])
  const productById = new Map(products.map((product) => [product.id, product]))
  const contactName = (phone: string | null) => {
    const variants = new Set(contactPhoneLookupVariants(phone))
    const match = contacts.find((contact) => contact.phone && variants.has(contact.phone) && contact.name?.trim())
    return match?.name?.trim() ?? null
  }

  return rows.map((row): HeroSentOrder => {
    const base = { id: row.id, code: codeTail(row.reference), amount: row.baseAmount, at: (row.paidAt ?? row.createdAt).toISOString() }
    // A site sends its own user id where a name would go; only a hand-made link or a chat holds a typed name.
    const typed = row.source === 'API' ? null : row.customerName?.trim() || null

    const bought = billingById.get(row.reference)
    if (bought) {
      const credit = bought.kind === 'AI_CREDIT'
      const plan = PLAN_NAME[bought.plan ?? ''] ?? { fa: bought.plan ?? '', en: bought.plan ?? '' }
      // workspace.name is set from the owner's name at sign-up; the shop's own
      // name is the one given in onboarding (businessProfile.businessName).
      const owner = bought.workspace.owner?.name?.trim() || null
      const profile = bought.workspace.businessProfile
      const profileName = profile && typeof profile === 'object' && !Array.isArray(profile) && typeof (profile as Record<string, unknown>).businessName === 'string'
        ? ((profile as Record<string, unknown>).businessName as string).trim()
        : ''
      const shop = profileName || bought.workspace.name.trim()
      return {
        ...base,
        title: credit
          ? (fa ? 'شارژ اعتبار هوش مصنوعی' : 'AI credit top-up')
          : (fa ? `پلن ${plan.fa} · یک ماه` : `${plan.en} plan · 1 month`),
        tag: credit ? (fa ? 'اعتبار' : 'Credit') : (fa ? 'اشتراک' : 'Plan'),
        who: [owner, shop && shop !== owner ? shop : null].filter(Boolean).join(' · ')
          || maskedPhone(row.customerPhone, lang)
          || (fa ? 'کسب‌وکار' : 'A business'),
        lead: { kind: credit ? 'credit' : 'plan' },
      }
    }

    const lines = linesOf(row)
    const first = lines[0]
    const more = lines.length - 1
    const title = first
      ? `${panelName(first.name, lang)}${first.quantity > 1 ? ` ×${fa ? numberFormat(lang).format(first.quantity) : first.quantity}` : ''}${more > 0 ? (fa ? ` و ${numberFormat(lang).format(more)} کالای دیگر` : ` and ${more} more`) : ''}`
      : (row.description?.trim() ? panelName(row.description.trim(), lang) : '') || (fa ? `سفارش ${base.code}` : `Order ${base.code}`)
    // When the title is only the code, the tail would repeat it.
    const code = first || row.description?.trim() ? base.code : ''
    const product = productById.get(lines.find((line) => line.productId)?.productId ?? '')
    const photo = product?.images.find(Boolean) ?? null

    const chat = row.conversationId ? chatById.get(row.conversationId) : null
    if (chat) {
      const contact = chat.contact
      const handle = channelHandleFor({
        channel: chat.channel,
        telegramUsername: contact?.telegramUsername,
        baleUsername: contact?.baleUsername,
        rubikaUsername: contact?.rubikaUsername,
        whatsappName: contact?.whatsappName,
        instagramUsername: contact?.instagramUsername,
      })
      const draftName = row.orderDraftId ? draftById.get(row.orderDraftId)?.customerName?.trim() : null
      const name = typed || draftName || contactDisplayName({
        name: contact?.name,
        phone: contact?.phone,
        handle,
        channel: chat.channel,
        channelId: contact ? chat.channel : null,
        anonymousLabel: fa ? 'مشتری بدون نام' : 'Unnamed customer',
        locale: lang,
      })
      return {
        ...base,
        code,
        title,
        tag: product?.category?.name ? panelName(product.category.name, lang) : null,
        who: `${name} · ${channelLabel(chat.channel, lang)}`,
        lead: photo
          ? { kind: 'photo', src: photo }
          : { kind: 'person', channel: chat.channel as ChannelKey, src: contact ? contactAvatarSrc({ contactId: contact.id, channel: chat.channel, rawUrl: channelAvatarFor({ channel: chat.channel, ...contact }) }) : null },
      }
    }

    const name = typed || contactName(row.customerPhone)
    const via = row.source === 'API' ? (fa ? 'سایت' : 'Website') : row.source === 'LINK' ? (fa ? 'لینک پرداخت' : 'Payment link') : (fa ? 'گفتگو' : 'Chat')
    const who = name
      ? `${name} · ${via}`
      : [row.source === 'API' ? (fa ? 'مشتری سایت' : 'Website customer') : via, maskedPhone(row.customerPhone, lang)].filter(Boolean).join(' · ')
    return {
      ...base,
      code,
      title,
      tag: product?.category?.name ? panelName(product.category.name, lang) : null,
      who,
      lead: photo ? { kind: 'photo', src: photo } : { kind: row.source === 'API' ? 'site' : row.source === 'LINK' ? 'link' : 'chat' },
    }
  })
}

export async function loadHeroProducts(workspaceId: string, lang: OverviewLang): Promise<HeroProducts> {
  const awaitingWhere = awaitingHandlingWhere(workspaceId)
  const claimedWhere = { workspaceId, status: 'CLAIMED', ...NOT_TEST }
  const select = { id: true, reference: true, customerName: true, baseAmount: true, paidAt: true, claimedAt: true, createdAt: true, items: true, description: true, conversationId: true, card: { select: { bankKey: true, last4: true } } } as const
  const [awaiting, awaitingAgg, claimed, claimedCount, recent, workspace, integrations] = await Promise.all([
    quiet(prisma.cardPayment.findMany({ where: awaitingWhere, orderBy: { paidAt: 'asc' }, take: 5, select }), [], 'awaiting'),
    quiet(prisma.cardPayment.aggregate({ where: awaitingWhere, _sum: { baseAmount: true }, _count: { _all: true } }), null, 'awaiting-sum'),
    quiet(prisma.cardPayment.findMany({ where: claimedWhere, orderBy: { claimedAt: 'asc' }, take: 3, select }), [], 'claimed'),
    quiet(prisma.cardPayment.count({ where: claimedWhere }), 0, 'claimed-count'),
    quiet(prisma.cardPayment.findMany({ where: { workspaceId, status: 'PAID', purpose: 'ORDER', handledAt: { not: null }, ...NOT_TEST }, orderBy: { paidAt: 'desc' }, take: 4, select: { ...select, authority: true, source: true, orderDraftId: true, customerPhone: true } }), [], 'recent'),
    quiet(prisma.workspace.findUnique({ where: { id: workspaceId }, select: { lowStockThreshold: true } }), null, 'low-level'),
    quiet(prisma.storeIntegration.count({ where: { workspaceId, active: true } }), 0, 'store'),
  ])
  // The same rule as the band's count (stage-modules loadStore): a synced store keeps its own stock.
  const level = workspace?.lowStockThreshold ?? 0
  const [low, sent] = await Promise.all([integrations ? [] : quiet(prisma.product.findMany({
    where: { workspaceId, active: true, ...stockFilterWhere('low_stock', level) },
    orderBy: { stock: 'asc' },
    take: 3,
    select: { id: true, name: true, stock: true },
  }), [], 'low'), sentOrders(workspaceId, lang, recent)])
  const row = (payment: (typeof awaiting)[number], at: Date | null) => ({
    id: payment.id,
    code: payment.reference,
    who: payment.customerName,
    amount: payment.baseAmount,
    at: (at ?? payment.createdAt).toISOString(),
    items: itemNames(payment.items, payment.description),
    conversationId: payment.conversationId,
  })
  return {
    awaiting: awaiting.map((payment) => row(payment, payment.paidAt)),
    awaitingCount: awaitingAgg?._count._all ?? awaiting.length,
    awaitingAmount: awaitingAgg?._sum.baseAmount ?? 0,
    claimed: claimed.map((payment) => ({ ...row(payment, payment.claimedAt), card: `${overviewBankName(payment.card.bankKey, lang)} ${payment.card.last4}` })),
    claimedCount,
    recent: sent,
    low: low.map((product) => ({ id: product.id, name: panelName(product.name, lang), stock: product.stock ?? 0 })),
  }
}

export interface HeroEnrollment {
  name: string
  course: string
  at: string
  agent: boolean
}

export async function loadPendingEnrollments(workspaceId: string): Promise<{ rows: HeroEnrollment[]; count: number }> {
  const where = { workspaceId, status: 'PENDING' as const }
  const [rows, count] = await Promise.all([
    quiet(prisma.courseEnrollment.findMany({ where, orderBy: { createdAt: 'asc' }, take: 3, select: { name: true, createdAt: true, source: true, course: { select: { title: true } } } }), [], 'enrollments'),
    quiet(prisma.courseEnrollment.count({ where }), 0, 'enrollments-count'),
  ])
  return {
    rows: rows.map((row) => ({ name: row.name, course: row.course.title, at: row.createdAt.toISOString(), agent: row.source === 'agent' })),
    count,
  }
}

// ─── Recent conversations (the hero for chat-first businesses, and the feed) ─

const CONTACT_SELECT = {
  id: true,
  name: true,
  phone: true,
  telegramUsername: true,
  baleUsername: true,
  rubikaUsername: true,
  whatsappName: true,
  instagramUsername: true,
  telegramAvatarUrl: true,
  baleAvatarUrl: true,
  rubikaAvatarUrl: true,
  whatsappAvatarUrl: true,
  instagramAvatarUrl: true,
} as const

export interface OverviewChat {
  id: string
  channel: ChannelKey
  status: 'OPEN' | 'HANDED_OFF' | 'RESOLVED' | string
  /** Handed off and the customer spoke last: the owner's turn (S-HOFF-02). */
  awaiting: boolean
  who: string
  /** The customer's photo on this app, as the inbox shows it. */
  avatar: string | null
  topic: string | null
  at: string
}

export async function loadRecentChats(workspaceId: string, lang: OverviewLang, take = 6): Promise<OverviewChat[]> {
  const [rows, awaitingIds] = await Promise.all([
    quiet(prisma.conversation.findMany({
      where: { workspaceId },
      orderBy: [{ lastMessageAt: 'desc' }, { createdAt: 'desc' }],
      take,
      select: { id: true, channel: true, status: true, summary: true, lastMessageAt: true, createdAt: true, contact: { select: CONTACT_SELECT } },
    }), [], 'chats'),
    conversationsAwaitingOwner(workspaceId),
  ])
  const awaiting = new Set(awaitingIds)
  return rows.map((row) => {
    const contact = row.contact
    const handle = channelHandleFor({
      channel: row.channel,
      telegramUsername: contact?.telegramUsername,
      baleUsername: contact?.baleUsername,
      rubikaUsername: contact?.rubikaUsername,
      whatsappName: contact?.whatsappName,
      instagramUsername: contact?.instagramUsername,
    })
    return {
      id: row.id,
      channel: row.channel as ChannelKey,
      status: row.status,
      awaiting: awaiting.has(row.id),
      who: contactDisplayName({
        name: contact?.name,
        phone: contact?.phone,
        handle,
        channel: row.channel,
        channelId: contact ? row.channel : null,
        anonymousLabel: lang === 'fa' ? 'مشتری بدون نام' : 'Unnamed customer',
        locale: lang,
      }),
      avatar: contact ? contactAvatarSrc({ contactId: contact.id, channel: row.channel, rawUrl: channelAvatarFor({ channel: row.channel, ...contact }) }) : null,
      topic: summaryHeadline(row.summary) || null,
      at: (row.lastMessageAt ?? row.createdAt).toISOString(),
    }
  })
}

// ─── The lower half: the feed ────────────────────────────────────────────────

export type FeedCategory = 'chat' | 'sale' | 'system'
export type FeedKind = 'handoff' | 'agent' | 'done' | 'pay' | 'order' | 'cal' | 'calOff' | 'course' | 'alert'

export interface FeedEvent {
  key: string
  cat: FeedCategory
  kind: FeedKind
  at: string
  who: string
  text: string
  meta: string
  href: string
  action: string | null
}

const PURPOSE_FA: Record<string, string> = { ORDER: 'سفارش', APPOINTMENT: 'بیعانهٔ نوبت', ENROLLMENT: 'شهریه' }
const PURPOSE_EN: Record<string, string> = { ORDER: 'Order', APPOINTMENT: 'Booking deposit', ENROLLMENT: 'Tuition' }

/**
 * «چه گذشت»: the last three days pieced together from the records that
 * already carry a time (chats, card payments, bookings, sign-ups, store
 * orders). There is no separate event log, so channel outages stay in
 * «منتظر من» and «اتصالات» instead of carrying a made-up time here.
 */
export async function loadFeed(params: {
  workspaceId: string
  capabilities: readonly CapabilityKey[]
  lang: OverviewLang
  now: Date
}): Promise<FeedEvent[]> {
  const { workspaceId, capabilities, lang, now } = params
  const fa = lang === 'fa'
  const since = new Date(now.getTime() - 3 * DAY_MS)
  const has = (key: CapabilityKey) => capabilities.includes(key)
  const [chats, payments, bookings, enrollments, orders] = await Promise.all([
    loadRecentChats(workspaceId, lang, 6),
    quiet(prisma.cardPayment.findMany({
      where: { workspaceId, status: 'PAID', paidAt: { gte: since }, ...NOT_TEST },
      orderBy: { paidAt: 'desc' },
      take: 4,
      select: { id: true, baseAmount: true, paidAt: true, purpose: true, customerName: true, conversationId: true, card: { select: { bankKey: true, last4: true } } },
    }), [], 'feed-pay'),
    has('bookings')
      ? quiet(prisma.appointment.findMany({
          where: { workspaceId, OR: [{ createdAt: { gte: since } }, { cancelledAt: { gte: since } }] },
          orderBy: { updatedAt: 'desc' },
          take: 4,
          select: { id: true, customerName: true, startsAt: true, createdAt: true, cancelledAt: true, status: true, source: true, service: { select: { name: true } } },
        }), [], 'feed-bookings')
      : Promise.resolve([]),
    has('courses')
      ? quiet(prisma.courseEnrollment.findMany({
          where: { workspaceId, createdAt: { gte: since } },
          orderBy: { createdAt: 'desc' },
          take: 4,
          select: { id: true, name: true, createdAt: true, status: true, course: { select: { title: true } } },
        }), [], 'feed-courses')
      : Promise.resolve([]),
    quiet(prisma.storeOrder.findMany({
      where: { workspaceId, deletedAt: null, createdAt: { gte: since } },
      orderBy: { createdAt: 'desc' },
      take: 3,
      select: { id: true, externalOrderId: true, customerName: true, itemCount: true, createdAt: true },
    }), [], 'feed-orders'),
  ])

  const recentChats = chats.filter((chat) => new Date(chat.at) >= since)
  // Who answered last: an Instagram scenario writes its receipt as an
  // ASSISTANT message carrying `vigentoOutbound`; saying the customer
  // "talked to the agent" there is wrong when only the scenario ran.
  const lastReplies = await Promise.all(recentChats.map((chat) => quiet(prisma.message.findFirst({
    where: { conversationId: chat.id, role: 'ASSISTANT' },
    orderBy: { createdAt: 'desc' },
    select: { metadata: true },
  }), null, 'feed-last-reply')))
  const scenarioByChat = new Map<string, string | null>()
  recentChats.forEach((chat, index) => {
    const metadata = lastReplies[index]?.metadata
    if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) return
    const outbound = (metadata as Record<string, unknown>).vigentoOutbound
    if (!outbound || typeof outbound !== 'object' || Array.isArray(outbound)) return
    const scenario = (outbound as Record<string, unknown>).scenario
    const name = scenario && typeof scenario === 'object' && !Array.isArray(scenario) && typeof (scenario as Record<string, unknown>).name === 'string'
      ? ((scenario as Record<string, unknown>).name as string).trim()
      : ''
    scenarioByChat.set(chat.id, name || null)
  })

  const events: FeedEvent[] = []
  for (const chat of recentChats) {
    const channel = channelLabel(chat.channel, lang)
    const byScenario = scenarioByChat.has(chat.id)
    const scenarioName = scenarioByChat.get(chat.id)
    const meta = [channel, byScenario && scenarioName ? `«${scenarioName}»` : null, chat.topic].filter(Boolean).join(' · ')
    const live = chat.status === 'OPEN' && now.getTime() - new Date(chat.at).getTime() < 15 * MINUTE_MS
    events.push({
      key: `c-${chat.id}`,
      cat: 'chat',
      kind: chat.status === 'HANDED_OFF' ? 'handoff' : chat.status === 'RESOLVED' ? 'done' : 'agent',
      at: chat.at,
      who: chat.who,
      text: chat.status === 'HANDED_OFF'
        ? (fa ? 'به شما سپرده شد' : 'was handed to you')
        : chat.status === 'RESOLVED'
          ? (fa ? 'گفتگو بسته شد' : 'chat closed')
          : byScenario
            ? (fa ? 'سناریو برایش اجرا شد' : 'got a scenario reply')
            : live
            ? (fa ? 'دارد با ایجنت حرف می‌زند' : 'is talking to the agent')
            : (fa ? 'با ایجنت گفتگو کرد' : 'talked to the agent'),
      meta,
      href: `/conversations/${chat.id}`,
      action: chat.awaiting ? (fa ? 'پاسخ' : 'Reply') : null,
    })
  }
  for (const payment of payments) {
    const bankName = overviewBankName(payment.card.bankKey, lang)
    events.push({
      key: `p-${payment.id}`,
      cat: 'sale',
      kind: 'pay',
      at: payment.paidAt!.toISOString(),
      who: toman(payment.baseAmount, lang),
      text: fa ? `به کارت ${bankName} ${payment.card.last4} رسید` : `reached ${bankName} card ${payment.card.last4}`,
      meta: [(fa ? PURPOSE_FA : PURPOSE_EN)[payment.purpose] ?? null, payment.customerName].filter(Boolean).join(' · '),
      href: payment.conversationId ? `/conversations/${payment.conversationId}` : '/payments',
      action: null,
    })
  }
  for (const booking of bookings) {
    const cancelled = booking.status === 'CANCELLED' && booking.cancelledAt
    events.push({
      key: `a-${booking.id}`,
      cat: 'sale',
      kind: cancelled ? 'calOff' : 'cal',
      at: (cancelled ? booking.cancelledAt! : booking.createdAt).toISOString(),
      who: booking.customerName,
      text: cancelled ? (fa ? 'نوبتش لغو شد' : 'booking cancelled') : (fa ? 'نوبت گرفت' : 'booked'),
      meta: [booking.service.name, dayClock(booking.startsAt, now, lang), !cancelled && booking.source === 'agent' ? (fa ? 'ایجنت ثبت کرد' : 'taken by the agent') : null].filter(Boolean).join(' · '),
      href: '/appointments',
      action: null,
    })
  }
  for (const enrollment of enrollments) {
    events.push({
      key: `e-${enrollment.id}`,
      cat: 'sale',
      kind: 'course',
      at: enrollment.createdAt.toISOString(),
      who: enrollment.name,
      text: enrollment.status === 'WAITLISTED' ? (fa ? 'به لیست انتظار رفت' : 'joined the waitlist') : (fa ? 'ثبت‌نام کرد' : 'signed up'),
      meta: [enrollment.course.title, enrollment.status === 'PENDING' ? (fa ? 'منتظر تأیید' : 'awaiting confirmation') : null].filter(Boolean).join(' · '),
      href: '/courses',
      action: null,
    })
  }
  for (const order of orders) {
    events.push({
      key: `o-${order.id}`,
      cat: 'sale',
      kind: 'order',
      at: order.createdAt.toISOString(),
      who: fa ? `سفارش #${order.externalOrderId}` : `Order #${order.externalOrderId}`,
      text: fa ? 'در فروشگاه ثبت شد' : 'came in on the store',
      meta: [order.customerName, order.itemCount ? (fa ? `${numberFormat(lang).format(order.itemCount)} قلم` : `${order.itemCount} items`) : null].filter(Boolean).join(' · '),
      href: '/products/orders',
      action: null,
    })
  }
  return events.sort((a, b) => b.at.localeCompare(a.at)).slice(0, 10)
}
