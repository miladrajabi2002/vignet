import { NextResponse } from 'next/server'
import { getCurrentUser } from '@/lib/session'
import { prisma } from '@/lib/prisma'
import { buildInstagramAuthUrl, signState, type OAuthState } from '@/lib/instagram/oauth'
import { createOAuthState } from '@/lib/security/oauth-state'
import { checkInstagramConnection } from '@/lib/instagram/account-connections'
import { hasMultipleInstagramAccounts, instagramChannelFilter } from '@/lib/instagram/accounts'
import { instagramConnectAllowed } from '@/lib/instagram/access'
import { INSTAGRAM_NOT_APPROVED } from '@/lib/instagram/access-shared'
import { buildUnifiedInstagramAuthUrl, getUnifiedAppSecret, getUnifiedConfigId, isUnifiedInstagramTarget } from '@/lib/instagram/unified-login'
import { isEnglishHost } from '@/lib/marketing/site-urls'

export const dynamic = 'force-dynamic'

/**
 * Start the Instagram OAuth flow. The operator clicked "Connect" — we verify
 * they own the agent, build a signed state token (so the callback can trust the
 * redirect), and send the browser to Facebook's OAuth dialog. After the user
 * authorizes, Meta redirects to `/api/instagram/oauth/callback`.
 *
 * The agent id is read from the JSON body (NOT the URL path) so this single
 * route can serve any agent without a dynamic segment.
 */
export async function POST(req: Request) {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401 })
  const json = (await req.json().catch(() => null)) as {
    agentId?: string
    returnTo?: string
    account?: { mode?: string; channelId?: string }
  }
  const agentId = json?.agentId
  if (!agentId) {
    return NextResponse.json({ error: 'MISSING_AGENT_ID' }, { status: 400 })
  }

  const agent = await prisma.agent.findFirst({
    where: { id: agentId, workspaceId: user.workspaceId },
    select: { id: true },
  })
  if (!agent) return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 })

  // Until Meta's review is through, Instagram refuses pages that are not in
  // the app's testers; the button opens once the platform owner approved it.
  if (!(await instagramConnectAllowed(user.workspaceId))) {
    return NextResponse.json({ error: INSTAGRAM_NOT_APPROVED }, { status: 403 })
  }

  const multiple = hasMultipleInstagramAccounts(user.workspaceId)
  const choice = json?.account
  if (choice?.mode === 'add' && !multiple) return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 })
  if (choice && choice.mode !== 'add' && (choice.mode !== 'reconnect' || typeof choice.channelId !== 'string')) {
    return NextResponse.json({ error: 'INVALID' }, { status: 400 })
  }
  let needsSlot = choice?.mode === 'add'
  if (choice?.mode === 'reconnect') {
    const connection = await prisma.agentChannel.findFirst({
      where: {
        ...(multiple ? instagramChannelFilter(choice.channelId) : instagramChannelFilter()),
        id: choice.channelId,
        agentId: agent.id,
      },
      select: { active: true },
    })
    if (!connection) return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 })
    needsSlot = !connection.active
  }
  const account: OAuthState['account'] = choice?.mode === 'add'
    ? { mode: 'add' }
    : choice?.mode === 'reconnect' && choice.channelId
      ? { mode: 'reconnect', channelId: choice.channelId }
      : undefined
  const gate = await checkInstagramConnection(user.workspaceId, agent.id, needsSlot)
  if (!gate.allowed) {
    return NextResponse.json({ error: gate.reason }, { status: gate.reason === 'INSTAGRAM_ACCOUNT_LIMIT' ? 409 : 402 })
  }

  const nonce = crypto.randomUUID()
  const unified = isUnifiedInstagramTarget(user, account)
  const unifiedConfigId = unified ? getUnifiedConfigId() : undefined
  const canonicalPanel = isEnglishHost(req.headers.get('host') ?? new URL(req.url).host)
  if (unified && !canonicalPanel) return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 })
  if (unified && (!unifiedConfigId || !getUnifiedAppSecret())) {
    return NextResponse.json({ error: 'INSTAGRAM_UNIFIED_NOT_CONFIGURED' }, { status: 503 })
  }
  const state: OAuthState = {
    userId: user.id,
    agentId: agent.id,
    workspaceId: user.workspaceId,
    nonce,
    ...(unified ? { provider: 'unified' } : {}),
    ...(canonicalPanel ? { canonicalPanel: true } : {}),
    account,
    returnTo:
      typeof json.returnTo === 'string' &&
      json.returnTo.startsWith('/') &&
      !json.returnTo.startsWith('//') &&
      json.returnTo.length <= 512
        ? json.returnTo
        : undefined,
  }

  try {
    await createOAuthState('instagram', nonce, {
      userId: user.id,
      workspaceId: user.workspaceId,
      agentId: agent.id,
    })
  } catch (error) {
    console.error('[instagram:oauth:start] state store failed:', error)
    return NextResponse.json(
      { error: 'OAUTH_TEMPORARILY_UNAVAILABLE' },
      { status: 503 },
    )
  }

  const signedState = signState(state)
  const url = unifiedConfigId
    ? buildUnifiedInstagramAuthUrl(signedState, unifiedConfigId)
    : buildInstagramAuthUrl(signedState, !!state.account)
  return NextResponse.json({ url })
}
