import type { ChannelType, ConvStatus } from '@prisma/client'
import { CHANNEL_LABELS_FA } from '@/lib/channels/labels'

export const sections = ['overview', 'analytics', 'conversations', 'agents', 'contacts'] as const
export type PreviewSection = (typeof sections)[number]
export const periods = { week: 'هفتگی', month: 'ماهانه', quarter: 'فصلی' } as const
export type Period = keyof typeof periods
export type ConversationFilter = ConvStatus | 'all'
export type ChannelFilter = ChannelType | 'all'

export const statuses: Record<ConvStatus, string> = {
  OPEN: 'باز',
  HANDED_OFF: 'نیازمند رسیدگی',
  RESOLVED: 'بسته‌شده',
}

export const stages: Record<string, string> = {
  lead: 'جدید', qualified: 'در حال پیگیری', customer: 'خریدار', lost: 'پیگیری پایان‌یافته',
}

export interface ConversationPreview {
  id: string
  name: string
  agent: string
  contactId: string | null
  channel: ChannelType
  status: ConvStatus
  at: string
  messages: { id: string; text: string; fromCustomer: boolean }[]
}

export interface ContactPreview {
  id: string
  name: string
  stage: string
  activity: string
  channels: ChannelType[]
  conversations: number
  tags: string[]
}

export interface AgentPreview {
  id: string
  name: string
  description: string | null
  active: boolean
  channels: ChannelType[]
  conversations: number
  sources: number
}

export interface NoticePreview {
  id: string
  title: string
  body: string | null
  at: string
  read: boolean
}

interface Totals {
  total: number
  resolved: number
  handoff: number
  open: number
}

export interface DailyChannel extends Totals {
  day: string
  channel: ChannelType
}

export interface PreviewData {
  demo: boolean
  workspace: string
  account: string
  today: string
  days: DailyChannel[]
  conversations: ConversationPreview[]
  contacts: ContactPreview[]
  agents: AgentPreview[]
  notices: NoticePreview[]
}

export interface ReportPoint extends Totals {
  day: string
  end: string
  tick: string
  previous: number
}

const tehran = 'Asia/Tehran'
const dayMs = 86_400_000
const number = new Intl.NumberFormat('fa-IR')
const shortDate = new Intl.DateTimeFormat('fa-IR', { month: 'short', day: 'numeric', timeZone: tehran })
const fullDate = new Intl.DateTimeFormat('fa-IR', { dateStyle: 'long', timeZone: tehran })
const time = new Intl.DateTimeFormat('fa-IR', { hour: '2-digit', minute: '2-digit', timeZone: tehran })
const dayKey = new Intl.DateTimeFormat('en-CA', { timeZone: tehran })

export const nf = (value: number) => number.format(value)
export const pct = (value: number) => `${nf(Math.round(value))}٪`
export const todayInTehran = (now: Date) => dayKey.format(now)
const onDay = (day: string) => new Date(`${day}T12:00:00Z`)
export const shiftDay = (day: string, by: number) => new Date(onDay(day).getTime() + by * dayMs).toISOString().slice(0, 10)
export const dayLabel = (day: string) => shortDate.format(onDay(day))
export const dateLabel = (day: string) => fullDate.format(onDay(day))
export const activityLabel = (at: string, today: string) => todayInTehran(new Date(at)) === today
  ? time.format(new Date(at))
  : shortDate.format(new Date(at))
export const channelName = (channel: ChannelType) => CHANNEL_LABELS_FA[channel]

const lengths: Record<Period, number> = { week: 7, month: 30, quarter: 90 }
const zero: Totals = { total: 0, resolved: 0, handoff: 0, open: 0 }

function sum(rows: readonly Totals[]): Totals {
  return rows.reduce((a, b) => ({
    total: a.total + b.total,
    resolved: a.resolved + b.resolved,
    handoff: a.handoff + b.handoff,
    open: a.open + b.open,
  }), zero)
}

export function makeReport(data: PreviewData, period: Period, channel: ChannelFilter = 'all') {
  const length = lengths[period]
  const start = shiftDay(data.today, -length)
  const end = shiftDay(data.today, -1)
  const previousStart = shiftDay(start, -length)
  const byDay = new Map<string, DailyChannel[]>()
  const byChannel = new Map<ChannelType, number>()
  for (const row of data.days) {
    if (row.day < previousStart || row.day > end || (channel !== 'all' && row.channel !== channel)) continue
    const day = byDay.get(row.day)
    if (day) day.push(row)
    else byDay.set(row.day, [row])
    if (row.day >= start) byChannel.set(row.channel, (byChannel.get(row.channel) ?? 0) + row.total)
  }

  const points: ReportPoint[] = []
  const step = period === 'quarter' ? 7 : 1
  for (let i = 0; i < length; i += step) {
    const days = Array.from({ length: Math.min(step, length - i) }, (_, j) => shiftDay(start, i + j))
    const current = sum(days.flatMap((day) => byDay.get(day) ?? []))
    const prior = sum(days.flatMap((day) => byDay.get(shiftDay(day, -length)) ?? []))
    points.push({ ...current, day: days[0], end: days[days.length - 1], tick: dayLabel(days[0]), previous: prior.total })
  }

  const totals = sum(points)
  const previous = points.reduce((total, point) => total + point.previous, 0)
  return {
    start, end, points, ...totals, previous,
    delta: previous ? Math.round((totals.total - previous) / previous * 100) : null,
    rate: totals.total ? totals.resolved / totals.total * 100 : null,
    channels: [...byChannel].sort((a, b) => b[1] - a[1]),
  }
}

export type PreviewReport = ReturnType<typeof makeReport>

const demoChannels = ['WEB_WIDGET', 'INSTAGRAM', 'TELEGRAM', 'BALE'] as const

export function sampleWorkspace(now: Date): PreviewData {
  const today = todayInTehran(now)
  const days: DailyChannel[] = Array.from({ length: 180 }, (_, index) => {
    const day = shiftDay(today, index - 180)
    const wave = [7, 15, 5, 19, 10, -3, -7, 12, 4, 23, 14, 4, 17, 8][index % 14]
    return demoChannels.map((channel, channelIndex) => {
      const share = [0.43, 0.31, 0.17, 0.09][channelIndex]
      const total = Math.max(1, Math.round((20 + index * 0.12 + wave) * share + (index + channelIndex) % 3))
      const handoff = Math.floor(total / 11)
      const open = Math.floor((total + index % 5) / 13)
      const resolved = total - handoff - open - (total >= 8 ? 1 : 0)
      return { day, channel, total, handoff, open, resolved }
    })
  }).flat()

  const ago = (minutes: number) => new Date(now.getTime() - minutes * 60_000).toISOString()

  const examples: Array<[string, ChannelType, ConvStatus, string, string, string]> = [
    ['نسترن شریفی', 'INSTAGRAM', 'HANDED_OFF', 'سلام، سفارشم ارسال شده؟', 'سلام نسترن. شمارهٔ سفارشتان را می‌فرستید تا پیگیری کنم؟', 'شماره‌اش ۳۲۸۴ است. لطفاً تا عصر خبرم کنید.'],
    ['آرمان رضایی', 'WEB_WIDGET', 'OPEN', 'برای تهران ارسال همان‌روز دارید؟', 'اگر پیش از ساعت ۱۴ ثبت کنید، می‌توانیم همان روز بفرستیم.', 'خیلی خوبه، برای حوالی ونک می‌خوام.'],
    ['مهسا کاظمی', 'TELEGRAM', 'RESOLVED', 'ممنون، راهنمای سایزبندی به دردم خورد.', 'خوشحالم که سایز مناسب را پیدا کردید.', 'سفارش رو ثبت کردم.'],
    ['کیان مرادی', 'WEB_WIDGET', 'RESOLVED', 'شرایط تعویض سایز چطوره؟', 'تا هفت روز از دریافت، امکان درخواست تعویض دارید.', 'ممنون از توضیحتون.'],
    ['یلدا رستمی', 'INSTAGRAM', 'HANDED_OFF', 'می‌خوام آدرس سفارش رو عوض کنم.', 'آدرس جدید را بفرستید تا همکارم در ارسال بررسی کند.', 'فرستادم، ممنون که پیگیری می‌کنید.'],
    ['نیما حیدری', 'BALE', 'OPEN', 'مدل مشکی دوباره موجود می‌شه؟', 'موجودی این مدل در حال بررسی است.', 'مدل سایز متوسط رو می‌خواستم.'],
    ['الهام کریمی', 'TELEGRAM', 'RESOLVED', 'رسید خریدم رو از کجا بگیرم؟', 'رسید در صفحهٔ جزئیات سفارش قابل مشاهده است.', 'پیداش کردم، ممنون.'],
    ['بردیا احمدی', 'INSTAGRAM', 'RESOLVED', 'کد رهگیری رو دریافت کردم.', 'عالیه، امیدوارم سفارشتان به موقع برسد.', 'خیلی لطف کردید.'],
  ]

  const conversations = examples.map(([name, channel, status, question, reply, last], i) => ({
    id: `conversation-${i + 1}`, contactId: `contact-${i + 1}`, name, channel, status,
    agent: channel === 'INSTAGRAM' ? 'مشاور خرید' : 'پشتیبان آبان',
    at: ago([4, 11, 27, 38, 56, 92, 735, 1_455][i]),
    messages: [question, reply, last].map((text, j) => ({ id: `${i}-${j}`, text, fromCustomer: j !== 1 })),
  }))
  const demoVolumes = { support: 0, sales: 0 }
  for (const row of days) demoVolumes[row.channel === 'INSTAGRAM' ? 'sales' : 'support'] += row.total

  return {
    demo: true, today, days, conversations, workspace: 'فروشگاه آبان', account: 'سارا احمدی',
    agents: [
      { id: 'support', name: 'پشتیبان آبان', description: 'پاسخ به سؤال‌های ارسال، تعویض و پیگیری سفارش', active: true, channels: ['WEB_WIDGET', 'TELEGRAM', 'BALE'], conversations: demoVolumes.support, sources: 12 },
      { id: 'sales', name: 'مشاور خرید', description: 'راهنمای انتخاب محصول و پاسخ به دایرکت‌های اینستاگرام', active: true, channels: ['INSTAGRAM'], conversations: demoVolumes.sales, sources: 8 },
      { id: 'orders', name: 'پیگیری سفارش', description: 'پاسخ به پرسش‌های وضعیت ارسال و دریافت سفارش', active: false, channels: [], conversations: 0, sources: 3 },
    ],
    contacts: conversations.map((row, i) => ({
      id: row.contactId, name: row.name, stage: ['customer', 'lead', 'qualified'][i % 3],
      activity: row.at, channels: [row.channel], conversations: [7, 1, 3, 5, 2, 1, 6, 4][i],
      tags: i % 3 === 0 ? ['خرید قبلی'] : [],
    })),
    notices: [
      { id: 'handoff', title: 'گفتگو نیاز به رسیدگی دارد', body: 'نسترن شریفی دربارهٔ وضعیت ارسال سفارش پرسیده است.', at: ago(4), read: false },
      { id: 'message', title: 'پیام جدید از ویجت سایت', body: 'آرمان رضایی دربارهٔ ارسال همان‌روز سؤال دارد.', at: ago(11), read: false },
      { id: 'knowledge', title: 'دانش ایجنت به‌روز شد', body: 'راهنمای تعویض کالا به منابع پشتیبان آبان اضافه شد.', at: ago(735), read: true },
    ],
  }
}
