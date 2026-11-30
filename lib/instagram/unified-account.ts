import type { Prisma } from '@prisma/client'
import type { InstagramOAuthConfig } from '@/lib/instagram/config'

export const UNIFIED_GRAPH_BASE = 'https://graph.facebook.com/v27.0'
export const UNIFIED_CHANNEL_ID = 'cmwvxy5jy0116eocka2efh6si'

export function readUnifiedInstagramAccountId(config: Prisma.JsonValue): string | undefined {
  const channel = config as Partial<InstagramOAuthConfig> | null
  return channel?.oauthProvider === 'UNIFIED' && /^\d+$/.test(channel.igUserId ?? '') ? channel.igUserId : undefined
}
