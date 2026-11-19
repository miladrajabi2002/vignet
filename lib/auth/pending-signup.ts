import { randomBytes } from 'node:crypto'
import { cookies } from 'next/headers'
import { getRedis } from '@/lib/redis'

const MAX_AGE = 24 * 60 * 60
const secure = process.env.NODE_ENV === 'production'
const COOKIE_NAME = secure ? '__Host-vigent.pending-signup' : 'vigent.pending-signup'
const cookieOptions = { httpOnly: true, secure, sameSite: 'lax', path: '/' } as const
const redisKey = (token: string) => `auth:pending-signup:${token}`

type CookieStore = Awaited<ReturnType<typeof cookies>>
type VerifiedContact = { channel: 'phone' | 'email'; contact: string }

function signupToken(store: CookieStore) {
  const token = store.get(COOKIE_NAME)?.value
  return token && /^[a-f0-9]{64}$/.test(token) ? token : null
}

/** Only the browser that verified the OTP can resume the registration. */
export async function startPendingSignup(contact: VerifiedContact) {
  const store = await cookies()
  const previous = signupToken(store)
  const redis = getRedis()
  if (previous) await redis.del(redisKey(previous))

  const token = randomBytes(32).toString('hex')
  await redis.set(redisKey(token), JSON.stringify(contact), 'EX', MAX_AGE)
  store.set(COOKIE_NAME, token, { ...cookieOptions, maxAge: MAX_AGE })
}

export async function getPendingSignup(): Promise<VerifiedContact | null> {
  const token = signupToken(await cookies())
  if (!token) return null
  const saved = await getRedis().get(redisKey(token))
  return saved ? JSON.parse(saved) as VerifiedContact : null
}

/** Revoke the grant on change of contact or exchange it for an Auth.js session. */
export async function endPendingSignup(): Promise<boolean> {
  const store = await cookies()
  const token = signupToken(store)
  if (!token) return false

  const removed = await getRedis().del(redisKey(token))
  store.set(COOKIE_NAME, '', { ...cookieOptions, maxAge: 0 })
  return removed === 1
}
