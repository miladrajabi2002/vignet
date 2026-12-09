import { getRequestConfig } from 'next-intl/server'
import { cookies, headers } from 'next/headers'
import { DEFAULT_LOCALE, isLocale, LOCALE_COOKIE, SITE_LOCALE_COOKIE } from '@/lib/locale'
import { isEnglishHost } from '@/lib/marketing/site-urls'
import { getAccountLocale } from '@/lib/account-locale'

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
  //   1. The sign-in pages pin theirs (/login Persian, /en/login English) via
  //      the x-vigent-locale header the proxy sets.
  //   2. Signed in: the account's language (User.language). A phone sign-up
  //      starts Persian, an email sign-up follows the device's time zone, and
  //      the panel's language switch saves to it — so it holds on every
  //      device and on both domains, with or without a cookie.
  //   3. The language cookie (the site's choice on vigent.me, the legacy
  //      host-only `locale` cookie elsewhere).
  //   4. The host: vigent.me and panel.vigent.me default to English.
  //   5. Default (fa).
  const headerStore = await headers()
  const cookieStore = await cookies()
  const currentSite = isEnglishHost(headerStore.get('host'))
  const cookieLocale = cookieStore.get(currentSite ? SITE_LOCALE_COOKIE : LOCALE_COOKIE)?.value
  const requestedLocale = headerStore.get('x-vigent-locale')

  const locale = currentSite && isLocale(requestedLocale)
    ? requestedLocale
    : (await getAccountLocale())
      ?? (isLocale(cookieLocale) ? cookieLocale : currentSite ? 'en' : DEFAULT_LOCALE)

  return {
    locale,
    messages: (await import(`../messages/${locale}.json`)).default,
  }
})
