import type { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { toEnglishDigits } from '@/lib/phone'

/** Separators people type inside an amount or a phone: space, comma, dot, plus, dash, Arabic thousands and comma. */
const AMOUNT_SEPARATORS = new Set([' ', ',', '.', '+', '-', '٬', '،', '٫'])

/**
 * The payments page's search (owner's pick P4-A): a customer's name, phone or
 * handle, the order code, the payment's description, or its amount in tomans.
 * Every branch stays inside the workspace; the customer match goes through
 * the workspace's own contacts and conversations.
 */
export async function paymentSearchWhere(workspaceId: string, query: string): Promise<Prisma.CardPaymentWhereInput> {
	const text = query.trim().slice(0, 120)
	const ascii = toEnglishDigits(text)
	const code = ascii.startsWith('#') ? ascii.slice(1).trim() : ascii
	const compact = [...ascii].filter((char) => !AMOUNT_SEPARATORS.has(char)).join('')
	const amount = compact.length > 0 && compact.length <= 12 && [...compact].every((char) => char >= '0' && char <= '9') ? Number(compact) : null
	const or: Prisma.CardPaymentWhereInput[] = [
		{ customerName: { contains: text, mode: 'insensitive' } },
		{ description: { contains: text, mode: 'insensitive' } },
	]
	if (code) or.push({ reference: { contains: code, mode: 'insensitive' } })
	if (amount) or.push({ baseAmount: amount }, { payAmount: amount })

	const handle = text.startsWith('@') ? text.slice(1) : text
	// Phones are kept as 09… (older rows +989…): match on the digits after 0 or 98.
	const phoneCore = compact.startsWith('0098') ? compact.slice(4) : compact.startsWith('98') && compact.length >= 12 ? compact.slice(2) : compact.startsWith('0') ? compact.slice(1) : compact
	const contacts = await prisma.contact.findMany({
		where: {
			workspaceId,
			OR: [
				{ name: { contains: text, mode: 'insensitive' } },
				...(amount && phoneCore.length >= 4 ? [{ phone: { contains: phoneCore } }] : []),
				{ telegramUsername: { contains: handle, mode: 'insensitive' } },
				{ instagramUsername: { contains: handle, mode: 'insensitive' } },
				{ whatsappName: { contains: text, mode: 'insensitive' } },
			],
		},
		select: { id: true },
		take: 50,
	})
	if (contacts.length) {
		const conversations = await prisma.conversation.findMany({
			where: { workspaceId, contactId: { in: contacts.map((contact) => contact.id) } },
			select: { id: true },
			take: 200,
		})
		if (conversations.length) or.push({ conversationId: { in: conversations.map((conversation) => conversation.id) } })
	}
	return { OR: or }
}
