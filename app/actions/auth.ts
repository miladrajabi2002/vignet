'use server'

import { auth, signOut } from '@/auth'
import { stopUserImpersonation } from '@/app/actions/impersonation'

/**
 * Sign out, or leave an owner support session. Returns where the browser
 * should go; the caller does a full page load there (see switchSession in
 * app/actions/impersonation for why this is not a server-side redirect).
 */
export async function logout(): Promise<string> {
  const session = await auth()
  if (session?.user?.impersonatedByAdmin) return stopUserImpersonation()
  const res = await signOut({ redirectTo: '/', redirect: false }) as { redirect?: string }
  return res.redirect ?? '/'
}
