import type { NextAuthConfig } from 'next-auth'
import { panelOrigin, sessionCookieDomain, sessionCookieName } from '@/lib/auth/panel-host'
import { loginPathForLocale, SITE_LOCALE_COOKIE } from '@/lib/locale'
import { isEnglishHost } from '@/lib/marketing/site-urls'

/**
 * Top-level page route prefixes that require an authenticated session.
 * The dashboard lives in the (dashboard) route group, so its pages are
 * served at these root paths (no /dashboard prefix).
 */
export const PROTECTED_PREFIXES = [
  '/overview',
  '/agents',
  '/products',
  '/services',
  '/conversations',
  '/contacts',
  '/analytics',
  '/integrations',
  '/billing',
  '/settings',
  '/onboarding',
	'/appointments',
	'/instagram',
	'/vigento',
	'/payments',
	'/store',
]

/**
 * The session cookie for a request's host: one session for vigent.ir and
 * panel.vigent.ir (Domain=.vigent.ir), another for vigent.me and
 * panel.vigent.me (Domain=.vigent.me). See lib/auth/panel-host.
 */
export function sessionCookiesFor(host: string | null | undefined): Pick<NextAuthConfig, 'cookies'> {
  const domain = sessionCookieDomain(host)
  if (!domain) return {}
  return {
    cookies: {
      sessionToken: {
        name: sessionCookieName(),
        options: {
          httpOnly: true,
          sameSite: 'lax' as const,
          path: '/',
          secure: process.env.NODE_ENV === 'production',
          domain,
        },
      },
    },
  }
}

/**
 * Edge-safe auth config — shared by middleware and the Node auth instance.
 * Contains NO providers that need Node APIs (Prisma, ioredis); those are
 * added in auth.ts.
 */
export const authConfig = {
  pages: { signIn: '/login' },
  session: { strategy: 'jwt' },
  trustHost: true,
  providers: [],
  callbacks: {
    authorized({ auth, request: { nextUrl, headers, cookies } }) {
      const isLoggedIn = !!auth?.user
      const path = nextUrl.pathname

      if (path.startsWith('/login') || path === '/en/login') {
        if (isLoggedIn) {
          return Response.redirect(new URL('/overview', nextUrl))
        }
        return true
      }

      const isProtected = PROTECTED_PREFIXES.some(
        (prefix) => path === prefix || path.startsWith(`${prefix}/`),
      )
      if (isProtected && !isLoggedIn) {
        const locale = cookies.get(SITE_LOCALE_COOKIE)?.value
        const host = headers.get('host')
        if (locale === 'en' && isEnglishHost(host)) {
          const login = new URL(loginPathForLocale(locale), panelOrigin(host) ?? nextUrl)
          login.searchParams.set('next', nextUrl.pathname + nextUrl.search)
          return Response.redirect(login, 307)
        }
        return false // Auth.js redirects to the default sign-in page.
      }

      return true
    },
    jwt({ token, user }) {
      if (user) {
        token.id = user.id as string
        token.workspaceId = user.workspaceId
        token.platformRole = user.platformRole
        token.phone = user.phone
        token.name = user.name ?? null
        token.impersonatedByAdmin = user.impersonatedByAdmin === true
        token.impersonationExpiresAt = user.impersonationExpiresAt
        token.impersonatorId = user.impersonatorId
      }
      return token
    },
    session({ session, token }) {
      if (session.user) {
        session.user.id = token.id as string
        session.user.workspaceId = token.workspaceId as string
        session.user.platformRole = token.platformRole as string
        session.user.phone = token.phone as string
        session.user.impersonatedByAdmin = token.impersonatedByAdmin === true
        session.user.impersonationExpiresAt = typeof token.impersonationExpiresAt === 'number'
          ? token.impersonationExpiresAt
          : undefined
        session.user.impersonatorId = typeof token.impersonatorId === 'string'
          ? token.impersonatorId
          : undefined
      }
      return session
    },
  },
} satisfies NextAuthConfig
