import type { ReactNode } from 'react'
import type { ChannelType } from '@prisma/client'
import { ChannelAvatarMark } from '@/components/crm/channel-badge'
import { ContactAvatar } from '@/components/crm/contact-avatar'
import { FollowerCount } from '@/components/crm/follower-count'
import { ConversationStatusDot } from '@/components/crm/conversation-status-dot'
import { PaidOrderTag } from '@/components/crm/sales-insight'
import { cn } from '@/lib/utils'
import { TypingPreview } from '@/components/crm/typing-preview'

/**
 * CV-B2 / CV-x1 — one conversation row, as a messaging app draws it, shared
 * by the phone inbox, the desktop inbox and the rail beside an open
 * conversation, so the three never drift apart:
 *
 *   (avatar·app)  Name                               2m
 *                 Last message …                     ●
 *
 * The app is a small mark on the avatar. A conversation waiting for the
 * owner is bold and carries the amber «waiting» dot (ط۱۸ rule 6); a paid
 * order waiting for delivery is the only tag. No unread count: none is
 * stored.
 */
export function ConversationRowBody({
	conversationId,
	who,
	avatarSrc,
	letter = null,
	channel,
	time,
	timeTitle,
	preview,
	attention,
	open,
	statusLabel,
	paid = false,
	reaction,
	handle,
	followers = null,
	size = 'md',
	locale,
	trailing,
	ticks = null,
}: {
	/** Lets the preview turn into «در حال نوشتن…» while a web visitor types. */
	conversationId?: string
	who: string
	avatarSrc?: string | null
	/** A site or chat-link visitor with no picture: their letter avatar. */
	letter?: { initial: string; tone: { bg: string; fg: string } } | null
	channel: ChannelType
	time: string
	timeTitle?: string
	preview: string
	attention: boolean
	/** Still open (not resolved): the name stays bold. */
	open: boolean
	statusLabel: string
	paid?: boolean
	/** The customer's reaction to the last message. */
	reaction?: string | null
	/** Wide rows: the channel handle beside the name. */
	handle?: string | null
	/** Instagram: the sender's follower count, quiet beside the name. */
	followers?: number | null
	size?: 'sm' | 'md'
	locale: 'fa' | 'en'
	/** Wide rows: something after the time (a pending mark). */
	trailing?: ReactNode
	/** The last message is ours: two ticks, blue once the customer has seen it. */
	ticks?: 'sent' | 'seen' | null
}) {
	const strong = attention || open
	return (
		<span className="relative flex min-w-0 flex-1 items-center gap-3">
			<span className="cv-row-av relative shrink-0">
				<ContactAvatar src={avatarSrc} alt="" size={size === 'sm' ? 'sm' : 'md'} letter={letter} />
				<ChannelAvatarMark type={channel} />
			</span>
			<span className="min-w-0 flex-1">
				<span className="flex min-w-0 items-center gap-2">
					<span dir="auto" className={cn('cv-row-name ui-name min-w-0 truncate text-[var(--text-primary)]', size === 'sm' ? 'text-[13px]' : 'text-[15px]', strong ? 'font-bold' : 'font-medium')} title={who}>
						{who}
					</span>
					{handle && who !== handle && (
						<span dir="ltr" className="hidden max-w-32 shrink truncate text-[12px] text-[var(--text-muted)] md:inline lg:hidden" title={`@${handle}`}>{`@${handle}`}</span>
					)}
					{typeof followers === 'number' && (
						<FollowerCount value={followers} locale={locale} className={cn('text-[var(--text-muted)]', size === 'sm' ? 'text-[12px]' : 'text-[12px]')} />
					)}
					{trailing}
					{paid && <PaidOrderTag locale={locale} className="ms-auto" />}
					<span title={timeTitle} className={cn(paid ? 'ms-1.5' : 'ms-auto', 'shrink-0 whitespace-nowrap tabular-nums', size === 'sm' ? 'text-[12px]' : 'text-[12px]', attention ? 'font-bold text-[var(--text-primary)]' : 'text-[var(--text-muted)]')}>
						{time}
					</span>
				</span>
				<span className="mt-0.5 flex min-w-0 items-center gap-2">
					{ticks && (
						<svg viewBox="0 0 24 14" className={cn('h-2.5 w-[17px] shrink-0', ticks === 'seen' ? 'text-[var(--signal)]' : 'text-[var(--text-muted)]')} role="img" aria-label={ticks === 'seen' ? (locale === 'fa' ? 'دیده شد' : 'Seen') : (locale === 'fa' ? 'رسید' : 'Delivered')}>
							<path d="M1 7.5l4 4 9-9M9 11.5l9-9" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
						</svg>
					)}
					{reaction && <span dir="ltr" className="emoji-glyph shrink-0 text-[13px] leading-none" aria-label={locale === 'fa' ? 'واکنش مشتری' : 'Customer reaction'}>{reaction}</span>}
					{(() => {
						const line = (
							<span dir="auto" className={cn('cv-row-pv min-w-0 flex-1 truncate text-start leading-5', size === 'sm' ? 'text-[12px]' : 'text-[13px]', attention ? 'font-medium text-[var(--text-primary)]' : 'text-[var(--text-muted)]')}>
								{preview}
							</span>
						)
						return conversationId ? <TypingPreview conversationId={conversationId} locale={locale}>{line}</TypingPreview> : line
					})()}
					{attention ? (
						<ConversationStatusDot attention open={false} label={statusLabel} />
					) : (
						<span className="sr-only">{statusLabel}</span>
					)}
				</span>
			</span>
		</span>
	)
}
