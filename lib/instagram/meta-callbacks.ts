import { disconnectedInstagramConfig, hasMultipleInstagramAccounts, PRIMARY_CHANNEL_ACCOUNT } from '@/lib/instagram/accounts'
import type { Prisma } from '@prisma/client'
import { createHmac, timingSafeEqual } from 'node:crypto'
import { prisma } from '@/lib/prisma'
import { persistLog } from '@/lib/errors/capture'

/*
 * Meta's two account callbacks (App Dashboard → Instagram → App settings):
 *   Deauthorize callback   — the person removed Vigent from their Instagram;
 *   Data deletion request  — the person asked for their data to be deleted.
 * Both POST a form field `signed_request` = "<sig>.<payload>", base64url
 * encoded and signed with HMAC-SHA256 using the app secret.
 */

export interface SignedRequestPayload {
	user_id: string
	algorithm?: string
	issued_at?: number
}

function base64UrlDecode(value: string): Buffer {
	return Buffer.from(value.replace(/-/g, '+').replace(/_/g, '/'), 'base64')
}

function appSecrets(): string[] {
	return [process.env.INSTAGRAM_APP_SECRET, process.env.META_APP_SECRET]
		.map((secret) => secret?.trim())
		.filter((secret): secret is string => Boolean(secret))
}

/** The verified payload, or null when the signature or shape is wrong. */
export function parseSignedRequest(signedRequest: string, secrets = appSecrets()): SignedRequestPayload | null {
	const [encodedSig, encodedPayload] = signedRequest.split('.', 2)
	if (!encodedSig || !encodedPayload || !secrets.length) return null
	const signature = base64UrlDecode(encodedSig)
	const verified = secrets.some((secret) => {
		const expected = createHmac('sha256', secret).update(encodedPayload).digest()
		return expected.length === signature.length && timingSafeEqual(expected, signature)
	})
	if (!verified) return null
	try {
		const payload = JSON.parse(base64UrlDecode(encodedPayload).toString('utf8')) as Record<string, unknown>
		if (payload.algorithm && String(payload.algorithm).toUpperCase() !== 'HMAC-SHA256') return null
		const userId = payload.user_id
		if (typeof userId !== 'string' && typeof userId !== 'number') return null
		return { user_id: String(userId), algorithm: payload.algorithm as string | undefined, issued_at: payload.issued_at as number | undefined }
	} catch {
		return null
	}
}

/** Reads `signed_request` from a form-encoded (or JSON) callback body. */
export async function readSignedRequest(req: Request): Promise<string | null> {
	const type = req.headers.get('content-type') ?? ''
	try {
		if (type.includes('application/json')) {
			const body = (await req.json()) as { signed_request?: unknown }
			return typeof body.signed_request === 'string' ? body.signed_request : null
		}
		const form = await req.formData()
		const value = form.get('signed_request')
		return typeof value === 'string' ? value : null
	} catch {
		return null
	}
}

const ID_FIELDS = ['igUserId', 'webhookIgId', 'igBusinessAccountId', 'pageId'] as const

/** Instagram channels connected with this Instagram user id. */
async function channelsForInstagramUser(userId: string) {
	const channels = await prisma.agentChannel.findMany({
		where: {
			type: 'INSTAGRAM',
			OR: ID_FIELDS.map((field) => ({ config: { path: [field], equals: userId } })),
		},
		select: { id: true, agentId: true, accountKey: true, config: true, agent: { select: { workspaceId: true } } },
	})
	if (channels.length) return channels
	// JSON `equals` is type-sensitive (a number stored vs a string sent): compare as strings.
	const all = await prisma.agentChannel.findMany({
		where: { type: 'INSTAGRAM' },
		select: { id: true, agentId: true, accountKey: true, config: true, agent: { select: { workspaceId: true } } },
	})
	return all.filter((channel) => {
		const config = (channel.config ?? {}) as Record<string, unknown>
		return ID_FIELDS.some((field) => config[field] != null && String(config[field]) === userId)
	})
}

/** Deauthorize: drop the connection and its stored tokens. Conversations stay with the business. */
export async function deauthorizeInstagramUser(userId: string): Promise<number> {
	const channels = await channelsForInstagramUser(userId)
	const removeIds: string[] = []
	for (const channel of channels) {
		if (!hasMultipleInstagramAccounts(channel.agent.workspaceId)) {
			removeIds.push(channel.id)
			continue
		}
		await prisma.agentChannel.updateMany({
			where: { id: channel.id, config: { equals: channel.config as Prisma.InputJsonValue } },
			data: { active: false, config: disconnectedInstagramConfig(channel.config) as Prisma.InputJsonObject },
		})
	}
	if (removeIds.length) await prisma.agentChannel.deleteMany({ where: { id: { in: removeIds } } })
	await persistLog('info', 'instagram:deauthorize', 'Instagram user removed the app; connection removed', {
		metadata: { igUserId: userId, channels: channels.length },
	})
	return channels.length
}

/**
 * Data deletion: delete the connection (tokens, profile) and the Instagram
 * conversations it brought in (messages cascade with them). Returns the
 * confirmation code Meta shows the person.
 */
export async function deleteInstagramUserData(userId: string): Promise<{ confirmationCode: string; channels: number; conversations: number }> {
	const channels = await channelsForInstagramUser(userId)
	let conversations = 0
	for (const channel of channels) {
		const extraAccount = channel.accountKey && channel.accountKey !== PRIMARY_CHANNEL_ACCOUNT
		const threadFilter = extraAccount
			? { externalId: { startsWith: `ig:${channel.id}:` } }
			: { OR: [{ externalId: null }, { NOT: { externalId: { startsWith: 'ig:' } } }] }
		const deleted = await prisma.conversation.deleteMany({
			where: { agentId: channel.agentId, channel: 'INSTAGRAM', ...threadFilter },
		})
		conversations += deleted.count
	}
	if (channels.length) await prisma.agentChannel.deleteMany({ where: { id: { in: channels.map((c) => c.id) } } })
	const confirmationCode = createHmac('sha256', appSecrets()[0] ?? 'vigent')
		.update(`${userId}:${Date.now()}`)
		.digest('hex')
		.slice(0, 16)
		.toUpperCase()
	await persistLog('info', 'instagram:data-deletion', 'Instagram data deletion request completed', {
		metadata: { igUserId: userId, confirmationCode, channels: channels.length, conversations },
	})
	return { confirmationCode, channels: channels.length, conversations }
}
