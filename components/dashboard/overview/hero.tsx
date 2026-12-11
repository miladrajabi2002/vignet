import { CheckCircle2, CreditCard, Crown, Globe, Inbox, Link2, Package, PackageCheck, PackageMinus, Plus, ShoppingBag, Sparkles, type LucideIcon } from '@/components/ui/icons'
import type { StageBookingRow, StageBookings, StageCourses, StageStore } from '@/lib/dashboard/stage-modules'
import {
  TEHRAN_TZ,
  ago,
  clock,
  dayClock,
  dayMonth,
  numberFormat,
  tehranDayStart,
  toman,
  tomanShort,
  weekdayDate,
  type HeroEnrollment,
  type HeroProducts,
  type OverviewChat,
  type OverviewFocus,
  type OverviewLang,
} from '@/lib/dashboard/overview'
import { ChannelAvatarMark, channelLabel } from '@/components/crm/channel-badge'
import { ContactAvatar } from '@/components/crm/contact-avatar'
import { ProductImage } from '@/components/products/product-image'
import type { ChannelKey } from '@/components/ui/channel-mark'
import { cn } from '@/lib/utils'
import { ArrowLink, Chip, OvButton, OvCard, type Tone } from './parts'
import styles from './overview.module.css'
import type { FeedItem } from './activity-feed'
import { HeroRecent } from './hero-recent'

/*
 * The hero: the main work of this business at the top of the page. Bookings
 * are a day, so they keep the timeline with its «now» line (and the next
 * days when today is empty). Everything else is a plain list, because an
 * order, a course or a chat has no place on a clock: paid orders waiting to
 * be sent (or, when none wait, the last ones sent and the items running
 * low), the next courses with their seats, the latest chats. Every row is a
 * real record.
 */

type Node = 'done' | 'missed' | 'firm' | 'pending'

/** A row on the bookings timeline. */
type TimeRow = {
  type: 'row'
  key: string
  time: string
  time2?: string
  name: string
  meta: string
  chip?: { tone: Tone; text: string }
  node: Node
  action?: { label: string; href: string }
  past?: boolean
  next?: boolean
}

type Lead =
  | { kind: 'icon'; icon: LucideIcon; tone: 'neutral' | 'warn' | 'ok' }
  | { kind: 'person'; channel: ChannelKey; src: string | null }
  | { kind: 'photo'; src: string }
  | { kind: 'initial'; text: string }
  | { kind: 'date'; day: string; month: string }
  | { kind: 'none'; text: string }

/** A row of the plain list. */
type ItemRow = {
  type: 'item'
  key: string
  lead: Lead
  title: string
  /** Muted beside the title: an order code. */
  note?: string
  /** A small label after the title: the product's category, «اعتبار», «اشتراک». */
  tag?: string
  sub: string
  /** An order code's tail after the sub line, read left to right. */
  code?: string
  /** A sum or a time at the end of the row, with a line under it. */
  value?: { main: string; under?: string; warn?: boolean; /** A time, not a sum: lighter. */ soft?: boolean }
  chip?: { tone: Tone; text: string }
  seats?: { firm: number; pending: number; text: string }
  action?: { label: string; href: string; ink?: boolean }
  quiet?: boolean
}

type Row = TimeRow | ItemRow | { type: 'now' | 'section'; key: string; label: string }

const NODE: Record<Node, string> = {
  done: 'bg-white border-2 border-[#9a948d]',
  missed: 'bg-white border-2 border-[#dc2626]',
  firm: 'bg-black border-2 border-black',
  pending: 'bg-white border-2 border-dashed border-[#d97706]',
}

const LEAD_TONE = {
  neutral: 'bg-[var(--bg-base)] text-[var(--text-primary)]',
  warn: 'bg-[var(--warn-soft)] text-[var(--warn-ink)]',
  ok: 'bg-[var(--ok-soft)] text-[var(--ok-ink)]',
}

export interface HeroProps {
  lang: OverviewLang
  focus: OverviewFocus
  now: string
  bookings: StageBookings | null
  courses: StageCourses | null
  enrollments: { rows: HeroEnrollment[]; count: number } | null
  products: HeroProducts | null
  store: StageStore | null
  /** Paid into the gateway today (tomans); null when the gateway is not live. */
  salesToday: number | null
  chats: OverviewChat[]
  handedOff: number
  conversationsToday: number
  openConversations: number
  contacts7d: number
  /** «چه گذشت», shown on the same rail under the business's own rows. */
  recent?: { items: FeedItem[]; saleLabel: string } | null
}

export function OverviewHero(props: HeroProps) {
  const view = props.focus === 'bookings' ? bookingsView(props)
    : props.focus === 'products' ? productsView(props)
      : props.focus === 'courses' ? coursesView(props)
        : chatsView(props)
  return (
    <OvCard id="hero" label={view.title} className="flex flex-col p-3.5 lg:min-h-[300px] lg:p-4">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 lg:min-h-9">
        <div className="flex min-w-0 flex-1 flex-col lg:flex-none lg:flex-row lg:items-baseline lg:gap-3">
          <h2 className="m-0 text-[15px] font-bold leading-[26px] text-[var(--text-primary)] lg:text-[18px]">{view.title}</h2>
          {view.subtitle ? <span className="text-[12px] text-[var(--text-muted)] lg:text-[13px]">{view.subtitle}</span> : null}
        </div>
        {view.link ? <ArrowLink href={view.link.href} className="ms-auto max-lg:hidden">{view.link.label}</ArrowLink> : null}
        {view.cta ? (
          <OvButton href={view.cta.href} ink className="max-lg:ms-auto">
            {view.cta.plus ? <Plus aria-hidden className="h-3.5 w-3.5" strokeWidth={2.6} /> : null}
            {view.cta.label}
          </OvButton>
        ) : null}
      </div>

      {view.notice ? (
        <p className="m-0 mt-3 flex items-center gap-2 px-1 text-[13px] leading-6 text-[var(--text-secondary)] lg:px-1.5">
          {view.notice.done
            ? <CheckCircle2 aria-hidden className="h-4 w-4 shrink-0 text-[var(--ok-ink)]" />
            : <Inbox aria-hidden className="h-4 w-4 shrink-0 text-[var(--text-muted)]" />}
          {view.notice.text}
        </p>
      ) : null}

      {view.rows.length ? (
        <div className={cn('mt-2 lg:mt-3', view.notice && 'mt-1 lg:mt-1')}>
          {view.rows.map((row, index) => row.type === 'item'
            ? <ItemLine key={row.key} row={row} first={index === 0 || view.rows[index - 1].type === 'section'} />
            : row.type === 'row' ? <TimeLine key={row.key} row={row} /> : <Divider key={row.key} row={row} />)}
        </div>
      ) : view.empty && props.recent?.items.length ? (
        <p className="m-0 mt-3 flex items-center gap-2 rounded-xl bg-[var(--bg-surface)] px-3.5 py-3 text-[13px] leading-6 text-[var(--text-secondary)]">
          <Inbox aria-hidden className="h-4 w-4 shrink-0 text-[var(--text-muted)]" />
          <span className="min-w-0"><b className="text-[var(--text-primary)]">{view.empty.title}</b> · {view.empty.hint}</span>
        </p>
      ) : view.empty ? (
        <div className="mt-3 flex flex-1 flex-col items-start justify-center gap-2 rounded-control border border-dashed border-[var(--border-default)] px-4 py-6 lg:px-5">
          <p className="m-0 text-[15px] font-bold text-[var(--text-primary)]">{view.empty.title}</p>
          <p className="m-0 max-w-[460px] text-[13px] leading-6 text-[var(--text-muted)]">{view.empty.hint}</p>
          {view.empty.action ? <OvButton href={view.empty.action.href} className="mt-1">{view.empty.action.label}</OvButton> : null}
        </div>
      ) : null}

      {/* On phones the header link drops below the rows. With «چه گذشت»
          under them it stays here, with its own rows, not after the timeline. */}
      {view.link && props.recent ? (
        <div className="mt-1 flex justify-end lg:hidden">
          <ArrowLink href={view.link.href} className="min-h-11">{view.link.label}</ArrowLink>
        </div>
      ) : null}

      {props.recent ? <HeroRecent lang={props.lang} items={props.recent.items} saleLabel={props.recent.saleLabel} saleLink={view.link} /> : null}

      {view.footer || (view.link && !props.recent) || view.footerLink ? (
        <p className={cn(
          'm-0 mt-auto flex items-center gap-2.5 pt-2.5 text-[13px] leading-5 text-[var(--text-muted)] max-lg:min-h-11',
          !view.footer && !(view.link && !props.recent) && 'max-lg:hidden',
        )}>
          <span className="min-w-0 flex-1">{view.footer}</span>
          {view.link && !props.recent ? <ArrowLink href={view.link.href} className="lg:hidden">{view.link.label}</ArrowLink> : null}
          {view.footerLink ? <ArrowLink href={view.footerLink.href} className="max-lg:hidden">{view.footerLink.label}</ArrowLink> : null}
        </p>
      ) : null}
    </OvCard>
  )
}

function TimeLine({ row }: { row: TimeRow }) {
  const ink = row.past ? 'text-[var(--text-muted)]' : 'text-[var(--text-primary)]'
  const chip = row.chip ? <Chip tone={row.chip.tone} className="shrink-0">{row.chip.text}</Chip> : null
  return (
    <div className={cn(
      'grid min-h-[58px] grid-cols-[48px_16px_minmax(0,1fr)_auto] items-center gap-x-2 rounded-xl px-1.5 lg:min-h-11 lg:grid-cols-[52px_20px_minmax(0,1fr)_auto_92px] lg:gap-x-2.5 lg:px-2',
      row.next && 'bg-[var(--bg-base)]',
    )}>
      <span className={cn('whitespace-nowrap text-[13px] font-bold leading-[17px] tabular-nums lg:text-[13px]', ink)}>
        {row.time}
        {row.time2 ? <span className="block text-[12px] font-medium leading-[15px] lg:text-[12px]">{row.time2}</span> : null}
      </span>
      <span className={styles.rail}><span className={cn(styles.node, NODE[row.node])} /></span>
      <span className="min-w-0">
        <span className="flex min-w-0 items-center gap-1.5">
          <b className={cn('min-w-0 truncate text-[13px] leading-[22px]', ink)}>{row.name}</b>
          <span className="hidden min-w-0 truncate text-[12px] text-[var(--text-muted)] lg:inline">· {row.meta}</span>
          <span className="contents lg:hidden">{chip}</span>
        </span>
        <span className="block truncate text-[12px] leading-[19px] text-[var(--text-muted)] lg:hidden">{row.meta}</span>
      </span>
      <span className="hidden justify-end lg:flex">{chip}</span>
      <span className="flex justify-end">
        {row.action ? <OvButton href={row.action.href} className="lg:min-h-[30px] lg:px-2.5 lg:text-[12px]">{row.action.label}</OvButton> : null}
      </span>
    </div>
  )
}

function LeadMark({ lead }: { lead: Lead }) {
  const box = 'grid h-9 w-9 shrink-0 place-items-center rounded-chip'
  if (lead.kind === 'icon') {
    const Icon = lead.icon
    return <span aria-hidden className={cn(box, LEAD_TONE[lead.tone])}><Icon className="h-4 w-4" strokeWidth={2} /></span>
  }
  if (lead.kind === 'photo') {
    return (
      <span aria-hidden className={cn(box, 'overflow-hidden border border-[rgba(17,17,17,.08)] bg-[var(--bg-base)]')}>
        <ProductImage src={lead.src} alt="" width={72} height={72} loading="lazy" decoding="async" className="h-full w-full object-cover" />
      </span>
    )
  }
  if (lead.kind === 'person') {
    // The customer as the inbox draws them: their photo, the app on its corner.
    return (
      <span aria-hidden className="relative shrink-0">
        <ContactAvatar src={lead.src} alt="" size="sm" />
        <ChannelAvatarMark type={lead.channel} />
      </span>
    )
  }
  if (lead.kind === 'initial') {
    return <span aria-hidden className={cn(box, 'rounded-full bg-[var(--bg-hover)] text-[13px] font-bold text-[var(--text-secondary)]')}>{lead.text}</span>
  }
  if (lead.kind === 'date') {
    return (
      <span className={cn(box, 'h-10 w-10 content-center gap-0 border border-[rgba(17,17,17,.08)] bg-white leading-none')}>
        <b className="text-[15px] leading-[17px] tabular-nums text-[var(--text-primary)]">{lead.day}</b>
        <span className="text-[12px] leading-3 text-[var(--text-muted)]">{lead.month}</span>
      </span>
    )
  }
  return <span className={cn(box, 'h-10 w-10 border border-dashed border-[rgba(17,17,17,.14)] text-center text-[12px] leading-3 text-[var(--text-muted)]')}>{lead.text}</span>
}

function ItemLine({ row, first }: { row: ItemRow; first: boolean }) {
  const chip = row.chip ? <Chip tone={row.chip.tone} className="shrink-0">{row.chip.text}</Chip> : null
  const seats = row.seats ? (
    <span className="flex shrink-0 flex-col items-end gap-1">
      <b className="whitespace-nowrap text-[13px] tabular-nums text-[var(--text-primary)]">{row.seats.text}</b>
      <span className="flex h-[5px] w-16 overflow-hidden rounded-full bg-[var(--bg-hover)] lg:h-1.5 lg:w-24">
        <span style={{ width: `${row.seats.firm}%`, background: '#111' }} />
        <span style={{ width: `${row.seats.pending}%`, background: '#d97706' }} />
      </span>
    </span>
  ) : null
  return (
    <div className={cn(
      'grid min-h-[62px] grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 py-2 lg:min-h-[58px] lg:px-1',
      !first && 'border-t border-[rgba(17,17,17,.06)]',
    )}>
      <LeadMark lead={row.lead} />
      <span className="min-w-0">
        <span className="flex min-w-0 items-baseline gap-1.5">
          <b className={cn('min-w-0 truncate text-[13px] leading-[22px]', row.quiet ? 'text-[var(--text-secondary)]' : 'text-[var(--text-primary)]')}>{row.title}</b>
          {row.note ? <span className="shrink-0 text-[12px] tabular-nums text-[var(--text-muted)] max-sm:hidden" dir="ltr">{row.note}</span> : null}
          {row.tag ? <span className="shrink-0 self-center whitespace-nowrap rounded-md bg-[var(--bg-hover)] px-1.5 text-[12px] font-medium leading-[18px] text-[var(--text-secondary)]">{row.tag}</span> : null}
        </span>
        <span className="flex min-w-0 items-baseline gap-1.5">
          <span className="min-w-0 truncate text-[12px] leading-[19px] text-[var(--text-muted)]">{row.sub}</span>
          {row.code ? <span className="shrink-0 text-[12px] leading-[19px] tabular-nums text-[var(--text-muted)] opacity-80 max-sm:hidden" dir="ltr">#{row.code}</span> : null}
        </span>
      </span>
      <span className="flex items-center gap-3 lg:gap-4">
        {row.value ? (
          <span className="flex flex-col items-end text-end">
            <b className={cn('whitespace-nowrap text-[13px] leading-5 tabular-nums', row.value.soft ? 'text-[12px] font-medium text-[var(--text-muted)]' : row.quiet ? 'text-[var(--text-secondary)]' : 'text-[var(--text-primary)]')}>{row.value.main}</b>
            {row.value.under ? <span className={cn('whitespace-nowrap text-[12px] leading-[17px]', row.value.warn ? 'font-semibold text-[var(--warn-ink)]' : 'text-[var(--text-muted)]')}>{row.value.under}</span> : null}
          </span>
        ) : null}
        {seats}
        {chip ? <span className={cn('flex', row.action && 'max-lg:hidden')}>{chip}</span> : null}
        {row.action ? <OvButton href={row.action.href} ink={row.action.ink} className="lg:min-h-[30px] lg:min-w-[64px] lg:px-2.5 lg:text-[12px]">{row.action.label}</OvButton> : null}
      </span>
    </div>
  )
}

function Divider({ row }: { row: { type: 'now' | 'section'; label: string } }) {
  if (row.type === 'now') {
    return (
      <div className="grid h-6 grid-cols-[48px_16px_minmax(0,1fr)] items-center gap-x-2 px-1.5 lg:grid-cols-[52px_20px_minmax(0,1fr)] lg:gap-x-2.5 lg:px-2">
        <b className="whitespace-nowrap text-[12px] leading-4 text-[var(--text-primary)]">{row.label}</b>
        <span className={styles.rail}><span className={cn(styles.node, 'bg-black')} /></span>
        <span className="h-px bg-black" />
      </div>
    )
  }
  return <p className="m-0 mt-3 pb-1 text-[12px] font-bold leading-5 text-[var(--text-muted)] first:mt-0 lg:px-1">{row.label}</p>
}

interface View {
  title: string
  subtitle?: string
  link?: { href: string; label: string }
  cta?: { href: string; label: string; plus?: boolean }
  band?: { lead: { label: string; value: string; detail?: string }; stats: { value: string; label: string }[] }
  /** One calm line above the rows: «nothing waits»; `done` ticks it. */
  notice?: { text: string; done?: boolean }
  rows: Row[]
  empty?: { title: string; hint: string; action?: { href: string; label: string } }
  footer?: string
  footerLink?: { href: string; label: string }
}

/** «۲۰ دقیقهٔ دیگر» / «۲ ساعت دیگر». */
function inTime(at: Date, now: Date, lang: OverviewLang): string {
  const nf = numberFormat(lang)
  const fa = lang === 'fa'
  const minutes = Math.max(0, Math.round((at.getTime() - now.getTime()) / 60_000))
  if (minutes < 1) return fa ? 'همین الان' : 'now'
  if (minutes < 60) return fa ? `${nf.format(minutes)} دقیقهٔ دیگر` : `in ${minutes} min`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return fa ? `${nf.format(hours)} ساعت دیگر` : `in ${hours} h`
  if (at < tehranDayStart(now, 2)) return `${fa ? 'فردا' : 'Tomorrow'} ${clock(at, lang)}`
  return `${dayMonth(at, lang)} ${clock(at, lang)}`
}

/** A row's time column: today shows the clock, other days the day with the clock under it. */
function timeCells(at: Date, now: Date, lang: OverviewLang): { time: string; time2?: string } {
  const fa = lang === 'fa'
  if (at >= tehranDayStart(now) && at < tehranDayStart(now, 1)) return { time: clock(at, lang) }
  if (at >= tehranDayStart(now, -1) && at < tehranDayStart(now)) return { time: fa ? 'دیروز' : 'Yest.', time2: clock(at, lang) }
  if (at >= tehranDayStart(now, 1) && at < tehranDayStart(now, 2)) return { time: fa ? 'فردا' : 'Tmrw', time2: clock(at, lang) }
  return { time: dayMonth(at, lang), time2: clock(at, lang) }
}

/** «۲۴» and «آبان» apart, for the calendar tile of a course. */
function dateTile(at: Date, lang: OverviewLang): Lead {
  const parts = new Intl.DateTimeFormat(lang === 'fa' ? 'fa-IR-u-ca-persian' : 'en-US', { day: 'numeric', month: 'short', timeZone: TEHRAN_TZ }).formatToParts(at)
  return { kind: 'date', day: parts.find((part) => part.type === 'day')?.value ?? '', month: parts.find((part) => part.type === 'month')?.value ?? '' }
}

/** First letter of a name for its avatar; «#» rows and unnamed people get none. */
function initial(name: string | null | undefined): string {
  const letter = name?.trim().match(/\p{L}/u)?.[0]
  return letter ? letter.toUpperCase() : '·'
}

function bookingsView(props: HeroProps): View {
  const { lang } = props
  const fa = lang === 'fa'
  const nf = numberFormat(lang)
  const now = new Date(props.now)
  const title = fa ? 'برنامهٔ امروز' : 'Today’s schedule'
  const link = { href: '/appointments', label: fa ? 'تقویم' : 'Calendar' }
  const cta = { href: '/appointments', label: fa ? 'نوبت تازه' : 'New booking', plus: true }
  const bookings = props.bookings
  if (!bookings || bookings.state === 'setup') {
    const steps = bookings?.state === 'setup' ? bookings.steps : { service: false, hours: false }
    return {
      title,
      link,
      rows: [],
      empty: {
        title: fa ? 'نوبت‌دهی هنوز آماده نیست' : 'Bookings are not ready yet',
        hint: !steps.service
          ? (fa ? 'اول یک خدمت با مدت و قیمت بسازید تا ایجنت بتواند نوبت بدهد.' : 'Add a service with its length and price so the agent can book it.')
          : (fa ? 'ساعت‌های کاری خدمت‌ها را مشخص کنید تا ایجنت فقط وقت آزاد پیشنهاد بدهد.' : 'Set the working hours of your services so the agent offers free times only.'),
        action: { href: '/appointments?tab=services', label: !steps.service ? (fa ? 'افزودن خدمت' : 'Add a service') : (fa ? 'تعیین ساعت کاری' : 'Set hours') },
      },
    }
  }
  const hours = `${nf.format(Math.floor(bookings.open / 60))} ${fa ? 'تا' : '–'} ${nf.format(Math.ceil(bookings.close / 60))}`
  const subtitle = `${weekdayDate(now, lang)} · ${hours}`
  const today = bookings.today.map((row) => ({ ...row, at: new Date(row.start) }))
  const soon = bookings.soon.map((row) => ({ ...row, at: new Date(row.start) }))
  const upcomingIndex = today.findIndex((row) => row.at.getTime() + row.minutes * 60_000 > now.getTime())
  const split = upcomingIndex === -1 ? today.length : upcomingIndex
  const past = today.slice(Math.max(0, split - 2), split)
  const ahead = today.slice(split, split + 5)
  const later = today.slice(split + ahead.length)
  const nextToday = ahead.find((row) => row.status === 'PENDING' || row.status === 'CONFIRMED')
  const next = nextToday ?? soon[0]
  const pendingToday = today.filter((row) => row.status === 'PENDING' && row.at > now).length
  const byAgent = today.filter((row) => row.agent).length
  const missed = today.filter((row) => row.status === 'NO_SHOW').length
  const STATUS: Record<string, { tone: Tone; fa: string; en: string; node: Node }> = {
    COMPLETED: { tone: 'neutral', fa: 'انجام شد', en: 'Done', node: 'done' },
    NO_SHOW: { tone: 'bad', fa: 'نیامد', en: 'No-show', node: 'missed' },
    CONFIRMED: { tone: 'ok', fa: 'قطعی', en: 'Confirmed', node: 'firm' },
    PENDING: { tone: 'warn', fa: 'منتظر تأیید', en: 'To confirm', node: 'pending' },
  }
  const toRow = (row: StageBookingRow & { at: Date }, isPast: boolean, otherDay = false): TimeRow => {
    const status = STATUS[row.status] ?? STATUS.CONFIRMED
    const meta = [
      row.service,
      fa ? `${nf.format(row.minutes)} دقیقه` : `${row.minutes} min`,
      row.channel ? (fa ? `از ${channelLabel(row.channel, lang)}` : `via ${channelLabel(row.channel, lang)}`) : null,
      row.agent ? (fa ? 'ایجنت گرفت' : 'booked by the agent') : null,
    ].filter(Boolean).join(' · ')
    return {
      type: 'row',
      key: row.start + row.who,
      ...(otherDay ? timeCells(row.at, now, lang) : { time: clock(row.at, lang) }),
      name: row.who,
      meta,
      chip: { tone: isPast && row.status === 'CONFIRMED' ? 'neutral' : status.tone, text: isPast && row.status === 'CONFIRMED' ? (fa ? 'گذشت' : 'Past') : fa ? status.fa : status.en },
      node: isPast && row.status === 'CONFIRMED' ? 'done' : status.node,
      action: row.status === 'PENDING' && !isPast ? { label: fa ? 'تأیید' : 'Confirm', href: '/appointments' } : undefined,
      past: isPast,
      next: row === next,
    }
  }
  // A day with nothing left still has a plan: the next bookings, on the same timeline.
  const showSoon = !ahead.length && soon.length > 0
  const rows: Row[] = [
    ...past.map((row) => toRow(row, true)),
    ...(today.length ? [{ type: 'now' as const, key: 'now', label: fa ? `الان ${clock(now, lang)}` : `Now ${clock(now, lang)}` }] : []),
    ...ahead.map((row) => toRow(row, false)),
    ...(showSoon ? [{ type: 'section' as const, key: 'soon', label: fa ? 'نوبت‌های پیش رو' : 'Coming up' }, ...soon.map((row) => toRow(row, false, true))] : []),
  ]
  const footerBits = [
    later.length ? (fa ? `${nf.format(later.length)} نوبت دیگر بعد از ${clock(later[0].at, lang)}` : `${later.length} more after ${clock(later[0].at, lang)}`) : null,
    missed ? (fa ? `${nf.format(missed)} نفر نیامد` : `${missed} no-show`) : null,
  ].filter(Boolean)
  return {
    title,
    subtitle,
    link,
    cta,
    band: {
      lead: next
        ? { label: fa ? 'نوبت بعدی' : 'Next booking', value: inTime(next.at, now, lang), detail: `${next.who} · ${next.service}${nextToday ? ` · ${clock(next.at, lang)}` : ''}` }
        : { label: fa ? 'نوبت بعدی' : 'Next booking', value: fa ? 'نوبتی در پیش نیست' : 'Nothing coming up' },
      stats: [
        { value: nf.format(today.length), label: fa ? 'نوبت امروز' : 'Today' },
        { value: nf.format(showSoon ? bookings.pending : pendingToday), label: fa ? 'منتظر تأیید' : 'To confirm' },
        showSoon
          ? { value: nf.format(bookings.upcoming), label: fa ? 'نوبت پیش رو' : 'Upcoming' }
          : { value: nf.format(byAgent), label: fa ? 'ایجنت گرفت' : 'By the agent' },
      ],
    },
    notice: !today.length && soon.length ? { text: fa ? 'امروز نوبتی ندارید.' : 'No bookings today.', done: true } : undefined,
    rows: today.length || showSoon ? rows : [],
    empty: {
      title: fa ? 'نوبتی در پیش نیست' : 'Nothing booked',
      hint: fa ? 'هر نوبتی که ایجنت یا خودتان ثبت کنید همین‌جا روی برنامهٔ روز می‌آید.' : 'Every booking you or the agent takes shows up here on the day’s plan.',
      action: { href: '/appointments', label: fa ? 'ثبت نوبت' : 'Add a booking' },
    },
    footer: footerBits.join(' · '),
    footerLink: { href: '/appointments', label: fa ? 'همهٔ نوبت‌ها' : 'All bookings' },
  }
}

// The section says they were sent; each row shows what it was instead (lib/dashboard/overview HeroSentLead).
const SENT_ICON: Record<'credit' | 'plan' | 'site' | 'link' | 'chat', LucideIcon> = {
  credit: Sparkles,
  plan: Crown,
  site: Globe,
  link: Link2,
  chat: ShoppingBag,
}

function productsView(props: HeroProps): View {
  const { lang } = props
  const fa = lang === 'fa'
  const nf = numberFormat(lang)
  const now = new Date(props.now)
  const products = props.products
  const store = props.store
  const link = { href: '/products/orders', label: fa ? 'همهٔ سفارش‌ها' : 'All orders' }
  const awaiting = products?.awaiting ?? []
  const claimed = products?.claimed ?? []
  const waiting = awaiting.length + claimed.length > 0
  // An order line reads like a receipt: what was bought on top, the
  // order code (or the customer, when we only know them) beneath it.
  const order = (who: string | null, code: string, items: string) => ({
    title: items || who || `#${code}`,
    sub: [who, `#${code}`].filter(Boolean).join(' · ') || (fa ? 'کد ثبت نشده' : 'No code'),
  })
  const rows: Row[] = waiting
    ? [
        ...awaiting.map((item): Row => {
          const hours = Math.floor((now.getTime() - new Date(item.at).getTime()) / 3_600_000)
          const late = hours >= 12
          return {
            type: 'item',
            key: item.id,
            lead: { kind: 'icon', icon: Package, tone: late ? 'warn' : 'neutral' },
            ...order(item.who, item.code, item.items),
            value: {
              main: toman(item.amount, lang),
              under: late ? (fa ? `${nf.format(hours)} ساعت منتظر` : `${hours} h waiting`) : ago(item.at, now, lang),
              warn: late,
            },
            action: { label: fa ? 'ارسال' : 'Send', href: item.conversationId ? `/conversations/${item.conversationId}` : '/products/orders' },
          }
        }),
        ...(claimed.length ? [{ type: 'section' as const, key: 'claimed', label: fa ? 'واریز منتظر تأیید' : 'Transfers to confirm' }] : []),
        ...claimed.map((item): Row => ({
          type: 'item',
          key: item.id,
          lead: { kind: 'icon', icon: CreditCard, tone: 'warn' },
          ...order(item.who, item.code, item.items),
          sub: [order(item.who, item.code, item.items).sub, fa ? `به کارت ${item.card}` : `To card ${item.card}`].join(' · '),
          value: { main: toman(item.amount, lang), under: fa ? 'پیامک بانک نرسیده' : 'No bank SMS yet', warn: true },
          action: { label: fa ? 'بررسی' : 'Review', href: '/payments' },
        })),
      ]
    : [
        // Nothing waits: what was sent last (or the site's latest orders), then what is about to run out.
        ...(products?.recent.length ? [{ type: 'section' as const, key: 'recent', label: fa ? 'آخرین سفارش‌های ارسال‌شده' : 'Recently sent' }] : []),
        ...(products?.recent ?? []).map((item): Row => ({
          type: 'item',
          key: item.id,
          lead: item.lead.kind === 'photo' || item.lead.kind === 'person' ? item.lead : { kind: 'icon', icon: SENT_ICON[item.lead.kind], tone: 'neutral' },
          title: item.title,
          tag: item.tag ?? undefined,
          sub: item.who,
          code: item.code || undefined,
          value: { main: toman(item.amount, lang), under: dayClock(item.at, now, lang) },
        })),
        ...(!products?.recent.length && store?.latest.length ? [{ type: 'section' as const, key: 'latest', label: fa ? 'آخرین سفارش‌ها' : 'Latest orders' }] : []),
        ...(!products?.recent.length ? store?.latest ?? [] : []).map((item, index): Row => ({
          type: 'item',
          key: `latest-${index}`,
          lead: { kind: 'icon', icon: item.chat ? ShoppingBag : PackageCheck, tone: 'neutral' },
          title: item.label,
          sub: item.chat ? (fa ? 'ایجنت در گفتگو گرفت' : 'Taken by the agent in a chat') : (fa ? 'از سایت' : 'From the site'),
          value: { main: toman(item.toman, lang) },
        })),
        ...(products?.low.length ? [{ type: 'section' as const, key: 'low', label: fa ? 'رو به اتمام' : 'Running low' }] : []),
        ...(products?.low ?? []).map((item): Row => ({
          type: 'item',
          key: item.id,
          lead: { kind: 'icon', icon: PackageMinus, tone: 'warn' },
          title: item.name,
          sub: fa ? `${nf.format(item.stock)} عدد مانده` : `${item.stock} left`,
          action: { label: fa ? 'موجودی' : 'Restock', href: `/products/${item.id}/edit` },
        })),
      ]
  // A shop with no order yet: what the agent has to sell with, from real settings, instead of an empty box.
  const gatewayLive = props.salesToday !== null
  if (!rows.length) {
    rows.push(
      { type: 'section', key: 'ready', label: fa ? 'آمادگی فروش' : 'Ready to sell' },
      {
        type: 'item',
        key: 'ready-products',
        lead: { kind: 'icon', icon: Package, tone: store?.products ? 'ok' : 'warn' },
        title: fa ? 'محصولات' : 'Products',
        sub: store?.products
          ? (fa ? `${nf.format(store.products)} محصول در دسترس ایجنت` : `${store.products} products the agent can sell`)
          : (fa ? 'هنوز محصولی ثبت نشده؛ ایجنت چیزی برای فروش ندارد' : 'No product yet; the agent has nothing to sell'),
        action: store?.products ? { label: fa ? 'دیدن' : 'View', href: '/products' } : { label: fa ? 'افزودن محصول' : 'Add a product', href: '/products/new', ink: true },
      },
      {
        type: 'item',
        key: 'ready-pay',
        lead: { kind: 'icon', icon: CreditCard, tone: gatewayLive ? 'ok' : 'neutral' },
        title: fa ? 'پرداخت در گفتگو' : 'Payment in chat',
        sub: gatewayLive
          ? (fa ? 'درگاه کارت‌به‌کارت روشن است؛ پیامک بانک واریز را تأیید می‌کند' : 'Card transfer is on; the bank SMS confirms each payment')
          : (fa ? 'درگاه کارت‌به‌کارت روشن نیست؛ مشتری در گفتگو پرداخت نمی‌کند' : 'Card transfer is off; customers cannot pay in chat'),
        action: gatewayLive ? undefined : { label: fa ? 'راه‌اندازی' : 'Set up', href: '/payments' },
      },
      ...(store?.source === 'manual' && store.products ? [{
        type: 'item' as const,
        key: 'ready-stock',
        lead: { kind: 'icon' as const, icon: PackageCheck, tone: 'ok' as const },
        title: fa ? 'موجودی' : 'Stock',
        sub: fa ? 'هیچ کالایی رو به اتمام نیست' : 'Nothing is running low',
      }] : []),
    )
  }
  const hadOrders = Boolean(products?.recent.length || store?.latest.length || store?.orders7.count)
  const salesValue = props.salesToday !== null ? props.salesToday : store?.orders7.toman ?? 0
  const awaitingCount = products?.awaitingCount ?? 0
  const footerBits = [
    store?.chat7 ? (fa ? `${nf.format(store.chat7)} سفارش در ۷ روز از گفتگوها آمد` : `${store.chat7} orders came from chats in 7 days`) : null,
    store?.source === 'woo' ? (fa ? `${nf.format(store.products)} محصول همگام است` : `${store.products} products synced`) : null,
  ].filter(Boolean)
  return {
    title: fa ? 'سفارش‌های آمادهٔ ارسال' : 'Orders ready to send',
    subtitle: awaitingCount > 1 ? (fa ? 'قدیمی‌ترین اول' : 'Oldest first') : undefined,
    // No order has ever come in: «همهٔ سفارش‌ها» would open an empty list.
    link: hadOrders ? link : undefined,
    cta: awaitingCount ? { href: '/products/orders', label: fa ? 'ثبت ارسال' : 'Mark sent' } : undefined,
    band: {
      lead: awaitingCount
        ? { label: fa ? 'منتظر ارسال' : 'Waiting to be sent', value: fa ? `${nf.format(awaitingCount)} سفارش` : `${awaitingCount} orders`, detail: `${toman(products?.awaitingAmount ?? 0, lang)} · ${fa ? 'پولش رسیده' : 'paid for'}` }
        : { label: fa ? 'منتظر ارسال' : 'Waiting to be sent', value: fa ? 'هیچ سفارشی' : 'None' },
      stats: [
        { value: tomanShort(salesValue, lang), label: props.salesToday !== null ? (fa ? 'فروش امروز' : 'Sales today') : (fa ? 'فروش ۷ روز' : 'Sales, 7 days') },
        { value: nf.format(products?.claimedCount ?? 0), label: fa ? 'واریز منتظر تأیید' : 'Transfers to confirm' },
        { value: nf.format(store?.low ?? 0), label: fa ? 'کالا رو به اتمام' : 'Running low' },
      ],
    },
    notice: waiting ? undefined : hadOrders
      ? { text: fa ? 'سفارشی منتظر ارسال نیست؛ همه ارسال شده.' : 'Nothing waits to be sent.', done: true }
      : { text: fa ? 'هنوز سفارشی نیامده؛ هر سفارشی که پولش برسد همین‌جا می‌آید تا ارسالش کنید.' : 'No order yet; every paid order lands here until you send it.' },
    rows,
    empty: {
      title: fa ? 'هنوز سفارشی نیامده' : 'No orders yet',
      hint: fa ? 'هر سفارشی که پولش برسد همین‌جا می‌آید تا ارسالش کنید.' : 'Every paid order lands here until you send it.',
      action: store?.products ? undefined : { href: '/products/new', label: fa ? 'افزودن محصول' : 'Add a product' },
    },
    footer: footerBits.join(' · '),
    footerLink: { href: '/products', label: fa ? 'محصولات' : 'Products' },
  }
}

const FORMAT_FA: Record<string, string> = { IN_PERSON: 'حضوری', ONLINE: 'آنلاین', HYBRID: 'ترکیبی' }
const FORMAT_EN: Record<string, string> = { IN_PERSON: 'In person', ONLINE: 'Online', HYBRID: 'Hybrid' }

function coursesView(props: HeroProps): View {
  const { lang } = props
  const fa = lang === 'fa'
  const nf = numberFormat(lang)
  const now = new Date(props.now)
  const title = fa ? 'دوره‌ها و ظرفیت' : 'Courses and seats'
  const link = { href: '/courses', label: fa ? 'همهٔ دوره‌ها' : 'All courses' }
  const courses = props.courses
  if (!courses || courses.state === 'setup') {
    const steps = courses?.state === 'setup' ? courses.steps : { published: false, sessions: false }
    return {
      title,
      link,
      rows: [],
      empty: {
        title: fa ? 'هنوز دوره‌ای برای ثبت‌نام باز نیست' : 'No course is open for sign-up yet',
        hint: !steps.published
          ? (fa ? 'یک دوره منتشر کنید تا ایجنت بتواند ثبت‌نام بگیرد.' : 'Publish a course so the agent can take sign-ups.')
          : (fa ? 'برای دوره‌ها جلسه تعیین کنید تا زمانشان معلوم باشد.' : 'Schedule sessions so each course has a date.'),
        action: { href: '/courses', label: fa ? 'دوره‌ها' : 'Courses' },
      },
    }
  }
  const pending = props.enrollments
  const rows: Row[] = [
    ...courses.list.map((course, index): Row => {
      const full = course.capacity > 0 && course.confirmed >= course.capacity
      const at = course.next ? new Date(course.next) : null
      const firm = course.capacity ? Math.round((course.confirmed / course.capacity) * 100) : 0
      const held = course.capacity ? Math.round((course.pending / course.capacity) * 100) : 0
      return {
        type: 'item',
        key: `course-${index}`,
        lead: at ? dateTile(at, lang) : { kind: 'none', text: fa ? 'بی‌تاریخ' : 'No date' },
        title: course.title,
        sub: [
          at ? (fa ? `جلسهٔ بعد ${dayClock(at, now, lang)}` : `Next ${dayClock(at, now, lang)}`) : null,
          (fa ? FORMAT_FA : FORMAT_EN)[course.format],
          course.started ? (fa ? 'در جریان' : 'running') : null,
        ].filter(Boolean).join(' · '),
        seats: course.capacity
          ? { firm, pending: Math.min(100 - firm, held), text: fa ? `${nf.format(course.confirmed)} از ${nf.format(course.capacity)}` : `${course.confirmed} of ${course.capacity}` }
          : undefined,
        chip: full
          ? { tone: course.waitlisted ? 'warn' : 'neutral', text: course.waitlisted ? (fa ? `پر · ${nf.format(course.waitlisted)} در انتظار` : `Full · ${course.waitlisted} waiting`) : (fa ? 'پر شد' : 'Full') }
          : course.pending ? { tone: 'warn', text: fa ? `${nf.format(course.pending)} منتظر تأیید` : `${course.pending} to confirm` } : undefined,
      }
    }),
    ...(pending?.rows.length ? [{ type: 'section' as const, key: 'pending', label: fa ? 'ثبت‌نام‌های منتظر تأیید' : 'Sign-ups to confirm' }] : []),
    ...(pending?.rows ?? []).map((row, index): Row => ({
      type: 'item',
      key: `pending-${index}`,
      lead: { kind: 'initial', text: initial(row.name) },
      title: row.name,
      sub: [row.course, row.agent ? (fa ? 'ایجنت ثبت کرد' : 'taken by the agent') : null].filter(Boolean).join(' · '),
      value: { main: ago(row.at, now, lang), soft: true },
      action: { label: fa ? 'تأیید' : 'Confirm', href: '/courses' },
    })),
  ]
  const next = courses.list.filter((course) => course.next).sort((a, b) => a.next!.localeCompare(b.next!))[0]
  // Seats only of courses that have a capacity; an open-ended course would push «taken» past it.
  const capped = courses.list.filter((course) => course.capacity > 0)
  const capacity = capped.reduce((sum, course) => sum + course.capacity, 0)
  const taken = (capacity ? capped : courses.list).reduce((sum, course) => sum + course.confirmed + course.pending, 0)
  const waitlisted = courses.list.reduce((sum, course) => sum + course.waitlisted, 0)
  const morePending = (pending?.count ?? 0) - (pending?.rows.length ?? 0)
  return {
    title,
    subtitle: fa ? `${nf.format(courses.list.length)} دورهٔ پیش رو` : `${courses.list.length} upcoming courses`,
    link,
    cta: pending?.count ? { href: '/courses', label: fa ? 'تأیید ثبت‌نام‌ها' : 'Confirm sign-ups' } : undefined,
    band: {
      lead: next
        ? { label: fa ? 'جلسهٔ بعدی' : 'Next session', value: dayClock(next.next!, now, lang), detail: next.title }
        : { label: fa ? 'جلسهٔ بعدی' : 'Next session', value: fa ? 'جلسه‌ای در پیش نیست' : 'None scheduled' },
      stats: [
        { value: capacity ? (fa ? `${nf.format(taken)} از ${nf.format(capacity)}` : `${taken} of ${capacity}`) : nf.format(taken), label: fa ? 'صندلی پر' : 'Seats taken' },
        { value: nf.format(pending?.count ?? 0), label: fa ? 'منتظر تأیید' : 'To confirm' },
        { value: nf.format(waitlisted), label: fa ? 'در لیست انتظار' : 'Waitlisted' },
      ],
    },
    rows,
    footer: morePending > 0 ? (fa ? `${nf.format(morePending)} ثبت‌نام دیگر هم منتظر تأیید است` : `${morePending} more sign-ups to confirm`) : undefined,
    footerLink: { href: '/courses', label: fa ? 'ثبت‌نام‌ها' : 'Sign-ups' },
  }
}

function chatsView(props: HeroProps): View {
  const { lang } = props
  const fa = lang === 'fa'
  const nf = numberFormat(lang)
  const now = new Date(props.now)
  const STATUS: Record<string, { tone: Tone; fa: string; en: string }> = {
    HANDED_OFF: { tone: 'warn', fa: 'منتظر شما', en: 'Needs you' },
    // Handed off and already answered: yours, but the customer's turn (S-HOFF-02).
    ANSWERED: { tone: 'neutral', fa: 'دست شما', en: 'With you' },
    OPEN: { tone: 'signal', fa: 'دست ایجنت', en: 'With the agent' },
    RESOLVED: { tone: 'neutral', fa: 'بسته شد', en: 'Closed' },
  }
  const rows: Row[] = props.chats.map((chat) => {
    const status = STATUS[chat.status === 'HANDED_OFF' && !chat.awaiting ? 'ANSWERED' : chat.status] ?? STATUS.OPEN
    const at = new Date(chat.at)
    return {
      type: 'item',
      key: chat.id,
      lead: { kind: 'person', channel: chat.channel, src: chat.avatar },
      title: chat.who,
      sub: [channelLabel(chat.channel, lang), chat.topic].filter(Boolean).join(' · '),
      value: { main: at >= tehranDayStart(now) ? clock(at, lang) : at >= tehranDayStart(now, -1) ? (fa ? 'دیروز' : 'Yesterday') : dayMonth(at, lang), soft: true },
      chip: { tone: status.tone, text: fa ? status.fa : status.en },
      action: chat.awaiting ? { label: fa ? 'پاسخ' : 'Reply', href: `/conversations/${chat.id}`, ink: true } : undefined,
      quiet: chat.status === 'RESOLVED',
    }
  })
  return {
    title: fa ? 'گفتگوهای اخیر' : 'Latest chats',
    subtitle: fa ? 'تازه‌ترین اول' : 'Newest first',
    link: { href: '/conversations', label: fa ? 'همهٔ گفتگوها' : 'All chats' },
    cta: props.handedOff ? { href: '/conversations?status=HANDED_OFF', label: fa ? 'پاسخ بدهید' : 'Reply' } : undefined,
    band: {
      lead: props.handedOff
        ? { label: fa ? 'منتظر پاسخ شما' : 'Waiting for you', value: fa ? `${nf.format(props.handedOff)} گفتگو` : `${props.handedOff} chats`, detail: fa ? 'ایجنت سپرده؛ خلاصهٔ هر گفتگو آماده است' : 'Handed over with a summary' }
        : { label: fa ? 'منتظر پاسخ شما' : 'Waiting for you', value: fa ? 'هیچ گفتگویی' : 'None', detail: fa ? 'ایجنت به همه جواب داده' : 'The agent answered everyone' },
      stats: [
        { value: nf.format(props.conversationsToday), label: fa ? 'گفتگوی امروز' : 'Chats today' },
        { value: nf.format(props.openConversations), label: fa ? 'دست ایجنت' : 'With the agent' },
        { value: nf.format(props.contacts7d), label: fa ? 'مشتری تازه در ۷ روز' : 'New customers, 7d' },
      ],
    },
    rows,
    empty: {
      title: fa ? 'هنوز گفتگویی نیامده' : 'No chats yet',
      hint: fa ? 'با اولین پیام مشتری، گفتگو همین‌جا می‌آید.' : 'The first customer message shows up here.',
      action: { href: '/agents', label: fa ? 'اتصال کانال' : 'Connect a channel' },
    },
    footerLink: { href: '/contacts', label: fa ? 'مخاطبان' : 'Contacts' },
  }
}
