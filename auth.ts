import NextAuth, { type NextAuthConfig } from 'next-auth'
import Credentials from 'next-auth/providers/credentials'
import { headers } from 'next/headers'
import { authConfig, sessionCookiesFor } from '@/auth.config'
import { resolveAuthRedirect } from '@/lib/auth/panel-host'
import { prisma } from '@/lib/prisma'
import { sendWelcomeSms, verifyOTP } from '@/lib/sms/ippanel'
import { normalizeEmail, verifyEmailOTP } from '@/lib/auth/email-otp'
import { endPendingSignup, getPendingSignup } from '@/lib/auth/pending-signup'
import { normalizePhone } from '@/lib/phone'
import { guessLocale } from '@/lib/locale-guess'
import { generateSlug } from '@/lib/utils'
import { TRIAL_SIGNUP_CREDIT_IRR } from '@/lib/billing/plans'
import { isPlatformOwnerPhone } from '@/lib/admin/owner'
import { allowOtpVerificationAttempt } from '@/lib/security/otp-attempts'
import { captureError, captureWarning, persistLog } from '@/lib/errors/capture'
import { getClientIp } from '@/lib/security/request-ip'
import { getRequestId } from '@/lib/observability/request-context'
import { verifyAdminImpersonationGrant } from '@/lib/admin/impersonation'
import { ADMIN_VISIBLE_USER_WHERE } from '@/lib/admin/reporting-scope'

/** Effectively "lifetime" for the platform owner's own subscription. */
const PLATFORM_OWNER_PLAN_END = new Date('2099-12-31T23:59:59Z')

/** The host a session belongs to: the route's request, or the current RSC/action request. */
async function sessionHost(req: Request | undefined): Promise<string | null> {
  if (req) return req.headers.get('host')
  try {
    return (await headers()).get('host')
  } catch {
    return null // outside a request (scripts): the default (vigent.ir) cookie
  }
}

// Lazy config: the session cookie's Domain follows the host (.vigent.ir or
// .vigent.me), so each domain keeps its own sign-in.
export const { handlers, auth, signIn, signOut } = NextAuth(async (req) => withHost(await sessionHost(req)))

function withHost(host: string | null): NextAuthConfig {
  return {
  ...authConfig,
  ...sessionCookiesFor(host),
  callbacks: {
    ...authConfig.callbacks,
    // NEXTAUTH_URL is vigent.ir, so Auth.js would send every server-side
    // signOut/signIn redirect there; panel.vigent.me must stay on its own panel.
    redirect({ url, baseUrl }: { url: string; baseUrl: string }) {
      return resolveAuthRedirect(url, baseUrl, host)
    },
  },
  logger: {
    error(error) {
      // Match on Auth.js's `type`, not `name`: `name` is the class name, which
      // the production bundle minifies (Sentry showed CredentialsSignin as "u").
      const errorType = (error as Error & { type?: string })?.type ?? error?.name
      if (errorType === 'UnknownAction') return
      // Missing CSRF is a rejected/malformed sign-in request (commonly an
      // expired tab or an internet scanner), not an application failure.
      // CredentialsSignin is every authorize() that returned null: a mistyped
      // or expired code, a rate-limited attempt. authorize logs the reason
      // itself; this stays a warning so a wrong OTP never pages Sentry.
      if (errorType === 'MissingCSRF' || errorType === 'CredentialsSignin') {
        captureWarning('auth:next-auth', error)
        return
      }
      captureError('auth:next-auth', error)
    },
  },
  providers: [
    Credentials({
      id: 'admin-impersonation',
      name: 'admin-impersonation',
      credentials: {
        grant: { label: 'Grant', type: 'text' },
      },
      async authorize(credentials) {
        const grant = verifyAdminImpersonationGrant(String(credentials?.grant ?? ''))
        if (!grant) return null

        const select = {
          id: true,
          name: true,
          phone: true,
          workspaceId: true,
          platformRole: true,
        } as const

        const user = await prisma.user.findFirst({
          where: {
            ...ADMIN_VISIBLE_USER_WHERE,
            id: grant.userId,
            workspaceId: grant.workspaceId,
            platformRole: 'USER',
          },
          select,
        })
        if (!user) {
          // The owner leaving a support session: restore their own, ordinary
          // session (no impersonation marker, no 60-minute bound).
          const owner = await prisma.user.findFirst({
            where: { id: grant.userId, workspaceId: grant.workspaceId, platformRole: 'ADMIN' },
            select,
          })
          return owner && isPlatformOwnerPhone(owner.phone) ? owner : null
        }

        return {
          ...user,
          impersonatedByAdmin: true,
          impersonationExpiresAt: grant.sessionExpiresAt,
          impersonatorId: grant.impersonatorId,
        }
      },
    }),
    Credentials({
      name: 'phone-otp',
      credentials: {
        phone: { label: 'Phone', type: 'text' },
        // vigent.me / panel.vigent.me sign in by email instead (no SMS abroad).
        email: { label: 'Email', type: 'text' },
        code: { label: 'Code', type: 'text' },
        name: { label: 'Name', type: 'text' },
        // Device hints for a new email account's panel language (lib/locale-guess).
        timeZone: { label: 'Time zone', type: 'text' },
        languages: { label: 'Languages', type: 'text' },
      },
      async authorize(credentials, request) {
        const startedAt = Date.now()
        const requestId = getRequestId(request.headers)
        const ip = getClientIp(request.headers)
        const code = String(credentials?.code ?? '')
        const name = credentials?.name ? String(credentials.name).trim() : null
        const emailInput = normalizeEmail(credentials?.email)
        const phoneInput = emailInput ? null : normalizePhone(String(credentials?.phone ?? ''))
        const pendingSignup = name ? await getPendingSignup() : null
        // Tabs opened before this flow changed may still submit the original code.
        const signup = pendingSignup && (!code || pendingSignup.contact === (phoneInput ?? emailInput))
          ? pendingSignup
          : null
        const email = signup
          ? (signup.channel === 'email' ? signup.contact : null)
          : emailInput
        const phone = signup
          ? (signup.channel === 'phone' ? signup.contact : null)
          : phoneInput
        // The identity this sign-in proves: a phone number or an email address.
        const identity = phone ?? email
        if (!identity || (!signup && !/^\d{6}$/.test(code))) {
          await persistLog('warn', 'auth:otp:authorize-invalid-input', 'Malformed login credentials', {
            metadata: { requestId, ip, phoneValid: Boolean(phone), emailValid: Boolean(email), codeLength: code.length },
          })
          return null
        }
        const isOwner = phone ? isPlatformOwnerPhone(phone) : false

        if (!signup) {
          // Rate-limit attempts independently from OTP delivery.
          if (!(await allowOtpVerificationAttempt(phone ?? `email:${email}`, request.headers))) {
            await persistLog('warn', 'auth:otp:authorize-rate-limit', 'OTP sign-in rate limit exceeded', {
              metadata: { identity, requestId, ip, durationMs: Date.now() - startedAt },
            })
            return null
          }

          const valid = phone ? await verifyOTP(phone, code) : await verifyEmailOTP(email!, code)
          if (!valid) {
            await persistLog('warn', 'auth:otp:authorize-invalid-code', 'Incorrect or expired OTP supplied for sign-in', {
              metadata: { identity, requestId, ip, durationMs: Date.now() - startedAt },
            })
            return null
          }
        }

        // Upsert user — first-time login creates a workspace + owner.
        let user = await prisma.user.findUnique({ where: phone ? { phone } : { email: email! } })
        const existingUserAtStart = Boolean(user)
        if (!user) {
          // Name is required to register (the registration form enforces this
          // client-side too). Reject if somehow empty so we never create a
          // workspace/user without an owner name.
          if (!name) {
            await persistLog('warn', 'auth:otp:registration-name-missing', 'Valid OTP could not create a user because the name was missing', {
              metadata: { identity, requestId, ip, durationMs: Date.now() - startedAt },
            })
            return null
          }
          const platformRole = isOwner ? 'ADMIN' : 'USER'
          // One transaction: a failed user.create must not leave an ownerless
          // workspace row holding trial credit.
          user = await prisma.$transaction(async (tx) => {
            const workspace = await tx.workspace.create({
              data: {
                name: name || 'کسب‌وکار من',
                slug: generateSlug(),
                // One full month to experience the platform. The starter reply
                // credit remains unchanged; only successful AI replies consume it.
                trialEndsAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
                aiCreditBalanceIRR: TRIAL_SIGNUP_CREDIT_IRR,
                excludeFromAdminReports: platformRole === 'ADMIN',
              },
            })
            return tx.user.create({
              data: {
                // A phone (SMS) account is Iranian: Persian. An email account
                // follows the device: Persian for an Iranian time zone or a
                // Persian browser, English for everyone else.
                ...(phone
                  ? { phone, language: 'fa' }
                  : {
                      email: email!,
                      language: guessLocale({
                        timeZone: typeof credentials?.timeZone === 'string' ? credentials.timeZone : null,
                        languages: typeof credentials?.languages === 'string' ? credentials.languages.split(',') : null,
                      }),
                    }),
                name,
                workspaceId: workspace.id,
                platformRole,
              },
            })
          })
          if (phone) await sendWelcomeSms(phone, { name })
        } else if ((name && !user.name) || user.platformRole !== (isOwner ? 'ADMIN' : 'USER')) {
          user = await prisma.user.update({
            where: { id: user.id },
            data: {
              ...(name && !user.name ? { name } : {}),
              platformRole: isOwner ? 'ADMIN' : 'USER',
            },
          })
        }

        if (user.platformRole === 'ADMIN') {
          // The platform owner's workspace is internal: a lifetime Business
          // (سازمانی) plan, hidden from every admin list and report.
          await prisma.$transaction([
            prisma.workspace.update({
              where: { id: user.workspaceId },
              data: { excludeFromAdminReports: true, plan: 'BUSINESS' },
            }),
            prisma.subscription.upsert({
              where: { workspaceId: user.workspaceId },
              create: {
                workspaceId: user.workspaceId,
                plan: 'BUSINESS',
                status: 'ACTIVE',
                monthlyPrice: 0,
                currentPeriodEnd: PLATFORM_OWNER_PLAN_END,
              },
              update: { plan: 'BUSINESS', status: 'ACTIVE', currentPeriodEnd: PLATFORM_OWNER_PLAN_END },
            }),
          ])
        }

        if (signup && !(await endPendingSignup())) return null

        // Login report (گزارش ورود به پنل): one row per successful sign-in plus
        // a denormalized lastLoginAt for the admin user list/profile. Best-effort —
        // a logging failure must never block the sign-in itself.
        try {
          const userAgent = request.headers.get('user-agent')?.slice(0, 512) ?? null
          await prisma.loginEvent.create({
            data: {
              userId: user.id,
              workspaceId: user.workspaceId,
              ip,
              userAgent,
              isNewUser: !existingUserAtStart,
            },
          })
          await prisma.user.update({
            where: { id: user.id },
            data: { lastLoginAt: new Date() },
          })
        } catch (error) {
          captureWarning('auth:login-event-write', error, {
            workspaceId: user.workspaceId,
            metadata: { identity, userId: user.id, requestId },
          })
        }

        await persistLog('info', 'auth:otp:sign-in-success', phone ? 'Phone OTP sign-in completed' : 'Email OTP sign-in completed', {
          workspaceId: user.workspaceId,
          metadata: {
            identity,
            userId: user.id,
            requestId,
            ip,
            isNewUser: !existingUserAtStart,
            platformRole: user.platformRole,
            durationMs: Date.now() - startedAt,
          },
        })

        return {
          id: user.id,
          name: user.name,
          phone: user.phone,
          workspaceId: user.workspaceId,
          platformRole: user.platformRole,
        }
      },
    }),
  ],
  }
}
