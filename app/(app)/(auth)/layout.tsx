import Link from 'next/link'
import type { ReactNode } from 'react'
import { getLocale } from 'next-intl/server'
import type { Metadata } from 'next'
import { Logo } from '@/components/ui/logo'
import { ScopedIntlProvider } from '@/components/i18n/scoped-intl-provider'
import { AUTH_CLIENT_MESSAGE_PATHS } from '@/lib/i18n/client-messages'

export const metadata: Metadata = {
  robots: { index: false, follow: false, noarchive: true, nosnippet: true },
}

export default async function AuthLayout({ children }: { children: ReactNode }) {
	const english = (await getLocale()) === 'en'

	return (
		<ScopedIntlProvider messagePaths={AUTH_CLIENT_MESSAGE_PATHS}>
		<div className="marketing-page-shell h-dvh overflow-hidden p-2.5 sm:p-4">
			<div className="mx-auto grid h-full min-h-0 max-w-[1440px] overflow-hidden rounded-sheet border border-black/[0.07] bg-white shadow-[var(--elev-2)] lg:grid-cols-[0.95fr_1.05fr]">
				<section className="relative flex h-full min-h-0 flex-col items-center justify-center overflow-hidden px-3 py-16 sm:px-8 sm:py-20 [@media(max-height:700px)]:justify-start [@media(max-height:700px)]:overflow-y-auto [@media(max-height:700px)]:py-14">
					<Link href="/" className="absolute top-4 inline-flex min-h-11 items-center sm:top-6 lg:hidden" aria-label="Vigent">
						<Logo className="h-9 w-36 sm:h-10 sm:w-40" />
					</Link>
					<div className="relative z-10 w-full max-w-sm">{children}</div>
					<p className="absolute bottom-4 text-center text-[12px] text-[var(--text-muted)] sm:bottom-6 [@media(max-height:700px)]:hidden">Vigent · Vigento AI</p>
				</section>

				<aside className="relative isolate m-3 ms-0 hidden min-h-0 flex-col items-start justify-between overflow-hidden rounded-card bg-[#0c1521] bg-cover bg-center p-7 text-white lg:flex lg:bg-[url('/assets/vigent-login-landscape.webp')] xl:p-10">
					<div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 bg-[linear-gradient(180deg,rgba(5,8,14,0.45),transparent_25%,transparent_54%,rgba(5,8,14,0.84))]" />
					<Link href="/" className="inline-flex min-h-11 items-center rounded-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white" aria-label="Vigent">
						<Logo variant="white" className="h-8 w-32" />
					</Link>
					<p className="max-w-[22rem] text-balance text-3xl font-bold leading-snug xl:text-4xl">
						{english ? 'Help your customers, even when you’re offline' : 'به مشتریان پاسخ دهید، حتی وقتی آنلاین نیستید'}
					</p>
				</aside>
			</div>
		</div>
		</ScopedIntlProvider>
	)
}
