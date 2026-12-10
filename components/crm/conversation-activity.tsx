'use client'

import { useEffect, useState } from 'react'
import {
  BadgeCheck,
  BookOpenCheck,
  Boxes,
  CalendarCheck2,
  CalendarClock,
  CalendarX2,
  CheckCheck,
  ExternalLink,
  Flag,
  GraduationCap,
  ListOrdered,
  PackageCheck,
  Scale,
  StickyNote,
  TriangleAlert,
  UserRoundCheck,
  X,
} from '@/components/ui/icons'
import { Send } from 'lucide-react'
import { cn } from '@/lib/utils'
import { deliveryReasonDetail, deliveryReasonLabel } from '@/lib/channels/delivery-errors'

type Locale = 'fa' | 'en'
type Metadata = Record<string, unknown> | null

type Receipt = {
  kind:
    | 'knowledge_used'
    | 'catalog_checked'
    | 'products_presented'
    | 'products_compared'
    | 'stock_checked'
    | 'link_shared'
    | 'slots_checked'
    | 'appointment_booked'
    | 'appointment_cancelled'
    | 'course_enrolled'
    | 'course_waitlisted'
    | 'enrollment_cancelled'
    | 'model_error'
  count?: number
  /** Mirrors ConversationBookingReceipt (lib/conversations/activity.ts, which imports Prisma). */
  booking?: {
    service: string
    date: string
    time: string
    status?: 'CONFIRMED' | 'PENDING' | 'AWAITING_PAYMENT'
    rescheduled?: boolean
  }
}

type TimelineActivity = {
  kind: 'customer_identified' | 'handoff_ready' | 'operator_reply' | 'campaign_sent' | 'operator_note'
  note?: string
  author?: string
  fields?: Array<'name' | 'phone'>
  summaryReady?: boolean
  source?: 'dashboard' | 'telegram_bot' | 'agent'
}

function asReceipt(value: unknown): Receipt | null {
  if (!value || typeof value !== 'object') return null
  const row = value as Record<string, unknown>
  const kinds: Receipt['kind'][] = [
    'knowledge_used',
    'catalog_checked',
    'products_presented',
    'products_compared',
    'stock_checked',
    'link_shared',
    'slots_checked',
    'appointment_booked',
    'appointment_cancelled',
    'course_enrolled',
    'course_waitlisted',
    'enrollment_cancelled',
    'model_error',
  ]
  if (!kinds.includes(row.kind as Receipt['kind'])) return null
  return {
    kind: row.kind as Receipt['kind'],
    count: typeof row.count === 'number' ? row.count : undefined,
    booking: asBooking(row.booking),
  }
}

function asBooking(value: unknown): Receipt['booking'] {
  if (!value || typeof value !== 'object') return undefined
  const row = value as Record<string, unknown>
  if (typeof row.service !== 'string' || typeof row.date !== 'string' || typeof row.time !== 'string') return undefined
  const status = (['CONFIRMED', 'PENDING', 'AWAITING_PAYMENT'] as const).find((item) => item === row.status)
  return { service: row.service, date: row.date, time: row.time, status, rescheduled: row.rescheduled === true }
}

/**
 * W7 (owner's pick): a booking the server recorded, as a small card under the
 * reply that made it: the service, day and time, and where it stands. A
 * confirmed booking that just arrived gets a short burst of gold sparks around
 * its mark (once, after mount, only within a minute of the message); a held
 * or pending one says what it waits for instead. Older receipts carry no
 * details and show nothing, as before.
 */
function BookingReceiptCard({ booking, locale, createdAt }: { booking: NonNullable<Receipt['booking']>; locale: Locale; createdAt?: string }) {
  const fa = locale === 'fa'
  const confirmed = booking.rescheduled || booking.status === 'CONFIRMED'
  const [spark, setSpark] = useState(false)
  useEffect(() => {
    if (!createdAt || booking.rescheduled || booking.status !== 'CONFIRMED') return
    if (Date.now() - new Date(createdAt).getTime() < 60_000) setSpark(true)
  }, [createdAt, booking.rescheduled, booking.status])
  const title = booking.rescheduled
    ? (fa ? 'نوبت جابه‌جا شد' : 'Appointment moved')
    : booking.status === 'AWAITING_PAYMENT'
      ? (fa ? 'نوبت نگه داشته شد' : 'Appointment held')
      : booking.status === 'PENDING'
        ? (fa ? 'درخواست نوبت ثبت شد' : 'Appointment requested')
        : (fa ? 'نوبت ثبت شد' : 'Appointment booked')
  const waiting = booking.status === 'AWAITING_PAYMENT'
    ? (fa ? 'منتظر پیش‌پرداخت' : 'Waiting for the deposit')
    : booking.status === 'PENDING' && !booking.rescheduled
      ? (fa ? 'منتظر تأیید شما' : 'Waiting for your approval')
      : null
  return (
    <span role="listitem" className="appt-receipt flex w-full max-w-xs items-center gap-3 rounded-card border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2.5 text-start shadow-[var(--elev-1)]">
      <span
        aria-hidden
        className={cn(
          'appt-receipt-mark relative grid size-9 shrink-0 place-items-center rounded-full',
          confirmed ? 'bg-[var(--ok-soft)] text-[var(--ok-ink)]' : 'bg-[var(--warn-soft)] text-[var(--warn-ink)]',
        )}
        data-spark={spark || undefined}
      >
        <CalendarCheck2 className="h-[18px] w-[18px]" />
        {spark && (
          <span className="appt-sparks">
            {[0, 60, 120, 180, 240, 300].map((angle) => <i key={angle} style={{ '--a': `${angle}deg` } as React.CSSProperties} />)}
          </span>
        )}
      </span>
      <span className="min-w-0 flex-1">
        <b className="block text-[13px] leading-5 text-[var(--text-primary)]">{title}</b>
        <span className="block truncate text-[12px] leading-5 text-[var(--text-secondary)]">
          {booking.service} · {booking.date} {fa ? 'ساعت' : 'at'} <span className="tabular-nums">{booking.time}</span>
        </span>
        {waiting && <span className="block text-[12px] leading-5 text-[var(--warn-ink)]">{waiting}</span>}
      </span>
    </span>
  )
}

function receiptCopy(receipt: Receipt, locale: Locale): string {
  const count = Math.max(0, receipt.count ?? 0)
  if (locale === 'en') {
    switch (receipt.kind) {
      case 'knowledge_used':
        return `Answer checked against ${count} knowledge ${count === 1 ? 'source' : 'sources'}`
      case 'catalog_checked':
        return `${count} catalog ${count === 1 ? 'item' : 'items'} checked`
      case 'products_presented':
        return `${count} ${count === 1 ? 'product' : 'products'} presented from the catalog`
      case 'products_compared':
        return `${count} catalog products compared and presented`
      case 'stock_checked':
        return 'Catalog stock checked'
      case 'link_shared':
        return 'Relevant link shared'
      case 'slots_checked':
        return 'Live appointment availability checked'
      case 'appointment_booked':
        return 'Appointment confirmed and recorded'
      case 'appointment_cancelled':
        return 'Appointment cancellation recorded'
      case 'course_enrolled':
        return 'Course enrollment recorded'
      case 'course_waitlisted':
        return 'Added to the course waitlist'
      case 'enrollment_cancelled':
        return 'Course enrollment cancelled'
      case 'model_error':
        return 'AI service error — reply not generated from knowledge'
    }
  }

  switch (receipt.kind) {
    case 'knowledge_used':
      return `ایجنت برای جواب، ${count.toLocaleString('fa-IR')} بخش از دانش را نگاه کرد`
    case 'catalog_checked':
      return `${count.toLocaleString('fa-IR')} مورد از کاتالوگ بررسی شد`
    case 'products_presented':
      return `${count.toLocaleString('fa-IR')} محصول از کاتالوگ نمایش داده شد`
    case 'products_compared':
      return `${count.toLocaleString('fa-IR')} محصول از کاتالوگ مقایسه و نمایش داده شد`
    case 'stock_checked':
      return 'موجودی کاتالوگ بررسی شد'
    case 'link_shared':
      return 'لینک مرتبط ارسال شد'
    case 'slots_checked':
      return 'زمان‌های آزاد همان لحظه بررسی شد'
    case 'appointment_booked':
      return 'نوبت تأیید و در تقویم ثبت شد'
    case 'appointment_cancelled':
      return 'لغو نوبت در تقویم ثبت شد'
    case 'course_enrolled':
      return 'ثبت‌نام در دوره ثبت شد'
    case 'course_waitlisted':
      return 'به فهرست انتظار دوره اضافه شد'
    case 'enrollment_cancelled':
      return 'انصراف از دوره ثبت شد'
    case 'model_error':
      return 'سرویس هوش مصنوعی خطا داد و جوابی ساخته نشد'
  }
}

const receiptIcons: Record<Receipt['kind'], typeof BadgeCheck> = {
  knowledge_used: BookOpenCheck,
  catalog_checked: Boxes,
  products_presented: PackageCheck,
  products_compared: Scale,
  stock_checked: BadgeCheck,
  link_shared: ExternalLink,
  slots_checked: CalendarClock,
  appointment_booked: CalendarCheck2,
  appointment_cancelled: CalendarX2,
  course_enrolled: GraduationCap,
  course_waitlisted: ListOrdered,
  enrollment_cancelled: CalendarX2,
  model_error: TriangleAlert,
}

// Messages created before the explicit `stored` state used
// unavailable/not_push_channel for web and chat-link history delivery. Keep
// those historical rows truthful instead of rendering them as failures.
function isStoredInConversation(status: unknown, reason: unknown): boolean {
  return status === 'stored' || (status === 'unavailable' && reason === 'not_push_channel')
}

/** True when an outgoing message did not reach the customer (a chip says why). */
function hasDeliveryProblem(metadata: Metadata): boolean {
  const raw = metadata?.delivery
  if (!raw || typeof raw !== 'object') return false
  const { status, reason } = raw as Record<string, unknown>
  if (isStoredInConversation(status, reason)) return false
  return status === 'failed' || status === 'unavailable'
}

/**
 * Telegram-style ticks beside an outgoing message's time: one tick once it is
 * sent (or stored, for web chats), two once the customer has seen it. Nothing
 * when delivery failed — the amber chip under the bubble already says so.
 * `seenUntil` is the conversation's «seen up to» time (see
 * lib/conversations/seen.ts), already folded with the latest customer message.
 */
export function DeliveryTicks({
  metadata,
  createdAt,
  seenUntil,
  locale,
  onDark = false,
  className,
}: {
  metadata: Metadata
  createdAt: string
  seenUntil: number | null
  locale: Locale
  /** Inside the dark operator bubble. */
  onDark?: boolean
  className?: string
}) {
  if (hasDeliveryProblem(metadata)) return null
  const seen = seenUntil !== null && new Date(createdAt).getTime() <= seenUntil
  const label = seen
    ? (locale === 'fa' ? 'دیده شد' : 'Seen')
    : (locale === 'fa' ? 'ارسال شد' : 'Sent')
  // Artifact «پنل طلایی» · note 12: our messages always carry two ticks; blue once seen.
  return (
    <span
      role="img"
      aria-label={label}
      title={label}
      className={cn(
        'inline-flex shrink-0',
        seen ? (onDark ? 'text-[var(--g-lite)]' : 'text-[var(--signal)]') : onDark ? 'opacity-45' : 'text-[var(--text-muted)]',
        className,
      )}
    >
      <CheckCheck className="h-3.5 w-3.5" strokeWidth={2.25} aria-hidden="true" />
    </span>
  )
}

export function MessageActivityReceipts({
  metadata,
  locale,
  createdAt,
}: {
  metadata: Metadata
  locale: Locale
  /** The message's time: a booking card only sparks when it just arrived. */
  createdAt?: string
}) {
  const raw = metadata?.vigentoReceipts
  const parsed = Array.isArray(raw) ? raw.map(asReceipt).filter((item): item is Receipt => item != null) : []
  // Only a failure earns a chip under the reply; the agent's routine work
  // (a link sent, knowledge read, stock checked) stays out of the thread.
  // The one exception is a booking the server recorded (W7): it gets a card.
  const receipts = parsed.filter((item) => item.kind === 'model_error')
  const booking = parsed.find((item) => item.kind === 'appointment_booked' && item.booking)?.booking
  const deliveryRaw = metadata?.delivery
  const delivery = deliveryRaw && typeof deliveryRaw === 'object'
    ? deliveryRaw as Record<string, unknown>
    : null
  const deliveryStatus = delivery?.status
  const deliveryReason = delivery?.reason
  // A delivered or stored message shows its ticks inside the bubble
  // (DeliveryTicks); only a delivery problem earns a chip here.
  const storedInConversation = isStoredInConversation(deliveryStatus, deliveryReason)
  if (receipts.length === 0 && !booking && !hasDeliveryProblem(metadata)) return null

  return (
    <div
      className="mt-2 flex max-w-xl flex-wrap justify-end gap-1.5"
      role="list"
      aria-label={locale === 'fa' ? 'کارهایی که ایجنت انجام داد' : 'Actions completed by the agent'}
    >
      {booking && <BookingReceiptCard booking={booking} locale={locale} createdAt={createdAt} />}
      {receipts.map((receipt, index) => {
        const Icon = receiptIcons[receipt.kind]
        return (
          <span
            key={`${receipt.kind}-${index}`}
            role="listitem"
            className="inline-flex min-h-7 items-center gap-1.5 rounded-full border border-amber-500/20 bg-amber-500/[0.08] px-2.5 py-1 text-[12px] leading-4 text-amber-700"
          >
            <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            {receiptCopy(receipt, locale)}
          </span>
        )
      })}
      {deliveryStatus === 'failed' && (
        <span role="listitem" title={deliveryReasonDetail(deliveryReason, locale === 'fa') ?? undefined} className="inline-flex min-h-7 items-center gap-1.5 rounded-full border border-amber-500/20 bg-amber-500/[0.08] px-2.5 py-1 text-[12px] leading-4 text-amber-700">
          <TriangleAlert className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          {deliveryReasonLabel(deliveryReason, locale === 'fa')
            ?? (locale === 'fa' ? 'پیام به مشتری نرسید' : 'Channel delivery failed')}
        </span>
      )}
      {deliveryStatus === 'unavailable' && !storedInConversation && (
        <span role="listitem" title={deliveryReasonDetail(deliveryReason, locale === 'fa') ?? undefined} className="inline-flex min-h-7 items-center gap-1.5 rounded-full border border-amber-500/20 bg-amber-500/[0.08] px-2.5 py-1 text-[12px] leading-4 text-amber-700">
          <TriangleAlert className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          {deliveryReasonLabel(deliveryReason, locale === 'fa')
            ?? (locale === 'fa' ? 'این اتصال آمادهٔ ارسال نیست' : 'Channel is not ready to send')}
        </span>
      )}
    </div>
  )
}

function getTimelineActivity(metadata: Metadata): TimelineActivity | null {
  const raw = metadata?.vigentoActivity
  if (!raw || typeof raw !== 'object') return null
  const row = raw as Record<string, unknown>
  if (!['customer_identified', 'handoff_ready', 'operator_reply', 'campaign_sent', 'operator_note'].includes(String(row.kind))) {
    return null
  }
  return row as TimelineActivity
}

function timelineCopy(activity: TimelineActivity, locale: Locale): {
  title: string
  detail: string
} {
  if (locale === 'en') {
    if (activity.kind === 'customer_identified') {
      const fields = activity.fields?.includes('phone') && activity.fields.includes('name')
        ? 'Name and phone'
        : activity.fields?.includes('phone')
          ? 'Phone number'
          : 'Customer name'
      return { title: `${fields} captured`, detail: 'Customer profile updated for the operator' }
    }
    if (activity.kind === 'handoff_ready') {
      return {
        title: 'Conversation handed to an operator',
        detail: activity.summaryReady ? 'A context summary is ready' : 'Conversation context attached',
      }
    }
    if (activity.kind === 'operator_reply') return {
      title: 'Operator reply sent',
      detail: activity.source === 'telegram_bot' ? 'Sent from the operator bot' : 'Sent from the dashboard',
    }
    return { title: 'Campaign message delivered', detail: 'Recorded in this conversation' }
  }

  if (activity.kind === 'customer_identified') {
    const fields = activity.fields?.includes('phone') && activity.fields.includes('name')
      ? 'نام و شماره مشتری'
      : activity.fields?.includes('phone')
        ? 'شماره مشتری'
        : 'نام مشتری'
    return { title: `${fields} دریافت شد`, detail: 'پروفایل مشتری برای ادامه گفتگو به‌روزرسانی شد' }
  }
  if (activity.kind === 'handoff_ready') {
    return {
      title: 'گفتگو به شما سپرده شد',
      detail: activity.summaryReady ? 'خلاصهٔ گفتگو آماده است' : 'خلاصهٔ گفتگو ضمیمه شد',
    }
  }
  if (activity.kind === 'operator_reply') return {
    title: 'پاسخ شما ارسال شد',
    detail: activity.source === 'telegram_bot' ? 'از ربات مدیریت تلگرام' : 'از پنل گفتگوها',
  }
  return { title: 'پیام کمپین تحویل شد', detail: 'در همین گفتگو ثبت شد' }
}

/**
 * The moment the agent handed the conversation to a person: one amber line in
 * the flow of messages, so the operator sees where their part starts.
 */
export function HandoffMarker({
  locale,
  dateLabel,
  reason,
}: {
  locale: Locale
  dateLabel: string
  reason?: string | null
}) {
  // Artifact «پنل طلایی» · note 15: a calm event in the middle of the
  // timeline — one icon, two lines, a quiet round close.
  const [hidden, setHidden] = useState(false)
  if (hidden) return null
  const fa = locale === 'fa'
  return (
    <div className="vg-handoff" role="note">
      <span className="vg-handoff-icon" aria-hidden="true"><Flag className="h-[15px] w-[15px]" /></span>
      <span className="vg-handoff-text">
        <b>{fa ? 'به شما سپرده شد' : 'Handed to you'}</b>
        <small>{reason ? reason : dateLabel}{reason ? ` · ${dateLabel}` : ''}</small>
      </span>
      <button type="button" className="vg-handoff-x" onClick={() => setHidden(true)} aria-label={fa ? 'بستن هشدار' : 'Dismiss'} title={fa ? 'بستن هشدار' : 'Dismiss'}>
        <X className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
    </div>
  )
}

export function ConversationTimelineActivity({
  metadata,
  locale,
  dateLabel,
}: {
  metadata: Metadata
  locale: Locale
  dateLabel: string
}) {
  const activity = getTimelineActivity(metadata)
  if (!activity) return null

  if (activity.kind === 'handoff_ready') return <HandoffMarker locale={locale} dateLabel={dateLabel} />
  // The reply's own bubble carries its ticks; older threads still hold these rows.
  if (activity.kind === 'operator_reply') return null

  if (activity.kind === 'operator_note') {
    if (!activity.note) return null
    return (
      <div className="mx-auto w-full max-w-[34rem] rounded-xl border border-[var(--border-default)] border-s-[3px] border-s-[color:var(--notif-strong)] bg-white px-3.5 py-2.5" role="note">
        <p className="flex items-center gap-1.5 text-[12px] font-medium text-[var(--notif-strong)]">
          <StickyNote className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          {locale === 'fa' ? 'یادداشت داخلی' : 'Internal note'}
          <span className="font-normal text-[var(--text-muted)]">
            · {locale === 'fa' ? 'مشتری نمی‌بیند' : 'not visible to the customer'}
          </span>
        </p>
        <p dir="auto" className="mt-1 whitespace-pre-wrap text-[13px] leading-6 text-[var(--text-primary)] [overflow-wrap:anywhere]">{activity.note}</p>
        <p className="mt-1 text-[12px] text-[var(--text-muted)]">
          {activity.author ? `${activity.author} · ` : ''}{dateLabel}
        </p>
      </div>
    )
  }

  const copy = timelineCopy(activity, locale)
  const Icon = activity.kind === 'customer_identified' ? UserRoundCheck : Send

  return (
    <div className="flex items-center gap-3 py-1" role="note">
      <span className="h-px flex-1 bg-[var(--border-subtle)]" aria-hidden="true" />
      <span className="inline-flex max-w-[86%] items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-white px-3 py-1 text-[12px] leading-5 text-[var(--text-secondary)]">
        <Icon className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" aria-hidden="true" />
        <span className="min-w-0 truncate" title={copy.detail}>{copy.title}</span>
        <span className="shrink-0 text-[var(--text-muted)]">· {dateLabel}</span>
      </span>
      <span className="h-px flex-1 bg-[var(--border-subtle)]" aria-hidden="true" />
    </div>
  )
}
