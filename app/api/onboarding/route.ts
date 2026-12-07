import { NextResponse } from 'next/server'
import { getCurrentUser } from '@/lib/session'
import { computeOnboarding, syncOnboarding } from '@/lib/onboarding'
import { prisma } from '@/lib/prisma'
import {
  businessProfileInputSchema,
  normalizeBusinessProfile,
  readBusinessProfile,
  setupStateSchema,
} from '@/lib/verticals/profile'
import { getVerticalPack } from '@/lib/verticals/registry'
import { forgetWorkspaceCapabilities } from '@/lib/verticals/workspace-capabilities'

export async function GET() {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401 })

  const [state, workspace] = await Promise.all([
    computeOnboarding(user.workspaceId),
    prisma.workspace.findUnique({
      where: { id: user.workspaceId },
      select: { businessType: true, businessProfile: true },
    }),
  ])
  return NextResponse.json({
    ...state,
    businessType: workspace?.businessType ?? 'CUSTOM',
    businessProfile: readBusinessProfile(workspace?.businessProfile, workspace?.businessType),
    vertical: getVerticalPack(workspace?.businessType),
  })
}

// Recompute onboarding conditions server-side and persist the result.
export async function PATCH(request: Request) {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401 })

  const json = await request.json().catch(() => null)
  if (json !== null && Object.keys(json as object).length > 0) {
    const action = typeof (json as { action?: unknown }).action === 'string'
      ? (json as { action: string }).action
      : null
    if (action === 'SKIP_KNOWLEDGE' || action === 'SKIP_CHANNEL') {
      await prisma.workspace.update({
        where: { id: user.workspaceId },
        data: action === 'SKIP_KNOWLEDGE'
          ? { onboardingKnowledgeSkipped: true }
          : { onboardingChannelSkipped: true },
      })
    } else if (action === 'FINISH') {
      const state = await computeOnboarding(user.workspaceId)
      if (!state.completed) {
        return NextResponse.json({ error: 'SETUP_INCOMPLETE' }, { status: 409 })
      }
      await prisma.workspace.update({
        where: { id: user.workspaceId },
        data: { onboardingCompleted: true, onboardingStep: state.step },
      })
    } else if (action === 'SETUP') {
      // Setup answers only (which steps apply, where the owner is).
      const setup = setupStateSchema.safeParse((json as { setup?: unknown }).setup)
      if (!setup.success) return NextResponse.json({ error: 'INVALID' }, { status: 400 })
      const stored = await prisma.workspace.findUnique({ where: { id: user.workspaceId }, select: { name: true, businessType: true, businessProfile: true } })
      const profile = readBusinessProfile(stored?.businessProfile, stored?.businessType)
      if (!profile) return NextResponse.json({ error: 'NO_PROFILE' }, { status: 409 })
      await prisma.workspace.update({
        where: { id: user.workspaceId },
        data: { businessProfile: normalizeBusinessProfile({ ...profile, locale: 'fa', setup: { ...profile.setup, ...setup.data } }) },
      })
    } else {
    const parsed = businessProfileInputSchema.safeParse(json)
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'INVALID', issues: parsed.error.flatten() },
        { status: 400 },
      )
    }
    // Settings saves the profile without the setup-only fields; keep the
    // stored ones unless this request sends its own.
    const stored = await prisma.workspace.findUnique({ where: { id: user.workspaceId }, select: { businessType: true, businessProfile: true } })
    const storedProfile = readBusinessProfile(stored?.businessProfile, stored?.businessType)
    await prisma.workspace.update({
      where: { id: user.workspaceId },
      data: {
        businessType: parsed.data.businessType,
        // The workspace carries the shop's name everywhere it is listed (admin,
        // reports, notifications); sign-up seeds it with the owner's name.
        name: parsed.data.businessName,
        businessProfile: normalizeBusinessProfile({
          ...parsed.data,
          // Once a site was read, its address changes only through
          // /api/onboarding/read, which allows a single change.
          website: storedProfile?.website ?? parsed.data.website,
          setup: parsed.data.setup ? { ...storedProfile?.setup, ...parsed.data.setup } : storedProfile?.setup,
          // «معرفی کسب‌وکار» answers are written only by /api/onboarding/about.
          intake: storedProfile?.intake,
        }),
      },
    })
    forgetWorkspaceCapabilities(user.workspaceId)
    }
  }
  const state = await syncOnboarding(user.workspaceId)
  const workspace = await prisma.workspace.findUnique({
    where: { id: user.workspaceId },
    select: { businessType: true, businessProfile: true },
  })
  return NextResponse.json({
    ...state,
    businessType: workspace?.businessType ?? 'CUSTOM',
    businessProfile: readBusinessProfile(workspace?.businessProfile, workspace?.businessType),
    vertical: getVerticalPack(workspace?.businessType),
  })
}
