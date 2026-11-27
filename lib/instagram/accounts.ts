import type { ChannelType, Prisma } from '@prisma/client'

export type InstagramConnectChoice = { mode: 'add' } | { mode: 'reconnect'; channelId: string }

export const PRIMARY_CHANNEL_ACCOUNT = 'primary'
export const PRIVATE_INSTAGRAM_ACCOUNT_LIMIT = 4
export const PRIVATE_INSTAGRAM_MONTHLY_CHARGE_IRR = (PRIVATE_INSTAGRAM_ACCOUNT_LIMIT - 1) * 8_000_000

/** One workspace has one owner. The exact internal ID opts that owner in. */
export function hasMultipleInstagramAccounts(workspaceId: string): boolean {
  return !!workspaceId && workspaceId === process.env.INSTAGRAM_MULTI_ACCOUNT_WORKSPACE_ID?.trim()
}

export function instagramAccountCharge(workspaceId: string): number {
  return hasMultipleInstagramAccounts(workspaceId) ? PRIVATE_INSTAGRAM_MONTHLY_CHARGE_IRR : 0
}

export function extraInstagramAccounts(connected: number): number {
  return Math.max(0, connected - 1)
}

/** Older callers that have no channel selection continue to use the primary slot. */
export function instagramChannelFilter(channelId?: string | null) {
  return {
    type: 'INSTAGRAM' as const,
    ...(channelId ? { id: channelId } : { accountKey: PRIMARY_CHANNEL_ACCOUNT }),
  }
}

/** Meta uses different identifiers for Graph requests and webhook recipients. */
export function instagramAccountIds(config: unknown): string[] {
  const values = config as Record<string, unknown> | null
  return [values?.igUserId, values?.webhookIgId, values?.igBusinessAccountId, values?.pageId]
    .filter((id): id is string | number => typeof id === 'string' || typeof id === 'number')
    .map(String)
    .filter(Boolean)
}

/** Store extra-account threads separately while keeping existing primary keys intact. */
export function instagramThreadRef(accountKey: string | undefined, channelId: string, recipient: string): string {
  return recipient && accountKey && accountKey !== PRIMARY_CHANNEL_ACCOUNT ? `ig:${channelId}:${recipient}` : recipient
}

export function instagramRecipient(ref: string | null): { channelId: string | null; recipient: string | null } {
  const match = ref?.match(/^ig:([^:]+):(.+)$/)
  return match ? { channelId: match[1], recipient: match[2] } : { channelId: null, recipient: ref }
}

export function conversationChannelTarget(channel: ChannelType, externalId: string | null) {
  if (channel !== 'INSTAGRAM') return { recipient: externalId, filter: { type: channel } }
  const { channelId, recipient } = instagramRecipient(externalId)
  return { recipient, filter: instagramChannelFilter(channelId) }
}

export function instagramChargeInUsd(chargeIRR: number, usdToIRR: number | null): number | null {
  if (chargeIRR === 0) return 0
  return usdToIRR && usdToIRR > 0 ? Math.ceil(chargeIRR / usdToIRR * 100) / 100 : null
}

/** Disconnect locally while retaining the identity needed to recognize a reconnect. */
export function disconnectedInstagramConfig(config: Prisma.JsonValue) {
  const remaining = { ...(config as Prisma.JsonObject | null) }
  delete remaining.userTokenEnc
  delete remaining.userTokenExpiresAt
  delete remaining.pageTokenEnc
  delete remaining.botTokenEnc
  delete remaining.webhookToken
  return remaining
}

export function dashboardInstagramChannelFilter(workspaceId: string, channelId?: string | null) {
  return hasMultipleInstagramAccounts(workspaceId)
    ? { ...instagramChannelFilter(channelId), active: true }
    : { ...instagramChannelFilter(), ...(channelId ? { id: channelId } : {}) }
}
