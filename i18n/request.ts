import { getRequestConfig } from 'next-intl/server'
import { cookies, headers } from 'next/headers'
import { DEFAULT_LOCALE, isLocale, LOCALE_COOKIE, SITE_LOCALE_COOKIE } from '@/lib/locale'
import { isEnglishHost } from '@/lib/marketing/site-urls'

export default getRequestConfig(async ({ requestLocale }) => {
  // The static public site pins its locale from the URL (setRequestLocale in
  // lib/marketing/enter-site.ts); reading headers or cookies there would make
  // every public page per-request again.
  const pinnedLocale = await requestLocale
  if (isLocale(pinnedLocale)) {
    return {
      locale: pinnedLocale,
      messages: (await import(`../messages/${pinnedLocale}.json`)).default,
    }
  }

  // Locale resolution order:
  //   1. `locale` cookie — the dashboard language toggle (host-only, so each
  //      domain remembers its own choice).
  //   2. The host: vigent.me and panel.vigent.me default to English.
  //   3. Default (fa).
  const headerStore = await headers()
  const cookieStore = await cookies()
  const currentSite = isEnglishHost(headerStore.get('host'))
  const cookieLocale = cookieStore.get(currentSite ? SITE_LOCALE_COOKIE : LOCALE_COOKIE)?.value
  const requestedLocale = headerStore.get('x-vigent-locale')

  const locale = currentSite && isLocale(requestedLocale) ? requestedLocale : isLocale(cookieLocale)
    ? cookieLocale
    : currentSite
      ? 'en'
      : DEFAULT_LOCALE

  return {
    locale,
    messages: (await import(`../messages/${locale}.json`)).default,
  }
})
