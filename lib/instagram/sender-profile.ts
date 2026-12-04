import { UNIFIED_GRAPH_BASE, readUnifiedInstagramAccountId } from '@/lib/instagram/unified-account'
import type { Prisma } from '@prisma/client'
import { readPageToken, readUserToken } from '@/lib/instagram/config'

/**
 * Fetch the DM sender's profile (name, username, avatar, follower count).
 *
 * Meta's Instagram User Profile API accepts the Instagram-scoped sender ID
 * from a messaging webhook after that user has consented by messaging the
 * connected professional account. The returned `profile_pic` URL expires in a
 * few days, so callers must be able to request it again.
 *
 * Instagram User Access Tokens
 * Instagram User Access Tokens (from "Instagram API with Instagram Login")
 * ONLY work on `graph.instagram.com`. Sending them to `graph.facebook.com`
 * returns 401 "Cannot parse access token" — the token is valid, just on the
 * wrong host. So we go DIRECTLY to graph.instagram.com and skip the 8 wasted
 * facebook.com attempts that the old code did.
 *
 * The scoped ID must belong to a user who interacted with the same professional
 * account represented by the token; blocked users or users without messaging
 * consent are expected to return no profile.
 */
export async function fetchInstagramSenderProfile(
	channelConfig: Prisma.JsonValue,
	senderId: string,
): Promise<{ name?: string; username?: string; avatarUrl?: string; followers?: number } | null> {
	if (!senderId || senderId.startsWith('comment:')) return null

	const unified = !!readUnifiedInstagramAccountId(channelConfig)
	const userToken = unified ? readPageToken(channelConfig) : readUserToken(channelConfig)
	if (!userToken) return null

	// Try a few field combinations on graph.instagram.com (the ONLY host that
	// accepts IG User Tokens). Different API versions expose different field
	// names, so we try the most common ones.
	// `follower_count` comes first: Meta's User Profile API returns it with the
	// rest; a host that refuses the field falls through to the older sets.
	const fieldSets = [
		'name,username,profile_pic,follower_count',
		'name,username,profile_pic',
		'name,username,profile_picture_url',
		'username,profile_picture_url',
		'username,name',
	]

	for (const fields of fieldSets) {
		try {
			const base = unified ? UNIFIED_GRAPH_BASE : 'https://graph.instagram.com/v21.0'
			const url = `${base}/${senderId}?fields=${fields}`
			const res = await fetch(url, {
				headers: { Authorization: `Bearer ${userToken}` },
				signal: AbortSignal.timeout(7_000),
			})
			const bodyText = await res.text().catch(() => '')
			if (!res.ok) continue
			let json: Record<string, unknown>
			try {
				json = JSON.parse(bodyText) as Record<string, unknown>
			} catch {
				continue
			}
			if (json.error) continue
			const name = typeof json.name === 'string' ? json.name : undefined
			const username = typeof json.username === 'string' ? json.username : undefined
			const avatarUrl =
				(typeof json.profile_pic === 'string' ? json.profile_pic : undefined) ??
				(typeof json.profile_picture_url === 'string' ? json.profile_picture_url : undefined)
			const followers =
				typeof json.follower_count === 'number' && Number.isFinite(json.follower_count) && json.follower_count >= 0
					? Math.round(json.follower_count)
					: undefined
			if (name || username || avatarUrl) {
				return { name, username, avatarUrl, followers }
			}
		} catch {}
	}

	return null
}
