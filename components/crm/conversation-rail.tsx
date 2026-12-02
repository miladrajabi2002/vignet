import Link from 'next/link'
import { prisma } from '@/lib/prisma'
import { ConversationRowBody } from '@/components/crm/conversation-row-body'
import { Skeleton } from '@/components/ui/skeleton'
import { contactAvatarSrc } from '@/lib/crm/avatar'
import { channelAvatarFor, channelHandleFor, contactDisplayName } from '@/lib/crm/display'
import { conversationPreviewText } from '@/lib/conversations/preview'
import { smartTime } from '@/lib/format'
import { cn } from '@/lib/utils'

const RAIL_SIZE = 30

/**
 * Wide desktops (2xl, 1536px+): the latest conversations beside the open one, so the
 * operator moves between customers without going back to the inbox. The open
 * conversation is marked; ones waiting for the operator carry a dot.
 */
export async function ConversationRail({
  workspaceId,
  currentId,
  locale,
  anonymousLabel,
}: {
  workspaceId: string
  currentId: string
  locale: 'fa' | 'en'
  anonymousLabel: string
}) {
  const fa = locale === 'fa'
  const rows = await prisma.conversation.findMany({
    where: { workspaceId },
    orderBy: [{ lastMessageAt: { sort: 'desc', nulls: 'last' } }, { createdAt: 'desc' }, { id: 'desc' }],
    take: RAIL_SIZE,
    select: {
      id: true,
      channel: true,
      status: true,
      handedOff: true,
      lastMessageAt: true,
      createdAt: true,
      contact: {
        select: {
          id: true,
          name: true,
          phone: true,
          telegramUsername: true,
          baleUsername: true,
          rubikaUsername: true,
          whatsappName: true,
          instagramUsername: true,
          instagramAvatarUrl: true,
          telegramAvatarUrl: true,
          baleAvatarUrl: true,
          rubikaAvatarUrl: true,
          whatsappAvatarUrl: true,
        },
      },
      messages: {
        where: { role: { in: ['USER', 'ASSISTANT'] } },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: 1,
        select: { content: true, role: true },
      },
    },
  })
  const waiting = rows.filter((row) => row.handedOff && row.status !== 'RESOLVED').length
  const nf = new Intl.NumberFormat(fa ? 'fa-IR' : 'en-US')

  return (
    <nav aria-label={fa ? 'گفتگوهای اخیر' : 'Recent conversations'} className="spatial-surface hidden min-h-0 flex-col overflow-hidden rounded-sheet 2xl:flex">
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-black/[0.06] px-4 py-3">
        <Link href="/conversations" className="text-sm font-bold text-[var(--text-primary)] hover:underline">{fa ? 'گفتگوها' : 'Conversations'}</Link>
        {waiting > 0 && (
          <span className="rounded-full bg-[var(--signal-soft)] px-2 py-0.5 text-[12px] font-bold text-[var(--signal-strong)] tabular-nums">
            {fa ? `${nf.format(waiting)} منتظر شما` : `${waiting} waiting`}
          </span>
        )}
      </div>
      {/* relative: the rows' sr-only labels are absolutely placed; without a
          positioned scroller they escape it and stretch the page. */}
      <ul className="relative min-h-0 flex-1 space-y-0.5 overflow-y-auto overscroll-contain p-2 [scrollbar-width:thin]">
        {rows.map((row) => {
          const current = row.id === currentId
          const attention = row.handedOff && row.status !== 'RESOLVED'
          const handle = channelHandleFor({
            channel: row.channel,
            telegramUsername: row.contact?.telegramUsername,
            baleUsername: row.contact?.baleUsername,
            rubikaUsername: row.contact?.rubikaUsername,
            whatsappName: row.contact?.whatsappName,
            instagramUsername: row.contact?.instagramUsername,
          })
          const rawAvatar = channelAvatarFor({
            channel: row.channel,
            telegramAvatarUrl: row.contact?.telegramAvatarUrl,
            baleAvatarUrl: row.contact?.baleAvatarUrl,
            rubikaAvatarUrl: row.contact?.rubikaAvatarUrl,
            whatsappAvatarUrl: row.contact?.whatsappAvatarUrl,
            instagramAvatarUrl: row.contact?.instagramAvatarUrl,
          })
          const who = contactDisplayName({
            name: row.contact?.name,
            phone: row.contact?.phone,
            handle,
            channel: row.channel,
            channelId: row.contact ? row.channel : null,
            anonymousLabel,
          })
          const last = row.messages[0]
          const preview = last ? `${last.role === 'ASSISTANT' ? (fa ? 'شما: ' : 'You: ') : ''}${conversationPreviewText(last.content)}` : ''
          const at = row.lastMessageAt ?? row.createdAt
          return (
            <li key={row.id}>
              <Link
                href={`/conversations/${row.id}`}
                aria-current={current ? 'page' : undefined}
                className={cn(
                  'conv-rail-row flex items-center gap-2.5 rounded-xl px-2.5 py-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]',
                  current ? 'bg-[var(--bg-muted)]' : 'hover:bg-[var(--bg-hover)]',
                )}
              >
                {/* CV-x1: the inbox's own row, a size smaller. */}
                <ConversationRowBody
                  size="sm"
                  who={who}
                  avatarSrc={contactAvatarSrc({ contactId: row.contact?.id, channel: row.channel, rawUrl: rawAvatar })}
                  channel={row.channel}
                  time={smartTime(at, locale)}
                  preview={preview}
                  attention={attention}
                  open={current || row.status === 'OPEN'}
                  statusLabel={attention ? (fa ? 'منتظر شما' : 'Waiting for you') : row.status === 'RESOLVED' ? (fa ? 'بسته‌شده' : 'Resolved') : (fa ? 'باز' : 'Open')}
                  locale={locale}
                />
              </Link>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}

export function ConversationRailSkeleton() {
  return (
    <div aria-hidden="true" className="spatial-surface hidden min-h-0 flex-col gap-2 overflow-hidden rounded-sheet p-3 2xl:flex">
      {Array.from({ length: 8 }, (_, index) => (
        <div key={index} className="flex items-center gap-2.5 px-1.5 py-1.5">
          <Skeleton className="h-8 w-8 shrink-0 rounded-full" delay={index * 60} />
          <span className="flex-1 space-y-1.5">
            <Skeleton className="h-2.5 w-2/3 rounded" delay={index * 60} />
            <Skeleton className="h-2 w-5/6 rounded" delay={index * 60} />
          </span>
        </div>
      ))}
    </div>
  )
}
