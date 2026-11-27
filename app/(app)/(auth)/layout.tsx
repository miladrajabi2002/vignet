import type { ReactNode } from 'react'
import { getLocale } from 'next-intl/server'
import type { Metadata } from 'next'
import { LoginShowcase } from '@/components/auth/login-showcase'
import { LoginSupport } from '@/components/auth/login-support'
import { ScopedIntlProvider } from '@/components/i18n/scoped-intl-provider'
import { AUTH_CLIENT_MESSAGE_PATHS } from '@/lib/i18n/client-messages'
import styles from './layout.module.css'

export const metadata: Metadata = {
  robots: { index: false, follow: false, noarchive: true, nosnippet: true },
}

export default async function AuthLayout({ children }: { children: ReactNode }) {
	const locale = (await getLocale()) === 'en' ? 'en' : 'fa'

	return (
		<ScopedIntlProvider messagePaths={AUTH_CLIENT_MESSAGE_PATHS}>
			<main className={`marketing-page-shell ${styles.page}`}>
				<div data-auth-frame="" className={`signup-sheet ${styles.frame}`}>
					<div className={styles.support}>
						<LoginSupport locale={locale} />
					</div>
					<LoginShowcase locale={locale} />
					<section data-auth-pane="" className={styles.formPane}>
						<div className={styles.fields}>{children}</div>
					</section>
				</div>
			</main>
		</ScopedIntlProvider>
	)
}
