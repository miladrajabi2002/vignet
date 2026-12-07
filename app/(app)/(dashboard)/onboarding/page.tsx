import type { Metadata } from 'next'
import { Suspense } from 'react'
import { redirect } from 'next/navigation'
import { SIGNUP_ONBOARDING_ENTRY_ID, SIGNUP_VIEW_TRANSITION } from '@/lib/auth/signup-onboarding'
import { requireUser, type SessionUser } from '@/lib/session'
import { syncOnboarding } from '@/lib/onboarding'
import { prisma } from '@/lib/prisma'
import { readBusinessProfile } from '@/lib/verticals/profile'
import { OnboardingFlow, type SetupConnection } from '@/components/onboarding/onboarding-flow'
import { checkWorkspaceActive, getActiveChannelConnectionCount } from '@/lib/billing/entitlements'
import { getEffectivePlanDefs, isUnlimitedPlanLimit } from '@/lib/billing/plans'
import { chatLinkUrl } from '@/lib/chat-link/config'
import { OnboardingFlowSkeleton } from '@/components/dashboard/pages-skeletons'
import { readAboutStep } from '@/lib/onboarding/business-intake-server'
import { readInstagramAccess } from '@/lib/instagram/access'

export const metadata: Metadata = {
  robots: { index: false, follow: false, noarchive: true, nosnippet: true },
}

export default async function OnboardingPage({ searchParams }: {
  searchParams: Promise<{ from?: string | string[]; ig_connected?: string | string[]; ig_error?: string | string[] }>
}) {
  const query = await searchParams
  const instagramReturn = query.ig_connected === '1'
  const instagramError = typeof query.ig_error === 'string' && /^[a-z_]{1,40}$/.test(query.ig_error) ? query.ig_error : null

  // Setup is a one-time path: once the owner has confirmed it, this address
  // leads back into the panel instead of replaying the last step inside it.
  const user = await requireUser()
  const done = await prisma.workspace.findUnique({ where: { id: user.workspaceId }, select: { onboardingCompleted: true } })
  if (done?.onboardingCompleted) {
    // A late Instagram OAuth return still gets its result, on the Instagram tab.
    if (instagramReturn) redirect('/instagram?ig_connected=1')
    if (instagramError) redirect(`/instagram?ig_error=${instagramError}`)
    redirect('/overview')
  }

  if (query.from === 'signup') {
    // Keep the first form outside the loading boundary so the browser can capture it.
    return (
      <>
        <style href="vigent-signup-transition" precedence="default">{SIGNUP_VIEW_TRANSITION}</style>
        <link rel="expect" href={`#${SIGNUP_ONBOARDING_ENTRY_ID}`} blocking="render" media="(prefers-reduced-motion: no-preference)" />
        <OnboardingContent user={user} fromSignup instagramReturn={false} instagramError={null} />
      </>
    )
  }

  return (
    <Suspense fallback={<OnboardingFlowSkeleton />}>
      <OnboardingContent user={user} fromSignup={false} instagramReturn={instagramReturn} instagramError={instagramError} />
    </Suspense>
  )
}

async function OnboardingContent({ user, fromSignup, instagramReturn, instagramError }: { user: SessionUser; fromSignup: boolean; instagramReturn: boolean; instagramError: string | null }) {
  const state = await syncOnboarding(user.workspaceId)
  const [workspace, firstAgent, instagramChannel, connection, channelLimit, instagramAccess] = await Promise.all([
    prisma.workspace.findUniqueOrThrow({
      where: { id: user.workspaceId },
      select: { businessType: true, businessProfile: true },
    }),
    prisma.agent.findFirst({
      where: { workspaceId: user.workspaceId },
      orderBy: { createdAt: 'asc' },
      select: { id: true, welcomeMessage: true, promptConfig: true },
    }),
    // Same test the Instagram page uses to send a connected account back here.
    prisma.agentChannel.findFirst({
      where: { type: 'INSTAGRAM', agent: { workspaceId: user.workspaceId } },
      select: { id: true },
    }),
    readConnection(user.workspaceId),
    readChannelLimit(user.workspaceId),
    readInstagramAccess(user.workspaceId),
  ])
  const businessProfile = readBusinessProfile(workspace.businessProfile, workspace.businessType)
  const hasProfile = !!businessProfile && !!workspace.businessType
  const about = await readAboutStep(user.workspaceId, { businessType: workspace.businessType, businessProfile: workspace.businessProfile, instagramConnected: Boolean(instagramChannel) })
  const promptConfig = firstAgent?.promptConfig && typeof firstAgent.promptConfig === 'object' ? firstAgent.promptConfig as { conversation?: { formality?: string } } : null

  return (
    <OnboardingFlow
      fromSignup={fromSignup}
      instagramReturn={instagramReturn}
      instagramError={instagramError}
      connection={connection}
      channelLimit={channelLimit}
      widgetBase={(process.env.NEXT_PUBLIC_WIDGET_URL ?? process.env.NEXT_PUBLIC_APP_URL ?? 'https://vigent.ir').replace(/\/+$/, '')}
      chatLinkBase={chatLinkUrl('x').replace(/x$/, '')}
      hasProfile={hasProfile}
      hasAgent={state.checks.hasAgent}
      hasKnowledge={state.checks.hasKnowledge}
      hasChannel={state.checks.hasChannel}
      instagramConnected={Boolean(instagramChannel)}
      instagramAccess={instagramAccess}
      aboutStep={about.aboutStep}
      aboutDone={about.aboutDone}
      agentId={firstAgent?.id ?? null}
      businessType={workspace.businessType}
      businessProfile={businessProfile}
      welcomeMessage={firstAgent?.welcomeMessage ?? null}
      formality={promptConfig?.conversation?.formality === 'formal' ? 'formal' : 'casual'}
    />
  )
}

/**
 * The first live way in for customers, with what the last step shows of it.
 * Only display fields leave the server: the channel config holds the tokens.
 */
async function readConnection(workspaceId: string): Promise<SetupConnection | null> {
  const [channel, link] = await Promise.all([
    prisma.agentChannel.findFirst({
      where: { active: true, type: { not: 'CHAT_LINK' }, agent: { workspaceId } },
      orderBy: [{ createdAt: 'asc' }],
      select: { id: true, agentId: true, type: true, config: true },
    }),
    prisma.chatLink.findFirst({ where: { workspaceId, enabled: true }, select: { id: true, agentId: true, slug: true } }),
  ])
  if (channel) {
    const config = channel.config && typeof channel.config === 'object' && !Array.isArray(channel.config)
      ? channel.config as Record<string, unknown>
      : {}
    const text = (value: unknown) => (typeof value === 'string' && value.trim() ? value.trim() : null)
    const avatar = text(config.igProfilePictureUrl)
    return {
      id: channel.id,
      agentId: channel.agentId,
      type: channel.type,
      handle: text(config.botUsername),
      avatarUrl: avatar && avatar.startsWith('https://') ? avatar : null,
      followers: typeof config.igFollowersCount === 'number' ? config.igFollowersCount : null,
      url: null,
    }
  }
  if (link) return { id: link.id, agentId: link.agentId, type: 'CHAT_LINK', handle: null, avatarUrl: null, followers: null, url: chatLinkUrl(link.slug) }
  return null
}

/** How many connections the plan takes (null: no ceiling) and how many are used. */
async function readChannelLimit(workspaceId: string): Promise<{ max: number | null; used: number }> {
  const [access, defs, used] = await Promise.all([
    checkWorkspaceActive(workspaceId),
    getEffectivePlanDefs(),
    getActiveChannelConnectionCount(workspaceId),
  ])
  if (!access.allowed) return { max: 0, used }
  const max = defs[access.plan].maxChannels
  return { max: isUnlimitedPlanLimit(max) ? null : max, used }
}
