'use client'

import { useRef, useState } from 'react'
import { useTranslations } from 'next-intl'
import type { ChannelType, ContentType, ConvStatus } from '@prisma/client'
import { ArrowLeft, Check, Headphones, Loader2, MessageSquareText, Trash2 } from 'lucide-react'
import { SwipeRow, type SwipeAction } from '@/components/ui/swipe-row'
import { ChannelBadge } from '@/components/crm/channel-badge'
import { ContactAvatar } from '@/components/crm/contact-avatar'
import { ConversationLink } from '@/components/crm/conversation-link'
import { ConversationDeleteAction } from '@/components/crm/conversation-actions'
import { useInboxReplyAction } from '@/components/crm/inbox-conversation-actions'
import { useConversationInlineUndo } from '@/components/crm/mobile-conversation-list'
import { ConversationStatusBadge } from '@/components/crm/conversation-status-badge'
import { ConversationStatusDot } from '@/components/crm/conversation-status-dot'
import { PaidOrderTag, SalesInsightText, SatisfactionText, type SalesInsightView } from '@/components/crm/sales-insight'
import { MobileBottomSheet } from '@/components/ui/mobile-bottom-sheet'
import { cn } from '@/lib/utils'

const CUSTOMER_MESSAGE_FALLBACK: Record<'fa' | 'en', Record<ContentType, string>> = {
  fa: { TEXT: 'متن پیام در دسترس نیست.', AUDIO: 'پیام صوتی', IMAGE: 'تصویر' },
  en: { TEXT: 'Message text is unavailable.', AUDIO: 'Voice message', IMAGE: 'Image' },
}

/** One conversation in the phone inbox with a sheet for details and actions. */
export function MobileConversationCard({
  conversationId,
  who,
  avatarSrc,
  channelHandle,
  sourceTag,
  relativeTimeLabel,
  channel,
  status,
  statusLabel,
  attention,
  satisfaction,
  handoff,
  lastCustomerMessage,
  buyerProbability,
  locale,
  paidWaiting = false,
}: {
  conversationId: string
  who: string
  avatarSrc?: string | null
  channelHandle?: string | null
  /** "Instagram Direct", "Instagram Comment"…; null shows the plain app name. */
  sourceTag?: string | null
  relativeTimeLabel: string
  channel: ChannelType
  status: ConvStatus
  statusLabel: string
  attention: boolean
  /** Automatic 0–100 satisfaction read; null when there is no evidence yet. */
  satisfaction?: number | null
  handoff?: { reason: string | null }
  lastCustomerMessage: { text: string; type: ContentType } | null
  buyerProbability?: Pick<SalesInsightView, 'leadType' | 'buyerProbability'> | null
  locale: 'fa' | 'en'
  /** A paid order here waits for the owner to deliver it. */
  paidWaiting?: boolean
}) {
  const [open, setOpen] = useState(false)
  const [deleteFailed, setDeleteFailed] = useState(false)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const isFa = locale === 'fa'
  const t = useTranslations('conversations')
  const offerUndo = useConversationInlineUndo()
  const { action: ownershipAction, feedback } = useInboxReplyAction(conversationId, status)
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

  return (
    <>
      <SwipeRow actions={[deleteAction, ownershipAction]} hint>
      <article
        className={cn(
          'bg-white transition-shadow duration-150',
          attention && 'ring-1 ring-inset ring-amber-300/70',
          paidWaiting && !attention && 'ring-1 ring-inset ring-emerald-300',
        )}
      >
        <button
          ref={triggerRef}
          type="button"
          onClick={() => setOpen(true)}
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-label={`${isFa ? 'نمایش جزئیات گفتگو با' : 'Show conversation details for'} ${who}`}
          className="spatial-press block min-h-16 w-full p-4 text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--focus-ring)]"
        >
          <div className="flex min-w-0 items-center gap-3">
            <ContactAvatar src={avatarSrc} alt={who} size="md" />
            <div className="min-w-0 flex-1">
              <div className="flex min-w-0 items-center gap-2">
                {(attention || status === 'OPEN') && (
                  <ConversationStatusDot attention={attention} open={status === 'OPEN'} label={statusLabel} />
                )}
                <span
                  dir="auto"
                  className={cn('min-w-0 truncate text-[15px] text-[var(--text-primary)]', status === 'RESOLVED' ? 'font-medium' : 'font-bold')}
                >
                  {who}
                </span>
                <span className="ms-auto shrink-0 whitespace-nowrap text-[12px] text-[var(--text-muted)]">
                  {relativeTimeLabel}
                </span>
              </div>
              <div className="mt-1.5 flex min-w-0 flex-wrap items-center gap-1.5">
                {paidWaiting && <PaidOrderTag locale={locale} />}
                <ChannelBadge type={channel} label={sourceTag} />
                <SatisfactionText satisfaction={satisfaction} locale={locale} variant="tag" />
              </div>
            </div>
            <ArrowLeft
              className="h-4 w-4 shrink-0 text-[var(--text-hint)] ltr:rotate-180"
              aria-hidden="true"
            />
          </div>
        </button>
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
              className="col-span-full inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-[var(--border-default)] bg-white px-3 text-sm font-semibold text-[var(--text-secondary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] disabled:opacity-65"
            >
              <ReplyIcon className={feedback === 'busy' ? 'size-4 animate-spin motion-reduce:animate-none' : 'size-4'} aria-hidden="true" />
              {ownershipAction.label}
            </button>
            {feedback === 'error' && <p role="alert" className="col-span-full text-xs text-red-700">{t('aiControlError')}</p>}
            <ConversationDeleteAction
              conversationId={conversationId}
              variant="sheet"
              disabled={feedback === 'busy'}
              onDeleted={() => setOpen(false)}
            />
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="inline-flex min-h-12 items-center justify-center rounded-xl border border-[var(--border-default)] bg-white px-3 text-sm font-semibold text-[var(--text-secondary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] min-[360px]:px-4"
            >
              {isFa ? 'بستن' : 'Close'}
            </button>
            <ConversationLink
              href={`/conversations/${conversationId}`}
              className="spatial-press inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-black px-2.5 text-center text-sm font-bold text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] focus-visible:ring-offset-2 min-[360px]:px-4"
            >
              {isFa ? 'ورود به گفتگو' : 'Open conversation'}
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
            <ContactAvatar src={avatarSrc} alt={who} size="lg" />
            <div className="min-w-0 flex-1">
              <p dir="auto" className="truncate text-base font-bold text-[var(--text-primary)]">
                {who}
              </p>
              {channelHandle && who !== channelHandle && (
                <p dir="ltr" className="mt-1 truncate text-start text-xs text-[var(--text-muted)]">
                  @{channelHandle}
                </p>
              )}
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                <ConversationStatusBadge
                  status={status}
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
