import type { ReactNode } from 'react'
import { Navbar } from '@/components/marketing/navbar'
import { Footer } from '@/components/marketing/footer'
import { FutureCta } from '@/components/marketing/future-cta'
import { BackToTop } from '@/components/marketing/back-to-top'
import { ScopedIntlProvider } from '@/components/i18n/scoped-intl-provider'
import { MARKETING_CLIENT_MESSAGE_PATHS } from '@/lib/i18n/client-messages'
import { MotionPauser } from '@/components/marketing/site/motion-pauser'
import { HashScroll } from '@/components/marketing/site/hash-scroll'
import { enterSite, type SiteParams } from '@/lib/marketing/enter-site'

export default async function MarketingLayout({ children, params }: { children: ReactNode; params: SiteParams }) {
	// `signedIn` only selects the CTA label (middleware picks the variant from
	// the session cookie). Protected routes still verify the signed session in
	// middleware and the dashboard server layout.
	const { locale, signedIn: authenticated } = await enterSite(params)
	// Light by default; the navbar toggle switches the whole site to the
	// panel's warm dark (<html data-theme="dark">, components/marketing/site/
	// site-dark.css). Marketing uses the same tokens as the dashboard.
	return (
		<ScopedIntlProvider messagePaths={MARKETING_CLIENT_MESSAGE_PATHS}>
		<div className="vg-motion min-h-screen overflow-x-clip bg-[var(--bg-base)] pb-[calc(7rem+env(safe-area-inset-bottom))] text-[var(--text-primary)] md:pb-0">
			{/* Entrance animations SSR with opacity:0 and only reveal after JS runs.
			    Without JS (or if hydration fails) that text would stay invisible on
			    the white page — force it visible. */}
			<noscript>
				<style>{`[style*="opacity:0"]{opacity:1!important;transform:none!important}.vg-anim *,.vg-anim *::after,.vg-sp>*,.vg-sheen::after,.vg-ping>*{animation-play-state:running!important}`}</style>
			</noscript>
			<a href="#marketing-main" className="fixed start-4 top-3 z-[100] -translate-y-20 rounded-xl bg-black px-4 py-2 text-sm text-white transition-transform focus:translate-y-0">
				{locale === 'fa' ? 'رفتن به محتوای اصلی' : 'Skip to main content'}
			</a>
			<Navbar authenticated={authenticated} />
			<main id="marketing-main" tabIndex={-1}>{children}</main>
			<FutureCta />
			<Footer />
			<BackToTop />
			<MotionPauser />
			<HashScroll />
		</div>
		</ScopedIntlProvider>
	)
}
