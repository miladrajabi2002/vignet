'use client'

import { useEffect, useRef, useState, type ReactNode } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useLocale } from 'next-intl'
import { Bell, Bot, Check, Headphones, Headset, Link2, Loader2, MoreHorizontal, RotateCcw, ShieldCheck, Trash2 } from 'lucide-react'
import { ActionSheet, type ActionSheetAction } from '@/components/ui/action-sheet'
import { BackButton } from '@/components/dashboard/back-button'
import { IconSwap } from '@/components/ui/icon-swap'
import { ConversationDeleteAction } from '@/components/crm/conversation-actions'
import { openAdminPanel } from '@/app/actions/impersonation'
import { OPERATOR_TAKEOVER_EVENT, type OperatorTakeoverDetail } from '@/lib/conversations/takeover-event'
import { NOTIFICATIONS_UNREAD_EVENT, OPEN_NOTIFICATIONS_EVENT, OPEN_SUPPORT_EVENT, readUnreadNotifications } from '@/lib/shell-events'
import { notify } from '@/lib/notify'
import { haptic } from '@/lib/haptics'
import { cn } from '@/lib/utils'

type Status = 'OPEN' | 'RESOLVED' | 'HANDED_OFF'

/** Past this many pixels the bar flattens; it comes back a little sooner, so it never flickers. */
const FLAT_ON = 12
const FLAT_OFF = 4

/**
 * Phones only: the conversation's own top bar. The panel header (plan card,
 * bell, admin or support) is hidden on this page below md (see `.conv-bar` in
 * app/globals.css) and stays mounted underneath, so its controls are reached
 * from the ⋯ menu here.
 *
 * At the top of the thread the bar is a card like the panel header it
 * replaces; once the page scrolls it flattens into an edge-to-edge strip and
 * the tabs under it into an underline row (`html[data-chat-flat]`). The two
 * buttons are the ones a conversation needs: «حل شد» and ⋯ (who replies,
 * notifications, admin panel or support, copy link, delete).
 */
export function ConversationPhoneBar({
  conversationId,
  status: initialStatus,
  who,
  avatar,
  contactHref,
  subtitle,
  backHref,
  backLabel,
  adminPanel,
}: {
  conversationId: string
  status: Status
  who: string
  avatar: ReactNode
  contactHref?: string | null
  /** The quiet line under the name (channel, source). */
  subtitle?: ReactNode
  backHref: string
  backLabel: string
  /** The owner can switch accounts: the menu offers the admin panel instead of support. */
  adminPanel: boolean
}) {
  const fa = useLocale() !== 'en'
  const router = useRouter()
  const [status, setStatus] = useState<Status>(initialStatus)
  const [busy, setBusy] = useState<'resolve' | 'ai' | null>(null)
  const [menuOpen, setMenuOpen] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [unread, setUnread] = useState(0)
  const moreRef = useRef<HTMLButtonElement>(null)

  useEffect(() => setStatus(initialStatus), [initialStatus])

  // An operator reply sent from the box below takes the chat from the agent.
  useEffect(() => {
    function onTakeover(event: Event) {
      const detail = (event as CustomEvent<OperatorTakeoverDetail>).detail
      if (detail?.conversationId === conversationId) setStatus('HANDED_OFF')
    }
    window.addEventListener(OPERATOR_TAKEOVER_EVENT, onTakeover)
    return () => window.removeEventListener(OPERATOR_TAKEOVER_EVENT, onTakeover)
  }, [conversationId])

  useEffect(() => {
    setUnread(readUnreadNotifications())
    const onUnread = (event: Event) => setUnread(Number((event as CustomEvent<number>).detail) || 0)
    window.addEventListener(NOTIFICATIONS_UNREAD_EVENT, onUnread)
    return () => window.removeEventListener(NOTIFICATIONS_UNREAD_EVENT, onUnread)
  }, [])

  // One passive listener; the state lives on <html> so the tabs follow too.
  useEffect(() => {
    const root = document.documentElement
    let frame = 0
    let flat = root.hasAttribute('data-chat-flat')
    const read = () => {
      frame = 0
      const y = window.scrollY
      const next = flat ? y > FLAT_OFF : y > FLAT_ON
      if (next === flat) return
      flat = next
      root.toggleAttribute('data-chat-flat', next)
    }
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(read)
    }
    // The thread scrolls to its latest message a frame after mount; the bar
    // takes that state without animating, then morphs normally.
    root.setAttribute('data-chat-instant', '')
    const settle = window.setTimeout(() => root.removeAttribute('data-chat-instant'), 400)
    read()
    window.addEventListener('scroll', schedule, { passive: true })
    return () => {
      cancelAnimationFrame(frame)
      window.clearTimeout(settle)
      window.removeEventListener('scroll', schedule)
      root.removeAttribute('data-chat-flat')
      root.removeAttribute('data-chat-instant')
    }
  }, [])

  const resolved = status === 'RESOLVED'
  const aiReplies = status === 'OPEN'

  async function setResolved(next: boolean) {
    if (busy) return
    haptic('confirm')
    setBusy('resolve')
    try {
      const response = await fetch(`/api/conversations/${conversationId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: next ? 'RESOLVED' : 'OPEN' }),
      })
      if (!response.ok) throw new Error('STATUS_FAILED')
      setStatus(next ? 'RESOLVED' : 'OPEN')
      notify.success(next ? (fa ? 'گفتگو حل‌شده شد' : 'Conversation resolved') : (fa ? 'گفتگو دوباره باز شد' : 'Conversation reopened'))
      router.refresh()
    } catch {
      notify.error(fa ? 'وضعیت گفتگو عوض نشد. دوباره تلاش کنید.' : 'The status did not change. Try again.')
    } finally {
      setBusy(null)
    }
  }

  async function setAiReplies(next: boolean) {
    if (busy || resolved) return
    haptic('impact')
    setBusy('ai')
    const previous = status
    setStatus(next ? 'OPEN' : 'HANDED_OFF')
    try {
      const response = await fetch(`/api/conversations/${conversationId}/reset`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: next ? 'AI' : 'OPERATOR' }),
      })
      if (!response.ok) throw new Error('MODE_FAILED')
      router.refresh()
    } catch {
      setStatus(previous)
      notify.error(fa ? 'پاسخ‌دهنده عوض نشد. دوباره تلاش کنید.' : 'Could not switch who replies. Try again.')
    } finally {
      setBusy(null)
    }
  }

  const nf = new Intl.NumberFormat(fa ? 'fa-IR' : 'en-US')
  const actions: ActionSheetAction[] = [
    {
      key: 'ai',
      label: fa ? 'پاسخ خودکار AI' : 'AI auto-reply',
      hint: resolved
        ? (fa ? 'گفتگو حل‌شده است' : 'The conversation is resolved')
        : aiReplies
          ? (fa ? 'روشن؛ AI به پیام‌های تازه جواب می‌دهد' : 'On: the AI answers new messages')
          : (fa ? 'خاموش؛ فقط شما جواب می‌دهید' : 'Off: only you answer'),
      icon: aiReplies ? <Bot aria-hidden /> : <Headset aria-hidden />,
      checked: aiReplies,
      disabled: resolved || busy !== null,
      onSelect: () => void setAiReplies(!aiReplies),
    },
    {
      key: 'notifications',
      label: fa ? 'اعلان‌ها' : 'Notifications',
      icon: <Bell aria-hidden />,
      trailing: unread > 0 ? <span className="conv-bar-count">{nf.format(Math.min(unread, 99))}</span> : undefined,
      separated: true,
      onSelect: () => window.dispatchEvent(new Event(OPEN_NOTIFICATIONS_EVENT)),
    },
    adminPanel
      ? { key: 'admin', label: fa ? 'پنل ادمین' : 'Admin panel', icon: <ShieldCheck aria-hidden />, onSelect: () => void openAdminPanel() }
      : { key: 'support', label: fa ? 'پشتیبانی ویجنت' : 'Vigent support', icon: <Headphones aria-hidden />, onSelect: () => window.dispatchEvent(new Event(OPEN_SUPPORT_EVENT)) },
    {
      key: 'link',
      label: fa ? 'کپی لینک گفتگو' : 'Copy link',
      icon: <Link2 aria-hidden />,
      separated: true,
      onSelect: () => {
        void navigator.clipboard?.writeText(`${window.location.origin}/conversations/${conversationId}`)
          .then(() => notify.success(fa ? 'لینک کپی شد' : 'Link copied'))
          .catch(() => undefined)
      },
    },
    {
      key: 'delete',
      label: fa ? 'حذف گفتگو' : 'Delete conversation',
      icon: <Trash2 aria-hidden />,
      tone: 'danger',
      onSelect: () => setDeleteOpen(true),
    },
  ]

  const nameNode = (
    <span dir="auto" className="truncate text-[15px] font-bold leading-6 text-[var(--text-primary)]">{who}</span>
  )

  return (
    <div data-chat-screen-bar className="conv-bar md:hidden">
      <div data-conv-head className="conv-bar-card">
        <BackButton href={backHref} label={backLabel} variant="icon" className="h-10 w-10 shrink-0" />
        {/* Who replies next rides on the avatar: the agent (green) or you. */}
        <span className="relative shrink-0">
          {avatar}
          <span
            aria-hidden="true"
            className={cn('conv-bar-replier', aiReplies ? 'conv-bar-replier-ai' : 'conv-bar-replier-you')}
          >
            <IconSwap active={!aiReplies} idle={<Bot className="h-2.5 w-2.5" strokeWidth={2.5} />} done={<Headset className="h-2.5 w-2.5" strokeWidth={2.5} />} />
          </span>
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-center gap-1.5">
            {contactHref ? <Link href={contactHref} className="min-w-0 truncate">{nameNode}</Link> : nameNode}
            <span aria-hidden="true" className="ui-live-dot shrink-0" />
          </div>
          <p className="conv-bar-sub">
            <span className="conv-bar-sub-swap" data-ai={aiReplies || undefined}>
              <span>{fa ? 'AI پاسخ می‌دهد' : 'AI replies'}</span>
              <span>{resolved ? (fa ? 'حل‌شده' : 'Resolved') : (fa ? 'شما پاسخ می‌دهید' : 'You reply')}</span>
            </span>
            {subtitle && <span className="truncate">· {subtitle}</span>}
          </p>
        </div>
        <button
          type="button"
          onClick={() => void setResolved(!resolved)}
          disabled={busy === 'resolve'}
          aria-label={resolved ? (fa ? 'باز کردن دوباره' : 'Reopen') : (fa ? 'حل شد' : 'Resolve')}
          title={resolved ? (fa ? 'باز کردن دوباره' : 'Reopen') : (fa ? 'حل شد' : 'Resolve')}
          className={cn('conv-bar-btn', resolved && 'conv-bar-btn-done')}
        >
          {busy === 'resolve'
            ? <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
            : <IconSwap active={resolved} idle={<Check className="h-[18px] w-[18px]" strokeWidth={2.4} />} done={<RotateCcw className="h-4 w-4" />} />}
        </button>
        <button
          ref={moreRef}
          type="button"
          onClick={() => setMenuOpen((open) => !open)}
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          aria-label={unread > 0 ? (fa ? `کارهای بیشتر، ${nf.format(unread)} اعلان تازه` : `More, ${unread} new notifications`) : (fa ? 'کارهای بیشتر' : 'More')}
          className="conv-bar-btn"
        >
          {busy === 'ai' ? <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <MoreHorizontal className="h-[18px] w-[18px]" aria-hidden="true" />}
          {unread > 0 && <span aria-hidden="true" className="conv-bar-dot" />}
        </button>
      </div>
      <ActionSheet open={menuOpen} onClose={() => setMenuOpen(false)} anchorRef={moreRef} title={who} actions={actions} />
      <ConversationDeleteAction conversationId={conversationId} variant="menu" open={deleteOpen} onOpenChange={setDeleteOpen} onDeleted={() => router.replace(backHref)} />
    </div>
  )
}
