import { NextResponse } from 'next/server'
import type { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { syncOnboarding } from '@/lib/onboarding'
import {
  verifyState,
  exchangeCodeForUserToken,
  exchangeForLongLivedToken,
  getInstagramProfile,
  instagramRedirectUri,
  subscribeIgUserToWebhook,
  unsubscribeIgUserFromWebhook,
} from '@/lib/instagram/oauth'
import {
  buildInstagramOAuthConfig,
  readIgUserId,
  readUserToken,
} from '@/lib/instagram/config'
import { getCurrentUser } from '@/lib/session'
import { consumeOAuthState } from '@/lib/security/oauth-state'
import { checkInstagramConnection, saveInstagramConnection, validateInstagramConnection } from '@/lib/instagram/account-connections'
import { hasMultipleInstagramAccounts, PRIMARY_CHANNEL_ACCOUNT } from '@/lib/instagram/accounts'
import { connectAudienceBlock } from '@/lib/billing/instagram-audience'
import { readInstagramForAgent } from '@/lib/onboarding/site-reader'
import { enableWorkspaceCapability } from '@/lib/verticals/workspace-capabilities'
import { connectUnifiedInstagram, isUnifiedInstagramTarget, subscribeUnifiedInstagram, UNIFIED_CALLBACK_URL, UNIFIED_WEBHOOK_URL } from '@/lib/instagram/unified-login'
import { storeLegacyInstagramCallback, takeLegacyInstagramCallback } from '@/lib/instagram/oauth-handoff'
import { isEnglishHost } from '@/lib/marketing/site-urls'

export const dynamic = 'force-dynamic'

function appUrl(): string {
  return (
    process.env.NEXT_PUBLIC_APP_URL ??
    process.env.NEXTAUTH_URL ??
    'http://localhost:3000'
  )
}

/**
 * Instagram Login OAuth callback. Meta redirects here with `?code=...&state=...`.
 *
 * The Instagram Login flow (Business Login for Instagram) is much simpler than
 * Facebook Login:
 *   1. verify the signed state (agentId + workspaceId + nonce)
 *   2. exchange the code for a short-lived IG token
 *   3. exchange for a long-lived IG token (60 days, refreshable)
 *   4. fetch the IG profile (username, avatar, followers)
 *   5. persist the channel — NO page picker needed (the IG account IS the
 *      identity, unlike Facebook Login which required choosing a Page)
 *   6. redirect back to the channels page with ?ig_connected=1
 *
 * With Instagram Login, the IG account is automatically subscribed to the app's
 * webhook when the user authorizes — no need to call subscribePageToApp.
 */
export async function GET(req: Request) {
  const url = new URL(req.url)
  let code = url.searchParams.get('code')
  const stateRaw = url.searchParams.get('state')
  const error = url.searchParams.get('error')

  const base = appUrl()
  const channelsPath = (agentId: string) =>
    `/agents/${encodeURIComponent(agentId)}/channels`

  // Where to send the user after the handshake. The start endpoint lets the
  // caller pin an internal `returnTo` (e.g. "/instagram" when the flow was
  // launched from the Instagram tab). Only same-app absolute paths are safe —
  // reject anything that could turn the redirect into an open redirect.
  const returnPath = (agentId: string) => {
    const target = state?.returnTo
    if (
      typeof target === 'string' &&
      target.startsWith('/') &&
      !target.startsWith('//') &&
      target.length <= 512
    ) {
      return target
    }
    return channelsPath(agentId)
  }

  if (!stateRaw) {
    return NextResponse.redirect(new URL(`/?ig_error=state`, base), {
      status: 303,
    })
  }

  const state = verifyState(stateRaw)
  if (!state) {
    return NextResponse.redirect(new URL(`/?ig_error=state`, base), {
      status: 303,
    })
  }

  const unified = state.provider === 'unified'
  const host = req.headers.get('host') ?? url.host
  const panel = new URL(process.env.PANEL_ORIGIN_EN ?? 'https://panel.vigent.me')
  const registeredLegacyHost = new URL(instagramRedirectUri()).host
  const legacyRelay = !unified && state.canonicalPanel === true && !isEnglishHost(registeredLegacyHost)
  if (unified && host !== new URL(UNIFIED_CALLBACK_URL).host) return new Response(null, { status: 404 })
  if (legacyRelay && host === registeredLegacyHost) {
    const target = new URL('/api/instagram/oauth/callback', panel)
    try {
      await storeLegacyInstagramCallback(state.nonce, error ? '' : code ?? '')
      target.searchParams.set('state', stateRaw)
    } catch {
      target.pathname = '/instagram'
      target.searchParams.set('ig_error', 'exchange')
    }
    // The existing Meta app still has its old registered callback. The .me
    // panel authenticates the same workspace without carrying the code in the URL.
    return NextResponse.redirect(target, { status: 303, headers: { 'Referrer-Policy': 'no-referrer' } })
  }

  const returnBase = unified || state.canonicalPanel ? panel.origin : base

  const back = (params: Record<string, string>) => {
    const target = new URL(returnPath(state.agentId), returnBase)
    const destination = target.origin === new URL(returnBase).origin ? target : new URL(channelsPath(state.agentId), returnBase)
    for (const [key, value] of Object.entries(params)) destination.searchParams.set(key, value)
    return NextResponse.redirect(destination, { status: 303, headers: { 'Referrer-Policy': 'no-referrer' } })
  }

  const user = await getCurrentUser()
  const bindingMatches =
    !!user &&
    user.id === state.userId &&
    user.workspaceId === state.workspaceId &&
    (!legacyRelay || host === panel.host) &&
    (!unified || isUnifiedInstagramTarget(user, state.account))
  if (!bindingMatches) {
    return back({ ig_error: 'state' })
  }

  const agent = await prisma.agent.findFirst({
    where: { id: state.agentId, workspaceId: state.workspaceId },
    select: { id: true },
  })
  if (!agent) {
    return back({ ig_error: 'state' })
  }

  let stateConsumed = false
  try {
    stateConsumed = await consumeOAuthState('instagram', state.nonce, {
      userId: state.userId,
      workspaceId: state.workspaceId,
      agentId: state.agentId,
    })
  } catch (consumeError) {
    console.error('[instagram:oauth:callback] state store failed:', consumeError)
  }
  if (!stateConsumed) {
    return back({ ig_error: 'state' })
  }

  if (legacyRelay) {
    try {
      code = await takeLegacyInstagramCallback(state.nonce)
    } catch {
      return back({ ig_error: 'exchange' })
    }
    if (code === '') return back({ ig_error: 'denied' })
  }

  // A denied flow still consumes the nonce so it cannot be replayed later.
  if (error) {
    return back({ ig_error: 'denied' })
  }
  if (!code) {
    return back({ ig_error: 'state' })
  }

  const multiple = hasMultipleInstagramAccounts(state.workspaceId)
  if (state.account?.mode === 'add' && !multiple) {
    return NextResponse.redirect(new URL('/instagram', returnBase), { status: 303 })
  }
  const gate = await checkInstagramConnection(state.workspaceId, state.agentId)
  if (!gate.allowed) return back({ ig_error: gate.reason.toLowerCase() })

  try {
    let credentials: { accountId: string; token: string; config: ReturnType<typeof buildInstagramOAuthConfig> } | null
    if (unified) {
      credentials = await connectUnifiedInstagram(code)
    } else {
      const shortTok = await exchangeCodeForUserToken(code)
      const longTok = await exchangeForLongLivedToken(shortTok.token)
      const profile = await getInstagramProfile(longTok.token)
      credentials = {
        accountId: profile.igUserId,
        token: longTok.token,
        config: buildInstagramOAuthConfig({
          userToken: longTok.token,
          userTokenExpiresAt: longTok.expiresAt,
          igUserId: profile.igUserId,
          webhookIgId: profile.webhookIgId,
          username: profile.username,
          profilePictureUrl: profile.profilePictureUrl,
          followersCount: profile.followersCount,
          biography: profile.biography,
        }),
      }
    }
    if (!credentials) return back({ ig_error: 'account_mismatch' })
    const { accountId, token, config } = credentials

    // A live Starter/Pro plan cannot take a page bigger than it serves —
    // refused before anything is saved, so the plan has to grow first.
    if (await connectAudienceBlock(state.workspaceId, config.igFollowersCount)) {
      return back({ ig_error: 'audience_limit' })
    }

    const connection = {
      agentId: state.agentId,
      workspaceId: state.workspaceId,
      choice: state.account,
      providerId: accountId,
      config: config as unknown as Prisma.InputJsonObject,
      webhookUrl: unified ? UNIFIED_WEBHOOK_URL : new URL('/api/webhook/instagram', instagramRedirectUri()).toString(),
    }
    const requireWebhookSubscription = unified || multiple || state.account?.mode === 'reconnect'
    if (requireWebhookSubscription) {
      const target = await validateInstagramConnection(connection)
      if (!target.ok) return back({ ig_error: target.error })
      const subscribed = await (unified ? subscribeUnifiedInstagram : subscribeIgUserToWebhook)(accountId, token)
      if (!subscribed) {
        return back({ ig_error: 'webhook_subscription' })
      }
    }
    const saved = await saveInstagramConnection(connection)
    if (!saved.ok) return back({ ig_error: saved.error })

    if (!requireWebhookSubscription) await subscribeIgUserToWebhook(accountId, token)
    if (saved.replacedConfig) {
      const previousId = readIgUserId(saved.replacedConfig)
      const previousToken = readUserToken(saved.replacedConfig)
      if (previousId && previousToken) await unsubscribeIgUserFromWebhook(previousId, previousToken)
    }

    await syncOnboarding(state.workspaceId).catch((error) =>
      console.error('[instagram:oauth] syncing onboarding failed:', error),
    )

    // A connected account belongs in the menu: without the capability the
    // «اینستاگرام» section stays hidden and the owner cannot find it again.
    // Best-effort — the account is connected either way.
    await enableWorkspaceCapability(state.workspaceId, 'instagram').catch(
      (e) =>
        console.error('[instagram:oauth] enabling the capability failed:', e),
    )
    // O-8: read the bio and the last posts into the agent's knowledge, in the
    // background; the setup screen shows its progress.
    if (saved.channel.accountKey === PRIMARY_CHANNEL_ACCOUNT) {
      void readInstagramForAgent({ workspaceId: state.workspaceId, agentId: state.agentId }).catch((error) =>
        console.error('[instagram:oauth] reading the page failed:', error),
      )
    }

    return back({ ig_connected: '1', ...(multiple ? { account: saved.channel.id } : {}) })
  } catch (e) {
    console.error('[instagram:oauth:callback] failed:', e)
    return back({ ig_error: 'exchange' })
  }
}
