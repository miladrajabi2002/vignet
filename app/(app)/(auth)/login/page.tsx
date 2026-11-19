import type { Metadata } from 'next'
import { headers } from 'next/headers'
import { PhoneOtpForm } from '@/components/auth/phone-otp-form'
import { getPendingSignup } from '@/lib/auth/pending-signup'
import { isEnglishHost } from '@/lib/marketing/site-urls'
import { displayPhone } from '@/lib/phone'

const PAID_PLANS = new Set(['STARTER', 'PRO', 'BUSINESS'])
const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? process.env.NEXT_PUBLIC_APP_URL ?? 'https://vigent.ir'

export async function generateMetadata(): Promise<Metadata> {
  const english = isEnglishHost((await headers()).get('host'))
  return {
    title: english ? 'Sign in' : 'ورود و ثبت‌نام',
    alternates: { canonical: `${SITE_URL}/login` },
    robots: { index: false, follow: true, noarchive: true, nosnippet: true },
  }
}

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ plan?: string; next?: string }>
}) {
  const query = await searchParams
  const plan = query.plan && PAID_PLANS.has(query.plan) ? query.plan : undefined
  const nextPath = query.next?.startsWith('/') && !query.next.startsWith('//')
    ? query.next
    : undefined

  // panel.vigent.me signs in by email: SMS codes are only sent to Iranian numbers.
  const channel = isEnglishHost((await headers()).get('host')) ? 'email' : 'phone'
  const signup = await getPendingSignup()
  const verifiedContact = signup?.channel === channel
    ? (channel === 'phone' ? displayPhone(signup.contact) : signup.contact)
    : null

  return <PhoneOtpForm preferredPlan={plan} nextPath={nextPath} channel={channel} verifiedContact={verifiedContact} />
}
