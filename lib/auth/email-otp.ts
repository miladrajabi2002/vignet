import { randomInt } from 'node:crypto'
import { z } from 'zod'
import { getRedis } from '@/lib/redis'
import { getResendClient } from '@/lib/email/resend'
import { persistLog } from '@/lib/errors/capture'
import { OtpRateLimitError } from '@/lib/sms/ippanel'

/*
 * Email sign-in codes for vigent.me / panel.vigent.me, where SMS is not sent.
 * Same contract as the SMS code (lib/sms/ippanel): a six-digit code in Redis
 * for ten minutes, at most three sends per address per hour, consumed
 * atomically on sign-in.
 */

const OTP_TTL_SECONDS = 600
const RATE_WINDOW_SECONDS = 3600
const RATE_MAX = 3

const FROM = process.env.EMAIL_OTP_FROM || 'Vigent <info@vigent.me>'

export const emailSchema = z
	.string()
	.trim()
	.toLowerCase()
	.max(254)
	.email()

export function normalizeEmail(value: unknown): string | null {
	const parsed = emailSchema.safeParse(value)
	return parsed.success ? parsed.data : null
}

const codeKey = (email: string) => `otp:email:${email}`

function codeEmailHtml(code: string): string {
	return `<!doctype html><html><body style="margin:0;background:#f5f5f3;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#111">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:460px;background:#fff;border-radius:16px;border:1px solid #e7e5e4">
<tr><td style="padding:28px 28px 8px;font-size:15px;font-weight:700">Vigent</td></tr>
<tr><td style="padding:0 28px;font-size:15px;line-height:1.7;color:#44403c">Your sign-in code is:</td></tr>
<tr><td style="padding:12px 28px 4px;font-size:32px;font-weight:700;letter-spacing:6px;font-family:ui-monospace,Menlo,monospace">${code}</td></tr>
<tr><td style="padding:8px 28px 28px;font-size:13px;line-height:1.7;color:#78716c">It expires in 10 minutes. If you did not try to sign in, you can ignore this email.</td></tr>
</table>
<p style="font-size:12px;color:#a8a29e;margin-top:16px">VIGENT LTD · vigent.me</p>
</td></tr></table></body></html>`
}

/** Generates, stores and emails a sign-in code. Throws OtpRateLimitError past the hourly cap. */
export async function sendEmailOTP(email: string, context?: { ip?: string; requestId?: string }): Promise<void> {
	const redis = getRedis()
	const rateKey = `otp_rate:email:${email}`
	const attempts = await redis.incr(rateKey)
	if (attempts === 1) await redis.expire(rateKey, RATE_WINDOW_SECONDS)
	if (attempts > RATE_MAX) {
		await persistLog('warn', 'auth:email-otp:send-rate-limit', 'Email OTP send rate limit exceeded', {
			metadata: { email, attempts, ...context },
		})
		throw new OtpRateLimitError()
	}

	const code = randomInt(100000, 1_000_000).toString()
	await redis.set(codeKey(email), code, 'EX', OTP_TTL_SECONDS)

	const resend = getResendClient()
	if (!resend) {
		// Development without email: the code goes to the server log only.
		await persistLog('warn', 'auth:email-otp:development-delivery', 'Email OTP delivered through development log only', {
			metadata: { email, otpCode: code, ...context },
		})
		return
	}
	const { error } = await resend.emails.send({
		from: FROM,
		to: email,
		subject: `${code} is your Vigent sign-in code`,
		html: codeEmailHtml(code),
		text: `Your Vigent sign-in code is ${code}. It expires in 10 minutes.`,
	})
	if (error) {
		await redis.del(codeKey(email))
		throw new Error(`EMAIL_FAILED:${error.message}`)
	}
	await persistLog('info', 'auth:email-otp:sent', 'Email sign-in code sent', { metadata: { email, ...context } })
}

/** Check a code without consuming it (registration collects the name next). */
export async function isEmailOTPValid(email: string, code: string): Promise<boolean> {
	const matches = await getRedis().eval(
		`local stored = redis.call('GET', KEYS[1])
     if not stored or stored ~= ARGV[1] then return 0 end
     return 1`,
		1,
		codeKey(email),
		code,
	)
	return matches === 1
}

/** Verify and consume a code in one Redis operation (no double use). */
export async function verifyEmailOTP(email: string, code: string): Promise<boolean> {
	const consumed = await getRedis().eval(
		`local stored = redis.call('GET', KEYS[1])
     if not stored or stored ~= ARGV[1] then return 0 end
     redis.call('DEL', KEYS[1])
     return 1`,
		1,
		codeKey(email),
		code,
	)
	return consumed === 1
}
