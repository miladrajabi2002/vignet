import type { ChannelType } from '@prisma/client'
import { displayPhone } from '@/lib/phone'

/**
 * Resolve the best display name for a contact across channels.
 *
 * Why this exists: Instagram DM webhooks only carry the sender's PSID (no
 * username, name, or avatar). Meta's API doesn't let us fetch another user's
 * profile with an Instagram User Token. So for Instagram DMs, the contact's
 * `name`, `instagramUsername`, etc. are all null until the visitor types their
 * name in the chat (which `extractIdentity` picks up). Without a fallback,
 * these contacts show as "ناشناس" everywhere — confusing and unprofessional.
 *
 * This helper provides a per-channel fallback ("کاربر اینستاگرام", etc.) so the
 * operator always sees something meaningful instead of "ناشناس".
 *
 * For Telegram/Bale/Rubika the webhook already carries the full name + @handle,
 * so this fallback is rarely needed there — but it's a safe last resort.
 */
const PLACEHOLDER_NAMES = new Set(['none', 'null', 'undefined', 'n/a', 'nan'])

/**
 * Some channels hand over a literal placeholder ("None", "null") as the
 * profile name. Treat those as "no name" so the list falls back to the
 * handle or the per-channel label instead of printing the raw value.
 */
export function cleanContactName(name?: string | null): string | null {
	const trimmed = name?.trim()
	if (!trimmed || PLACEHOLDER_NAMES.has(trimmed.toLowerCase())) return null
	return trimmed
}

const VISITOR_CHANNELS = new Set<ChannelType>(['WEB_WIDGET', 'CHAT_LINK'])

/** Soft letter-avatar tones, ink and gold family; one per visitor, always the same. */
const VISITOR_TONES = [
	{ bg: '#f3e7c4', fg: '#5f4400' },
	{ bg: '#e7e5df', fg: '#3f3c36' },
	{ bg: '#fde2d4', fg: '#8a3b12' },
	{ bg: '#dbeee3', fg: '#1f5b3a' },
	{ bg: '#dfe8f3', fg: '#28466b' },
	{ bg: '#efe0ef', fg: '#6b2f6b' },
	{ bg: '#f6ecd0', fg: '#6b5310' },
	{ bg: '#e2ecec', fg: '#2c5555' },
] as const

function hash(seed: string): number {
	let h = 0x811c9dc5
	for (let i = 0; i < seed.length; i++) {
		h ^= seed.charCodeAt(i)
		h = Math.imul(h, 0x01000193)
	}
	return h >>> 0
}

export type VisitorIdentity = { label: string; initial: string; tone: { bg: string; fg: string } }

/**
 * A site-widget or chat-link visitor who left no name or number: instead of
 * «کاربر ناشناس» they get a stable label («بازدیدکنندهٔ سایت ۴۲۷۱») and a
 * letter avatar in a colour of their own, so the same visitor is recognisable
 * across the inbox, the conversation and the contacts list. The number comes
 * from the seed (the contact id, else the visitor's session id), not a
 * counter: it never changes and needs no column. Other channels always carry
 * a name or handle, so they keep theirs.
 */
export function visitorIdentity(params: {
	channel?: ChannelType | null
	name?: string | null
	phone?: string | null
	seed?: string | null
	locale: 'fa' | 'en'
}): VisitorIdentity | null {
	const { channel, seed, locale } = params
	if (!channel || !VISITOR_CHANNELS.has(channel) || !seed) return null
	if (cleanContactName(params.name) || displayPhone(params.phone)) return null
	const h = hash(seed)
	const number = 1000 + (h % 9000)
	const fa = locale === 'fa'
	const shown = fa ? number.toLocaleString('fa-IR', { useGrouping: false }) : String(number)
	const site = channel === 'WEB_WIDGET'
	return {
		label: fa ? `${site ? 'بازدیدکنندهٔ سایت' : 'بازدیدکنندهٔ چت‌لینک'} ${shown}` : `${site ? 'Site visitor' : 'Chat link visitor'} ${shown}`,
		initial: fa ? (site ? 'س' : 'چ') : (site ? 'S' : 'C'),
		tone: VISITOR_TONES[(h >>> 8) % VISITOR_TONES.length],
	}
}

export function contactDisplayName(params: {
	name?: string | null
	phone?: string | null
	handle?: string | null
	channel?: ChannelType | null
	channelId?: string | null
	anonymousLabel: string
	/** Site and chat-link visitors: what keeps their number stable (see visitorIdentity). */
	visitorSeed?: string | null
	locale: 'fa' | 'en'
}): string {
	const { phone, handle, channel, channelId, anonymousLabel } = params
	const name = cleanContactName(params.name)
	if (name) return name
	const formattedPhone = displayPhone(phone)
	if (formattedPhone) return formattedPhone
	if (handle && handle.trim()) return handle.trim()
	const visitor = visitorIdentity({ channel, name, phone, seed: params.visitorSeed, locale: params.locale })
	if (visitor) return visitor.label
	// Per-channel fallback when we at least know the platform (i.e. the
	// contact exists on that channel even without a display name).
	if (channelId) {
		const en = params.locale === 'en'
		switch (channel) {
			case 'INSTAGRAM':
				return en ? 'Instagram user' : 'کاربر اینستاگرام'
			case 'TELEGRAM':
				return en ? 'Telegram user' : 'کاربر تلگرام'
			case 'BALE':
				return en ? 'Bale user' : 'کاربر بله'
			case 'RUBIKA':
				return en ? 'Rubika user' : 'کاربر روبیکا'
			case 'WHATSAPP':
				return en ? 'WhatsApp user' : 'کاربر واتساپ'
			case 'WEB_WIDGET':
				return en ? 'Site visitor' : 'بازدیدکنندهٔ سایت'
			case 'CHAT_LINK':
				return en ? 'Chat link visitor' : 'بازدیدکنندهٔ چت‌لینک'
			default:
				return anonymousLabel
		}
	}
	return anonymousLabel
}

/**
 * Pick the per-channel handle (username) for a contact, given the conversation
 * channel. Returns null when the contact has no handle on that channel.
 */
export function channelHandleFor(params: {
	channel: ChannelType | null
	telegramUsername?: string | null
	baleUsername?: string | null
	rubikaUsername?: string | null
	whatsappName?: string | null
	instagramUsername?: string | null
}): string | null {
	switch (params.channel) {
		case 'INSTAGRAM':
			return params.instagramUsername ?? null
		case 'TELEGRAM':
			return params.telegramUsername ?? null
		case 'BALE':
			return params.baleUsername ?? null
		case 'RUBIKA':
			return params.rubikaUsername ?? null
		case 'WHATSAPP':
			return params.whatsappName ?? null
		default:
			return null
	}
}

/**
 * Pick the per-channel avatar URL for a contact, given the conversation
 * channel. Returns null when the contact has no avatar on that channel.
 */
export function channelAvatarFor(params: {
	channel: ChannelType | null
	telegramAvatarUrl?: string | null
	baleAvatarUrl?: string | null
	rubikaAvatarUrl?: string | null
	whatsappAvatarUrl?: string | null
	instagramAvatarUrl?: string | null
}): string | null {
	switch (params.channel) {
		case 'INSTAGRAM':
			return params.instagramAvatarUrl ?? null
		case 'TELEGRAM':
			return params.telegramAvatarUrl ?? null
		case 'BALE':
			return params.baleAvatarUrl ?? null
		case 'RUBIKA':
			return params.rubikaAvatarUrl ?? null
		case 'WHATSAPP':
			return params.whatsappAvatarUrl ?? null
		default:
			return null
	}
}
