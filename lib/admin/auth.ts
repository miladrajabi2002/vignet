import { cookies } from 'next/headers'
import crypto from 'crypto'

export { ADMIN_OWNER_NAME, ADMIN_OWNER_PHONE } from '@/lib/admin/owner'

/**
 * The /admin console session: a signed, expiring cookie, no database row.
 * There is no sign-in form; the owner's phone account (ADMIN_OWNER_PHONE,
 * signed in by SMS code) mints the cookie from the dashboard
 * (app/actions/impersonation.ts).
 */

const COOKIE_NAME = 'admin_session'
const SESSION_TTL_SECONDS = 12 * 60 * 60
function secret(): string {
        const s = process.env.ADMIN_SESSION_SECRET || process.env.AUTH_SECRET
        if (!s) throw new Error('ADMIN_SESSION_SECRET (or AUTH_SECRET) is not set')
        // Mix in ADMIN_PASS: admin session cookies are stateless (no server-side
        // record), so rotating the admin password is the operator's revocation
        // lever — it must immediately invalidate every outstanding session.
        return `${s}:${process.env.ADMIN_PASS ?? ''}`
}

function sign(payload: string): string {
        return crypto.createHmac('sha256', secret()).update(payload).digest('hex')
}

/** Constant-time string comparison that tolerates length mismatch. */
function safeEqual(a: string, b: string): boolean {
        const ab = Buffer.from(a)
        const bb = Buffer.from(b)
        if (ab.length !== bb.length) {
                // Still spend the comparison to avoid leaking length via timing.
                crypto.timingSafeEqual(ab, ab)
                return false
        }
        return crypto.timingSafeEqual(ab, bb)
}

/** Build the signed cookie value: "<expiryEpoch>.<hmac>". */
export function createSessionToken(): { value: string; maxAge: number } {
        const exp = Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS
        const nonce = crypto.randomBytes(24).toString('base64url')
        const payload = `${exp}.${nonce}`
        const value = `${payload}.${sign(payload)}`
        return { value, maxAge: SESSION_TTL_SECONDS }
}

function isValidToken(raw: string | undefined): boolean {
        if (!raw) return false
        const [expStr, nonce, sig] = raw.split('.')
        if (!expStr || !nonce || !sig) return false
        const exp = Number(expStr)
        if (!Number.isFinite(exp) || exp * 1000 < Date.now()) return false
        return safeEqual(sig, sign(`${expStr}.${nonce}`))
}

export const ADMIN_COOKIE = COOKIE_NAME

/** True when the current request carries a valid admin session cookie. */
export async function isAdminAuthed(): Promise<boolean> {
        return isValidToken((await cookies()).get(COOKIE_NAME)?.value)
}

/**
 * Auth check for API route handlers. Accepts the admin session cookie AND, as
 * a fallback for direct API calls (Postman or curl, where the cookie isn't
 * sent), `X-Admin-Token` equal to ADMIN_API_TOKEN (32+ characters).
 *
 * Usage in a route handler:
 *   if (!(await isAdminAuthedRequest(req))) return NextResponse.json({error:'UNAUTHORIZED'},{status:401})
 */
export async function isAdminAuthedRequest(req: Request): Promise<boolean> {
        // 1) Cookie-based session.
        if (await isAdminAuthed()) return true
        // 2) Header-based token (X-Admin-Token).
        const headerTok = req.headers.get('x-admin-token')
        const configuredApiToken = process.env.ADMIN_API_TOKEN
        if (
                headerTok &&
                configuredApiToken &&
                configuredApiToken.length >= 32 &&
                safeEqual(headerTok, configuredApiToken)
        ) {
                return true
        }
        // Secrets are deliberately never accepted in query parameters because URLs
        // are commonly retained in proxy, browser and analytics logs.
        return false
}
