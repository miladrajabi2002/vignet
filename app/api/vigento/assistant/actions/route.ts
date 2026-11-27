import { NextResponse } from 'next/server'
import { z } from 'zod'
import { getCurrentUser } from '@/lib/session'
import { rateLimit } from '@/lib/ratelimit'
import { createWorkspaceVigentoContext } from '@/lib/vigento/access'
import { WorkspaceVigentoRepository } from '@/lib/vigento/workspace-repository'
import { executeUserAction } from '@/lib/vigento/user-actions'

export const dynamic = 'force-dynamic'

const schema = z.object({
  token: z.string().min(32).max(16_000),
  conversationId: z.string().trim().min(8).max(80).nullish(),
}).strict()

/** Errors the card can explain; anything else is reported as ACTION_FAILED. */
const KNOWN = new Set([
  'INVALID_ACTION_TOKEN',
  'ACTION_NOT_YOURS',
  'ACTION_TOKEN_EXPIRED',
  'ACTION_ALREADY_DONE',
  'PLAN_BLOCKED',
  'AGENT_NOT_FOUND',
  'IG_NOT_CONNECTED',
  'NOT_FOUND',
  'PROMPT_LAYERS_NOT_AVAILABLE',
  'SUPPORT_SESSION_READ_ONLY',
])

/**
 * The owner's «تأیید و اجرا» on a Vigento confirmation card. The only place a
 * change Vigento drafted is actually written.
 */
export async function POST(request: Request) {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401 })
  if (!(await rateLimit(`vigento-action:${user.workspaceId}:${user.id}`, 12, 60))) {
    return NextResponse.json({ error: 'RATE_LIMIT' }, { status: 429 })
  }
  const parsed = schema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: 'INVALID' }, { status: 400 })

  const context = createWorkspaceVigentoContext(user)
  try {
    const result = await executeUserAction(context, parsed.data.token)
    // The receipt joins the conversation, so later turns know it really ran.
    if (parsed.data.conversationId) {
      await new WorkspaceVigentoRepository(context)
        .saveMessage('ASSISTANT', result.message, parsed.data.conversationId)
        .catch(() => null)
    }
    return NextResponse.json({ ok: true, message: result.message, href: result.href ?? null })
  } catch (error) {
    const code = error instanceof Error && KNOWN.has(error.message) ? error.message : 'ACTION_FAILED'
    if (code === 'ACTION_FAILED') console.error('[vigento/actions] failed:', error)
    const status = code === 'ACTION_ALREADY_DONE' ? 409 : code === 'PLAN_BLOCKED' ? 402 : code === 'ACTION_NOT_YOURS' ? 403 : 400
    return NextResponse.json({ error: code }, { status })
  }
}
