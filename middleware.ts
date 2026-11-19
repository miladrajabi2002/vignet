import { NextResponse, type NextFetchEvent, type NextMiddleware, type NextRequest } from 'next/server'
import NextAuth from 'next-auth'
import { authConfig, PROTECTED_PREFIXES, sessionCookiesFor } from '@/auth.config'
import { SITE_ROUTE_PREFIX } from '@/lib/marketing/site-variant'
import { redirectToPanel } from '@/lib/auth/panel-host'
import { isEnglishHost } from '@/lib/marketing/site-urls'

// The session cookie's Domain follows the host (see auth.config sessionCookiesFor):
// one static instance per domain. NextAuth's lazy (function) config cannot be
// used here: its auth(handler) returns a Promise, not a middleware function.
const faAuth = NextAuth({ ...authConfig, ...sessionCookiesFor('vigent.ir') }).auth
const enAuth = NextAuth({ ...authConfig, ...sessionCookiesFor('vigent.me') }).auth

// ── Public site ─────────────────────────────────────────────────────────
// next.config.mjs (siteRewrites) serves /pricing from /vg-site/<variant>/pricing,
// the page prerendered for this host's locale (vigent.me → English) and the
// visitor's signed-in state; its redirects send the old vigent.ir/en/* URLs to
// vigent.me. Middleware only keeps the internal /vg-site paths from being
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

  return NextResponse.next({ request: { headers: requestHeaders } })
}
const faAuthMiddleware = faAuth(forwardPathname) as unknown as NextMiddleware
const enAuthMiddleware = enAuth(forwardPathname) as unknown as NextMiddleware

const isDashboardPath = (path: string) =>
  PROTECTED_PREFIXES.some((prefix) => path === prefix || path.startsWith(`${prefix}/`))

export default async function middleware(req: NextRequest, event: NextFetchEvent) {
  const redirect = routePublicSite(req) ?? redirectToPanel(req, isDashboardPath)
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
  return response
}

export const config = {
  // Node.js runtime (stable since Next 15.5). The app only ever runs on
  // `next start` under Node, so the Edge sandbox bought nothing, and bundling
  // next-auth for Edge produced a jose CompressionStream warning on every build.
  runtime: 'nodejs',
  matcher: [
        '/login',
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
    '/api/campaigns/:path*',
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
