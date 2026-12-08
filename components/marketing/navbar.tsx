'use client'

import Link from '@/components/marketing/marketing-link'
import { useSitePathname } from '@/components/marketing/site/use-site-pathname'
import { useCallback, useEffect, useRef, useState, type MouseEvent } from 'react'
import { useLocale } from 'next-intl'
import { Check, House } from 'lucide-react'
import { SisterSiteLink } from '@/components/marketing/sister-site-link'
import { Logo } from '@/components/ui/logo'
import { MarketingMobileBottomNav } from '@/components/marketing/mobile-bottom-nav'
import { ForwardArrow, SIGNUP_HREF, toSiteLocale } from '@/components/marketing/site/ui'
import { cn } from '@/lib/utils'
import { AskLink } from '@/components/marketing/ask-link'
import { MarketingMobileMenu } from '@/components/marketing/mobile-menu'
import { ThemeToggle } from '@/components/marketing/theme-toggle'

const SECTION_IDS = ['capabilities', 'instagram', 'pricing'] as const

const COPY = {
	fa: {
		home: 'خانه',
		homeAria: 'صفحه اصلی ویجنت',
		ask: 'از من بپرس',
		askAria: 'گفتگو با ویجنت',
		askVoice: 'پرسیدن با صدا',
		menu: 'منو',
		openMenu: 'باز کردن منو',
		closeMenu: 'بستن منو',
		capabilities: 'قابلیت‌ها',
		instagram: 'اینستاگرام',
		solutions: 'راهکارها',
		pricing: 'قیمت‌ها',
		start: 'شروع رایگان',
		startShort: 'شروع رایگان',
		dashboard: 'داشبورد من',
		dashboardAria: 'رفتن به داشبورد',
		login: 'ورود',
		primaryNav: 'ناوبری اصلی',
		lang: 'EN',
		langAria: 'English',
	},
	en: {
		home: 'Home',
		homeAria: 'Vigent home',
		ask: 'Ask me',
		askAria: 'Chat with Vigent',
		askVoice: 'Ask by voice',
		menu: 'Menu',
		openMenu: 'Open menu',
		closeMenu: 'Close menu',
		capabilities: 'Features',
		instagram: 'Instagram',
		solutions: 'Solutions',
		pricing: 'Pricing',
		start: 'Start free',
		startShort: 'Start free',
		dashboard: 'My dashboard',
		dashboardAria: 'Go to dashboard',
		login: 'Log in',
		primaryNav: 'Primary navigation',
		lang: 'FA',
		langAria: 'فارسی',
	},
} as const

/**
 * Public-site header: a floating glass bar (blur only on desktop — phones get
 * an opaque surface) with the wordmark centred. On phones the bar is just a
 * menu button and the wordmark (the page links drop down from the menu) and
 * the bottom dock carries «بپرس» and Start; tablets (md and up) get the full
 * link row.
 */
export function Navbar({ authenticated }: { authenticated: boolean }) {
	const locale = toSiteLocale(useLocale())
	const copy = COPY[locale]
	const pathname = useSitePathname()
	const [scrolled, setScrolled] = useState(false)
	// White glass over a dark section turns muddy grey, so the bar follows what
	// is under it: sections marked data-nav="dark" switch it to dark glass.
	const [tone, setTone] = useState<'light' | 'dark'>('light')
	const [activeSection, setActiveSection] = useState('')
	const [menuOpen, setMenuOpen] = useState(false)
	const menuButtonRef = useRef<HTMLButtonElement>(null)
	const closeMenu = useCallback(() => setMenuOpen(false), [])
	// Each language has its own domain, so paths carry no language prefix.
	const basePath = pathname
	const isLandingPath = basePath === '/'
	const home = '/'

	useEffect(() => {
		// The bar's own centre line: whatever sits under it decides the tone.
		const NAV_LINE = 40
		const onScroll = () => {
			setScrolled(window.scrollY > 10)
			let dark = false
			for (const section of document.querySelectorAll('[data-nav="dark"]')) {
				const rect = section.getBoundingClientRect()
				if (rect.top <= NAV_LINE && rect.bottom >= NAV_LINE) {
					dark = true
					break
				}
			}
			setTone(dark ? 'dark' : 'light')
		}
		onScroll()
		window.addEventListener('scroll', onScroll, { passive: true })
		window.addEventListener('resize', onScroll, { passive: true })
		return () => {
			window.removeEventListener('scroll', onScroll)
			window.removeEventListener('resize', onScroll)
		}
	}, [pathname])

	useEffect(() => {
		if (!isLandingPath || !('IntersectionObserver' in window)) {
			setActiveSection('')
			return
		}
		const sections = SECTION_IDS.map((id) => document.getElementById(id)).filter((section): section is HTMLElement => Boolean(section))
		const visible = new Set<string>()
		const observer = new IntersectionObserver((entries) => {
			for (const entry of entries) {
				if (entry.isIntersecting) visible.add(entry.target.id)
				else visible.delete(entry.target.id)
			}
			setActiveSection(SECTION_IDS.find((id) => visible.has(id)) ?? '')
		}, { rootMargin: '-30% 0px -60% 0px', threshold: 0 })
		for (const section of sections) observer.observe(section)
		return () => observer.disconnect()
	}, [isLandingPath, pathname])

	useEffect(() => setMenuOpen(false), [pathname])
	// The phone dock steps aside while the menu is open.
	useEffect(() => {
		if (!menuOpen) return
		document.documentElement.dataset.vgMenuOpen = ''
		return () => {
			delete document.documentElement.dataset.vgMenuOpen
		}
	}, [menuOpen])

	// The wordmark doubles as "back to top" on the homepage.
	const scrollHomeToTop = (event: MouseEvent<HTMLAnchorElement>) => {
		if (!isLandingPath || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
		event.preventDefault()
		setMenuOpen(false)
		const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
		window.scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' })
		if (window.location.hash) window.history.replaceState(null, '', window.location.pathname + window.location.search)
	}

	// The link that points at the page being viewed (/pricing is the long form
	// of the homepage's pricing section). Off the homepage it is left out of the
	// desktop row, since Home sits there instead.
	const currentPageLinkId = isLandingPath
		? null
		: (['solutions', 'pricing'] as const).find((id) => pathname === `/${id}` || pathname.startsWith(`/${id}/`)) ?? null

	const links = [
		{ id: 'capabilities', href: `${home}#capabilities`, label: copy.capabilities },
		{ id: 'solutions', href: '/solutions', label: copy.solutions },
		{ id: 'pricing', href: `${home}#pricing`, label: copy.pricing },
	]

	return (
		<header className="fixed inset-x-0 top-0 z-50 px-3 pt-2 lg:px-5 lg:pt-3.5">
			<nav
				aria-label={copy.primaryNav}
				data-tone={tone}
				className={cn(
					'vg-glass relative mx-auto grid h-[58px] max-w-[1200px] grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center rounded-card border px-2 transition-[background-color,border-color,box-shadow] duration-press md:px-2.5 lg:h-16',
					// At rest the bar is a card on the page; once content scrolls under it, it floats.
					scrolled ? 'border-black/10 shadow-[var(--elev-2)]' : 'border-black/[0.07] shadow-[var(--elev-1)]',
				)}
			>
				<div className="col-start-1 row-start-1 flex items-center justify-start md:hidden">
					{/* Two hairlines that fold into an X. */}
					<button
						ref={menuButtonRef}
						type="button"
						onClick={() => setMenuOpen((value) => !value)}
						aria-expanded={menuOpen}
						aria-controls="vg-mobile-menu"
						aria-label={menuOpen ? copy.closeMenu : copy.openMenu}
						className="vg-burger vg-press inline-flex size-11 flex-col items-start justify-center gap-[5px] rounded-xl ps-3 text-vg-ink [-webkit-tap-highlight-color:transparent] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
					>
						<span aria-hidden className="block h-[2px] w-[18px] rounded-full bg-current" />
						<span aria-hidden className="block h-[2px] w-[11px] rounded-full bg-current" />
					</button>
				</div>

				{/* Off the homepage, Home leads the row and the current page's own
				    link steps out, so the row keeps its width. The wordmark has its own grid column, so this
				    group can never run under it: when the row is tight, the ask field
				    (the only item built to truncate) gives up width instead. */}
				<div className="col-start-1 row-start-1 hidden min-w-0 items-center gap-0.5 md:flex">
				{/* «از من بپرس»: the first item on the start side. On the homepage it
				    scrolls to the chat and puts the cursor in it; elsewhere it opens /#ask. */}
				<AskLink
					href={`${home}#ask`}
					onHome={isLandingPath}
					label={copy.ask}
					ariaLabel={copy.askAria}
					locale={locale}
					className="me-1.5 lg:min-w-0 lg:shrink"
				/>
				{!isLandingPath ? (
					<Link
						href={home}
						className="vg-navlink vg-press inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl px-3 text-[13px] text-vg-sub focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] lg:text-[15px]"
					>
						<House aria-hidden className="size-4" strokeWidth={1.8} />
						{copy.home}
					</Link>
				) : null}
				<ul className="flex shrink-0 items-center gap-0.5">
					{links.filter((link) => link.id !== currentPageLinkId).map((link) => {
						const active = link.id === 'solutions'
							? pathname.startsWith(`/${link.id}`)
							: isLandingPath && activeSection === link.id
						return (
							<li key={link.id}>
								<Link
									href={link.href}
									aria-current={active ? (link.id === 'solutions' ? 'page' : 'location') : undefined}
									className={cn(
										'vg-press relative inline-flex min-h-11 items-center rounded-xl px-2.5 text-[13px] transition-colors duration-press focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] lg:px-3.5 lg:text-[15px]',
										active ? 'bg-black/[0.055] font-medium text-vg-ink' : 'vg-navlink text-vg-sub',
									)}
								>
									{link.label}
									{/* Scroll-spy moves this state section by section; a soft tint and
									    a violet dot keep the Start CTA the only ink element in the bar. */}
									{active ? <span aria-hidden className="absolute bottom-1.5 left-1/2 size-1 -translate-x-1/2 rounded-full bg-vg-signal" /> : null}
								</Link>
							</li>
						)
						})}
					</ul>
					</div>

					<Link
						href={home}
						aria-label={copy.homeAria}
						onClick={scrollHomeToTop}
					className="col-start-2 row-start-1 inline-flex min-h-11 items-center justify-center rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
				>
					<span className="relative block">
						<Logo priority className="vg-logo-on-light h-7 w-28 lg:h-[26px] lg:w-[116px]" />
						<Logo variant="white" className="vg-logo-on-dark absolute inset-0 h-7 w-28 lg:h-[26px] lg:w-[116px]" />
					</span>
				</Link>

				<div className="col-start-3 row-start-1 hidden min-w-0 items-center justify-end gap-1.5 md:flex lg:gap-2">
					{/* Theme and language share one capsule, so they read as a single
					    tool and no padding piles up between two separate 44px targets. */}
					<div className="vg-tool-cap flex h-11 shrink-0 items-center rounded-control border border-vg-line">
						<ThemeToggle locale={locale} className="size-[42px] rounded-e-none" />
						<span aria-hidden className="vg-tool-div h-5 w-px shrink-0 bg-vg-line" />
						<SisterSiteLink
							lang={locale === 'en' ? 'fa' : 'en'}
							aria-label={copy.langAria}
							className="vg-navlink vg-press inline-flex h-[42px] min-w-[42px] items-center justify-center rounded-control rounded-s-none px-3 text-[13px] font-semibold text-vg-sub [-webkit-tap-highlight-color:transparent] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
						>
							{copy.lang}
						</SisterSiteLink>
					</div>
					{authenticated ? (
						<Link href="/overview" prefetch={false} aria-label={copy.dashboardAria} className="vg-press vg-btn-dark inline-flex h-11 items-center gap-2 rounded-control bg-vg-ink px-4 text-[15px] font-medium text-white">
							<span aria-hidden className="flex size-4 items-center justify-center rounded-full bg-emerald-500"><Check className="size-2.5" strokeWidth={3} /></span>
							{copy.dashboard}
						</Link>
					) : (
						<>
							<Link href="/login" prefetch={false} className="vg-press vg-btn-ghost inline-flex h-11 items-center rounded-control border border-black/10 bg-white px-3 text-[15px] font-medium text-vg-ink lg:px-4">{copy.login}</Link>
							<Link href={SIGNUP_HREF} prefetch={false} className="vg-press vg-btn-dark inline-flex h-11 items-center gap-2 rounded-control bg-vg-ink px-3.5 text-[15px] font-medium text-white lg:px-[18px]">
								{copy.start}
								<ForwardArrow locale={locale} />
							</Link>
						</>
					)}
				</div>

				{/* Phones: theme and language sit opposite the menu button, in the same
				    order as on desktop but without the capsule, so they weigh no more than
				    the bare menu button and the wordmark stays truly centred. */}
				<div className="col-start-3 row-start-1 flex items-center justify-end md:hidden">
					<ThemeToggle locale={locale} />
					<SisterSiteLink
						lang={locale === 'en' ? 'fa' : 'en'}
						aria-label={copy.langAria}
						className="vg-navlink vg-press inline-flex size-11 items-center justify-center rounded-xl text-[13px] font-semibold text-vg-sub [-webkit-tap-highlight-color:transparent] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
					>
						{copy.lang}
					</SisterSiteLink>
				</div>
			</nav>

			<MarketingMobileMenu
				open={menuOpen}
				onClose={closeMenu}
				triggerRef={menuButtonRef}
				authenticated={authenticated}
				locale={locale}
				copy={{ menu: copy.menu, login: copy.login, lang: copy.lang }}
				links={[
					{ id: 'home', href: home, label: copy.home, active: isLandingPath && activeSection === '' },
					...links.map((link) => ({
						...link,
						active: link.id === 'solutions'
							? pathname.startsWith(`/${link.id}`)
							: isLandingPath && activeSection === link.id,
					})),
				]}
			/>

			<MarketingMobileBottomNav
				authenticated={authenticated}
				homeHref={home}
				isLandingPath={isLandingPath}
				locale={locale}
				copy={{
					askAria: copy.askAria,
					askVoice: copy.askVoice,
					startFree: copy.startShort,
					dashboard: copy.dashboard,
					primaryNav: copy.primaryNav,
					dashboardAria: copy.dashboardAria,
				}}
			/>
		</header>
	)
}
