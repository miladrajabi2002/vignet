'use client'

import { useCallback, useEffect, useState } from 'react'
import { Moon, Sun } from '@/components/ui/icons'
import { THEME_COOKIE, writePref, type PanelTheme } from '@/lib/dashboard/ui-prefs'
import { cn } from '@/lib/utils'
import { SegmentIndicator } from '@/components/ui/segment-indicator'

/*
 * The panel theme lives on <html data-theme> so portaled sheets, menus and
 * toasts follow it. Only the dashboard sets it; leaving the panel (admin,
 * sign-in) drops it again. <html data-panel> marks the user panel and the
 * owner console for rules the public site (which can set data-theme too)
 * must not get.
 */

/** Runs before the panel paints (rendered at the top of the dashboard layout). */
export function ThemeScript({ theme }: { theme: PanelTheme }) {
	const code = `document.documentElement.dataset.theme=${JSON.stringify(theme)};document.documentElement.dataset.panel='';document.querySelector('meta[name="theme-color"]')?.setAttribute('content',${JSON.stringify(theme === 'dark' ? '#171614' : '#f5f5f3')})`
	return <script dangerouslySetInnerHTML={{ __html: code }} />
}

/**
 * Keeps <html data-theme> while the panel is mounted; removes it on the way out.
 * `force` pins the theme (the owner console is always light), so arriving
 * from the dark user panel by client navigation does not keep it dark.
 */
export function ThemeScope({ theme, force = false }: { theme: PanelTheme; force?: boolean }) {
	useEffect(() => {
		const root = document.documentElement
		if (force || !root.dataset.theme) root.dataset.theme = theme
		root.dataset.panel = ''
		if (force) document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#171614' : '#f5f5f3')
		return () => {
			delete root.dataset.theme
			delete root.dataset.panel
		}
	}, [theme, force])
	return null
}

export function currentTheme(): PanelTheme {
	if (typeof document === 'undefined') return 'light'
	return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'
}

function applyTheme(next: PanelTheme) {
	document.documentElement.dataset.theme = next
	document.querySelector('meta[name="theme-color"]')?.setAttribute('content', next === 'dark' ? '#171614' : '#f5f5f3')
	writePref(THEME_COOKIE, next)
	window.dispatchEvent(new CustomEvent('vigent:theme', { detail: next }))
}

/**
 * Switch the theme with the new one growing as a circle from `origin`
 * (View Transitions, ~0.7s). Instant with reduced motion or without support.
 */
export function switchTheme(next: PanelTheme, origin?: HTMLElement | null) {
	const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
	type VT = { ready: Promise<void>; finished: Promise<void> }
	const start = (document as Document & { startViewTransition?: (cb: () => void) => VT }).startViewTransition
	if (!start || reduce) {
		applyTheme(next)
		return
	}
	const rect = origin?.getBoundingClientRect()
	const x = rect ? rect.left + rect.width / 2 : window.innerWidth / 2
	const y = rect ? rect.top + rect.height / 2 : 0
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

/** The theme the page shows now, updated when it changes anywhere. */
export function usePanelTheme(): PanelTheme {
	const [theme, setTheme] = useState<PanelTheme>('light')
	useEffect(() => {
		setTheme(currentTheme())
		const on = (event: Event) => setTheme((event as CustomEvent<PanelTheme>).detail)
		window.addEventListener('vigent:theme', on)
		return () => window.removeEventListener('vigent:theme', on)
	}, [])
	return theme
}

/** Desktop top bar: moon in light, sun in dark. */
export function ThemeToggle({ fa, className }: { fa: boolean; className?: string }) {
	const theme = usePanelTheme()
	const toggle = useCallback((event: React.MouseEvent<HTMLButtonElement>) => {
		switchTheme(theme === 'dark' ? 'light' : 'dark', event.currentTarget)
	}, [theme])
	const label = theme === 'dark' ? (fa ? 'تم روشن' : 'Light theme') : (fa ? 'تم تیره' : 'Dark theme')
	return (
		<button type="button" onClick={toggle} aria-label={label} title={label} className={cn('shell-ibtn', className)}>
			{theme === 'dark' ? <Sun className="h-[17px] w-[17px]" /> : <Moon className="h-[17px] w-[17px]" />}
		</button>
	)
}

/** «ظاهر پنل» in the phone's «بیشتر» sheet: light / dark. */
export function ThemeSegment({ fa }: { fa: boolean }) {
	const theme = usePanelTheme()
	const options: { value: PanelTheme; label: string; Icon: typeof Sun }[] = [
		{ value: 'light', label: fa ? 'روشن' : 'Light', Icon: Sun },
		{ value: 'dark', label: fa ? 'تیره' : 'Dark', Icon: Moon },
	]
	return (
		<div role="radiogroup" aria-label={fa ? 'ظاهر پنل' : 'Panel appearance'} className="ui-seg grid w-[10.5rem] shrink-0 grid-cols-2">
			{options.map(({ value, label, Icon }) => (
				<button
					key={value}
					type="button"
					role="radio"
					aria-checked={theme === value}
					data-active={theme === value}
					onClick={(event) => { if (theme !== value) switchTheme(value, event.currentTarget) }}
					className="ui-seg-tab min-h-9 gap-1.5 px-2.5 text-[12.5px]"
				>
					<span className="ui-seg-icon" aria-hidden="true"><Icon className="h-[15px] w-[15px]" /></span>
					{label}
				</button>
			))}
			<SegmentIndicator />
		</div>
	)
}
