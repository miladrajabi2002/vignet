import { cache } from 'react'
import { auth } from '@/auth'
import { isLocale, type Locale } from '@/lib/locale'
import { prisma } from '@/lib/prisma'

/**
 * The signed-in user's panel language (User.language), or null when no one
 * is signed in. The account is the source of truth for the panel: a cookie is
 * per browser and per domain, so a new phone, the installed PWA or a login
 * that came through vigent.ir would otherwise fall back to the host default.
 * One primary-key read per request (cached for the render).
 */
export const getAccountLocale = cache(async (): Promise<Locale | null> => {
  const session = await auth()
  const id = (session?.user as { id?: string } | undefined)?.id
  if (!id) return null
  const user = await prisma.user.findUnique({ where: { id }, select: { language: true } })
  return isLocale(user?.language) ? user.language : null
})
