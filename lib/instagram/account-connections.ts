import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { checkChannelConnectAllowed, checkWorkspaceActive } from '@/lib/billing/entitlements'
import {
  hasMultipleInstagramAccounts,
  instagramAccountIds,
  PRIVATE_INSTAGRAM_ACCOUNT_LIMIT,
  PRIMARY_CHANNEL_ACCOUNT,
  type InstagramConnectChoice,
} from '@/lib/instagram/accounts'

async function hasInstagramSlot(db: Pick<typeof prisma, 'agentChannel'>, workspaceId: string) {
  const connected = await db.agentChannel.count({
    where: { type: 'INSTAGRAM', active: true, agent: { workspaceId } },
  })
  return connected < PRIVATE_INSTAGRAM_ACCOUNT_LIMIT
}

export async function checkInstagramConnection(workspaceId: string, agentId: string, needsSlot = false) {
  if (hasMultipleInstagramAccounts(workspaceId)) {
    if (needsSlot && !await hasInstagramSlot(prisma, workspaceId)) {
      return { allowed: false, reason: 'INSTAGRAM_ACCOUNT_LIMIT' } as const
    }
    const otherAccount = await prisma.agentChannel.findFirst({
      where: { type: 'INSTAGRAM', active: true, agent: { workspaceId } },
      select: { id: true },
    })
    if (otherAccount) {
      const access = await checkWorkspaceActive(workspaceId)
      if (!access.allowed) return access
      if (access.plan === 'TRIAL') return { allowed: false, reason: 'SUBSCRIPTION_EXPIRED' } as const
      return access
    }
  }
  return checkChannelConnectAllowed(workspaceId, { kind: 'AGENT_CHANNEL', agentId, type: 'INSTAGRAM' })
}

type ConnectionInput = {
  agentId: string
  workspaceId: string
  choice?: InstagramConnectChoice
  providerId: string
  config: Prisma.InputJsonObject
  webhookUrl: string
}

type ConnectionError = 'account_in_use' | 'account_mismatch' | 'primary_reconnect_required' | 'instagram_account_limit'
type ChannelConfig = { id: string; accountKey: string; config: Prisma.JsonValue; active: boolean }
type ConnectionTarget =
  | { ok: false; error: ConnectionError }
  | { ok: true; primaryExists: boolean; previous?: ChannelConfig; sameAccount: boolean }
type SavedConnection =
  | { ok: false; error: ConnectionError }
  | { ok: true; channel: Pick<ChannelConfig, 'id' | 'accountKey'>; replacedConfig: Prisma.JsonValue }

async function resolveConnection(
  db: Pick<typeof prisma, 'agentChannel' | '$queryRaw'>,
  { agentId, workspaceId, choice, config, providerId }: ConnectionInput,
): Promise<ConnectionTarget> {
  const multiple = hasMultipleInstagramAccounts(workspaceId)
  const ids = [...new Set([providerId, ...instagramAccountIds(config)])]
  const duplicate = await db.$queryRaw<Array<{ id: string }>>`
    SELECT "id" FROM "AgentChannel"
    WHERE "type" = 'INSTAGRAM' AND "active" = true AND "agentId" <> ${agentId}
      AND (ARRAY[${Prisma.join(ids)}]::text[] && ARRAY[
        "config"->>'igUserId', "config"->>'webhookIgId',
        "config"->>'igBusinessAccountId', "config"->>'pageId'
      ])
    LIMIT 1
  `
  if (duplicate.length) return { ok: false, error: 'account_in_use' }

  const owned = await db.agentChannel.findMany({
    where: { agentId, type: 'INSTAGRAM' },
    select: { id: true, accountKey: true, config: true, active: true },
  })
  const matches = (row: ChannelConfig) =>
    instagramAccountIds(row.config).some((id) => ids.includes(id))
  const primary = owned.find((row) => row.accountKey === PRIMARY_CHANNEL_ACCOUNT)
  let previous = primary
  if (multiple && choice?.mode === 'add') previous = owned.find(matches)
  const reconnecting = choice?.mode === 'reconnect'
  if (reconnecting) {
    previous = multiple ? owned.find((row) => row.id === choice.channelId) : primary
    if (previous?.id !== choice.channelId) return { ok: false, error: 'account_mismatch' }
  }
  const primaryNeedsIdentity = !!primary && !instagramAccountIds(primary.config).length
  if (multiple && choice?.mode === 'add' && !previous && primaryNeedsIdentity) {
    return { ok: false, error: 'primary_reconnect_required' }
  }

  const previousUsername = (primary?.config as Prisma.JsonObject | null)?.botUsername
  const matchesLegacyUsername = typeof previousUsername !== 'string' || !previousUsername
    || (typeof config.botUsername === 'string' && previousUsername.toLowerCase() === config.botUsername.toLowerCase())
  const identifyingPrimary = primaryNeedsIdentity && previous === primary && !owned.some(matches)
    && (multiple || !reconnecting || matchesLegacyUsername)
  const sameAccount = !!previous && (matches(previous) || identifyingPrimary)
  if (!sameAccount && (reconnecting || (previous && (multiple || config.oauthProvider === 'UNIFIED')))) {
    return { ok: false, error: 'account_mismatch' }
  }
  if (multiple && !previous?.active && !await hasInstagramSlot(db, workspaceId)) {
    return { ok: false, error: 'instagram_account_limit' }
  }
  return { ok: true, primaryExists: !!primary, previous, sameAccount }
}

/** Validate the selected identity before making the Meta webhook request. */
export function validateInstagramConnection(input: ConnectionInput) {
  return resolveConnection(prisma, input)
}

/** A second check under the database lock closes the gap between concurrent OAuth returns. */
export async function saveInstagramConnection(input: ConnectionInput): Promise<SavedConnection> {
  const { agentId, providerId, webhookUrl } = input
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('instagram-account-connections'))`
    const target = await resolveConnection(tx, input)
    if (!target.ok) return target

    const { previous, sameAccount, primaryExists } = target
    const config = { ...input.config } as Record<string, Prisma.InputJsonValue | null>
    const oldConfig = previous?.config as Prisma.JsonObject | null | undefined
    if (sameAccount) {
      for (const key of ['settings', 'automationSettings', 'ignoredWebhookIds']) {
        const value = oldConfig?.[key]
        if (value != null) config[key] = value
      }
    } else if (previous) {
      const ignored = Array.isArray(oldConfig?.ignoredWebhookIds) ? oldConfig.ignoredWebhookIds.map(String) : []
      config.ignoredWebhookIds = [...new Set([...ignored, ...instagramAccountIds(previous.config)])].slice(-10)
    }
    const accountKey = previous?.accountKey ?? (primaryExists ? providerId : PRIMARY_CHANNEL_ACCOUNT)
    const data = { active: true, config, webhookUrl, healthStatus: 'unknown', healthError: null }
    const channel = previous
      ? await tx.agentChannel.update({ where: { id: previous.id }, data, select: { id: true, accountKey: true } })
      : await tx.agentChannel.create({
          data: { agentId, type: 'INSTAGRAM', accountKey, ...data },
          select: { id: true, accountKey: true },
        })
    return { ok: true, channel, replacedConfig: previous && !sameAccount ? previous.config : null }
  })
}
