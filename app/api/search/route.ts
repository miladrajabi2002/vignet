import { NextResponse } from 'next/server'
import type { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { getCurrentUser } from '@/lib/session'
import { searchVariants } from '@/lib/search/persian'
import { contactAvatarSrc } from '@/lib/crm/avatar'
import { channelAvatarFor } from '@/lib/crm/display'

export const dynamic = 'force-dynamic'

const SEARCH_CONTACT = {
	id: true,
	name: true,
	phone: true,
	telegramAvatarUrl: true,
	baleAvatarUrl: true,
	rubikaAvatarUrl: true,
	whatsappAvatarUrl: true,
	instagramAvatarUrl: true,
} as const

/** The customer's photo on the conversation's app, as the inbox shows it. */
function avatarOf(channel: Parameters<typeof channelAvatarFor>[0]['channel'], contact: Prisma.ContactGetPayload<{ select: typeof SEARCH_CONTACT }> | null): string | null {
	if (!contact) return null
	return contactAvatarSrc({ contactId: contact.id, channel, rawUrl: channelAvatarFor({ channel, ...contact }) })
}

/*
 * The panel's global search (⌘K in the top bar): customers, conversations and
 * orders of the signed-in workspace. Persian-aware: «ي/ك» and Persian, Arabic
 * or Latin digits all match (lib/search/persian.ts). Five of each at most.
 */
const LIMIT = 5

export async function GET(request: Request) {
	const user = await getCurrentUser()
	if (!user) return NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401 })

	const q = new URL(request.url).searchParams.get('q')?.trim().slice(0, 80) ?? ''
	if (q.length < 2) return NextResponse.json({ contacts: [], conversations: [], orders: [] })
	const variants = searchVariants(q).slice(0, 4)
	const workspaceId = user.workspaceId
	const any = <T,>(make: (v: string) => T) => variants.map(make)

	const contactMatch: Prisma.ContactWhereInput[] = [
		...any((v): Prisma.ContactWhereInput => ({ name: { contains: v, mode: 'insensitive' } })),
		...any((v): Prisma.ContactWhereInput => ({ phone: { contains: v } })),
		...any((v): Prisma.ContactWhereInput => ({ instagramUsername: { contains: v.replace(/^@/, ''), mode: 'insensitive' } })),
		...any((v): Prisma.ContactWhereInput => ({ telegramUsername: { contains: v.replace(/^@/, ''), mode: 'insensitive' } })),
	]

	const [contacts, byContact, byMessage, orders] = await Promise.all([
		prisma.contact.findMany({
			where: { workspaceId, OR: contactMatch },
			orderBy: { lastActivityAt: { sort: 'desc', nulls: 'last' } },
			take: LIMIT,
			select: { id: true, name: true, phone: true, instagramUsername: true, telegramUsername: true, stage: true },
		}),
		prisma.conversation.findMany({
			where: { workspaceId, deletedAt: null, isPlayground: false, contact: { OR: contactMatch } },
			orderBy: { updatedAt: 'desc' },
			take: LIMIT,
			select: { id: true, channel: true, status: true, updatedAt: true, contact: { select: SEARCH_CONTACT } },
		}),
		prisma.message.findMany({
			// Recent messages only: a content scan over years of chat would be slow.
			where: { createdAt: { gte: new Date(Date.now() - 180 * 86_400_000) }, conversation: { workspaceId, deletedAt: null, isPlayground: false }, OR: any((v) => ({ content: { contains: v, mode: 'insensitive' as const } })) },
			orderBy: { createdAt: 'desc' },
			take: LIMIT * 2,
			select: { content: true, conversationId: true, conversation: { select: { id: true, channel: true, status: true, updatedAt: true, contact: { select: SEARCH_CONTACT } } } },
		}),
		prisma.orderDraft.findMany({
			where: {
				workspaceId,
				submittedAt: { not: null },
				OR: [
					...any((v): Prisma.OrderDraftWhereInput => ({ code: { contains: v, mode: 'insensitive' } })),
					...any((v): Prisma.OrderDraftWhereInput => ({ customerName: { contains: v, mode: 'insensitive' } })),
					...any((v): Prisma.OrderDraftWhereInput => ({ customerPhone: { contains: v } })),
				],
			},
			orderBy: { submittedAt: 'desc' },
			take: LIMIT,
			select: { id: true, code: true, number: true, customerName: true, total: true, status: true, conversationId: true },
		}).catch(() => []),
	])

	const seen = new Set<string>()
	const conversations = [
		...byContact.map((c) => ({ id: c.id, channel: c.channel, status: c.status, name: c.contact?.name || c.contact?.phone || null, avatar: avatarOf(c.channel, c.contact), snippet: null as string | null, at: c.updatedAt })),
		...byMessage.map((m) => ({ id: m.conversation.id, channel: m.conversation.channel, status: m.conversation.status, name: m.conversation.contact?.name || m.conversation.contact?.phone || null, avatar: avatarOf(m.conversation.channel, m.conversation.contact), snippet: m.content.slice(0, 120), at: m.conversation.updatedAt })),
	].filter((c) => (seen.has(c.id) ? false : (seen.add(c.id), true))).slice(0, LIMIT)

	return NextResponse.json({
		contacts: contacts.map((c) => ({ id: c.id, name: c.name, phone: c.phone, handle: c.instagramUsername ? `@${c.instagramUsername}` : c.telegramUsername ? `@${c.telegramUsername}` : null, stage: c.stage })),
		conversations,
		orders: orders.map((o) => ({ id: o.id, code: o.code, number: o.number, name: o.customerName, total: o.total, status: o.status, conversationId: o.conversationId })),
	})
}
