import type { ChannelType } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { contactAvatarSrc } from '@/lib/crm/avatar'
import { channelAvatarFor, channelHandleFor, contactDisplayName } from '@/lib/crm/display'
import { tehranDayStart } from '@/lib/dashboard/overview'

export type TodayFace = { id: string; who: string; src: string | null; channel: ChannelType }

/**
 * The people behind today's conversations, newest first, for the overview's
 * «گفتگوهای امروز» card (artifact «پنل طلایی» · note 17): their profile
 * picture when the app gives one, otherwise the first letter of the name.
 */
export async function loadTodayFaces(workspaceId: string, now: Date, locale: 'fa' | 'en', take = 8): Promise<TodayFace[]> {
	const rows = await prisma.conversation.findMany({
		where: { workspaceId, lastMessageAt: { gte: tehranDayStart(now) } },
		orderBy: { lastMessageAt: 'desc' },
		take,
		select: {
			id: true,
			channel: true,
			contact: {
				select: {
					id: true, name: true, phone: true, telegramUsername: true, baleUsername: true, rubikaUsername: true, whatsappName: true,
					instagramUsername: true, instagramAvatarUrl: true, telegramAvatarUrl: true, baleAvatarUrl: true, rubikaAvatarUrl: true, whatsappAvatarUrl: true,
				},
			},
		},
	}).catch(() => [])
	return rows.map((row) => {
		const contact = row.contact
		const handle = channelHandleFor({
			channel: row.channel,
			telegramUsername: contact?.telegramUsername,
			baleUsername: contact?.baleUsername,
			rubikaUsername: contact?.rubikaUsername,
			whatsappName: contact?.whatsappName,
			instagramUsername: contact?.instagramUsername,
		})
		const raw = channelAvatarFor({
			channel: row.channel,
			telegramAvatarUrl: contact?.telegramAvatarUrl,
			baleAvatarUrl: contact?.baleAvatarUrl,
			rubikaAvatarUrl: contact?.rubikaAvatarUrl,
			whatsappAvatarUrl: contact?.whatsappAvatarUrl,
			instagramAvatarUrl: contact?.instagramAvatarUrl,
		})
		return {
			id: row.id,
			channel: row.channel,
			who: contactDisplayName({ name: contact?.name, phone: contact?.phone, handle, channel: row.channel, channelId: contact ? row.channel : null, anonymousLabel: '؟', locale }),
			src: raw ? contactAvatarSrc({ contactId: contact?.id, channel: row.channel, rawUrl: raw }) : null,
		}
	})
}
