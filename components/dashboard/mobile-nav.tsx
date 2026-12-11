'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useCallback, useEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent, useMemo } from 'react'
import { createPortal } from 'react-dom'
import { useLocale, useTranslations } from 'next-intl'
import { Headphones, LogOut, X } from '@/components/ui/icons'
import { cn } from '@/lib/utils'
import { ThemeSegment } from '@/components/dashboard/theme'
import { LanguageSegment } from '@/components/dashboard/panel-language'
import { OPEN_SUPPORT_EVENT } from '@/lib/shell-events'
import { getDashboardNavForProfile, getDashboardNavFromModules, groupDashboardNav, isDashboardNavActive, withStoreNav } from '@/components/dashboard/nav-items'
import { NavigationCountBadge } from '@/components/ui/navigation-count-badge'
import { NavStatusMark } from '@/components/dashboard/nav-status-mark'
import { NavGlyph } from '@/components/dashboard/nav-glyph'
import { BarIndicator } from '@/components/dashboard/rail-motion'
import type { NavStatusMap } from '@/lib/dashboard/nav-status'
import type { BusinessTypeValue, CapabilityKey, DashboardModuleKey } from '@/lib/verticals/registry'
import { getDashboardModuleLabel } from '@/lib/verticals/registry'
import { logout } from '@/app/actions/auth'

/**
 * Mobile-only navigation. Primary destinations live in the persistent bottom
 * bar; its final "More" item opens a bottom sheet with every other module.
 * The dashboard header does not render a second hamburger trigger.
 */
// Stable default: a fresh `[]` per render made the nav effects below see a
// "changed" dependency every render and setState forever. That render loop
// starved React, so the page content under the layout never hydrated when
// the business profile had no capabilities.
const NO_CAPABILITIES: readonly CapabilityKey[] = []

// Matches the sheet's exit transition in globals.css (.dashboard-more-sheet):
// 200ms either way (--motion-sheet-out), plus a frame of slack.
const SHEET_EXIT_MS = 220
// A downward drag past this distance, or a quick flick, dismisses the sheet.
const DISMISS_DISTANCE = 110
const DISMISS_VELOCITY = 0.55

// Screens that own the bottom of the phone: forms, and an open conversation
// whose reply box sits where the tab bar would.
const FOCUS_FORM = /^\/(?:(?:agents\/[^/]+\/)?instagram\/(?:new|[^/]+\/edit)|agents\/new|conversations\/[^/]+|vigento)(?:\/|$)/

export function MobileNav({
	businessType,
	agentHref,
	capabilities = NO_CAPABILITIES,
	handedOffCount = 0,
	instagramConnected = false,
	storeConnected = false,
	navStatus,
}: {
	businessType?: BusinessTypeValue | null
	/** The business's one agent; the «ایجنت» link opens it directly. */
	agentHref?: string
	capabilities?: readonly CapabilityKey[]
	handedOffCount?: number
	/** A live Instagram channel promotes Instagram into the bar's fourth slot. */
	instagramConnected?: boolean
	/** A connected WooCommerce store adds its tab. */
	storeConnected?: boolean
	/** Live / setup / attention marks beside the items. */
	navStatus?: NavStatusMap
}) {
	const t = useTranslations('dashboard')
	const locale = useLocale()
	const pathname = usePathname()
	const [baseNav, setNav] = useState(() => getDashboardNavForProfile(capabilities))
	const nav = useMemo(() => withStoreNav(baseNav, storeConnected), [baseNav, storeConnected])
	const [newModules, setNewModules] = useState<DashboardModuleKey[]>([])
	const [open, setOpen] = useState(false)
	const [closing, setClosing] = useState(false)
	// A tap close (backdrop, X, Escape, a link) leaves on the ease-in exit curve;
	// a flick keeps the drag curve so the release speed carries on.
	const [closeVia, setCloseVia] = useState<'tap' | 'drag'>('tap')
	const [dragY, setDragY] = useState(0)
	const [dragging, setDragging] = useState(false)
	const [mounted, setMounted] = useState(false)
	const drawerRef = useRef<HTMLElement>(null)
	const barRef = useRef<HTMLElement>(null)
	const closeRef = useRef<HTMLButtonElement>(null)
	const openTriggerRef = useRef<HTMLElement | null>(null)
	const dragStartRef = useRef<{ y: number; time: number } | null>(null)
	const closeTimerRef = useRef<number | null>(null)

	// «ایجنت» holds the third slot; contacts moves into the «More» sheet. A
	// profile without the agent module keeps contacts there instead.
	const hasAgents = nav.some(({ key }) => key === 'agents')
	const bottomNav = (['overview', 'conversations', hasAgents ? 'agents' : 'contacts'] as const).flatMap((key) => {
		const item = nav.find((candidate) => candidate.key === key)
		return item ? [item] : []
	})
	// Fourth slot: Instagram once it is actually connected (the daily inbox for
	// those businesses); otherwise the vertical's own primary module. A
	// disconnected Instagram with no vertical module left the slot hollow and
	// shoved «بیشتر» sideways, so «اتصال‌ها» — where reconnecting lives — fills
	// the bar instead.
	const contextualItem = instagramConnected
		? nav.find(({ key }) => key === 'instagram') ?? getDashboardNavFromModules(['instagram'])[0]
		: nav.find(({ key }) =>
			['products', 'services', 'appointments', 'courses', 'agents'].includes(key) &&
			!bottomNav.some((item) => item.key === key),
		) ?? getDashboardNavFromModules(['integrations'])[0]
	if (contextualItem) bottomNav.push(contextualItem)

	// The sheet lists only what the bottom bar does not already show, in the
	// rail's group order (daily → business → account).
	const sheetNav = groupDashboardNav(nav.filter((item) => !bottomNav.some((primary) => primary.key === item.key)))
		.flatMap((section) => section.items)
	// "More" reads as the current tab when the open page lives inside the sheet.
	const moreActive = sheetNav.some((item) => isDashboardNavActive(pathname, item, nav))
	const hasNewInSheet = sheetNav.some(({ key }) => newModules.includes(key))
	// Something inside the sheet needs the owner: the «More» item says so,
	// in red only for a failure; work that merely waits gets the ink dot.
	const errorInSheet = sheetNav.some(({ key }) => navStatus?.[key]?.tone === 'alert' && !navStatus[key]?.count)
	const waitingInSheet = sheetNav.some(({ key }) => navStatus?.[key]?.tone === 'alert' && Boolean(navStatus[key]?.count))
	const numberLocale = locale === 'en' ? 'en-US' : 'fa-IR'

	function showDrawer(trigger: HTMLElement) {
		if (closeTimerRef.current) window.clearTimeout(closeTimerRef.current)
		closeTimerRef.current = null
		openTriggerRef.current = trigger
		setClosing(false)
		setDragY(0)
		setOpen(true)
	}

	const requestClose = useCallback((via?: unknown) => {
		if (closeTimerRef.current) return
		setCloseVia(via === 'drag' ? 'drag' : 'tap')
		const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
		if (reduceMotion) {
			setOpen(false)
			return
		}
		setClosing(true)
		closeTimerRef.current = window.setTimeout(() => {
			closeTimerRef.current = null
			setOpen(false)
			setClosing(false)
			setDragY(0)
		}, SHEET_EXIT_MS)
	}, [])

	// The sheet is portaled to <body>. Portals require the DOM, so only enable
	// after mount to stay SSR-safe.
	useEffect(() => {
		setMounted(true)
		return () => {
			if (closeTimerRef.current) window.clearTimeout(closeTimerRef.current)
		}
	}, [])

	const capabilitiesKey = capabilities.join(',')
	useEffect(() => {
		setNav(getDashboardNavForProfile(capabilitiesKey ? capabilitiesKey.split(',') as CapabilityKey[] : []))
	}, [capabilitiesKey])

	useEffect(() => {
		function onVerticalChange(event: Event) {
			const detail = (event as CustomEvent<{ modules?: DashboardModuleKey[]; capabilities?: CapabilityKey[]; newlyEnabled?: DashboardModuleKey[] }>).detail
			if (detail?.modules) setNav(getDashboardNavFromModules(detail.modules))
			setNewModules(detail?.newlyEnabled ?? [])
		}
		window.addEventListener('vigent:vertical-changed', onVerticalChange)
		return () => window.removeEventListener('vigent:vertical-changed', onVerticalChange)
	}, [])

	// Close the sheet whenever the route changes (link tapped).
	useEffect(() => {
		setOpen(false)
	}, [pathname])

	// Lock body scroll and trap focus while the sheet is open.
	useEffect(() => {
		if (!open) return
		const prev = document.body.style.overflow
		document.body.style.overflow = 'hidden'
		const focusFrame = window.requestAnimationFrame(() => closeRef.current?.focus({ preventScroll: true }))
		const onKeyDown = (event: KeyboardEvent) => {
			if (event.key === 'Escape') {
				event.preventDefault()
				requestClose()
				return
			}
			if (event.key !== 'Tab') return
			const focusable = Array.from(
				drawerRef.current?.querySelectorAll<HTMLElement>(
					'button:not([disabled]), [href], input:not([disabled]), [tabindex]:not([tabindex="-1"])',
				) ?? [],
			)
			if (focusable.length === 0) {
				event.preventDefault()
				drawerRef.current?.focus()
				return
			}
			const first = focusable[0]
			const last = focusable[focusable.length - 1]
			const active = document.activeElement
			if (event.shiftKey && (active === first || !drawerRef.current?.contains(active))) {
				event.preventDefault()
				last.focus()
			} else if (!event.shiftKey && (active === last || !drawerRef.current?.contains(active))) {
				event.preventDefault()
				first.focus()
			}
		}
		document.addEventListener('keydown', onKeyDown)
		return () => {
			window.cancelAnimationFrame(focusFrame)
			document.body.style.overflow = prev
			document.removeEventListener('keydown', onKeyDown)
			openTriggerRef.current?.focus({ preventScroll: true })
		}
	}, [open, requestClose])

	// Drag-to-dismiss from the grab handle / header. Upward drags rubber-band.
	function onDragStart(event: ReactPointerEvent<HTMLDivElement>) {
		if (event.button !== 0 || closing) return
		if ((event.target as HTMLElement).closest('a, button')) return
		dragStartRef.current = { y: event.clientY, time: performance.now() }
		event.currentTarget.setPointerCapture(event.pointerId)
		setDragging(true)
	}

	function onDragMove(event: ReactPointerEvent<HTMLDivElement>) {
		const start = dragStartRef.current
		if (!start) return
		const delta = event.clientY - start.y
		setDragY(delta > 0 ? delta : Math.max(delta * 0.25, -18))
	}

	function onDragEnd(event: ReactPointerEvent<HTMLDivElement>) {
		const start = dragStartRef.current
		if (!start) return
		dragStartRef.current = null
		setDragging(false)
		const delta = event.clientY - start.y
		const velocity = delta / Math.max(1, performance.now() - start.time)
		if (delta > DISMISS_DISTANCE || (delta > 24 && velocity > DISMISS_VELOCITY)) requestClose('drag')
		else setDragY(0)
	}

	const sheetStyle: CSSProperties = closing
		? { transform: 'translate3d(0, calc(100% + 2rem), 0)' }
		: dragY !== 0
			? { transform: `translate3d(0, ${dragY}px, 0)`, transition: dragging ? 'none' : undefined }
			: {}
	const backdropStyle: CSSProperties = closing
		? { opacity: 0 }
		: dragY > 0
			? { opacity: Math.max(0.35, 1 - dragY / 420), transition: dragging ? 'none' : undefined }
			: {}

	// Create/edit forms carry their own bottom action bar; a second floating
	// bar under it would cover the field being filled in. Vigento covers the
	// whole screen on phones and has its own back button.
	if (FOCUS_FORM.test(pathname)) return null

	return (
		<div className="md:hidden">
			{/*
			 * The bottom navigation and its secondary sheet are portaled to
			 * <body>. The sheet opens from the labelled "More" item below, so the
			 * header does not need a duplicate hamburger action.
			 */}
			{mounted &&
				createPortal(
					<nav
						ref={barRef}
						data-mobile-nav
						aria-label={t('mobileNavigation')}
						// SH-C2: the card is .shell-bar::before, so on the way down it can
						// shrink with a transform while the icons stay (app/globals.css).
						className="shell-bar fixed inset-x-3 z-40 mx-auto grid max-w-lg grid-cols-5 gap-0.5 p-1 [bottom:max(0.75rem,env(safe-area-inset-bottom))] md:hidden"
					>
						{bottomNav.map(({ key, href }) => {
							const active = isDashboardNavActive(pathname, { key, href }, nav)
							return (
								<Link
									key={key}
									href={key === 'agents' && agentHref ? agentHref : href}
									aria-current={active ? 'page' : undefined}
									className={cn(
										'spatial-press group flex min-h-[3.4rem] min-w-0 flex-col items-center justify-center gap-0.5 rounded-xl px-0.5 text-[12px] transition-colors',
										active ? 'font-bold text-[var(--text-primary)]' : 'font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)]',
									)}
								>
									{/* Active tab: a soft pill behind the icon and ink label — calmer
										than an ink tile, which outweighed the page content. */}
									<span className={cn('shell-bar-icon relative grid h-8 w-12 place-items-center rounded-full transition-colors duration-press', active ? 'bg-black/[0.07] text-[var(--text-primary)]' : 'group-hover:bg-black/[0.045]')}>
										<NavGlyph name={key} className="h-[1.15rem] w-[1.15rem]" />
										{key === 'conversations' && (
											<NavigationCountBadge
												count={handedOffCount}
												active
												locale={numberLocale}
												label={locale === 'en' ? 'Handed to you' : 'سپرده به شما'}
												className="absolute -top-1.5 end-0 h-[1.125rem] min-w-[1.125rem] !bg-[var(--signal)] text-[12px] !text-white ring-2 ring-[var(--bg-elevated)] dark:!text-[#1a1305]"
											/>
										)}
										{/* Something waits for the owner here (paid orders, a payment to check). */}
										{key !== 'conversations' && navStatus?.[key]?.tone === 'alert' && (
											<NavStatusMark status={navStatus[key]!} locale={locale} className="absolute -top-1.5 end-0 rounded-full ring-2 ring-white" />
										)}
									</span>
									<span className="shell-bar-label max-w-full truncate">
										{key === 'products' ? t('sales') : key === 'integrations' ? t('channelsHub') : getDashboardModuleLabel(key, businessType, locale, t(key))}
									</span>
								</Link>
							)
						})}
						<button
							type="button"
							onClick={(event) => showDrawer(event.currentTarget)}
							aria-haspopup="dialog"
							aria-expanded={open}
							aria-controls="dashboard-mobile-navigation"
							aria-label={t('openNavigation')}
							data-active={moreActive ? 'true' : undefined}
							className={cn(
								'spatial-press group flex min-h-[3.4rem] min-w-0 flex-col items-center justify-center gap-0.5 rounded-xl px-0.5 text-[12px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]',
								moreActive ? 'font-bold text-[var(--text-primary)]' : 'font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)]',
							)}
						>
							<span className={cn('shell-bar-icon relative grid h-8 w-12 place-items-center rounded-full transition-colors duration-press', moreActive ? 'bg-black/[0.07]' : 'group-hover:bg-black/[0.045]')}>
								<NavGlyph name="more" className="h-[1.15rem] w-[1.15rem]" />
								{errorInSheet ? (
									<span aria-hidden="true" className="absolute end-2.5 top-1 h-2 w-2 rounded-full bg-red-600 ring-2 ring-white" />
								) : (waitingInSheet || hasNewInSheet) && (
									<span aria-hidden="true" className="absolute end-2.5 top-1 h-2 w-2 rounded-full bg-[var(--text-primary)] ring-2 ring-white" />
								)}
							</span>
							<span className="shell-bar-label">{t('more')}</span>
						</button>
						{/* Last, so the bar's :nth-child slots stay as they are. */}
						<BarIndicator barRef={barRef} />
					</nav>,
					document.body,
				)}

			{mounted &&
				open &&
				createPortal(
					<div className="fixed inset-0 z-[100]">
						<button
							type="button"
							tabIndex={-1}
							aria-label={t('closeNavigation')}
							onClick={requestClose}
							style={backdropStyle}
							data-closing={closing ? closeVia : undefined}
							className="dashboard-more-backdrop absolute inset-0 cursor-default bg-scrim/40 backdrop-blur-[3px]"
						/>

						<aside
							ref={drawerRef}
							id="dashboard-mobile-navigation"
							role="dialog"
							aria-modal="true"
							aria-labelledby="dashboard-more-title"
							tabIndex={-1}
							style={sheetStyle}
							data-closing={closing ? closeVia : undefined}
							className="dashboard-more-sheet absolute inset-x-2 mx-auto flex max-h-[min(88dvh,40rem)] max-w-lg flex-col overflow-hidden rounded-sheet border border-white/80 bg-[var(--bg-base)] shadow-[0_-10px_40px_-12px_rgba(17,17,17,0.35)] outline-none [bottom:max(0.5rem,env(safe-area-inset-bottom))]"
						>
							{/* Grab zone: handle + title row. Dragging it down dismisses. */}
							<div
								onPointerDown={onDragStart}
								onPointerMove={onDragMove}
								onPointerUp={onDragEnd}
								onPointerCancel={onDragEnd}
								className="shrink-0 cursor-grab touch-none select-none px-4 pt-2 active:cursor-grabbing"
							>
								<span aria-hidden="true" className="mx-auto block h-[5px] w-9 rounded-full bg-black/[0.14]" />
								<div className="flex items-center justify-between gap-3 pb-1 pt-2">
									<h2 id="dashboard-more-title" className="ps-1 text-[15px] font-bold text-[var(--text-primary)]">{t('more')}</h2>
									<button
										ref={closeRef}
										type="button"
										onClick={requestClose}
										aria-label={t('closeNavigation')}
										className="grid h-9 w-9 place-items-center rounded-full bg-black/[0.05] text-[var(--text-secondary)] transition-colors hover:bg-black/[0.08] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
									>
										<X className="h-4 w-4" aria-hidden="true" />
									</button>
								</div>
							</div>

							<div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pb-3 pt-2 [scrollbar-width:none]">
								{/* Every remaining module as a compact launcher grid, so the
								    whole sheet reads at a glance without scrolling. */}
								<nav aria-label={t('more')}>
									<ul className={cn('grid gap-x-1 gap-y-3.5', sheetNav.length + 1 <= 6 ? 'grid-cols-3' : 'grid-cols-4')}>
										{sheetNav.map(({ key, href }, index) => {
											const active = isDashboardNavActive(pathname, { key, href }, nav)
											return (
												<li key={key} className="dashboard-more-row" style={{ '--row': index } as CSSProperties}>
													<Link
														href={key === 'agents' && agentHref ? agentHref : href}
														onClick={requestClose}
														aria-current={active ? 'page' : undefined}
														className="spatial-press group flex flex-col items-center gap-1.5 rounded-control px-0.5 py-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
													>
														<span
															className={cn(
																'relative grid h-[3.25rem] w-[3.25rem] place-items-center rounded-card transition-colors max-[360px]:h-12 max-[360px]:w-12',
																active
																	? 'bg-black text-white shadow-[var(--shadow-control)]'
																	: 'border border-black/[0.05] bg-white text-[var(--text-primary)] shadow-[var(--elev-1)] group-active:bg-[var(--bg-surface)]',
															)}
														>
															<NavGlyph name={key} className="h-[1.25rem] w-[1.25rem]" />
															{navStatus?.[key] && (
																<NavStatusMark status={navStatus[key]!} locale={locale} className="absolute -start-1 -top-1 rounded-full bg-white p-[3px] shadow-[var(--elev-1)]" />
															)}
															{newModules.includes(key) && (
																<span className="absolute -end-1 -top-1 rounded-full bg-black px-1.5 py-px text-[12px] font-bold text-white ring-2 ring-[var(--bg-base)]">{t('newLabel')}</span>
															)}
														</span>
														<span className={cn('line-clamp-2 max-w-full text-center text-[12px] leading-4', active ? 'font-bold text-[var(--text-primary)]' : 'font-medium text-[var(--text-secondary)]')}>
															{key === 'products' ? t('sales') : key === 'integrations' ? t('channelsHub') : getDashboardModuleLabel(key, businessType, locale, t(key))}
														</span>
													</Link>
												</li>
											)
										})}
										<li className="dashboard-more-row" style={{ '--row': sheetNav.length } as CSSProperties}>
											<button
												type="button"
												onClick={() => { requestClose(); window.setTimeout(() => window.dispatchEvent(new Event(OPEN_SUPPORT_EVENT)), 240) }}
												className="spatial-press group flex w-full flex-col items-center gap-1.5 rounded-control px-0.5 py-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
											>
												<span className="relative grid h-[3.25rem] w-[3.25rem] place-items-center rounded-card border border-black/[0.05] bg-white text-[var(--text-primary)] shadow-[var(--elev-1)] max-[360px]:h-12 max-[360px]:w-12">
													<Headphones className="h-[1.2rem] w-[1.2rem]" aria-hidden="true" strokeWidth={1.8} />
												</span>
												<span className="line-clamp-2 max-w-full text-center text-[12px] font-medium leading-4 text-[var(--text-secondary)]">{locale === 'en' ? 'Support' : 'پشتیبانی'}</span>
											</button>
										</li>
									</ul>
								</nav>

								{/* «ظاهر پنل»: light or dark, the new one grows from the tapped option. */}
								<div className="dashboard-more-row mt-4 flex items-center gap-3 border-t border-[var(--border-subtle)] pt-3.5" style={{ '--row': sheetNav.length + 1 } as CSSProperties}>
									<div className="min-w-0 flex-1">
										<p className="text-[13px] font-medium text-[var(--text-primary)]">{locale === 'en' ? 'Panel appearance' : 'ظاهر پنل'}</p>
										<p className="text-[12px] text-[var(--text-muted)]">{locale === 'en' ? 'Dark for night and low light' : 'تم تیره برای شب و نور کم'}</p>
									</div>
									<ThemeSegment fa={locale !== 'en'} />
								</div>

								{/* «زبان»: saved on the account, so it follows the user to every device. */}
								<div className="dashboard-more-row mt-3 flex items-center gap-3" style={{ '--row': sheetNav.length + 2 } as CSSProperties}>
									<div className="min-w-0 flex-1">
										<p className="text-[13px] font-medium text-[var(--text-primary)]">{locale === 'en' ? 'Language' : 'زبان'}</p>
										<p className="text-[12px] text-[var(--text-muted)]">{locale === 'en' ? 'Panel language on every device' : 'زبان پنل در همه‌ی دستگاه‌ها'}</p>
									</div>
									<LanguageSegment />
								</div>

								{/* Vigento moved out of «بیشتر»: it floats on the overview (AskVigentoFab). */}

								<form action={async () => window.location.assign(await logout())} className="mt-1" data-vigent-logout="">
									<button
										type="submit"
										className="flex min-h-11 w-full items-center justify-center gap-2 rounded-control text-[13px] font-medium text-[var(--text-muted)] transition-colors hover:text-danger active:text-danger focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
									>
										<LogOut className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
										{t('logout')}
									</button>
								</form>
							</div>
						</aside>
					</div>,
					document.body,
				)}
		</div>
	)
}
