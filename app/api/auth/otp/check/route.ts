import { NextResponse } from 'next/server'
import { isOTPValid, verifyOTP } from '@/lib/sms/ippanel'
import { phoneSchema } from '@/lib/phone'
import { prisma } from '@/lib/prisma'
import { allowOtpVerificationAttempt } from '@/lib/security/otp-attempts'
import { persistLog } from '@/lib/errors/capture'
import { getClientIp } from '@/lib/security/request-ip'
import { getRequestId, requestIdHeaders } from '@/lib/observability/request-context'
import { isEmailOTPValid, normalizeEmail, verifyEmailOTP } from '@/lib/auth/email-otp'
import { endPendingSignup, startPendingSignup } from '@/lib/auth/pending-signup'

export async function POST(req: Request) {
  const startedAt = Date.now()
  const requestId = getRequestId(req.headers)
  const ip = getClientIp(req.headers)
  const headers = requestIdHeaders(requestId)
  if (req.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
    return NextResponse.json({ error: 'INVALID_CODE' }, { status: 415, headers })
  }
  let body: unknown
  try {
    body = await req.json()
  } catch (error) {
    await persistLog('warn', 'auth:otp:check-invalid-json', error, {
      metadata: { requestId, ip, durationMs: Date.now() - startedAt },
    })
    return NextResponse.json({ error: 'INVALID_CODE' }, { status: 400, headers })
  }

  const input = body && typeof body === 'object'
    ? (body as { phone?: unknown; email?: unknown; code?: unknown })
    : {}

  const byEmail = input.email !== undefined
  const contact = byEmail ? normalizeEmail(input.email) : phoneSchema.safeParse(input.phone).data
  const code = typeof input.code === 'string' ? input.code : ''
  if (!contact || !/^\d{6}$/.test(code)) {
    await persistLog('warn', 'auth:otp:check-invalid-input', 'Malformed OTP verification input', {
      metadata: { requestId, ip, channel: byEmail ? 'email' : 'phone', codeLength: code.length, durationMs: Date.now() - startedAt },
    })
    return NextResponse.json({ error: 'INVALID_CODE' }, { status: 400, headers })
  }

  const metadata = { ...(byEmail ? { email: contact } : { phone: contact }), requestId, ip }
  if (!(await allowOtpVerificationAttempt(byEmail ? `email:${contact}` : contact, req.headers))) {
    await persistLog('warn', 'auth:otp:check-rate-limit', 'OTP verification rate limit exceeded', {
      metadata: { ...metadata, durationMs: Date.now() - startedAt },
    })
    return NextResponse.json({ error: 'RATE_LIMIT' }, { status: 429, headers })
  }

  const existing = await prisma.user.findUnique({
    where: byEmail ? { email: contact } : { phone: contact },
    select: { id: true },
  })
  // If another tab registered since the OTP was sent, keep the code for normal sign-in.
  const verify = byEmail
    ? (existing ? isEmailOTPValid : verifyEmailOTP)
    : (existing ? isOTPValid : verifyOTP)
  if (!(await verify(contact, code))) {
    await persistLog('warn', 'auth:otp:check-invalid-code', 'Incorrect or expired OTP supplied', {
      metadata: { ...metadata, durationMs: Date.now() - startedAt },
    })
    return NextResponse.json({ error: 'INVALID_CODE' }, { status: 401, headers })
  }

  if (!existing) {
    await startPendingSignup({ channel: byEmail ? 'email' : 'phone', contact })
    await persistLog('info', 'auth:otp:check-valid', 'OTP validated for pending registration', {
      metadata: { ...metadata, durationMs: Date.now() - startedAt },
    })
  }
  return NextResponse.json({ ok: true, isNewUser: !existing, requestId }, { headers })
}

export async function DELETE() {
  await endPendingSignup()
  return new NextResponse(null, { status: 204 })
}
