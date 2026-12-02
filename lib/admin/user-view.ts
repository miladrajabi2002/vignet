import { cookies } from 'next/headers'

/**
 * Platform owner only: while this cookie is set the dashboard drops the
 * account switcher and the admin shortcut, so the panel looks exactly as a
 * customer sees it. It only hides owner UI; it grants and removes nothing.
 */
export const USER_VIEW_COOKIE = 'vigent_user_view'

export async function inUserView(): Promise<boolean> {
  return (await cookies()).get(USER_VIEW_COOKIE)?.value === '1'
}
