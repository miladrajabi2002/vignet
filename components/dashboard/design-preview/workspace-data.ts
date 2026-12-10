import 'server-only'

import { conversationPreviewText } from '@/lib/conversations/preview'
import { contactDisplayName } from '@/lib/crm/display'
import { CUSTOMER_WHERE } from '@/lib/crm/customer'
import { prisma } from '@/lib/prisma'
import type { SessionUser } from '@/lib/session'
import { shiftDay, type DailyChannel, type PreviewData } from './model'

export async function loadWorkspacePreview(user: SessionUser, today: string): Promise<PreviewData> {
  const { workspaceId } = user
  const start = new Date(`${shiftDay(today, -180)}T00:00:00+03:30`)
  const end = new Date(`${today}T00:00:00+03:30`)
  const [workspace, days, threads, people, agents, notices] = await Promise.all([
    prisma.workspace.findUniqueOrThrow({ where: { id: workspaceId }, select: { name: true } }),
    prisma.$queryRaw<DailyChannel[]>`
      SELECT to_char(("createdAt" AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Tehran', 'YYYY-MM-DD') AS day,
             channel::text AS channel, count(*)::int AS total,
             (count(*) FILTER (WHERE status = 'RESOLVED' AND "resolvedReason" IS DISTINCT FROM 'IDLE'))::int AS resolved,
             (count(*) FILTER (WHERE status = 'HANDED_OFF'))::int AS handoff,
             (count(*) FILTER (WHERE status = 'OPEN'))::int AS open
      FROM "Conversation"
      WHERE "workspaceId" = ${workspaceId} AND "deletedAt" IS NULL AND "isPlayground" = false
        AND "createdAt" >= ${start} AND "createdAt" < ${end}
      GROUP BY 1, 2
    `,
    prisma.conversation.findMany({
      where: { workspaceId, deletedAt: null, isPlayground: false },
      orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
      take: 30,
      select: {
        id: true, channel: true, status: true, contactId: true, updatedAt: true, lastMessageAt: true,
        contact: { select: { name: true } }, agent: { select: { name: true } },
        messages: {
          where: { role: { in: ['USER', 'ASSISTANT'] } }, take: 5,
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          select: { id: true, role: true, content: true, contentType: true },
        },
      },
    }),
    prisma.contact.findMany({
      where: { workspaceId, ...CUSTOMER_WHERE, deletedAt: null },
      orderBy: [{ lastActivityAt: { sort: 'desc', nulls: 'last' } }, { updatedAt: 'desc' }],
      take: 30,
      select: {
        id: true, name: true, stage: true, updatedAt: true, lastActivityAt: true, tags: true,
        conversations: { where: { workspaceId, deletedAt: null, isPlayground: false }, distinct: ['channel'], select: { channel: true } },
        _count: { select: { conversations: { where: { workspaceId, deletedAt: null, isPlayground: false } } } },
      },
    }),
    prisma.agent.findMany({
      where: { workspaceId }, orderBy: [{ active: 'desc' }, { createdAt: 'desc' }],
      select: {
        id: true, name: true, description: true, active: true,
        channels: { where: { active: true }, select: { type: true } },
        chatLink: { select: { enabled: true } },
        _count: { select: { knowledgeBases: true, conversations: { where: { workspaceId, deletedAt: null, isPlayground: false } } } },
      },
    }),
    prisma.notification.findMany({
      where: { workspaceId }, orderBy: [{ read: 'asc' }, { createdAt: 'desc' }], take: 12,
      select: { id: true, title: true, body: true, read: true, createdAt: true },
    }),
  ])

  return {
    demo: false, today, workspace: workspace.name, account: user.name ?? 'حساب کاربری', days,
    conversations: threads.map((thread) => ({
      id: thread.id, channel: thread.channel, status: thread.status, contactId: thread.contactId, agent: thread.agent.name,
      name: contactDisplayName({ name: thread.contact?.name, channel: thread.channel, channelId: thread.id, anonymousLabel: 'مشتری مهمان', locale: 'fa' }),
      at: (thread.lastMessageAt ?? thread.updatedAt).toISOString(),
      messages: thread.messages.reverse().map((message) => ({
        id: message.id, fromCustomer: message.role === 'USER',
        text: conversationPreviewText(message.content).slice(0, 500) || ({ TEXT: 'پیام', AUDIO: 'پیام صوتی', IMAGE: 'تصویر' })[message.contentType],
      })),
    })),
    contacts: people.map((contact) => ({
      id: contact.id, name: contactDisplayName({ name: contact.name, anonymousLabel: 'مشتری مهمان', locale: 'fa' }),
      stage: contact.stage, activity: (contact.lastActivityAt ?? contact.updatedAt).toISOString(),
      channels: contact.conversations.map(({ channel }) => channel), conversations: contact._count.conversations, tags: contact.tags,
    })),
    agents: agents.map((agent) => ({
      id: agent.id, name: agent.name, description: agent.description, active: agent.active,
      channels: [...new Set([...agent.channels.map(({ type }) => type), ...(agent.chatLink?.enabled ? ['CHAT_LINK' as const] : [])])],
      conversations: agent._count.conversations, sources: agent._count.knowledgeBases,
    })),
    notices: notices.map(({ createdAt, ...notice }) => ({ ...notice, at: createdAt.toISOString() })),
  }
}
