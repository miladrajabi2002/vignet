'use client'

import { useCallback, useEffect, useState, type MouseEvent } from 'react'
import { Moon, Sun } from '@/components/ui/icons'
import { SITE_THEME_COLOR, SITE_THEME_EVENT, SITE_THEME_KEY, type SiteTheme } from '@/lib/marketing/site-theme'
import { cn } from '@/lib/utils'

function readTheme(): SiteTheme {
	return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'
}

function syncThemeColor(theme: SiteTheme) {
	document.querySelector('meta[name="theme-color"]')?.setAttribute('content', SITE_THEME_COLOR[theme])
}

function applyTheme(next: SiteTheme) {
	const root = document.documentElement
	if (next === 'dark') root.dataset.theme = 'dark'
	else delete root.dataset.theme
	syncThemeColor(next)
	try {
		localStorage.setItem(SITE_THEME_KEY, next)
	} catch {}
	window.dispatchEvent(new CustomEvent(SITE_THEME_EVENT, { detail: next }))
}

/**
 * The new theme grows as a circle from the button (View Transitions, ~0.7s);
 * instant with reduced motion or where the browser has no View Transitions.
 */
function switchTheme(next: SiteTheme, origin: HTMLElement) {
	type VT = { ready: Promise<void>; finished: Promise<void> }
	const start = (document as Document & { startViewTransition?: (cb: () => void) => VT }).startViewTransition
	if (!start || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
		applyTheme(next)
		return
	}
	const rect = origin.getBoundingClientRect()
	const x = rect.left + rect.width / 2
	const y = rect.top + rect.height / 2
	const end = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y))
	const root = document.documentElement
	root.classList.add('vg-theme-vt')
	const vt = start.call(document, () => applyTheme(next))
	vt.ready
		.then(() => {
			root.animate(
				{ clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${end}px at ${x}px ${y}px)`] },
				{ duration: 680, easing: 'cubic-bezier(0.77,0,0.175,1)', pseudoElement: '::view-transition-new(root)' },
			)
		})
		.catch(() => {})
	vt.finished.finally(() => root.classList.remove('vg-theme-vt'))
}

/** The theme the page shows now, kept in step with every toggle on the page. */
export function useSiteTheme(): SiteTheme {
	const [theme, setTheme] = useState<SiteTheme>('light')
	useEffect(() => {
		const current = readTheme()
		setTheme(current)
		syncThemeColor(current)
		const onChange = (event: Event) => setTheme((event as CustomEvent<SiteTheme>).detail)
		window.addEventListener(SITE_THEME_EVENT, onChange)
		return () => window.removeEventListener(SITE_THEME_EVENT, onChange)
	}, [])
	return theme
}

const LABEL = {
	fa: { toDark: 'تم تیره', toLight: 'تم روشن' },
	en: { toDark: 'Dark theme', toLight: 'Light theme' },
} as const

/**
 * Navbar theme switch: a moon in light, a sun in dark. Which icon shows is
 * decided by CSS from <html data-theme> (site-dark.css), so the first paint is
 * right before React hydrates; the swap turns and fades the two icons.
 */
export function ThemeToggle({ locale, className }: { locale: 'fa' | 'en'; className?: string }) {
	const theme = useSiteTheme()
	const toggle = useCallback((event: MouseEvent<HTMLButtonElement>) => {
		switchTheme(readTheme() === 'dark' ? 'light' : 'dark', event.currentTarget)
	}, [])
	const label = theme === 'dark' ? LABEL[locale].toLight : LABEL[locale].toDark
	return (
		<button
			type="button"
			onClick={toggle}
			aria-label={label}
			title={label}
			className={cn(
				'vg-theme-btn vg-navlink vg-press relative inline-flex size-11 shrink-0 items-center justify-center rounded-xl text-vg-sub [-webkit-tap-highlight-color:transparent] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]',
				className,
			)}
		>
			<span aria-hidden className="vg-theme-icons">
				<Moon className="vg-theme-moon size-[18px]" strokeWidth={1.8} />
				<Sun className="vg-theme-sun size-[18px]" strokeWidth={1.8} />
			</span>
		</button>
	)
}
