import { NextResponse } from 'next/server'
import { getCurrentUser } from '@/lib/session'
import { computeOnboarding } from '@/lib/onboarding'
import { prisma } from '@/lib/prisma'
import { readBusinessProfile } from '@/lib/verticals/profile'
import type { SetupResumeInput } from '@/lib/onboarding/setup-steps'
import { readAboutStep } from '@/lib/onboarding/business-intake-server'

/**
 * Asked by the sign-in form right after a returning owner signs in: is setup
 * still open, and where will it resume? An open setup gets the same morph
 * into the setup card as a new sign-up, drawn at the step it lands on.
 */
export const dynamic = 'force-dynamic'

export async function GET() {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401 })
  const workspace = await prisma.workspace.findUnique({
    where: { id: user.workspaceId },
    select: { onboardingCompleted: true, businessType: true, businessProfile: true },
  })
  if (!workspace || workspace.onboardingCompleted) {
    return NextResponse.json({ pending: false }, { headers: { 'Cache-Control': 'no-store' } })
  }
  const [state, instagram] = await Promise.all([
    computeOnboarding(user.workspaceId),
    prisma.agentChannel.findFirst({ where: { type: 'INSTAGRAM', agent: { workspaceId: user.workspaceId } }, select: { id: true } }),
  ])
  const profile = readBusinessProfile(workspace.businessProfile, workspace.businessType)
  const about = await readAboutStep(user.workspaceId, { businessType: workspace.businessType, businessProfile: workspace.businessProfile, instagramConnected: Boolean(instagram) })
  const resume: SetupResumeInput = {
    hasProfile: Boolean(profile && workspace.businessType),
    hasAgent: state.checks.hasAgent,
    hasKnowledge: state.checks.hasKnowledge,
    hasChannel: state.checks.hasChannel,
    instagramConnected: Boolean(instagram),
    setup: profile?.setup,
    aboutStep: about.aboutStep,
    aboutDone: about.aboutDone,
  }
  return NextResponse.json({ pending: true, resume }, { headers: { 'Cache-Control': 'no-store' } })
}
