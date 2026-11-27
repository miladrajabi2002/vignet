'use server'

import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import type { Prisma } from '@prisma/client'
import { signIn, signOut } from '@/auth'
import { prisma } from '@/lib/prisma'
import { getCurrentUser } from '@/lib/session'
import { ADMIN_OWNER_PHONE } from '@/lib/admin/owner'
import { ADMIN_COOKIE, createSessionToken } from '@/lib/admin/auth'
import { ADMIN_VISIBLE_USER_WHERE } from '@/lib/admin/reporting-scope'
import { createAdminImpersonationGrant } from '@/lib/admin/impersonation'
import {
  canSwitchUsers,
  listSwitchableUsers,
  type SwitchableUser,
} from '@/lib/admin/user-switcher'
import { captureWarning } from '@/lib/errors/capture'

/** Accounts the platform owner can open from the dashboard header switcher. */
export async function loadSwitchableUsers(): Promise<SwitchableUser[]> {
  const current = await getCurrentUser()
  if (!current || !canSwitchUsers(current)) return []
  return listSwitchableUsers()
}

/**
 * The OTP sign-in on the owner phone stands in for the admin password: audit
 * the hand-off and mint the admin cookie. Callers check `canSwitchUsers` first.
 */
async function mintAdminSessionFromDashboard(
  current: { id: string; impersonatedByAdmin?: boolean },
  source: 'HEADER_BUTTON' | 'ADMIN_LINK',
): Promise<void> {
  try {
    await prisma.adminAuditLog.create({
      data: {
        adminPhone: ADMIN_OWNER_PHONE || 'unconfigured',
        action: 'ADMIN_SESSION_FROM_DASHBOARD',
        targetType: 'User',
        targetId: current.id,
        payload: { impersonating: current.impersonatedByAdmin === true, source } as Prisma.InputJsonValue,
      },
    })
  } catch (error) {
    captureWarning('admin:dashboard-entry:audit', error, { metadata: { userId: current.id } })
  }

  const { value, maxAge } = createSessionToken()
  ;(await cookies()).set(ADMIN_COOKIE, value, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge,
  })
}

/** Open /admin straight from the owner's dashboard header. */
export async function openAdminPanel(): Promise<void> {
  const current = await getCurrentUser()
  if (!current || !canSwitchUsers(current)) redirect('/overview')
  await mintAdminSessionFromDashboard(current, 'HEADER_BUTTON')
  redirect('/admin')
}

/** Only admin pages, never the login screen or another origin. */
function safeAdminPath(raw: string): string {
  const path = raw.trim()
  if (path.length > 512 || path.startsWith('//') || path.includes('\\')) return '/admin'
  if (path !== '/admin' && !path.startsWith('/admin/') && !path.startsWith('/admin?')) return '/admin'
  if (path === '/admin/login' || path.startsWith('/admin/login/') || path.startsWith('/admin/login?')) return '/admin'
  return path
}

/**
 * An /admin link (bell, push, email) opened by the owner without an admin
 * cookie: the dashboard sign-in already proves who they are, so enter
 * directly and return the page they asked for. Anyone else gets the login.
 */
export async function enterAdminFromDashboard(next: string): Promise<string> {
  const current = await getCurrentUser()
  if (!current || !canSwitchUsers(current)) return '/admin/login'
  await mintAdminSessionFromDashboard(current, 'ADMIN_LINK')
  return safeAdminPath(next)
}

/**
 * Where the browser goes after a session switch. Returned instead of a
 * server-side redirect: Next streams a same-host action redirect by fetching
 * the page from 127.0.0.1, middleware bounces that to the public panel, the
 * cross-origin hop drops the new session cookie, and the page then renders
 * signed out and sends the browser to force-logout. A full page load also
 * drops every client-side trace of the previous account.
 */
async function switchSession(grant: string, redirectTo: string): Promise<string> {
  await signIn('admin-impersonation', { grant, redirectTo, redirect: false })
  return redirectTo
}

export async function startUserImpersonation(formData: FormData): Promise<string> {
  const current = await getCurrentUser()
  if (!current) return '/api/auth/support-return'
  if (!canSwitchUsers(current)) return '/overview'

  const userId = String(formData.get('userId') ?? '').trim()
  if (!userId || userId.length > 128) throw new Error('IMPERSONATION_USER_NOT_FOUND')

  const user = await prisma.user.findFirst({
    where: {
      ...ADMIN_VISIBLE_USER_WHERE,
      id: userId,
      platformRole: 'USER',
    },
    select: {
      id: true,
      workspaceId: true,
      name: true,
      workspace: { select: { onboardingCompleted: true } },
    },
  })
  if (!user) throw new Error('IMPERSONATION_USER_NOT_FOUND')

  // Switching from one customer to another keeps the original owner as the
  // impersonator, so the session can always fall back to the owner account.
  const impersonatorId = current.impersonatedByAdmin ? current.impersonatorId : current.id
  const grant = createAdminImpersonationGrant(user.id, user.workspaceId, Date.now(), impersonatorId)
  await prisma.adminAuditLog.create({
    data: {
      adminPhone: ADMIN_OWNER_PHONE || 'unconfigured',
      action: 'START_USER_IMPERSONATION',
      targetType: 'User',
      targetId: user.id,
      payload: {
        workspaceId: user.workspaceId,
        sessionExpiresAt: new Date(grant.sessionExpiresAt).toISOString(),
        source: 'DASHBOARD_USER_SWITCHER',
      } as Prisma.InputJsonValue,
    },
  })

  return switchSession(grant.token, user.workspace.onboardingCompleted ? '/overview' : '/onboarding')
}

/** Leave the support session and land back in the owner's own dashboard. */
export async function stopUserImpersonation(): Promise<string> {
  const user = await getCurrentUser()
  if (!user) return '/api/auth/support-return'
  if (!user.impersonatedByAdmin) return '/overview'

  try {
    await prisma.adminAuditLog.create({
      data: {
        adminPhone: ADMIN_OWNER_PHONE || 'unconfigured',
        action: 'STOP_USER_IMPERSONATION',
        targetType: 'User',
        targetId: user.id,
        payload: {
          workspaceId: user.workspaceId,
          source: 'USER_DASHBOARD',
        } as Prisma.InputJsonValue,
      },
    })
  } catch (error) {
    // Losing the audit write must never trap the admin inside the user session.
    captureWarning('admin:impersonation:stop-audit', error, {
      workspaceId: user.workspaceId,
      metadata: { userId: user.id },
    })
  }

  const owner = ADMIN_OWNER_PHONE
    ? await prisma.user.findFirst({
        where: { id: user.impersonatorId, phone: ADMIN_OWNER_PHONE, platformRole: 'ADMIN' },
        select: { id: true, workspaceId: true },
      })
    : null
  if (!owner) {
    const res = await signOut({ redirectTo: '/login', redirect: false }) as { redirect?: string }
    return res.redirect ?? '/login'
  }

  return switchSession(createAdminImpersonationGrant(owner.id, owner.workspaceId).token, '/overview')
}
