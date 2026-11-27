import { NextResponse } from 'next/server'
import { z } from 'zod'
import { getCurrentUser } from '@/lib/session'
import { prisma } from '@/lib/prisma'
import { applyBusinessType } from '@/lib/onboarding/business-type'
import { BUSINESS_TYPES, CAPABILITY_KEYS } from '@/lib/verticals/registry'

/** Undo of the type the site analysis picked: the owner's type comes back. */
const bodySchema = z.object({
  businessType: z.enum(BUSINESS_TYPES),
  capabilities: z.array(z.enum(CAPABILITY_KEYS)).max(CAPABILITY_KEYS.length),
})

export async function POST(req: Request) {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401 })
  const parsed = bodySchema.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: 'INVALID' }, { status: 400 })
  // Setup only: afterwards the type is changed in Settings, without
  // resetting the agent's name, role and greeting.
  const workspace = await prisma.workspace.findUnique({ where: { id: user.workspaceId }, select: { onboardingCompleted: true } })
  if (workspace?.onboardingCompleted) return NextResponse.json({ error: 'SETUP_DONE' }, { status: 409 })
  await applyBusinessType(user.workspaceId, parsed.data.businessType, parsed.data.capabilities)
  return NextResponse.json({ ok: true })
}
