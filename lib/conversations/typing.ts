import { getRedis } from '@/lib/redis'

/**
 * Who is writing in a conversation right now, kept in Redis with a short life
 * so a closed tab or a crashed turn never leaves «در حال نوشتن…» on screen.
 *
 *  - agent: set while a model turn runs (chat-engine), cleared when it ends.
 *    The dashboard thread shows the agent's typing bubble only from this, not
 *    from a guess after the customer's last message.
 *  - customer: pinged every few seconds by the widget and chat link while the
 *    visitor types (messenger bot APIs never tell a bot this). Cleared when
 *    their message arrives.
 *  - operator: pinged by the dashboard composer while a person types; the
 *    widget and chat link show «پشتیبانی در حال نوشتن…» from it.
 *
 * Every call is best-effort: Redis being away only means no indicator.
 */
export type TypingRole = 'agent' | 'customer' | 'operator'
export type TypingState = Record<TypingRole, boolean>

/** Seconds each mark lives without a fresh ping. */
export const TYPING_TTL_S: Record<TypingRole, number> = { agent: 90, customer: 7, operator: 7 }

const ROLES: TypingRole[] = ['agent', 'customer', 'operator']
const key = (conversationId: string, role: TypingRole) => `typing:${conversationId}:${role}`
/** Conversations whose customer is typing, per workspace (score = expiry ms), for the inbox list. */
const workspaceKey = (workspaceId: string) => `typing:ws:${workspaceId}`

export async function markTyping(
  conversationId: string,
  role: TypingRole,
  workspaceId?: string | null,
): Promise<void> {
  try {
    const redis = getRedis()
    const ttl = TYPING_TTL_S[role]
    const pipeline = redis.multi().set(key(conversationId, role), '1', 'EX', ttl)
    if (role === 'customer' && workspaceId) {
      const ws = workspaceKey(workspaceId)
      pipeline
        .zadd(ws, Date.now() + ttl * 1000, conversationId)
        .zremrangebyscore(ws, '-inf', Date.now())
        .expire(ws, 60)
    }
    await pipeline.exec()
  } catch {
    /* best-effort */
  }
}

export async function clearTyping(
  conversationId: string,
  role: TypingRole,
  workspaceId?: string | null,
): Promise<void> {
  try {
    const redis = getRedis()
    const pipeline = redis.multi().del(key(conversationId, role))
    if (role === 'customer' && workspaceId) pipeline.zrem(workspaceKey(workspaceId), conversationId)
    await pipeline.exec()
  } catch {
    /* best-effort */
  }
}

export async function readTyping(conversationId: string): Promise<TypingState> {
  try {
    const values = await getRedis().mget(...ROLES.map((role) => key(conversationId, role)))
    return { agent: values[0] === '1', customer: values[1] === '1', operator: values[2] === '1' }
  } catch {
    return { agent: false, customer: false, operator: false }
  }
}

/** Ids of this workspace's conversations whose customer is typing now. */
export async function readWorkspaceCustomerTyping(workspaceId: string): Promise<string[]> {
  try {
    return await getRedis().zrangebyscore(workspaceKey(workspaceId), Date.now(), '+inf')
  } catch {
    return []
  }
}

/**
 * Run an agent turn with its typing mark set, clearing it however the turn
 * ends (reply, handoff, provider failure).
 */
export async function withAgentTyping<T>(conversationId: string, run: () => Promise<T>): Promise<T> {
  void markTyping(conversationId, 'agent')
  try {
    return await run()
  } finally {
    void clearTyping(conversationId, 'agent')
  }
}

/**
 * Channel typing for a person writing from the dashboard, at most once per
 * channel refresh window (Telegram and Bale drop it after ~5 s; Instagram
 * keeps it until a message or its own expiry). Returns true when a ping is due.
 */
export async function claimChannelTypingPing(conversationId: string): Promise<boolean> {
  try {
    const ok = await getRedis().set(`typing:${conversationId}:channel`, '1', 'EX', 4, 'NX')
    return ok === 'OK'
  } catch {
    return false
  }
}
