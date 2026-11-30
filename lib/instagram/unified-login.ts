import { UNIFIED_CHANNEL_ID, UNIFIED_GRAPH_BASE } from '@/lib/instagram/unified-account'
import { encrypt } from '@/lib/crypto'
import { isPlatformOwnerPhone } from '@/lib/admin/owner'
import type { SessionUser } from '@/lib/session'
import { type InstagramOAuthConfig } from '@/lib/instagram/config'
import type { InstagramConnectChoice } from '@/lib/instagram/accounts'
import { newWebhookToken } from '@/lib/channels/config'

const APP_ID = '1401291469741998'
const USERNAME = 'vigent.ir'
const NATIVE_ID = '17841473935194423'
const INSTAGRAM_LOGIN_ID = '27872143992410439'
export const UNIFIED_CALLBACK_URL = 'https://vigent.me/api/instagram/oauth/callback'
export const UNIFIED_WEBHOOK_URL = 'https://vigent.me/api/webhook/instagram'

export function isUnifiedInstagramTarget(user: SessionUser, choice?: InstagramConnectChoice): boolean {
  if (user.impersonatedByAdmin || choice?.mode === 'add') return false
  if (user.id === process.env.INSTAGRAM_UNIFIED_PILOT_USER_ID?.trim()) return true
  return choice?.channelId === UNIFIED_CHANNEL_ID && user.platformRole === 'ADMIN' &&
    isPlatformOwnerPhone(user.phone)
}

export function getUnifiedAppSecret(): string | undefined {
  const secret = process.env.INSTAGRAM_UNIFIED_APP_SECRET?.trim()
  return secret && ![process.env.INSTAGRAM_APP_SECRET, process.env.META_APP_SECRET].includes(secret) ? secret : undefined
}

export function getUnifiedConfigId(): string | undefined {
  const id = process.env.INSTAGRAM_UNIFIED_CONFIG_ID?.trim()
  return id && /^\d+$/.test(id) ? id : undefined
}

export function buildUnifiedInstagramAuthUrl(state: string, configId: string): string {
  const url = new URL('https://www.facebook.com/dialog/oauth')
  url.search = new URLSearchParams({
    client_id: APP_ID,
    config_id: configId,
    display: 'popup',
    override_default_response_type: 'true',
    redirect_uri: UNIFIED_CALLBACK_URL,
    response_type: 'code',
    state,
    prompt: 'login',
  }).toString()
  return url.toString()
}

async function graph<T>(path: string, token?: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(`${UNIFIED_GRAPH_BASE}/${path}`, {
    ...init,
    headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(8_000),
  })
  if (!response.ok) throw new Error(`Unified Instagram API returned ${response.status}`)
  return response.json() as Promise<T>
}

export async function connectUnifiedInstagram(code: string): Promise<{ accountId: string; token: string; config: InstagramOAuthConfig } | null> {
  const secret = getUnifiedAppSecret()
  if (!secret) throw new Error('Unified Instagram app is not configured')
  const params = new URLSearchParams({ client_id: APP_ID, client_secret: secret, code })
  const authorization = await graph<{ access_token?: string; expires_in?: number }>(`oauth/access_token?${params}`)
  const token = authorization.access_token
  if (!token) throw new Error('Missing Unified Instagram access token')
  const accounts = await graph<{ data?: { id: string; username: string }[]; paging?: { next?: string } }>('me/assigned_instagram_accounts?fields=id,username', token)
  const account = accounts.data?.[0]
  if (accounts.data?.length !== 1 || accounts.paging?.next || account?.username?.toLowerCase() !== USERNAME ||
    ![NATIVE_ID, INSTAGRAM_LOGIN_ID].includes(account.id)) return null

  const profile = await graph<{ username?: string; profile_picture_url?: string; followers_count?: number; biography?: string }>(
    `${account.id}?fields=username,profile_picture_url,followers_count,biography`, token,
  )
  if (profile.username?.toLowerCase() !== USERNAME) return null
  const expiresIn = authorization.expires_in ?? 0
  const config: InstagramOAuthConfig = {
    mode: 'OAUTH', oauthProvider: 'UNIFIED', webhookToken: newWebhookToken(),
    pageTokenEnc: encrypt(token), igUserId: account.id, webhookIgId: NATIVE_ID, botUsername: USERNAME,
    ...(expiresIn > 0 ? { userTokenExpiresAt: new Date(Date.now() + expiresIn * 1000).toISOString() } : {}),
    igProfilePictureUrl: profile.profile_picture_url, igFollowersCount: profile.followers_count, igBiography: profile.biography,
  }
  return { accountId: account.id, token, config }
}

export async function subscribeUnifiedInstagram(accountId: string, token: string): Promise<boolean> {
  const subscribe = (fields: string) => graph<{ success?: boolean }>(`${accountId}/subscribed_apps`, token, {
    method: 'POST', body: new URLSearchParams({ subscribed_fields: fields }),
  }).catch(() => null)
  if ((await subscribe('messages,messaging_postbacks,comments,mentions,messaging_seen'))?.success) return true
  return (await subscribe('messages'))?.success === true
}

export async function unsubscribeUnifiedInstagram(accountId: string, token: string): Promise<boolean> {
  return (await graph<{ success?: boolean }>(`${accountId}/subscribed_apps`, token, { method: 'DELETE' }).catch(() => null))?.success === true
}
