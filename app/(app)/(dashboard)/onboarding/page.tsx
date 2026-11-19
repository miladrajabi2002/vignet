import type { Metadata } from 'next'
import { Suspense } from 'react'
import { SIGNUP_ONBOARDING_ENTRY_ID, SIGNUP_VIEW_TRANSITION } from '@/lib/auth/signup-onboarding'
import { requireUser } from '@/lib/session'
import { syncOnboarding } from '@/lib/onboarding'
import { prisma } from '@/lib/prisma'
import { readBusinessProfile } from '@/lib/verticals/profile'
import { OnboardingFlow } from '@/components/onboarding/onboarding-flow'
import { OnboardingFlowSkeleton } from '@/components/dashboard/pages-skeletons'

export const metadata: Metadata = {
  robots: { index: false, follow: false, noarchive: true, nosnippet: true },
}

export default async function OnboardingPage({ searchParams }: {
  searchParams: Promise<{ from?: string | string[] }>
}) {
  if ((await searchParams).from === 'signup') {
    // Keep the first form outside the loading boundary so the browser can capture it.
    return (
      <>
        <style href="vigent-signup-transition" precedence="default">{SIGNUP_VIEW_TRANSITION}</style>
        <link rel="expect" href={`#${SIGNUP_ONBOARDING_ENTRY_ID}`} blocking="render" media="(prefers-reduced-motion: no-preference)" />
        <OnboardingContent fromSignup />
      </>
    )
  }

  return (
    <Suspense fallback={<OnboardingFlowSkeleton />}>
      <OnboardingContent fromSignup={false} />
    </Suspense>
  )
}

async function OnboardingContent({ fromSignup }: { fromSignup: boolean }) {
  const user = await requireUser()
  const state = await syncOnboarding(user.workspaceId)
  const [workspace, firstAgent, instagramChannel] = await Promise.all([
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
  ])
  const businessProfile = readBusinessProfile(workspace.businessProfile, workspace.businessType)
  const hasProfile = !!businessProfile && !!workspace.businessType
  const promptConfig = firstAgent?.promptConfig && typeof firstAgent.promptConfig === 'object' ? firstAgent.promptConfig as { conversation?: { formality?: string } } : null

  return (
    <OnboardingFlow
      fromSignup={fromSignup}
      hasProfile={hasProfile}
      hasAgent={state.checks.hasAgent}
      hasKnowledge={state.checks.hasKnowledge}
      hasChannel={state.checks.hasChannel}
      instagramConnected={Boolean(instagramChannel)}
      agentId={firstAgent?.id ?? null}
      businessType={workspace.businessType}
      businessProfile={businessProfile}
      welcomeMessage={firstAgent?.welcomeMessage ?? null}
      formality={promptConfig?.conversation?.formality === 'formal' ? 'formal' : 'casual'}
    />
  )
}
