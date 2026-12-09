import { LOCALE_MAX_AGE, SITE_LOCALE_COOKIE, type Locale } from '@/lib/locale'
import { EN_SITE_HOST } from '@/lib/marketing/site-urls'
import { PERSIAN_TIME_ZONES } from '@/lib/locale-guess'

export const SITE_LOCALE_DOMAIN = `.${EN_SITE_HOST.split(':')[0]}`

export function rememberSiteLocale(locale: Locale) {
  const hostname = window.location.hostname
  const sharesDomain = hostname === EN_SITE_HOST || hostname.endsWith(SITE_LOCALE_DOMAIN)
  document.cookie = `${SITE_LOCALE_COOKIE}=${locale}; path=/; max-age=${LOCALE_MAX_AGE}; samesite=lax${sharesDomain ? `; domain=${SITE_LOCALE_DOMAIN}` : ''}${window.location.protocol === 'https:' ? '; secure' : ''}`
}

/**
 * Runs before the page paints. Direct localized URLs remain crawlable.
 * Crawlers and preview bots are never redirected: rendering search engines run
 * outside Asia/Tehran, and a redirect here would make the Persian homepage look
 * like a redirect to /en. A Persian browser language also keeps the Persian page.
 */
export const firstVisitLocaleScript = `(() => {
  const { hostname, pathname, search, hash } = location;
  const host = ${JSON.stringify(EN_SITE_HOST)};
  if (hostname !== host && !hostname.endsWith('.' + host)) return;
  if (navigator.webdriver || /bot|crawl|spider|slurp|google|bing|yandex|baidu|duckduck|facebookexternalhit|preview|lighthouse|headless/i.test(navigator.userAgent || '')) return;
  const english = pathname === '/en' || pathname.startsWith('/en/');
  if (pathname !== '/' && !english) return;
  const name = ${JSON.stringify(SITE_LOCALE_COOKIE)};
  const saved = document.cookie.split('; ').find(cookie => cookie.startsWith(name + '='))?.split('=')[1];
  const save = value => { document.cookie = name + '=' + value + '; path=/; domain=.' + host + '; max-age=${LOCALE_MAX_AGE}; samesite=lax; secure'; };
  if (english) { if (saved !== 'en') save('en'); return; }
  let locale = saved;
  if (locale !== 'fa' && locale !== 'en') {
    const persianBrowser = (navigator.languages || [navigator.language]).some(lang => /^fa\\b/i.test(lang || ''));
    try { locale = persianBrowser || ${JSON.stringify(PERSIAN_TIME_ZONES)}.includes(Intl.DateTimeFormat().resolvedOptions().timeZone) ? 'fa' : 'en'; }
    catch { locale = 'en'; }
    save(locale);
  }
  if (locale === 'en') location.replace('/en' + search + hash);
})()`
