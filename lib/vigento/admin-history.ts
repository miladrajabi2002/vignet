import { prisma } from '@/lib/prisma'
import type { ChatMessage } from '@/lib/ai/openrouter'
import { ADMIN_OWNER_PHONE } from '@/lib/admin/owner'
import { stripVoiceMark, type VigentoConversationSummary, type VigentoStoredMessage } from '@/lib/vigento/workspace-repository'

/**
 * The admin console's conversations («گفتگوهای قبلی»), always scoped to the
 * single platform owner. Physically separate from the user-panel threads.
 */

function titleOf(content: string): string {
  const text = stripVoiceMark(content).replace(/\s+/g, ' ').trim()
  return text.length > 80 ? `${text.slice(0, 79)}…` : text
}

async function ownedConversationId(id: string | null | undefined): Promise<string | null> {
  if (!id || !ADMIN_OWNER_PHONE) return null
  const row = await prisma.adminVigentoConversation.findFirst({ where: { id, adminPhone: ADMIN_OWNER_PHONE }, select: { id: true } })
  return row?.id ?? null
}

export async function listAdminConversations(limit = 50): Promise<VigentoConversationSummary[]> {
  if (!ADMIN_OWNER_PHONE) return []
  const rows = await prisma.adminVigentoConversation.findMany({
    where: { adminPhone: ADMIN_OWNER_PHONE },
    orderBy: { updatedAt: 'desc' },
    take: limit,
    select: {
      id: true,
      title: true,
      updatedAt: true,
      messages: { where: { role: 'assistant' }, orderBy: { createdAt: 'desc' }, take: 1, select: { content: true } },
    },
  })
  return rows.map((row) => ({
    id: row.id,
    title: row.title?.trim() || null,
    updatedAt: row.updatedAt.toISOString(),
    preview: row.messages[0] ? row.messages[0].content.replace(/[*_`#>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 140) : null,
  }))
}

export async function loadAdminMessages(id: string, limit = 160): Promise<VigentoStoredMessage[]> {
  const owned = await ownedConversationId(id)
  if (!owned) return []
  const rows = await prisma.adminVigentoMessage.findMany({
    where: { conversationId: owned },
    orderBy: { createdAt: 'desc' },
    take: limit,
    select: { id: true, role: true, content: true, createdAt: true },
  })
  return rows.reverse().flatMap((row) =>
    row.role === 'user' || row.role === 'assistant'
      ? [{ id: row.id, role: row.role, content: row.content, createdAt: row.createdAt.toISOString() } satisfies VigentoStoredMessage]
      : [],
  )
}

/** Model context for one conversation; no id = a fresh conversation. */
export async function loadAdminHistory(id: string | null): Promise<ChatMessage[]> {
  const owned = await ownedConversationId(id)
  if (!owned) return []
  const rows = await prisma.adminVigentoMessage.findMany({
    where: { conversationId: owned },
    orderBy: { createdAt: 'desc' },
    take: 18,
    select: { role: true, content: true },
  })
  return rows.reverse().flatMap((row) =>
    row.role === 'user' || row.role === 'assistant'
      ? [{ role: row.role, content: stripVoiceMark(row.content).slice(-6_000) } satisfies ChatMessage]
      : [],
  )
}

/** Stores one message; an unknown id starts a new conversation. Returns its id. */
export async function saveAdminMessage(role: 'user' | 'assistant', content: string, id: string | null): Promise<string | null> {
  if (!ADMIN_OWNER_PHONE || !content.trim()) return id
  let owned = await ownedConversationId(id)
  if (!owned) {
    const created = await prisma.adminVigentoConversation.create({
      data: { adminPhone: ADMIN_OWNER_PHONE, title: role === 'user' ? titleOf(content) : null },
      select: { id: true },
    })
    owned = created.id
  }
  await prisma.adminVigentoMessage.create({
    data: { adminPhone: ADMIN_OWNER_PHONE, conversationId: owned, role, content: content.slice(0, 20_000) },
  })
  await prisma.adminVigentoConversation.update({ where: { id: owned }, data: { updatedAt: new Date() } })
  return owned
}

export async function latestAdminConversationId(): Promise<{ id: string; updatedAt: Date } | null> {
  if (!ADMIN_OWNER_PHONE) return null
  return prisma.adminVigentoConversation.findFirst({
    where: { adminPhone: ADMIN_OWNER_PHONE },
    orderBy: { updatedAt: 'desc' },
    select: { id: true, updatedAt: true },
  })
}

export async function deleteAdminConversation(id: string): Promise<boolean> {
  const owned = await ownedConversationId(id)
  if (!owned) return false
  await prisma.adminVigentoConversation.delete({ where: { id: owned } })
  return true
}
