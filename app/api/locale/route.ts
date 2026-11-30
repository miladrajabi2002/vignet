import { cookies } from 'next/headers'
import { isLocale, LOCALE_COOKIE, LOCALE_MAX_AGE, SITE_LOCALE_COOKIE } from '@/lib/locale'
import { SITE_LOCALE_DOMAIN } from '@/lib/marketing/language-preference'
import { isEnglishHost } from '@/lib/marketing/site-urls'

export async function POST(request: Request) {
  if (!request.headers.get('content-type')?.toLowerCase().startsWith('application/json')) {
    return Response.json({ error: 'Expected application/json' }, { status: 415 })
  }

  let payload: unknown
  try {
    payload = await request.json()
  } catch {
    return Response.json({ error: 'Invalid JSON' }, { status: 400 })
  }

  const locale =
    typeof payload === 'object' && payload !== null && 'locale' in payload
      ? (payload as { locale?: unknown }).locale
      : undefined

  if (typeof locale !== 'string' || !isLocale(locale)) {
    return Response.json({ error: 'Unsupported locale' }, { status: 400 })
  }

  const cookieStore = await cookies()
  const currentSite = isEnglishHost(request.headers.get('host'))
  cookieStore.set(currentSite ? SITE_LOCALE_COOKIE : LOCALE_COOKIE, locale, {
    path: '/',
    maxAge: LOCALE_MAX_AGE,
    sameSite: 'lax',
    httpOnly: !currentSite,
    ...(currentSite ? { domain: SITE_LOCALE_DOMAIN } : {}),
    secure: process.env.NODE_ENV === 'production',
  })

  return Response.json(
    { locale },
    { headers: { 'Cache-Control': 'no-store' } },
  )
}
