import type { Metadata } from 'next'
import { headers } from 'next/headers'
import { PhoneOtpForm } from '@/components/auth/phone-otp-form'
import { isEnglishHost } from '@/lib/marketing/site-urls'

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
  const byEmail = isEnglishHost((await headers()).get('host'))
  return <PhoneOtpForm preferredPlan={plan} nextPath={nextPath} channel={byEmail ? 'email' : 'phone'} />
}
