import { NextResponse, type NextFetchEvent, type NextMiddleware, type NextRequest } from 'next/server'
import NextAuth from 'next-auth'
import { authConfig, PROTECTED_PREFIXES, sessionCookiesFor } from '@/auth.config'
import { SITE_ROUTE_PREFIX } from '@/lib/marketing/site-variant'
import { panelOrigin, redirectToPanel } from '@/lib/auth/panel-host'
import { isEnglishHost } from '@/lib/marketing/site-urls'
import { isLocale, loginPathForLocale, LOCALE_MAX_AGE, SITE_LOCALE_COOKIE } from '@/lib/locale'
import { SITE_LOCALE_DOMAIN } from '@/lib/marketing/language-preference'

// The session cookie's Domain follows the host (see auth.config sessionCookiesFor):
// one static instance per domain. NextAuth's lazy (function) config cannot be
// used here: its auth(handler) returns a Promise, not a middleware function.
const faAuth = NextAuth({ ...authConfig, ...sessionCookiesFor('vigent.ir') }).auth
const enAuth = NextAuth({ ...authConfig, ...sessionCookiesFor('vigent.me') }).auth

// ── Public site ─────────────────────────────────────────────────────────
// next.config.mjs (siteRewrites) serves /pricing from /vg-site/<variant>/pricing,
// the page prerendered for the URL's locale and visitor's signed-in state.
// Middleware keeps the internal /vg-site paths from being
// public URLs (they would duplicate every page for crawlers).
function routePublicSite(req: NextRequest): NextResponse | null {
  const { pathname } = req.nextUrl
  if (pathname === SITE_ROUTE_PREFIX || pathname.startsWith(`${SITE_ROUTE_PREFIX}/`)) {
    return new NextResponse('Not Found', { status: 404 })
  }
  return null
}

// The `authorized` callback in authConfig gates access (and redirects).
// When access is allowed, we forward the current pathname so server layouts can
// make routing decisions (e.g. onboarding redirects). This MUST be set on the
// outgoing *request* headers — a header set on `NextResponse.next()`'s response
// is never visible to `headers()` in a server component, which left the layout
// reading an empty pathname and redirecting /onboarding → /onboarding in a loop
// (blank page after a new user's first login).
function forwardPathname(req: NextRequest) {
  const requestHeaders = new Headers(req.headers)
  requestHeaders.set('x-pathname', req.nextUrl.pathname)
  requestHeaders.delete('x-vigent-locale')
  const locale = loginLocale(req)
  if (locale) requestHeaders.set('x-vigent-locale', locale)

  return NextResponse.next({ request: { headers: requestHeaders } })
}
const faAuthMiddleware = faAuth(forwardPathname) as unknown as NextMiddleware
const enAuthMiddleware = enAuth(forwardPathname) as unknown as NextMiddleware

const isDashboardPath = (path: string) =>
  PROTECTED_PREFIXES.some((prefix) => path === prefix || path.startsWith(`${prefix}/`))

function loginLocale(req: NextRequest) {
  if (!isEnglishHost(req.headers.get('host'))) return null
  if (req.nextUrl.pathname === '/en/login') return 'en'
  return req.nextUrl.pathname === '/login' ? 'fa' : null
}

function redirectLoginQuery(req: NextRequest) {
  if (!['GET', 'HEAD'].includes(req.method) || !loginLocale(req)) return null
  const legacyLocale = req.nextUrl.searchParams.get('lang')
  if (!isLocale(legacyLocale)) return null
  const target = req.nextUrl.clone()
  if (target.pathname === '/login') target.pathname = loginPathForLocale(legacyLocale)
  target.searchParams.delete('lang')
  return NextResponse.redirect(new URL(target.pathname + target.search, panelOrigin(req.headers.get('host')) ?? req.url), 307)
}

function redirectLegacyPanel(req: NextRequest) {
  const host = req.headers.get('host')?.split(':')[0].toLowerCase()
  if ((host !== 'vigent.ir' && host !== 'panel.vigent.ir') || !['GET', 'HEAD'].includes(req.method)) return null
  const { pathname, search } = req.nextUrl
  if (pathname !== '/login' && pathname !== '/en/login' && !isDashboardPath(pathname) && pathname !== '/admin' && !pathname.startsWith('/admin/')) return null
  const target = new URL(pathname + search, process.env.PANEL_ORIGIN_EN ?? 'https://panel.vigent.me')
  const response = NextResponse.redirect(target, 307)
  response.headers.set('Referrer-Policy', 'no-referrer')
  return response
}

export default async function proxy(req: NextRequest, event: NextFetchEvent) {
  const redirect = routePublicSite(req) ?? redirectLegacyPanel(req) ?? redirectToPanel(req, isDashboardPath) ?? redirectLoginQuery(req)
  if (redirect) return redirect

  const checkSession = isEnglishHost(req.headers.get('host')) ? enAuthMiddleware : faAuthMiddleware
  const response = await checkSession(req, event)
  // Auth.js renews its cookie on reads. An older action, API call or RSC
  // prefetch can finish after a switch and overwrite the new cookie. Renew
  // only on document visits and let the auth actions own their cookie writes.
  const documentRequest = req.method === 'GET' &&
    !req.headers.has('rsc') &&
    !req.headers.get('sec-purpose')?.includes('prefetch') &&
    (req.headers.get('sec-fetch-mode') === 'navigate' || req.headers.get('accept')?.includes('text/html'))
  if (!documentRequest || req.nextUrl.pathname.startsWith('/api/')) response?.headers.delete('set-cookie')
  // Remember the sign-in page's language for the site. Auth.js hands back a
  // plain Response (not a NextResponse), so append the header itself: the
  // old `instanceof NextResponse` check never matched and nothing was saved.
  const locale = loginLocale(req)
  if (locale && documentRequest && response) response.headers.append(
    'set-cookie',
    `${SITE_LOCALE_COOKIE}=${locale}; Domain=${SITE_LOCALE_DOMAIN}; Path=/; Max-Age=${LOCALE_MAX_AGE}; SameSite=Lax; Secure`,
  )
  return response
}

export const config = {
  // Next 16 proxy always runs on the Node.js runtime (the old middleware.ts
  // already opted into it), so no `runtime` key is needed or allowed here.
  matcher: [
        '/login',
        '/en/login',
        '/admin/:path*',
        '/overview/:path*',
        '/agents/:path*',
        '/products/:path*',
        '/services/:path*',
        '/conversations/:path*',
        '/contacts/:path*',
        '/analytics/:path*',
        '/integrations/:path*',
        '/billing/:path*',
        '/settings/:path*',
        '/onboarding/:path*',
        '/appointments/:path*',
        '/instagram/:path*',
        '/vigento/:path*',
        '/payments/:path*',
        '/store/:path*',
    '/api/agents/:path*',
    '/api/products/:path*',
    '/api/integrations/:path*',
    '/api/payments/:path*',
    // /api/sync/* is deliberately NOT matched: the WooCommerce webhook posts
    // bodies up to 4 MB there, and routing them through Node middleware left
    // the route handler with an already-disturbed body stream ("Response body
    // object should not be disturbed or locked"). The route authenticates
    // itself (webhook token + signature, or getCurrentUser for manual sync).
    '/api/settings/:path*',
    '/api/workspace/:path*',
    '/api/billing/checkout',
    // Internal paths of the static public site (routePublicSite).
    '/vg-site/:path*',
  ],
}
