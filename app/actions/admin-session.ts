'use server'

import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { ADMIN_COOKIE } from '@/lib/admin/auth'

/**
 * «خروج از پنل مدیریت»: the console has no sign-in of its own (the owner's
 * phone account opens it), so dropping only the admin cookie would let the
 * next /admin visit straight back in. Sign out of the account as well.
 */
export async function adminLogout(): Promise<void> {
  const cookieStore = await cookies()
  cookieStore.delete(ADMIN_COOKIE)
  redirect('/logout')
}
