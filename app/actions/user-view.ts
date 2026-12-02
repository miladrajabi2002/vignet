'use server'

import { cookies } from 'next/headers'
import { getCurrentUser } from '@/lib/session'
import { canSwitchUsers } from '@/lib/admin/user-switcher'
import { USER_VIEW_COOKIE } from '@/lib/admin/user-view'

/** Turns the owner's «view as a regular user» mode on or off. */
export async function setUserView(on: boolean): Promise<void> {
  const current = await getCurrentUser()
  if (!current || !canSwitchUsers(current)) return
  const jar = await cookies()
  if (on) {
    jar.set(USER_VIEW_COOKIE, '1', {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      maxAge: 60 * 60 * 24 * 30,
    })
  } else {
    jar.delete(USER_VIEW_COOKIE)
  }
}
