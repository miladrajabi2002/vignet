import { extraInstagramAccounts, hasMultipleInstagramAccounts } from '@/lib/instagram/accounts'
import { prisma, type Tx } from '@/lib/prisma'
import { getRedis } from '@/lib/redis'
import { getEffectivePlanDefs, isUnlimitedPlanLimit, PERIOD_DAYS, type PaidPlan } from '@/lib/billing/plans'
import {
  enqueueAdminCommercialSms,
  processAdminCommercialSmsPayment,
} from '@/lib/billing/admin-commercial-outbox'
import { sendSubscriptionPurchasedSms } from '@/lib/sms/ippanel'
import { captureError } from '@/lib/errors/capture'
import { CUSTOMER_WHERE } from '@/lib/crm/customer'
import { CLAIMABLE_PAYMENT_STATUSES } from '@/lib/billing/payment-expiry'
import { carryOverMs } from '@/lib/billing/plan-change'
import type { ChannelType, Plan, Prisma } from '@prisma/client'

/**
 * Single place that answers "may this workspace do X?".
 * Used by chat, agent-management, and channel-connection APIs.
 */

export type BlockReason = 'TRIAL_EXPIRED' | 'SUBSCRIPTION_EXPIRED' | 'CHANNEL_LIMIT'
export type ResourceLimitReason = 'PRODUCT_LIMIT' | 'ORDER_LIMIT' | 'CUSTOMER_LIMIT'
export type WorkspaceResource = 'products' | 'orders' | 'customers'
export type ChatGate = { allowed: true; plan: Plan } | { allowed: false; reason: BlockReason }
export type WorkspaceAccessGate = ChatGate
export type ChannelConnectionTarget =
  | { kind: 'AGENT_CHANNEL'; agentId: string; type: ChannelType }
  | { kind: 'CHAT_LINK'; agentId: string }

const RESOURCE_LIMIT_FIELD = {
  products: 'maxProducts',
  orders: 'maxOrders',
  customers: 'maxCustomers',
} as const

const RESOURCE_LIMIT_REASON: Record<WorkspaceResource, ResourceLimitReason> = {
  products: 'PRODUCT_LIMIT',
  orders: 'ORDER_LIMIT',
  customers: 'CUSTOMER_LIMIT',
}

export class WorkspaceResourceLimitError extends Error {
  constructor(
    public readonly resource: WorkspaceResource,
    public readonly limit: number,
  ) {
    super(RESOURCE_LIMIT_REASON[resource])
    this.name = 'WorkspaceResourceLimitError'
  }
}

async function resourceCount(
  client: Pick<Tx, 'product' | 'storeOrder' | 'contact'>,
  workspaceId: string,
  resource: WorkspaceResource,
): Promise<number> {
  if (resource === 'products') return client.product.count({ where: { workspaceId } })
  if (resource === 'orders') return client.storeOrder.count({ where: { workspaceId } })
  // Audience (an Instagram commenter, a one-line DM) is not a customer.
  return client.contact.count({ where: { workspaceId, ...CUSTOMER_WHERE } })
}

export async function getWorkspaceResourceLimit(
  workspaceId: string,
  resource: WorkspaceResource,
): Promise<{ plan: Plan; limit: number }> {
  const [workspace, defs] = await Promise.all([
    prisma.workspace.findUnique({ where: { id: workspaceId }, select: { plan: true } }),
    getEffectivePlanDefs(),
  ])
  const plan = workspace?.plan ?? 'TRIAL'
  return { plan, limit: defs[plan][RESOURCE_LIMIT_FIELD[resource]] }
}

/** Current usage gate used by both dashboard creates and store/CRM imports. */
export async function checkWorkspaceResourceCreateAllowed(
  workspaceId: string,
  resource: WorkspaceResource,
  additional = 1,
): Promise<{
  allowed: boolean
  plan: Plan
  limit: number
  used: number
  reason?: ResourceLimitReason
}> {
  const [{ plan, limit }, used] = await Promise.all([
    getWorkspaceResourceLimit(workspaceId, resource),
    resourceCount(prisma, workspaceId, resource),
  ])
  const allowed = used + Math.max(1, additional) <= limit
  return {
    allowed,
    plan,
    limit,
    used,
    ...(allowed ? {} : { reason: RESOURCE_LIMIT_REASON[resource] }),
  }
}

/** Re-check under the caller's transaction/lock before inserting a new row. */
export async function assertWorkspaceResourceCapacity(
  tx: Tx,
  workspaceId: string,
  resource: WorkspaceResource,
  limit: number,
): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`resource-limit:${workspaceId}:${resource}`}))`
  const used = await resourceCount(tx, workspaceId, resource)
  if (used >= limit) throw new WorkspaceResourceLimitError(resource, limit)
}

/** Canonical workspace usage shared by enforcement and reporting surfaces. */
export async function getActiveChannelConnectionCount(workspaceId: string): Promise<number> {
  // ChatLink owns public links. A private Instagram add-on has its own fee
  // and uses only the one standard Instagram slot of the base plan.
  const where = { active: true, type: { not: 'CHAT_LINK' as const }, agent: { workspaceId } }
  const [agentChannels, chatLinks] = await Promise.all([
    hasMultipleInstagramAccounts(workspaceId)
      ? prisma.agentChannel.groupBy({ by: ['type'], where, _count: { _all: true } })
          .then((groups) => groups.reduce((total, { type, _count }) =>
            total + (type === 'INSTAGRAM' ? _count._all - extraInstagramAccounts(_count._all) : _count._all),
          0))
      : prisma.agentChannel.count({ where }),
    prisma.chatLink.count({ where: { workspaceId, enabled: true } }),
  ])
  return agentChannels + chatLinks
}

function monthKey(): string {
  const d = new Date()
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`
}

/**
 * Count captured assistant replies this calendar month (one UsageLog CHAT row per
 * turn). DB is the source of truth; a short Redis cache keeps the hot chat
 * path from re-counting on every message.
 */
export async function getMonthlyMessageCount(workspaceId: string): Promise<number> {
  const cacheKey = `usage:msgs:${workspaceId}:${monthKey()}`
  try {
    const cached = await getRedis().get(cacheKey)
    if (cached !== null) return Number(cached)
  } catch {
    /* cache miss path below */
  }

  const monthStart = new Date()
  monthStart.setUTCDate(1)
  monthStart.setUTCHours(0, 0, 0, 0)
  const count = await prisma.usageLog.count({
    where: { workspaceId, type: 'CHAT', status: 'CAPTURED', date: { gte: monthStart } },
  })

  try {
    await getRedis().set(cacheKey, String(count), 'EX', 60)
  } catch {
    /* best-effort cache */
  }
  return count
}

/**
 * Gate an inbound chat message by workspace access only. Successful AI replies
 * are already protected by the atomic reply-credit reservation flow; there is
 * intentionally no separate monthly message quota.
 *
 * This gate is channel-agnostic: Instagram automations do not consume AI credit,
 * but they still require an active trial or paid subscription.
 */
export async function checkChatAllowed(
  workspaceId: string,
  _channel?: ChannelType,
): Promise<ChatGate> {
  // Kept in the public signature for callers that still pass the source
  // channel; access is deliberately workspace-wide.
  void _channel
  return checkWorkspaceActive(workspaceId)
}

/** Shared trial/subscription gate for every state-changing paid feature. */
export async function checkWorkspaceActive(workspaceId: string): Promise<WorkspaceAccessGate> {
  const ws = await prisma.workspace.findUnique({
    where: { id: workspaceId },
    select: { plan: true, trialEndsAt: true },
  })
  if (!ws) return { allowed: false, reason: 'SUBSCRIPTION_EXPIRED' }

  const now = new Date()
  if (ws.plan === 'TRIAL') {
    if (!ws.trialEndsAt || ws.trialEndsAt < now) {
      return { allowed: false, reason: 'TRIAL_EXPIRED' }
    }
  } else {
    const sub = await prisma.subscription.findUnique({
      where: { workspaceId },
      select: { status: true, currentPeriodEnd: true },
    })
    if (!sub || sub.status !== 'ACTIVE' || sub.currentPeriodEnd < now) {
      return { allowed: false, reason: 'SUBSCRIPTION_EXPIRED' }
    }
  }

  return { allowed: true, plan: ws.plan }
}

/**
 * May this workspace activate one more customer-facing channel connection?
 * Existing active connections may always be reconfigured. Both AgentChannel
 * rows and enabled ChatLink rows consume the same workspace-level allowance.
 */
export async function checkChannelConnectAllowed(
  workspaceId: string,
  target: ChannelConnectionTarget,
): Promise<WorkspaceAccessGate> {
  const access = await checkWorkspaceActive(workspaceId)
  if (!access.allowed) return access

  const existingActive = target.kind === 'CHAT_LINK'
    ? await prisma.chatLink.findUnique({
        where: { agentId: target.agentId },
        select: { enabled: true },
      }).then((link) => link?.enabled === true)
    : await prisma.agentChannel.findUnique({
        where: { agentId_type_accountKey: { agentId: target.agentId, type: target.type, accountKey: 'primary' } },
        select: { active: true },
      }).then((channel) => channel?.active === true)

  if (existingActive) return access

  const [defs, count] = await Promise.all([
    getEffectivePlanDefs(),
    getActiveChannelConnectionCount(workspaceId),
  ])
  const ceiling = defs[access.plan].maxChannels
  // -1 marks the unlimited-connection plans (flagship tier): the gate never
  // closes, only the workspace-active check above can refuse.
  return isUnlimitedPlanLimit(ceiling) || count < ceiling
    ? access
    : { allowed: false, reason: 'CHANNEL_LIMIT' }
}

type SubscriptionActivation = {
  workspaceId: string
  plan: PaidPlan
  monthlyPrice: number
  currency: 'IRR' | 'USD'
}

async function persistSubscription(
  tx: Tx,
  params: SubscriptionActivation,
): Promise<{ currentPeriodEnd: Date; renewed: boolean }> {
  const { workspaceId, plan, monthlyPrice, currency } = params
  const now = new Date()

  const existing = await tx.subscription.findUnique({
    where: { workspaceId },
    select: { plan: true, status: true, currentPeriodEnd: true, monthlyPrice: true, currency: true },
  })

  const extendsCurrentPeriod = Boolean(
    existing &&
    existing.status === 'ACTIVE' &&
    existing.plan === plan &&
    existing.currentPeriodEnd > now,
  )
  // A returning customer buying the same plan is a renewal even after lapse or
  // cancellation. Period arithmetic is stricter: only an active, unexpired
  // same-plan subscription extends from its existing end date.
  const renewed = Boolean(existing && existing.plan === plan)
  // Changing plan mid-period keeps what is left of the old one, re-priced as
  // time on the new plan (lib/billing/plan-change.ts).
  let carry = 0
  if (existing && existing.plan !== plan && existing.status === 'ACTIVE' && existing.currentPeriodEnd > now) {
    const defs = await getEffectivePlanDefs()
    const listRatio = defs[existing.plan].priceIRR / defs[plan].priceIRR
    carry = carryOverMs(existing, { plan, monthlyPrice, currency }, listRatio, now)
  }
  const base = extendsCurrentPeriod && existing ? existing.currentPeriodEnd : now
  const currentPeriodEnd = new Date(base.getTime() + PERIOD_DAYS * 24 * 60 * 60 * 1000 + carry)

  await tx.subscription.upsert({
      where: { workspaceId },
      create: {
        workspaceId,
        plan: plan as Plan,
        status: 'ACTIVE',
        monthlyPrice,
        currency,
        currentPeriodEnd,
      },
      update: {
        plan: plan as Plan,
        status: 'ACTIVE',
        monthlyPrice,
        currency,
        currentPeriodEnd,
      },
    })
  await tx.workspace.update({
      where: { id: workspaceId },
      data: { plan: plan as Plan },
    })
  return { currentPeriodEnd, renewed }
}

async function sendPurchaseConfirmation(
  workspaceId: string,
  plan: PaidPlan,
  currentPeriodEnd: Date,
): Promise<void> {

  // Fire-and-forget purchase-confirmation SMS to the workspace owner. Never
  // throws — a failed SMS must not break the activation that already succeeded.
  try {
    const owner = await prisma.user.findFirst({
      where: { workspaceId },
      select: { phone: true },
    })
    if (owner?.phone) {
      await sendSubscriptionPurchasedSms(owner.phone, {
        plan,
        currentPeriodEnd,
      })
    }
  } catch (e) {
    captureError('billing:purchase-sms', e, { workspaceId })
  }
}

/**
 * A bigger plan has room for the store products the old one refused. Loaded
 * lazily: the store modules import this file.
 */
async function resendStoreCatalog(workspaceId: string): Promise<void> {
  try {
    const { requestWooProductResync } = await import('@/lib/integrations/woo-resync')
    await requestWooProductResync(workspaceId)
    // Sites read from their own pages (CUSTOM_URL) keep how they were read
    // (the recipe); marking them due lets the scheduler's next store pass
    // (every 30 minutes) add the products the trial had no room for.
    await prisma.storeIntegration.updateMany({
      where: { workspaceId, type: 'CUSTOM_URL', productResyncNeededAt: { not: null } },
      data: { active: true, lastSyncAt: null },
    })
  } catch (e) {
    captureError('billing:store-resync', e, { workspaceId })
  }
}

/**
 * Atomically claims a verified subscription payment and activates/extends the
 * subscription in the same database transaction. Duplicate gateway callbacks
 * therefore cannot extend the plan twice, and a crash cannot leave a PAID row
 * without the corresponding subscription update.
 */
export async function activateSubscriptionPayment(params: SubscriptionActivation & {
  paymentId: string
  paymentUpdate: Prisma.PaymentUpdateManyMutationInput
}): Promise<boolean> {
  const activation = await prisma.$transaction(async (tx) => {
    const claimed = await tx.payment.updateMany({
      where: {
        id: params.paymentId,
        workspaceId: params.workspaceId,
        kind: 'SUBSCRIPTION',
        plan: params.plan,
        // A verified late payment still counts after the stale-checkout sweep.
        status: { in: CLAIMABLE_PAYMENT_STATUSES },
      },
      data: params.paymentUpdate,
    })
    if (claimed.count !== 1) return null
    const subscription = await persistSubscription(tx, params)
    await enqueueAdminCommercialSms(tx, {
      kind: subscription.renewed ? 'SUBSCRIPTION_RENEWED' : 'SUBSCRIPTION_PURCHASED',
      paymentId: params.paymentId,
      workspaceId: params.workspaceId,
    })
    return subscription
  })

  if (activation) {
    // Not awaited: an unreachable store must not hold up the payment callback.
    void resendStoreCatalog(params.workspaceId)
    await Promise.all([
      sendPurchaseConfirmation(
        params.workspaceId,
        params.plan,
        activation.currentPeriodEnd,
      ),
      processAdminCommercialSmsPayment(params.paymentId),
    ])
  }
  return activation !== null
}
