import type { Metadata } from 'next'
import { getLocale } from 'next-intl/server'
import { PhoneOtpForm } from '@/components/auth/phone-otp-form'
import { getPendingSignup } from '@/lib/auth/pending-signup'
import { siteHref } from '@/lib/marketing/site-urls'
import { displayPhone } from '@/lib/phone'

const PAID_PLANS = new Set(['STARTER', 'PRO', 'BUSINESS'])

export async function generateMetadata(): Promise<Metadata> {
  const english = (await getLocale()) === 'en'
  return {
    title: english ? 'Sign in' : 'ورود و ثبت‌نام',
    alternates: { canonical: siteHref(english ? 'en' : 'fa', '/login') },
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

  // The English route uses email. SMS codes are sent to Iranian numbers.
  const channel = (await getLocale()) === 'en' ? 'email' : 'phone'
  const signup = await getPendingSignup()
  const verifiedContact = signup?.channel === channel
    ? (channel === 'phone' ? displayPhone(signup.contact) : signup.contact)
    : null

  return <PhoneOtpForm preferredPlan={plan} nextPath={nextPath} channel={channel} verifiedContact={verifiedContact} />
}
