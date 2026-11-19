import type { Prisma } from '@prisma/client'
import { redirect } from 'next/navigation'
import { auth, signIn } from '@/auth'
import { prisma } from '@/lib/prisma'
import { getCurrentUser } from '@/lib/session'
import { ADMIN_OWNER_PHONE, isPlatformOwnerPhone } from '@/lib/admin/owner'
import { createAdminImpersonationGrant } from '@/lib/admin/impersonation'
import { captureWarning } from '@/lib/errors/capture'

export const dynamic = 'force-dynamic'

/** Restore the owner recorded in the signed session after support access ends. */
export async function GET(request: Request) {
  // Reached through an in-app (RSC) navigation, the router still holds the
  // dashboard layout that threw this redirect: it keeps that layout, re-fires
  // the redirect, and the second hit used to sign the freshly restored owner
  // out. Anything that is not a flight response makes the router load this URL
  // as a document instead, which drops the stale layout before the hand-off.
  if (request.headers.get('rsc') === '1') {
    return new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store' } })
  }

  const tokenUser = (await auth())?.user
  // A repeated hit (double navigation, back button) arrives after the owner's
  // own session is already restored. That is not a failed hand-off.
  if (tokenUser && await getCurrentUser()) redirect('/overview')
  const next = new URL(request.url).searchParams.get('next')
  const logout = next ? `/api/auth/force-logout?next=${encodeURIComponent(next)}` : '/api/auth/force-logout'
  const impersonatorId = tokenUser?.impersonatedByAdmin ? tokenUser.impersonatorId : undefined

  const owner = impersonatorId
    ? await prisma.user.findFirst({
        where: { id: impersonatorId, platformRole: 'ADMIN' },
        select: { id: true, workspaceId: true, phone: true },
      })
    : null
  if (!owner || !isPlatformOwnerPhone(owner.phone)) redirect(logout)

  try {
    await prisma.adminAuditLog.create({
      data: {
        adminPhone: ADMIN_OWNER_PHONE || 'unconfigured',
        action: 'STOP_USER_IMPERSONATION',
        targetType: 'User',
        targetId: tokenUser?.id ?? 'unknown',
        payload: {
          workspaceId: tokenUser?.workspaceId ?? null,
          source: (tokenUser?.impersonationExpiresAt ?? 0) <= Date.now() ? 'SESSION_EXPIRED' : 'SESSION_RECOVERY',
        } as Prisma.InputJsonValue,
      },
    })
  } catch (error) {
    captureWarning('admin:impersonation:expired-audit', error, {
      metadata: { userId: tokenUser?.id },
    })
  }

  await signIn('admin-impersonation', {
    grant: createAdminImpersonationGrant(owner.id, owner.workspaceId).token,
    redirectTo: '/overview',
    redirect: false,
  })
  redirect('/overview')
}
