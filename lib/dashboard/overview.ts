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
    quiet(prisma.conversation.findFirst({ where: { workspaceId, status: 'HANDED_OFF' }, orderBy: [{ lastMessageAt: 'asc' }, { updatedAt: 'asc' }], select: { lastMessageAt: true, updatedAt: true } }), null, 'oldest'),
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
  recent: HeroOrder[]
  /** Kept-in-Vigent products at or under their low-stock level (the band's «رو به اتمام»). */
  low: { id: string; name: string; stock: number }[]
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

export async function loadHeroProducts(workspaceId: string, lang: OverviewLang): Promise<HeroProducts> {
  const awaitingWhere = awaitingHandlingWhere(workspaceId)
  const claimedWhere = { workspaceId, status: 'CLAIMED', ...NOT_TEST }
  const select = { id: true, reference: true, customerName: true, baseAmount: true, paidAt: true, claimedAt: true, createdAt: true, items: true, description: true, conversationId: true, card: { select: { bankKey: true, last4: true } } } as const
  const [awaiting, awaitingAgg, claimed, claimedCount, recent, workspace, integrations] = await Promise.all([
    quiet(prisma.cardPayment.findMany({ where: awaitingWhere, orderBy: { paidAt: 'asc' }, take: 5, select }), [], 'awaiting'),
    quiet(prisma.cardPayment.aggregate({ where: awaitingWhere, _sum: { baseAmount: true }, _count: { _all: true } }), null, 'awaiting-sum'),
    quiet(prisma.cardPayment.findMany({ where: claimedWhere, orderBy: { claimedAt: 'asc' }, take: 3, select }), [], 'claimed'),
    quiet(prisma.cardPayment.count({ where: claimedWhere }), 0, 'claimed-count'),
    quiet(prisma.cardPayment.findMany({ where: { workspaceId, status: 'PAID', purpose: 'ORDER', handledAt: { not: null }, ...NOT_TEST }, orderBy: { paidAt: 'desc' }, take: 4, select }), [], 'recent'),
    quiet(prisma.workspace.findUnique({ where: { id: workspaceId }, select: { lowStockThreshold: true } }), null, 'low-level'),
    quiet(prisma.storeIntegration.count({ where: { workspaceId, active: true } }), 0, 'store'),
  ])
  // The same rule as the band's count (stage-modules loadStore): a synced store keeps its own stock.
  const level = workspace?.lowStockThreshold ?? 0
  const low = integrations ? [] : await quiet(prisma.product.findMany({
    where: { workspaceId, active: true, ...stockFilterWhere('low_stock', level) },
    orderBy: { stock: 'asc' },
    take: 3,
    select: { id: true, name: true, stock: true },
  }), [], 'low')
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
    recent: recent.map((payment) => row(payment, payment.paidAt)),
    low: low.map((product) => ({ id: product.id, name: product.name, stock: product.stock ?? 0 })),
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
  who: string
  /** The customer's photo on this app, as the inbox shows it. */
  avatar: string | null
  topic: string | null
  at: string
}

export async function loadRecentChats(workspaceId: string, lang: OverviewLang, take = 6): Promise<OverviewChat[]> {
  const rows = await quiet(prisma.conversation.findMany({
    where: { workspaceId },
    orderBy: [{ lastMessageAt: 'desc' }, { createdAt: 'desc' }],
    take,
    select: { id: true, channel: true, status: true, summary: true, lastMessageAt: true, createdAt: true, contact: { select: CONTACT_SELECT } },
  }), [], 'chats')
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
      who: contactDisplayName({
        name: contact?.name,
        phone: contact?.phone,
        handle,
        channel: row.channel,
        channelId: contact ? row.channel : null,
        anonymousLabel: lang === 'fa' ? 'مشتری بدون نام' : 'Unnamed customer',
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

  const events: FeedEvent[] = []
  for (const chat of chats) {
    if (new Date(chat.at) < since) continue
    const channel = channelLabel(chat.channel, lang)
    const meta = [channel, chat.topic].filter(Boolean).join(' · ')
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
          : live
            ? (fa ? 'دارد با ایجنت حرف می‌زند' : 'is talking to the agent')
            : (fa ? 'با ایجنت گفتگو کرد' : 'talked to the agent'),
      meta,
      href: `/conversations/${chat.id}`,
      action: chat.status === 'HANDED_OFF' ? (fa ? 'پاسخ' : 'Reply') : null,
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
