'use client'

import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import { useLocale } from 'next-intl'
import { useCustomerTyping } from '@/lib/live/typing-store'
import { TypingNow } from '@/components/crm/typing-preview'
import type { ChannelType } from '@prisma/client'
import { PanelToggleGlyph } from '@/components/ui/panel-toggle-glyph'
import { Bot, CheckCheck, Headset, Link2, MoreVertical, RotateCcw, Trash2, UserRound } from '@/components/ui/icons'
import { ActionSheet, type ActionSheetAction } from '@/components/ui/action-sheet'
import { BackButton } from '@/components/dashboard/back-button'
import { ChannelAvatarMark } from '@/components/crm/channel-badge'
import { FollowerCount } from '@/components/crm/follower-count'
import { ConversationDeleteAction } from '@/components/crm/conversation-actions'
import { useConversationPin } from '@/components/crm/conversation-pin'
import { useConversationScreen } from '@/components/crm/conversation-screen'
import { OPERATOR_TAKEOVER_EVENT, type OperatorTakeoverDetail } from '@/lib/conversations/takeover-event'
import { notify } from '@/lib/notify'
import { DESKTOP_QUERY, useMediaQuery } from '@/lib/hooks/use-media-query'
import { haptic } from '@/lib/haptics'

type Status = 'OPEN' | 'RESOLVED' | 'HANDED_OFF'

/**
 * The bar of an open conversation (artifact «پنل طلایی» · notes 1, 9, 10, 11).
 *
 * Only the picture, the name and one line under it. The app the chat came
 * from is a small mark on the picture's corner (as in the inbox), never a
 * word under the name. There is no online dot: Instagram and Telegram do not
 * say whether the customer is online. «حل شد», «…» and the AI switch live in
 * the menu that opens from the quiet ⋮ button at the bar's far end (or a tap
 * on the name).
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
	followers = null,
	contactHref,
	backHref,
	backLabel,
	pinned = false,
}: {
	conversationId: string
	status: Status
	who: string
	avatar: ReactNode
	channel: ChannelType
	/** «@sara.mhd» under the name, when the app gives one. */
	handle?: string | null
	/** Instagram: «12.4k فالوور» after the handle. */
	followers?: number | null
	contactHref?: string | null
	backHref: string
	backLabel: string
	pinned?: boolean
}) {
	const fa = useLocale() !== 'en'
	const router = useRouter()
	const screen = useConversationScreen()
	const [status, setStatus] = useState<Status>(initialStatus)
	const [busy, setBusy] = useState<'resolve' | 'ai' | null>(null)
	const [menuOpen, setMenuOpen] = useState(false)
	const [deleteOpen, setDeleteOpen] = useState(false)
	const menuRef = useRef<HTMLButtonElement>(null)
	const pin = useConversationPin(conversationId, pinned, fa)
	// The menu holds only this conversation's actions (no bell, admin or
	// support); the customer's profile leaves while the desktop details pane is open.
	const desktop = useMediaQuery(DESKTOP_QUERY)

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
		...(contactHref && !(desktop && screen?.info) ? [{ key: 'profile', label: fa ? 'پروفایل مشتری' : 'Customer profile', icon: <UserRound aria-hidden />, onSelect: () => router.push(contactHref) }] : []),
		{ key: 'pin', label: pin.label, icon: <pin.Icon aria-hidden />, disabled: pin.busy, onSelect: () => void pin.toggle() },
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

	// T2: a web visitor typing right now replaces «شما پاسخ می‌دهید».
	const customerTyping = useCustomerTyping(conversationId)
	const replier = resolved ? (fa ? 'حل‌شده' : 'Resolved') : aiReplies ? (fa ? 'AI پاسخ می‌دهد' : 'AI replies') : (fa ? 'شما پاسخ می‌دهید' : 'You reply')
	const infoLabel = screen?.info ? (fa ? 'بستن جزئیات مشتری' : 'Close customer details') : (fa ? 'جزئیات مشتری' : 'Customer details')

	return (
		<div data-chat-screen-bar className="conv-bar">
			<div data-conv-head className="conv-bar-card">
				<BackButton href={backHref} label={backLabel} variant="icon" className="conv-bar-back h-10 w-10 shrink-0" />
				<span className="relative shrink-0">
					{avatar}
					<ChannelAvatarMark type={channel} />
				</span>
				{/* The name opens the same menu too; the ⋮ at the other end is the visible way in. */}
				<button
					type="button"
					onClick={() => setMenuOpen((open) => !open)}
					aria-haspopup="menu"
					aria-expanded={menuOpen}
					className="conv-bar-name"
				>
					<span dir="auto" className="ui-name max-w-full truncate text-[15px] font-bold leading-6 text-[var(--text-primary)]">{who}</span>
					<span className="conv-bar-sub">
						{customerTyping && busy !== 'ai' ? (
							<TypingNow locale={fa ? 'fa' : 'en'} />
						) : (
							<span>{busy === 'ai' ? (fa ? 'در حال تغییر…' : 'Switching…') : replier}</span>
						)}
						{handle && <><span aria-hidden="true">·</span><span dir="ltr" className="truncate">@{handle.replace(/^@/, '')}</span></>}
						{typeof followers === 'number' && <><span aria-hidden="true">·</span><FollowerCount value={followers} locale={fa ? 'fa' : 'en'} label /></>}
					</span>
				</button>
				<span className="flex-1" />
				<button
					ref={menuRef}
					type="button"
					onClick={() => setMenuOpen((open) => !open)}
					aria-haspopup="menu"
					aria-expanded={menuOpen}
					aria-label={fa ? 'کارهای گفتگو' : 'Conversation actions'}
					title={fa ? 'کارهای گفتگو' : 'Conversation actions'}
					className="conv-bar-menu"
				>
					<MoreVertical className="h-[18px] w-[18px]" aria-hidden="true" />
				</button>
				{screen && (
					<button
						type="button"
						onClick={screen.toggleInfo}
						aria-pressed={screen.info}
						aria-label={infoLabel}
						title={`${infoLabel} · ⌘I`}
						className="conv-bar-info"
					>
						<PanelToggleGlyph open={screen.info} side="end" className="h-[18px] w-[18px]" />
					</button>
				)}
			</div>
			<ActionSheet open={menuOpen} onClose={() => setMenuOpen(false)} anchorRef={menuRef} title={who} actions={actions} />
			<ConversationDeleteAction conversationId={conversationId} variant="menu" open={deleteOpen} onOpenChange={setDeleteOpen} onDeleted={() => router.replace(backHref)} />
		</div>
	)
}
