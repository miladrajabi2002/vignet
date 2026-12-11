'use client'

import { useRef, useState } from 'react'
import { useTranslations } from 'next-intl'
import type { ChannelType, ContentType, ConvStatus } from '@prisma/client'
import { ArrowLeft, Check, CheckSquare, Headphones, Loader2, MessageSquareText, Trash2 } from '@/components/ui/icons'
import { SwipeRow, type SwipeAction } from '@/components/ui/swipe-row'
import { useConversationPin } from '@/components/crm/conversation-pin'
import { ChannelBadge } from '@/components/crm/channel-badge'
import { ContactAvatar } from '@/components/crm/contact-avatar'
import { ConversationLink } from '@/components/crm/conversation-link'
import { ConversationDeleteAction } from '@/components/crm/conversation-actions'
import { useInboxReplyAction } from '@/components/crm/inbox-conversation-actions'
import { useConversationInlineUndo } from '@/components/crm/mobile-conversation-list'
import { useConversationSelection } from '@/components/crm/conversation-selection'
import { ConversationStatusBadge } from '@/components/crm/conversation-status-badge'
import { ConversationRowBody } from '@/components/crm/conversation-row-body'
import { SalesInsightText, SatisfactionText, type SalesInsightView } from '@/components/crm/sales-insight'
import { MobileBottomSheet } from '@/components/ui/mobile-bottom-sheet'

const CUSTOMER_MESSAGE_FALLBACK: Record<'fa' | 'en', Record<ContentType, string>> = {
  fa: { TEXT: 'متن پیام در دسترس نیست.', AUDIO: 'پیام صوتی', IMAGE: 'تصویر' },
  en: { TEXT: 'Message text is unavailable.', AUDIO: 'Voice message', IMAGE: 'Image' },
}

/** One conversation in the phone inbox: a tap opens it, holding it opens a sheet with details and actions. */
export function MobileConversationCard({
  conversationId,
  who,
  avatarSrc,
  letter = null,
  channelHandle,
  followers = null,
  sourceTag,
  relativeTimeLabel,
  channel,
  status,
  displayStatus = status,
  statusLabel,
  attention,
  satisfaction,
  handoff,
  lastCustomerMessage,
  preview,
  buyerProbability,
  locale,
  paidWaiting = false,
  pinned = false,
  ticks = null,
}: {
  conversationId: string
  who: string
  avatarSrc?: string | null
  letter?: { initial: string; tone: { bg: string; fg: string } } | null
  channelHandle?: string | null
  /** Instagram: the sender's follower count beside the name. */
  followers?: number | null
  /** "Instagram Direct", "Instagram Comment"…; null shows the plain app name. */
  sourceTag?: string | null
  relativeTimeLabel: string
  channel: ChannelType
  /** The real status: the swipe's «reply myself» / «auto reply» follows it. */
  status: ConvStatus
  /** What the row shows: a handed-off chat the owner already answered reads as open. */
  displayStatus?: ConvStatus
  statusLabel: string
  attention: boolean
  /** Automatic 0–100 satisfaction read; null when there is no evidence yet. */
  satisfaction?: number | null
  handoff?: { reason: string | null }
  lastCustomerMessage: { text: string; type: ContentType } | null
  /** The row's second line: the last message either way (CV-B2). */
  preview?: string
  buyerProbability?: Pick<SalesInsightView, 'leadType' | 'buyerProbability'> | null
  locale: 'fa' | 'en'
  /** A paid order here waits for the owner to deliver it. */
  paidWaiting?: boolean
  /** Pinned to the top of the inbox: the swipe offers to unpin. */
  pinned?: boolean
  /** The last message is ours: its ticks. */
  ticks?: 'sent' | 'seen' | null
}) {
  const [open, setOpen] = useState(false)
  const [deleteFailed, setDeleteFailed] = useState(false)
  const triggerRef = useRef<HTMLAnchorElement>(null)
  const isFa = locale === 'fa'
  const t = useTranslations('conversations')
  const offerUndo = useConversationInlineUndo()
  const selection = useConversationSelection()
  const { action: ownershipAction, feedback } = useInboxReplyAction(conversationId, status)
  // A swipe pins or deletes (artifact note: pin instead of archive).
  const pin = useConversationPin(conversationId, pinned, isFa)
  const ReplyIcon = feedback === 'saved' ? Check : feedback === 'busy' ? Loader2 : ownershipAction.icon
  const customerMessageText = lastCustomerMessage
    ? lastCustomerMessage.text || CUSTOMER_MESSAGE_FALLBACK[locale][lastCustomerMessage.type]
    : isFa ? 'هنوز پیامی از مشتری ثبت نشده است.' : 'No customer message has been recorded yet.'

  const deleteAction: SwipeAction = {
    key: 'delete',
    label: isFa ? 'حذف' : 'Delete',
    icon: Trash2,
    tone: 'danger',
    // A full swipe deletes outright: the inline undo strip is the safety net.
    onRemoved: () => offerUndo(conversationId, who),
    onAction: async () => {
      setDeleteFailed(false)
      const response = await fetch(`/api/conversations/${conversationId}`, { method: 'DELETE' }).catch(() => null)
      setDeleteFailed(!response?.ok)
      return Boolean(response?.ok)
    },
  }

  // CV-A2: a tap opens the conversation, like any messenger. Holding the
  // row for 400ms (a short buzz) or a right click opens the sheet with the
  // details and quick actions; a swipe still shows delete and ownership.
  const pressTimer = useRef<number | null>(null)
  const pressStart = useRef<{ x: number; y: number } | null>(null)
  const longPressed = useRef(false)
  const cancelPress = () => {
    if (pressTimer.current) window.clearTimeout(pressTimer.current)
    pressTimer.current = null
    pressStart.current = null
  }

  return (
    <>
      <SwipeRow actions={[deleteAction, pin.swipeAction]} hint>
      <article className="bg-[var(--bg-elevated)]">
        <ConversationLink
          ref={triggerRef}
          href={`/conversations/${conversationId}`}
          aria-label={`${who}، ${relativeTimeLabel}`}
          aria-describedby={`conv-hint-${conversationId}`}
          onPointerDown={(event) => {
            if (event.pointerType === 'mouse') return
            // In selection mode a tap toggles the row (SelectableRow); holding does nothing extra.
            if (selection && selection.size > 0) return
            // This row's hold opens the sheet; the sheet can start selection instead.
            event.stopPropagation()
            longPressed.current = false
            pressStart.current = { x: event.clientX, y: event.clientY }
            pressTimer.current = window.setTimeout(() => {
              longPressed.current = true
              pressTimer.current = null
              navigator.vibrate?.(12)
              setOpen(true)
            }, 400)
          }}
          onPointerMove={(event) => {
            const start = pressStart.current
            if (start && Math.hypot(event.clientX - start.x, event.clientY - start.y) > 8) cancelPress()
          }}
          onPointerUp={cancelPress}
          onPointerCancel={cancelPress}
          onContextMenu={(event) => {
            event.preventDefault()
            cancelPress()
            setOpen(true)
          }}
          onClick={(event) => {
            if (!longPressed.current) return
            event.preventDefault()
            longPressed.current = false
          }}
          className="spatial-press flex min-h-[4.25rem] w-full select-none items-center px-4 py-3 text-start [-webkit-touch-callout:none] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--focus-ring)]"
        >
          <ConversationRowBody
            conversationId={conversationId}
            who={who}
            avatarSrc={avatarSrc}
            letter={letter}
            channel={channel}
            followers={followers}
            time={relativeTimeLabel}
            preview={preview ?? customerMessageText}
            attention={attention}
            open={displayStatus === 'OPEN'}
            statusLabel={statusLabel}
            paid={paidWaiting}
            locale={locale}
            ticks={ticks}
          />
        </ConversationLink>
        <span id={`conv-hint-${conversationId}`} className="sr-only">
          {isFa ? 'برای جزئیات و کارهای سریع، نگه دارید.' : 'Hold for details and quick actions.'}
        </span>
      </article>
      </SwipeRow>
      {((feedback === 'error' && !open) || deleteFailed) && (
        <p role="alert" className="px-2 pt-1.5 text-xs text-red-700">
          {deleteFailed ? t('deleteFailed') : t('aiControlError')}
        </p>
      )}

      <MobileBottomSheet
        open={open}
        onClose={() => setOpen(false)}
        triggerRef={triggerRef}
        title={who}
        description={isFa ? 'جزئیات گفتگو' : 'Conversation details'}
        closeLabel={isFa ? 'بستن جزئیات گفتگو' : 'Close conversation details'}
        motionPreset="detail"
        footer={
          <div className="grid grid-cols-[auto_auto_1fr] gap-2">
            <button
              type="button"
              disabled={feedback === 'busy' || feedback === 'saved'}
              onClick={() => void ownershipAction.onAction()}
              className="col-span-full inline-flex min-h-11 items-center justify-center gap-1.5 rounded-btn border border-[var(--border-default)] bg-white px-3 text-sm font-semibold text-[var(--text-secondary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] disabled:opacity-65"
            >
              <ReplyIcon className={feedback === 'busy' ? 'size-4 animate-spin motion-reduce:animate-none' : 'size-4'} aria-hidden="true" />
              {ownershipAction.label}
            </button>
            {feedback === 'error' && <p role="alert" className="col-span-full text-xs text-red-700">{t('aiControlError')}</p>}
            {selection && (
              <button
                type="button"
                onClick={() => {
                  setOpen(false)
                  selection.toggle(conversationId, { value: true })
                }}
                className="col-span-full inline-flex min-h-11 items-center justify-center gap-1.5 rounded-btn border border-[var(--border-default)] bg-white px-3 text-sm font-semibold text-[var(--text-secondary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
              >
                <CheckSquare className="size-4" aria-hidden="true" />
                {isFa ? 'انتخاب چند گفتگو' : 'Select several'}
              </button>
            )}
            <ConversationDeleteAction
              conversationId={conversationId}
              variant="sheet"
              disabled={feedback === 'busy'}
              onDeleted={() => setOpen(false)}
            />
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="inline-flex min-h-12 items-center justify-center rounded-btn border border-[var(--border-default)] bg-white px-3 text-sm font-semibold text-[var(--text-secondary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] min-[360px]:px-4"
            >
              {isFa ? 'بستن' : 'Close'}
            </button>
            <ConversationLink
              href={`/conversations/${conversationId}`}
              className="spatial-press inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-black px-2.5 text-center text-sm font-bold text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] focus-visible:ring-offset-2 min-[360px]:px-4"
            >
              {isFa ? 'مشاهده گفتگو' : 'View conversation'}
              <ArrowLeft className="h-4 w-4 shrink-0 ltr:rotate-180" aria-hidden="true" />
            </ConversationLink>
          </div>
        }
      >
        <div className="space-y-3">
          {(handoff || status === 'HANDED_OFF') && (
            <section className="rounded-2xl border border-[var(--signal-border)] bg-[var(--signal-soft)] p-4">
              <h3 className="flex items-center gap-1.5 text-[12px] font-bold text-[var(--signal-strong)]">
                <Headphones className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                {isFa ? 'دلیل انتقال به اپراتور' : 'Reason for operator handoff'}
              </h3>
              <p dir="auto" className="mt-1.5 whitespace-pre-wrap text-start text-[13px] leading-6 text-[var(--text-primary)] [overflow-wrap:anywhere]">
                {handoff?.reason?.trim() || (isFa ? 'دلیل انتقال ثبت نشده است.' : 'No handoff reason was recorded.')}
              </p>
            </section>
          )}

          <section className="rounded-2xl border border-[var(--border-default)] bg-white p-4">
            <h3 className="flex items-center gap-1.5 text-[12px] font-bold text-[var(--text-secondary)]">
              <MessageSquareText className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              {isFa ? 'آخرین پیام مشتری' : 'Latest customer message'}
            </h3>
            <p dir="auto" className="mt-1.5 whitespace-pre-wrap text-start text-[13px] leading-6 text-[var(--text-primary)] [overflow-wrap:anywhere]">
              {customerMessageText}
            </p>
          </section>

          <div className="flex min-w-0 items-center gap-3 rounded-2xl border border-[var(--border-default)] bg-white p-4">
            <ContactAvatar src={avatarSrc} alt={who} size="lg" letter={letter} />
            <div className="min-w-0 flex-1">
              <p dir="auto" className="ui-name truncate text-base font-bold text-[var(--text-primary)]">
                {who}
              </p>
              {channelHandle && who !== channelHandle && (
                <p dir="ltr" className="mt-1 truncate text-start text-xs text-[var(--text-muted)]">
                  @{channelHandle}
                </p>
              )}
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                <ConversationStatusBadge
                  status={displayStatus}
                  label={statusLabel}
                  attention={attention}
                />
                <ChannelBadge type={channel} label={sourceTag} />
              </div>
            </div>
          </div>

          {(buyerProbability || typeof satisfaction === 'number') && (
            <dl className="grid grid-cols-2 gap-2">
              {buyerProbability && (
                <SheetStat label={isFa ? 'فروش' : 'Sales'}>
                  <SalesInsightText insight={buyerProbability} locale={locale} className="!text-sm" />
                </SheetStat>
              )}
              {typeof satisfaction === 'number' && (
                <SheetStat label={isFa ? 'رضایت مشتری' : 'Satisfaction'}>
                  <SatisfactionText satisfaction={satisfaction} locale={locale} showScore />
                </SheetStat>
              )}
            </dl>
          )}
        </div>
      </MobileBottomSheet>
    </>
  )
}

function SheetStat({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="rounded-2xl bg-black/[0.03] p-3.5 only:col-span-full">
      <dt className="text-[12px] text-[var(--text-muted)]">{label}</dt>
      <dd className="mt-1.5 text-sm font-bold text-[var(--text-primary)]">{children}</dd>
    </div>
  )
}
