'use client'

import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import { useLocale } from 'next-intl'
import type { ChannelType } from '@prisma/client'
import { Bell, Bot, CheckCheck, ChevronDown, Headphones, Headset, Link2, PanelLeft, RotateCcw, ShieldCheck, Trash2, UserRound } from 'lucide-react'
import { ActionSheet, type ActionSheetAction } from '@/components/ui/action-sheet'
import { BackButton } from '@/components/dashboard/back-button'
import { ChannelGlyph } from '@/components/crm/channel-badge'
import { ConversationDeleteAction } from '@/components/crm/conversation-actions'
import { useConversationPin } from '@/components/crm/conversation-pin'
import { useConversationScreen } from '@/components/crm/conversation-screen'
import { openAdminPanel } from '@/app/actions/impersonation'
import { OPERATOR_TAKEOVER_EVENT, type OperatorTakeoverDetail } from '@/lib/conversations/takeover-event'
import { NOTIFICATIONS_UNREAD_EVENT, OPEN_NOTIFICATIONS_EVENT, OPEN_SUPPORT_EVENT, readUnreadNotifications } from '@/lib/shell-events'
import { notify } from '@/lib/notify'
import { haptic } from '@/lib/haptics'

type Status = 'OPEN' | 'RESOLVED' | 'HANDED_OFF'

/**
 * The bar of an open conversation (artifact «پنل طلایی» · notes 1, 9, 10, 11).
 *
 * Only the picture, the name and one line under it. The app the chat came
 * from is a small mark on the picture's corner (as in the inbox), never a
 * word under the name. There is no online dot: Instagram and Telegram do not
 * say whether the customer is online. «حل شد», «…» and the AI switch live in
 * the menu that opens from the name.
 *
 * Phones: a fixed, full-width bar from the start (no floating card, no change
 * on scroll). Desktop: the head of the conversation pane, with the button
 * (⌘I) that opens the customer's details beside it.
 */
export function ConversationBar({
	conversationId,
	status: initialStatus,
	who,
	avatar,
	channel,
	handle,
	contactHref,
	backHref,
	backLabel,
	adminPanel,
	pinned = false,
}: {
	conversationId: string
	status: Status
	who: string
	avatar: ReactNode
	channel: ChannelType
	/** «@sara.mhd» under the name, when the app gives one. */
	handle?: string | null
	contactHref?: string | null
	backHref: string
	backLabel: string
	/** The owner can switch accounts: the menu offers the admin panel instead of support. */
	adminPanel: boolean
	pinned?: boolean
}) {
	const fa = useLocale() !== 'en'
	const router = useRouter()
	const screen = useConversationScreen()
	const [status, setStatus] = useState<Status>(initialStatus)
	const [busy, setBusy] = useState<'resolve' | 'ai' | null>(null)
	const [menuOpen, setMenuOpen] = useState(false)
	const [deleteOpen, setDeleteOpen] = useState(false)
	const [unread, setUnread] = useState(0)
	const nameRef = useRef<HTMLButtonElement>(null)
	const pin = useConversationPin(conversationId, pinned, fa)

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

	// The bar is flat and full width from the start (note 10): the tabs under it follow.
	useEffect(() => {
		const root = document.documentElement
		root.setAttribute('data-chat-flat', '')
		return () => root.removeAttribute('data-chat-flat')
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
			key: 'resolve',
			label: resolved ? (fa ? 'باز کردن دوباره' : 'Reopen') : (fa ? 'حل شد؛ بستن گفتگو' : 'Resolved: close the conversation'),
			icon: resolved ? <RotateCcw aria-hidden /> : <CheckCheck aria-hidden />,
			disabled: busy !== null,
			onSelect: () => void setResolved(!resolved),
		},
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
		...(contactHref ? [{ key: 'profile', label: fa ? 'پروفایل مشتری' : 'Customer profile', icon: <UserRound aria-hidden />, onSelect: () => router.push(contactHref) }] : []),
		{ key: 'pin', label: pin.label, icon: <pin.Icon aria-hidden />, disabled: pin.busy, onSelect: () => void pin.toggle() },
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
		{ key: 'delete', label: fa ? 'حذف گفتگو' : 'Delete conversation', icon: <Trash2 aria-hidden />, tone: 'danger', onSelect: () => setDeleteOpen(true) },
	]

	const replier = resolved ? (fa ? 'حل‌شده' : 'Resolved') : aiReplies ? (fa ? 'AI پاسخ می‌دهد' : 'AI replies') : (fa ? 'شما پاسخ می‌دهید' : 'You reply')
	const infoLabel = screen?.info ? (fa ? 'بستن جزئیات مشتری' : 'Close customer details') : (fa ? 'جزئیات مشتری' : 'Customer details')

	return (
		<div data-chat-screen-bar className="conv-bar">
			<div data-conv-head className="conv-bar-card">
				<BackButton href={backHref} label={backLabel} variant="icon" className="conv-bar-back h-10 w-10 shrink-0" />
				<span className="relative shrink-0">
					{avatar}
					<span aria-hidden="true" className="conv-bar-chn">
						<ChannelGlyph type={channel} />
					</span>
				</span>
				<button
					ref={nameRef}
					type="button"
					onClick={() => setMenuOpen((open) => !open)}
					aria-haspopup="menu"
					aria-expanded={menuOpen}
					aria-label={`${who} — ${fa ? 'کارهای گفتگو' : 'Conversation actions'}${unread > 0 ? (fa ? `، ${nf.format(unread)} اعلان تازه` : `, ${unread} new notifications`) : ''}`}
					className="conv-bar-name"
				>
					<span className="flex min-w-0 items-center gap-1">
						<span dir="auto" className="truncate text-[15px] font-bold leading-6 text-[var(--text-primary)]">{who}</span>
						<ChevronDown className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" aria-hidden="true" />
						{unread > 0 && <span aria-hidden="true" className="conv-bar-dot-inline" />}
					</span>
					<span className="conv-bar-sub">
						<span>{busy === 'ai' ? (fa ? 'در حال تغییر…' : 'Switching…') : replier}</span>
						{handle && <><span aria-hidden="true">·</span><span dir="ltr" className="truncate">@{handle.replace(/^@/, '')}</span></>}
					</span>
				</button>
				<span className="flex-1" />
				{screen && (
					<button
						type="button"
						onClick={screen.toggleInfo}
						aria-pressed={screen.info}
						aria-label={infoLabel}
						title={`${infoLabel} · ⌘I`}
						className="conv-bar-info"
					>
						<PanelLeft className="h-[17px] w-[17px] rtl:-scale-x-100" aria-hidden="true" />
					</button>
				)}
			</div>
			<ActionSheet open={menuOpen} onClose={() => setMenuOpen(false)} anchorRef={nameRef} title={who} actions={actions} />
			<ConversationDeleteAction conversationId={conversationId} variant="menu" open={deleteOpen} onOpenChange={setDeleteOpen} onDeleted={() => router.replace(backHref)} />
		</div>
	)
}
