import { NextResponse } from 'next/server'
import { getCurrentUser } from '@/lib/session'
import { prisma } from '@/lib/prisma'
import { rateLimit } from '@/lib/ratelimit'
import { checkWorkspaceActive } from '@/lib/billing/entitlements'
import { captureError } from '@/lib/errors/capture'
import { readBusinessProfile } from '@/lib/verticals/profile'
import { IntakeError, intakeDoneFor, readAboutStep, saveBusinessIntake } from '@/lib/onboarding/business-intake-server'

/**
 * Setup's «معرفی کسب‌وکار» step.
 *   GET  — is it one of this owner's steps (asked again after the site and
 *          Instagram steps), and the answers kept for the current type.
 *   POST — save the answers and write them into the agent's knowledge; it
 *          returns once the knowledge is indexed, so the test chat knows it.
 */
export const dynamic = 'force-dynamic'

export async function GET() {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401 })
  const workspace = await prisma.workspace.findUnique({
    where: { id: user.workspaceId },
    select: { businessType: true, businessProfile: true },
  })
  const profile = readBusinessProfile(workspace?.businessProfile, workspace?.businessType)
  const state = await readAboutStep(user.workspaceId, { businessType: workspace?.businessType ?? null, businessProfile: workspace?.businessProfile })
  return NextResponse.json({
    ...state,
    businessType: workspace?.businessType ?? null,
    answers: intakeDoneFor(profile, workspace?.businessType) ? profile?.intake?.answers ?? null : null,
  }, { headers: { 'Cache-Control': 'no-store' } })
}

export async function POST(req: Request) {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401 })
  if (!(await rateLimit(`onboarding-about:${user.workspaceId}`, 12, 3600))) {
    return NextResponse.json({ error: 'RATE_LIMIT' }, { status: 429 })
  }
  if (!(await checkWorkspaceActive(user.workspaceId)).allowed) {
    return NextResponse.json({ error: 'PLAN_BLOCKED' }, { status: 402 })
  }
  const body = (await req.json().catch(() => null)) as { answers?: unknown } | null
  try {
    const result = await saveBusinessIntake(user.workspaceId, body?.answers)
    return NextResponse.json({ ok: true, tidied: result.tidied, indexed: result.indexed })
  } catch (error) {
    if (error instanceof IntakeError) {
      return NextResponse.json({ error: error.code }, { status: error.code === 'INVALID' ? 400 : 409 })
    }
    captureError('onboarding/about', error)
    return NextResponse.json({ error: 'GENERIC' }, { status: 500 })
  }
}
