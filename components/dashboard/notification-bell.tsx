'use client'

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ComponentType, type PointerEvent as ReactPointerEvent } from 'react'
import { createPortal, flushSync } from 'react-dom'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useLocale, useTranslations } from 'next-intl'
import { AnimatePresence, motion, useDragControls, useReducedMotion, type PanInfo } from 'framer-motion'
import {
	Bell,
	BellRing,
	CalendarCheck2,
	Check,
	CheckCheck,
	Headset,
	Megaphone,
	MessageSquareText,
	Sparkles,
	Unplug,
	X,
} from '@/components/ui/icons'
import { cn } from '@/lib/utils'
import { notify } from '@/lib/notify'
import { formatDateTime, smartTime } from '@/lib/format'
import { claimNotificationArrivals } from '@/lib/notifications/browser-delivery'
import { OPEN_INSTALL_GUIDE_EVENT, PUSH_ARRIVED_EVENT, PUSH_STATE_EVENT, readPushState, showLocalNotification, subscribePush, syncAppBadge, type PushState } from '@/lib/push/client'
import { RollingNumber } from '@/components/ui/rolling-number'
import { DURATION, EASE, SHEET_DRAG_OUT, SHEET_IN, SHEET_OUT, SHEET_SNAP } from '@/lib/motion'
import { NOTIFICATIONS_UNREAD_ATTR, NOTIFICATIONS_UNREAD_EVENT, OPEN_NOTIFICATIONS_EVENT } from '@/lib/shell-events'

interface NotificationItem {
	id: string
	type: string
	title: string
	body: string | null
	link: string | null
	read: boolean
	createdAt: string
}

const POLL_MS = 10_000
// How long the in-app toast stays on screen. Short by design: the bell badge
// keeps unread state, and the toast's countdown ring makes the dismissal predictable.
// (Browser-tab notifications use their own, longer close timer below.)
const TOAST_MS = 4_000
const BELL_TOAST_ID = 'vigent-notification'
// Mobile sheet: a downward drag past this distance, or a flick, dismisses it.
const DISMISS_DISTANCE = 110
const DISMISS_VELOCITY = 550

interface NotificationToast extends NotificationItem {
	ids: string[]
}

type Filter = 'all' | 'unread'
type DayGroup = 'today' | 'yesterday' | 'week' | 'older'
type TypeLabelKey = 'typeMessage' | 'typeHandoff' | 'typeAppointment' | 'typeChannel' | 'typeLearning' | 'typeSystem'

// One icon + tone per notification type so the list scans by colour before
// anyone reads a word. Tones stay soft; unread state is carried separately.
const TYPE_META: Record<string, { icon: ComponentType<{ className?: string }>; tone: string; label: TypeLabelKey }> = {
	NEW_MESSAGE: { icon: MessageSquareText, tone: 'bg-black/[0.04] text-[var(--text-secondary)] ring-black/[0.06]', label: 'typeMessage' },
	HANDOFF: { icon: Headset, tone: 'bg-amber-50 text-amber-700 ring-amber-100', label: 'typeHandoff' },
	APPOINTMENT: { icon: CalendarCheck2, tone: 'bg-black/[0.04] text-[var(--text-secondary)] ring-black/[0.06]', label: 'typeAppointment' },
	CHANNEL_DOWN: { icon: Unplug, tone: 'bg-red-50 text-red-700 ring-red-100', label: 'typeChannel' },
	LEARNING: { icon: Sparkles, tone: 'bg-[var(--signal-soft)] text-[var(--signal-strong)] ring-[color:color-mix(in_srgb,var(--signal)_15%,transparent)]', label: 'typeLearning' },
	SYSTEM: { icon: Megaphone, tone: 'bg-zinc-100 text-zinc-700 ring-zinc-200/70', label: 'typeSystem' },
}

function typeMeta(type: string) {
	return TYPE_META[type] ?? TYPE_META.SYSTEM
}

const DAY_GROUP_ORDER: DayGroup[] = ['today', 'yesterday', 'week', 'older']
const DAY_GROUP_KEY: Record<DayGroup, 'groupToday' | 'groupYesterday' | 'groupWeek' | 'groupOlder'> = {
	today: 'groupToday',
	yesterday: 'groupYesterday',
	week: 'groupWeek',
	older: 'groupOlder',
}

function dayGroup(createdAt: string, now: Date): DayGroup {
	const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
	const time = new Date(createdAt).getTime()
	if (time >= startOfToday) return 'today'
	if (time >= startOfToday - 86_400_000) return 'yesterday'
	if (time >= startOfToday - 6 * 86_400_000) return 'week'
	return 'older'
}

function groupByDay(items: readonly NotificationItem[], now: Date) {
	const buckets = new Map<DayGroup, NotificationItem[]>()
	for (const item of items) {
		const group = dayGroup(item.createdAt, now)
		buckets.set(group, [...(buckets.get(group) ?? []), item])
	}
	return DAY_GROUP_ORDER.flatMap((group) => {
		const groupItems = buckets.get(group)
		return groupItems ? [{ group, items: groupItems }] : []
	})
}

function pushBrowserNotification(item: NotificationToast, scope: string, fa: boolean) {
	// Through the service worker: `new Notification()` throws on Android, and a
	// tap is routed by the worker's notificationclick to the alert's link.
	void showLocalNotification(item.title, {
		body: item.body ?? undefined,
		tag: `vigent-${scope}`,
		icon: '/android-chrome-192x192.png',
		dir: fa ? 'rtl' : 'ltr',
		lang: fa ? 'fa' : 'en',
		silent: true,
		link: item.link ?? '/overview',
	})
}

function useIsMobile() {
	const [mobile, setMobile] = useState(false)
	useEffect(() => {
		const query = window.matchMedia('(max-width: 639px)')
		const update = () => setMobile(query.matches)
		update()
		query.addEventListener('change', update)
		return () => query.removeEventListener('change', update)
	}, [])
	return mobile
}

/**
 * `phone`: the quiet round bell of the phone header; otherwise the top bar's
 * square button. Both are in the page (CSS shows one per width), so only the
 * one for the current width mounts the bell itself: one poll, one set of
 * toasts, one panel.
 */
export function NotificationBell({ variant = 'bar' }: { variant?: 'bar' | 'phone' } = {}) {
	const [active, setActive] = useState(false)
	useEffect(() => {
		const query = window.matchMedia(variant === 'phone' ? '(max-width: 767px)' : '(min-width: 768px)')
		const update = () => setActive(query.matches)
		update()
		query.addEventListener('change', update)
		return () => query.removeEventListener('change', update)
	}, [variant])
	if (!active) {
		return (
			<span aria-hidden="true" className={variant === 'phone' ? 'shell-qbtn' : 'shell-ibtn'}>
				<Bell className="h-[17px] w-[17px]" />
			</span>
		)
	}
	return <NotificationBellInner variant={variant} />
}

function NotificationBellInner({ variant }: { variant: 'bar' | 'phone' }) {
	const t = useTranslations('notifications')
	const router = useRouter()
	const fa = useLocale() !== 'en'
	const numberLocale = fa ? 'fa-IR' : 'en-US'
	const reduceMotion = useReducedMotion()
	const isMobile = useIsMobile()
	const dragControls = useDragControls()
	// A drag that closes the phone sheet leaves on SHEET_DRAG_OUT.
	const [draggedOut, setDraggedOut] = useState(false)
	const lastDragRef = useRef<PanInfo | null>(null)
	const [open, setOpen] = useState(false)
	const [items, setItems] = useState<NotificationItem[]>([])
	const [unread, setUnread] = useState(0)
	const [filter, setFilter] = useState<Filter>('all')
	const [now, setNow] = useState(() => new Date())
	const [ringKey, setRingKey] = useState(0)
	const [mounted, setMounted] = useState(false)
	const [toast, setToast] = useState<NotificationToast | null>(null)
	const [pushState, setPushState] = useState<PushState>('unsupported')
	const pushStateRef = useRef<PushState>('unsupported')
	const [enablingPush, setEnablingPush] = useState(false)
	const triggerRef = useRef<HTMLButtonElement>(null)
	const panelRef = useRef<HTMLElement>(null)
	const loadingRef = useRef(false)
	const openRef = useRef(false)
	const mountedRef = useRef(false)
	const readingRef = useRef(false)
	const readRevisionRef = useRef(0)
	const unreadRef = useRef<number | null>(null)
	const itemsRef = useRef<NotificationItem[]>([])
	const closeReadsRef = useRef(0)
	const [reading, setReading] = useState(false)
	const [readError, setReadError] = useState(false)

	useEffect(() => {
		setMounted(true)
		mountedRef.current = true
		const syncPushState = () => void readPushState().then((state) => {
			pushStateRef.current = state
			if (mountedRef.current) setPushState(state)
		})
		syncPushState()
		// The install guide or settings turned alerts on (or found them blocked).
		window.addEventListener(PUSH_STATE_EVENT, syncPushState)
		return () => {
			mountedRef.current = false
			window.removeEventListener(PUSH_STATE_EVENT, syncPushState)
		}
	}, [])

	// Ring the bell once whenever the unread count grows after the first load.
	useEffect(() => {
		if (unreadRef.current !== null && unread > unreadRef.current) setRingKey((key) => key + 1)
		unreadRef.current = unread
	}, [unread])

	// The home-screen icon shows the same number as the bell. Waits for the
	// first answer from the server, so the initial 0 never wipes a real badge.
	const badgeReadyRef = useRef(false)
	useEffect(() => {
		if (badgeReadyRef.current) syncAppBadge(unread)
	}, [unread])

	useEffect(() => {
		itemsRef.current = items
	}, [items])

	const load = useCallback(async () => {
		if (loadingRef.current || readingRef.current || closeReadsRef.current > 0) return
		loadingRef.current = true
		const revision = readRevisionRef.current
		try {
			const res = await fetch('/api/notifications', {
				cache: 'no-store',
				headers: { Accept: 'application/json' },
			})
			if (!res.ok) return
			const data = await res.json() as {
				items?: NotificationItem[]
				unread?: number
				scope?: string
			}
			if (!mountedRef.current || revision !== readRevisionRef.current || readingRef.current || closeReadsRef.current > 0) return
			const nextItems = Array.isArray(data.items) ? data.items : []
			setItems(nextItems)
			const nextUnread = typeof data.unread === 'number' ? data.unread : 0
			setUnread(nextUnread)
			// Sync on every load, not only when the count changes: the service
			// worker also writes the icon badge, so 0 → 0 here can still mean
			// the icon shows a stale number from a push.
			badgeReadyRef.current = true
			syncAppBadge(nextUnread)
			setNow(new Date())
			if (!data.scope) return
			const arrivals = await claimNotificationArrivals(data.scope, nextItems, openRef.current)
			if (!arrivals.length || !mountedRef.current || openRef.current || revision !== readRevisionRef.current) return

			const newest = arrivals[0]
			const grouped = arrivals.length > 1
			const handoffs = arrivals.every((item) => /handoff|operator/i.test(item.type))
			const alert: NotificationToast = {
				...newest,
				ids: arrivals.map((item) => item.id),
				...(grouped ? {
					title: t(handoffs ? 'handoffSummary' : 'batchSummary', { count: arrivals.length }),
					body: t('batchBody'),
					link: null,
				} : {}),
			}
			if (document.visibilityState === 'visible') {
				setReadError(false)
				setToast(alert)
			} else if (pushStateRef.current !== 'subscribed') {
				// A subscribed device already got this alert from the push service.
				pushBrowserNotification(alert, data.scope, fa)
			}
		} catch {
			// A transient notification failure must not interrupt the dashboard.
		} finally {
			loadingRef.current = false
		}
	}, [fa, t])

	useEffect(() => {
		void load()
		const refreshWhenVisible = () => {
			if (document.visibilityState === 'visible') void load()
		}
		const id = window.setInterval(() => {
			if (document.visibilityState === 'visible') void load()
		}, POLL_MS)
		const refreshOnFocus = () => void load()
		document.addEventListener('visibilitychange', refreshWhenVisible)
		window.addEventListener('focus', refreshOnFocus)
		window.addEventListener('online', refreshOnFocus)
		window.addEventListener(PUSH_ARRIVED_EVENT, refreshOnFocus)
		return () => {
			window.clearInterval(id)
			document.removeEventListener('visibilitychange', refreshWhenVisible)
			window.removeEventListener('focus', refreshOnFocus)
			window.removeEventListener('online', refreshOnFocus)
			window.removeEventListener(PUSH_ARRIVED_EVENT, refreshOnFocus)
		}
	}, [load])

	// Show the newest arrival as the shared toast (lib/notify). It pauses only
	// for a mouse hover or keyboard focus, never for touch, so a tap can't
	// freeze it on screen.
	const openFromToastRef = useRef<(alert: NotificationToast) => void>(() => {})
	useEffect(() => {
		if (!toast) {
			notify.dismiss(BELL_TOAST_ID)
			return
		}
		const Icon = typeMeta(toast.type).icon
		notify.message(toast.title, {
			id: BELL_TOAST_ID,
			description: toast.body ?? undefined,
			icon: <Icon className="h-[17px] w-[17px]" />,
			duration: TOAST_MS,
			action: { label: t('open'), onClick: () => openFromToastRef.current(toast) },
			onDismiss: () => setToast(null),
		})
	}, [toast, t])
	useEffect(() => () => notify.dismiss(BELL_TOAST_ID), [])

	// Closing the panel means the alerts in it were seen: mark the unread ones
	// that were on screen read, without a separate tap on «mark all read». Only
	// the shown ids go out, so an alert arriving while the panel closes stays
	// unread. Silent on failure; the next poll restores the true state.
	const markShownRead = useCallback(async (ids: string[]) => {
		closeReadsRef.current += 1
		readRevisionRef.current += 1
		setItems((current) => current.map((item) => (ids.includes(item.id) ? { ...item, read: true } : item)))
		setUnread((current) => Math.max(0, current - ids.length))
		try {
			await fetch('/api/notifications/read', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ ids }),
			})
		} catch {
			// The next poll brings back whatever the server still has unread.
		} finally {
			closeReadsRef.current -= 1
			readRevisionRef.current += 1
			if (closeReadsRef.current === 0) void load()
		}
	}, [load])

	const closePanel = useCallback(() => {
		if (!openRef.current) return
		openRef.current = false
		setOpen(false)
		const shown = itemsRef.current.filter((item) => !item.read).map((item) => item.id).slice(0, 100)
		if (shown.length > 0) void markShownRead(shown)
	}, [markShownRead])

	useEffect(() => {
		openRef.current = open
		if (!open) return
		setDraggedOut(false)
		setToast(null)
		setNow(new Date())
		const trigger = triggerRef.current
		const clock = window.setInterval(() => setNow(new Date()), 60_000)
		const focusFrame = window.requestAnimationFrame(() => panelRef.current?.focus({ preventScroll: true }))
		function close(event: MouseEvent) {
			const target = event.target as Node
			if (!panelRef.current?.contains(target) && !triggerRef.current?.contains(target)) {
				closePanel()
			}
		}
		function onKeyDown(event: KeyboardEvent) {
			if (event.key === 'Escape') {
				event.preventDefault()
				closePanel()
				return
			}
			if (event.key !== 'Tab') return
			const focusable = Array.from(
				panelRef.current?.querySelectorAll<HTMLElement>('button:not([disabled]), [href], [tabindex]:not([tabindex="-1"])') ?? [],
			)
			if (focusable.length === 0) return
			const first = focusable[0]
			const last = focusable[focusable.length - 1]
			const active = document.activeElement
			if (event.shiftKey && (active === first || !panelRef.current?.contains(active))) {
				event.preventDefault()
				last.focus()
			} else if (!event.shiftKey && (active === last || !panelRef.current?.contains(active))) {
				event.preventDefault()
				first.focus()
			}
		}
		document.addEventListener('mousedown', close)
		document.addEventListener('keydown', onKeyDown)
		return () => {
			window.clearInterval(clock)
			window.cancelAnimationFrame(focusFrame)
			document.removeEventListener('mousedown', close)
			document.removeEventListener('keydown', onKeyDown)
			trigger?.focus({ preventScroll: true })
		}
	}, [open, closePanel])

	// The mobile sheet covers the page, so the page must not scroll under it.
	useEffect(() => {
		if (!open || !isMobile) return
		const prev = document.body.style.overflow
		document.body.style.overflow = 'hidden'
		return () => { document.body.style.overflow = prev }
	}, [open, isMobile])

	async function enableBrowserNotifications() {
		if (pushState === 'needs-install') {
			window.dispatchEvent(new Event(OPEN_INSTALL_GUIDE_EVENT))
			return
		}
		setEnablingPush(true)
		try {
			const state = await subscribePush()
			pushStateRef.current = state
			setPushState(state)
			if (state === 'subscribed') void fetch('/api/push/test', { method: 'POST' }).catch(() => undefined)
		} finally {
			setEnablingPush(false)
		}
	}

	async function markRead(target?: string | string[]) {
		if (readingRef.current) return
		readingRef.current = true
		readRevisionRef.current += 1
		setReading(true)
		setReadError(false)
		const ids = typeof target === 'string' ? [target] : target
		try {
			const res = await fetch('/api/notifications/read', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify(ids ? { ids } : {}),
			})
			if (!res.ok) throw new Error('Notification read failed')
			const count = items.filter((item) => !item.read && (!ids || ids.includes(item.id))).length
			setItems((current) => current.map((item) =>
				!ids || ids.includes(item.id) ? { ...item, read: true } : item,
			))
			setUnread((current) => ids ? Math.max(0, current - count) : 0)
			setToast((current) => current && ids && !current.ids.every((id) => ids.includes(id)) ? current : null)
		} catch {
			setReadError(true)
		} finally {
			readingRef.current = false
			setReading(false)
			void load()
		}
	}

	function openPanel() {
		openRef.current = true
		setOpen(true)
		setToast(null)
	}

	useEffect(() => {
		openFromToastRef.current = (alert) => {
			void markRead(alert.ids)
			if (alert.link) router.push(alert.link)
			else openPanel()
		}
	})

	// A page that covers the header (the phone conversation bar) opens the
	// panel from its own menu and shows the count there.
	const openFromEventRef = useRef(openPanel)
	useEffect(() => {
		openFromEventRef.current = openPanel
	})
	useEffect(() => {
		const onOpen = () => openFromEventRef.current()
		window.addEventListener(OPEN_NOTIFICATIONS_EVENT, onOpen)
		return () => window.removeEventListener(OPEN_NOTIFICATIONS_EVENT, onOpen)
	}, [])
	useEffect(() => {
		const root = document.documentElement
		if (unread > 0) root.setAttribute(NOTIFICATIONS_UNREAD_ATTR, String(unread))
		else root.removeAttribute(NOTIFICATIONS_UNREAD_ATTR)
		window.dispatchEvent(new CustomEvent(NOTIFICATIONS_UNREAD_EVENT, { detail: unread }))
	}, [unread])

	const dismisses = (info: PanInfo) => info.offset.y > DISMISS_DISTANCE || info.velocity.y > DISMISS_VELOCITY
	function leaveByDrag() {
		// Rendered before the close: AnimatePresence keeps the last props.
		flushSync(() => setDraggedOut(true))
		closePanel()
	}
	// The finger lifts here before the drag's own release handler runs. A
	// release that closes the sheet cancels the drag instead, so its spring back
	// to the constraint never starts (it would hop the sheet up first).
	function onSheetPointerUp() {
		const info = lastDragRef.current
		lastDragRef.current = null
		if (!info || !dismisses(info)) return
		dragControls.cancel()
		leaveByDrag()
	}
	// Fallback for a release the panel never saw (a mouse let go outside it).
	function onSheetDragEnd(_: unknown, info: PanInfo) {
		lastDragRef.current = null
		if (dismisses(info)) leaveByDrag()
	}

	function startSheetDrag(event: ReactPointerEvent) {
		if (!isMobile || (event.target as HTMLElement).closest('a, button')) return
		dragControls.start(event)
	}

	const visibleItems = filter === 'unread' ? items.filter((item) => !item.read) : items
	const sections = groupByDay(visibleItems, now)
	const formatCount = (count: number) => (count > 99 ? `${(99).toLocaleString(numberLocale)}+` : count.toLocaleString(numberLocale))

	const sheetMotion = isMobile
		? {
			initial: reduceMotion ? { opacity: 0 } : { y: '100%' },
			animate: reduceMotion ? { opacity: 1 } : { y: 0 },
			exit: reduceMotion ? { opacity: 0, transition: { duration: 0.15 } } : { y: '100%', transition: draggedOut ? SHEET_DRAG_OUT : SHEET_OUT },
			transition: reduceMotion ? { duration: 0.15 } : SHEET_IN,
		}
		: {
			// Grows out of the bell it hangs from (transform-origin is set from
			// the bell's position below) and leaves on the shorter exit curve.
			initial: reduceMotion ? { opacity: 0 } : { opacity: 0, y: -4, scale: 0.96 },
			animate: { opacity: 1, y: 0, scale: 1 },
			exit: reduceMotion
				? { opacity: 0 }
				: { opacity: 0, y: -2, scale: 0.98, transition: { duration: DURATION.modalOut, ease: EASE.exit } },
			transition: reduceMotion ? { duration: 0.15 } : { type: 'spring' as const, bounce: 0, duration: 0.3 },
		}

	// Desktop: anchor the panel's growth on the bell. The panel is fixed, so
	// offsetLeft is its untransformed place in the viewport.
	useLayoutEffect(() => {
		if (!open || isMobile) return
		const panel = panelRef.current
		const trigger = triggerRef.current
		if (!panel || !trigger) return
		const bell = trigger.getBoundingClientRect()
		panel.style.transformOrigin = `${Math.round(bell.left + bell.width / 2 - panel.offsetLeft)}px 0px`
	}, [open, isMobile])

	return (
		<div className="relative">
			<button
				ref={triggerRef}
				type="button"
				onClick={() => (open ? closePanel() : openPanel())}
				aria-label={unread > 0 ? `${t('title')}${fa ? '، ' : ', '}${t('unreadCount', { count: unread })}` : t('title')}
				// No tooltip over the open panel.
				data-tip={open ? undefined : t('title')}
				aria-expanded={open}
				aria-haspopup="dialog"
				className={variant === 'phone' ? 'shell-qbtn' : 'shell-ibtn'}
			>
				<motion.span
					key={ringKey}
					aria-hidden="true"
					className="grid place-items-center"
					style={{ transformOrigin: '50% 10%' }}
					animate={ringKey > 0 && !reduceMotion ? { rotate: [0, -10, 10, 0] } : undefined}
					transition={{ duration: 0.42, ease: 'easeInOut' }}
				>
					{unread > 0 && !open ? <BellRing className="h-[17px] w-[17px]" /> : <Bell className="h-[17px] w-[17px]" />}
				</motion.span>
				<AnimatePresence>
					{unread > 0 && (
						<motion.span
							key="unread"
							initial={reduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.65 }}
							animate={{ opacity: 1, scale: 1 }}
							exit={{ opacity: 0, scale: 0.8 }}
							transition={{ type: 'spring', bounce: 0, duration: 0.28 }}
							aria-hidden="true"
							className="shell-count tabular-nums"
						>
							{/* Only the digits that change roll; the pill itself pops in and out above. */}
							<RollingNumber value={Math.min(unread, 99)} locale={numberLocale} className="rolling-number-pill" />
							{unread > 99 && '+'}
						</motion.span>
					)}
				</AnimatePresence>
			</button>
			<span className="sr-only" aria-live="polite" aria-atomic="true">
				{unread > 0 ? t('unreadCount', { count: unread }) : ''}
			</span>

			{mounted && createPortal(
				<>
					<AnimatePresence>
						{open && (
							<>
								<motion.button
									type="button"
									tabIndex={-1}
									aria-label={t('close')}
									onClick={closePanel}
									initial={{ opacity: 0 }}
									animate={{ opacity: 1 }}
									exit={{ opacity: 0 }}
									transition={{ duration: reduceMotion ? 0.1 : 0.2 }}
									className="fixed inset-0 z-[98] cursor-default bg-scrim/40 backdrop-blur-[3px] sm:bg-black/[0.06] sm:backdrop-blur-0"
								/>
								<motion.section
									ref={panelRef}
									dir={fa ? 'rtl' : 'ltr'}
									role="dialog"
									aria-modal="true"
									aria-labelledby="notification-panel-title"
									tabIndex={-1}
									drag={isMobile && !reduceMotion ? 'y' : false}
									dragControls={dragControls}
									dragListener={false}
									dragConstraints={{ top: 0, bottom: 0 }}
									dragElastic={{ top: 0.05, bottom: 0.9 }}
									onDragEnd={onSheetDragEnd}
									onDrag={(_, info) => { lastDragRef.current = info }}
									onPointerUp={onSheetPointerUp}
									dragTransition={{ bounceStiffness: SHEET_SNAP.stiffness, bounceDamping: SHEET_SNAP.damping }}
									{...sheetMotion}
									className="fixed inset-x-2 z-[99] flex max-h-[min(86dvh,44rem)] flex-col overflow-hidden rounded-sheet border border-white/80 bg-[var(--bg-base)] shadow-[0_-10px_40px_-12px_rgba(17,17,17,0.35)] outline-none [bottom:max(0.5rem,env(safe-area-inset-bottom))] sm:inset-x-auto sm:bottom-auto sm:end-5 sm:top-[4.25rem] sm:max-h-[min(40rem,calc(100dvh-5.5rem))] sm:w-[26.5rem] sm:rounded-sheet sm:border-black/[0.08] sm:bg-white sm:shadow-[0_24px_64px_-24px_rgba(17,17,17,0.35),0_2px_6px_rgba(17,17,17,0.05)]"
								>
									<header
										onPointerDown={startSheetDrag}
										className="shrink-0 touch-none select-none px-4 pb-3 pt-2.5 sm:touch-auto sm:select-auto sm:border-b sm:border-black/[0.06] sm:pt-4"
									>
										<span aria-hidden="true" className="mx-auto mb-3 block h-[5px] w-10 rounded-full bg-black/[0.16] sm:hidden" />
										<div className="flex items-center gap-3">
											<div className="min-w-0 flex-1">
												<h2 id="notification-panel-title" className="flex items-center gap-2 text-[15px] font-bold leading-6 text-[var(--text-primary)]">
													{t('title')}
													{unread > 0 && (
														<span className="rounded-full bg-[var(--notif-strong)] text-white px-2 py-px text-[12px] font-bold tabular-nums">
															{formatCount(unread)}
														</span>
													)}
												</h2>
												<p className="mt-0.5 truncate text-[13px] text-[var(--text-muted)]">
													{unread ? t('unreadCount', { count: unread }) : t('caughtUp')}
												</p>
											</div>
											{unread > 0 && (
												<button
													type="button"
													disabled={reading}
													onClick={() => void markRead()}
													className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full px-3 text-[13px] font-semibold text-[var(--text-secondary)] transition-colors hover:bg-black/[0.05] hover:text-[var(--text-primary)] disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
												>
													<CheckCheck className="h-4 w-4" aria-hidden="true" />
													{t('markAllShort')}
												</button>
											)}
											<button
												type="button"
												onClick={closePanel}
												aria-label={t('close')}
												className="grid h-10 w-10 shrink-0 place-items-center rounded-full border border-black/[0.06] bg-white text-[var(--text-secondary)] shadow-[var(--elev-1)] transition-colors hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] sm:border-transparent sm:bg-transparent sm:shadow-none sm:hover:bg-black/[0.05]"
											>
												<X className="h-[1.1rem] w-[1.1rem]" aria-hidden="true" />
											</button>
										</div>

										<div role="group" aria-label={t('filterLabel')} className="mt-3 grid grid-cols-2 gap-1 rounded-full bg-black/[0.05] p-1">
											{(['all', 'unread'] as const).map((value) => {
												const selected = filter === value
												return (
													<button
														key={value}
														type="button"
														aria-pressed={selected}
														onClick={() => setFilter(value)}
														className={cn(
															'relative inline-flex min-h-9 items-center justify-center gap-1.5 rounded-full text-[13px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]',
															selected ? 'font-bold text-[var(--text-primary)]' : 'font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)]',
														)}
													>
														{selected && (
															<motion.span
																layoutId="notification-filter-pill"
																transition={reduceMotion ? { duration: 0 } : { type: 'spring', bounce: 0, duration: 0.3 }}
																className="absolute inset-0 rounded-full bg-white shadow-[0_1px_2px_rgba(17,17,17,0.08),0_4px_12px_-6px_rgba(17,17,17,0.2)]"
															/>
														)}
														<span className="relative">{t(value === 'all' ? 'filterAll' : 'filterUnread')}</span>
														{value === 'unread' && unread > 0 && (
															<span className="relative rounded-full bg-black/[0.07] px-1.5 text-[12px] font-bold tabular-nums">{formatCount(unread)}</span>
														)}
													</button>
												)
											})}
										</div>
										{readError && <p role="alert" className="mt-2 text-xs text-red-700">{t('readError')}</p>}
									</header>

									<div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pb-3 [scrollbar-width:thin] sm:px-2 sm:pb-2 sm:pt-1">
										{(pushState === 'default' || pushState === 'needs-install') && (
											<div className="ui-callout mb-3 mt-1 max-sm:ui-callout-raised sm:mx-1 sm:mt-2">
												<span className="grid h-9 w-9 shrink-0 place-items-center rounded-chip bg-black text-white">
													<BellRing className="h-4 w-4" aria-hidden="true" />
												</span>
												<p className="min-w-0 flex-1 text-[13px] leading-5 text-[var(--text-secondary)]">{t(pushState === 'needs-install' ? 'enableIosHint' : 'enableBrowserHint')}</p>
												<button
													type="button"
													onClick={enableBrowserNotifications}
													disabled={enablingPush}
													className="spatial-press inline-flex min-h-9 shrink-0 items-center rounded-full bg-black px-3.5 text-[12px] font-bold text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] focus-visible:ring-offset-2"
												>
													{t(pushState === 'needs-install' ? 'enableIosShort' : 'enableBrowserShort')}
												</button>
											</div>
										)}
										{pushState === 'denied' && (
											<div className="ui-callout mb-3 mt-1 max-sm:ui-callout-raised sm:mx-1 sm:mt-2">
												<p className="min-w-0 flex-1 text-[12px] leading-5 text-[var(--text-muted)]">{t('pushDeniedHint')}</p>
												<button
													type="button"
													onClick={() => window.dispatchEvent(new Event(OPEN_INSTALL_GUIDE_EVENT))}
													className="spatial-press inline-flex min-h-9 shrink-0 items-center rounded-full border border-[var(--border-default)] bg-[var(--bg-elevated)] px-3.5 text-[12px] font-bold text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
												>
													{t('enableIosShort')}
												</button>
											</div>
										)}

										{sections.length === 0 ? (
											<EmptyState
												title={filter === 'unread' && items.length > 0 ? t('emptyUnreadTitle') : t('emptyTitle')}
												body={filter === 'unread' && items.length > 0 ? t('emptyUnread') : t('empty')}
											/>
										) : (
											<div className="flex flex-col gap-3 sm:gap-1">
												{sections.map((section) => (
													<section key={section.group} aria-labelledby={`notification-group-${section.group}`}>
														<h3
															id={`notification-group-${section.group}`}
															className="px-3 pb-1.5 pt-2 text-[12px] font-medium text-[var(--text-muted)] sm:sticky sm:top-0 sm:z-[1] sm:bg-white"
														>
															{t(DAY_GROUP_KEY[section.group])}
														</h3>
														<ul className="overflow-hidden rounded-card border border-black/[0.06] bg-white shadow-[var(--elev-1)] sm:rounded-none sm:border-0 sm:bg-transparent sm:shadow-none">
															{section.items.map((item, index) => (
																<NotificationRow
																	key={item.id}
																	item={item}
																	first={index === 0}
																	fa={fa}
																	reading={reading}
																	typeLabel={t(typeMeta(item.type).label)}
																	markReadLabel={t('markRead')}
																	onOpen={() => {
																		// Closing marks every shown alert read, this one included.
																		if (item.link) closePanel()
																		else if (!item.read) void markRead(item.id)
																	}}
																	onMarkRead={() => void markRead(item.id)}
																/>
															))}
														</ul>
													</section>
												))}
											</div>
										)}
									</div>

									{(pushState === 'granted' || pushState === 'subscribed') && (
										<footer className="flex shrink-0 items-center justify-center gap-1.5 border-t border-black/[0.06] px-4 py-2.5 text-[12px] font-medium text-[var(--text-muted)]">
											<span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-emerald-500 shadow-[0_0_0_3px_rgba(16,185,129,0.12)]" />
											{t(pushState === 'subscribed' ? 'pushEnabled' : 'browserEnabled')}
										</footer>
									)}
								</motion.section>
							</>
						)}
					</AnimatePresence>
				</>,
				document.body,
			)}
		</div>
	)
}

function NotificationRow({
	item,
	first,
	fa,
	reading,
	typeLabel,
	markReadLabel,
	onOpen,
	onMarkRead,
}: {
	item: NotificationItem
	first: boolean
	fa: boolean
	reading: boolean
	typeLabel: string
	markReadLabel: string
	onOpen: () => void
	onMarkRead: () => void
}) {
	const meta = typeMeta(item.type)
	const Icon = meta.icon
	const locale = fa ? 'fa' : 'en'
	// The panel's minute clock re-renders rows, so "۲ دقیقه پیش" stays honest.
	const relative = smartTime(item.createdAt, locale)
	const rowClass = cn(
		'flex w-full min-w-0 items-start gap-3 py-3 pe-12 ps-3 text-start transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--focus-ring)] sm:rounded-control',
		// Unread rows stay white: the gold dot and the bold title mark them. A
		// full gold fill turned the whole panel yellow when everything was unread.
		'hover:bg-black/[0.03]',
	)
	const content = (
		<>
			<span className={cn('relative mt-0.5 grid h-10 w-10 shrink-0 place-items-center rounded-control ring-1 ring-inset', meta.tone)}>
				<Icon className="h-[1.05rem] w-[1.05rem]" />
			</span>
			<span className="min-w-0 flex-1">
				<span className={cn('line-clamp-2 block text-[15px] leading-6', item.read ? 'font-medium text-[var(--text-secondary)]' : 'font-bold text-[var(--text-primary)]')}>
					{item.title}
				</span>
				{item.body && (
					<span className="mt-0.5 line-clamp-2 block text-[13px] leading-5 text-[var(--text-muted)]">{item.body}</span>
				)}
				<span className="mt-1.5 flex items-center gap-1.5 text-[12px] text-[var(--text-muted)]">
					<span className="font-medium">{typeLabel}</span>
					<span aria-hidden="true">·</span>
					<time dateTime={item.createdAt} title={formatDateTime(new Date(item.createdAt), locale)}>{relative}</time>
				</span>
			</span>
		</>
	)

	return (
		<li
			className={cn(
				'group relative',
				// Inset hairline between rows (rows are plain white on every size).
				!first && 'before:absolute before:end-3 before:start-[4rem] before:top-0 before:h-px before:bg-black/[0.06] before:content-[""]',
			)}
		>
			{/* No swipe here: opening an alert, or «همه خوانده شد», marks it read. */}
			<div className="relative bg-white sm:bg-transparent">
				{item.link ? (
					<Link href={item.link} onClick={onOpen} className={rowClass}>
						{content}
					</Link>
				) : (
					<button type="button" onClick={onOpen} className={rowClass}>
						{content}
					</button>
				)}
				{!item.read && (
					<span aria-hidden="true" className="pointer-events-none absolute end-[1.15rem] top-[1.35rem] h-2 w-2 rounded-full bg-[var(--notif)] ring-1 ring-[var(--notif-strong)] transition-opacity [@media(hover:hover)]:group-focus-within:opacity-0 [@media(hover:hover)]:group-hover:opacity-0" />
				)}
			</div>
			{!item.read && (
				<>
					<button
						type="button"
						disabled={reading}
						onClick={onMarkRead}
						aria-label={`${markReadLabel}: ${item.title}`}
						title={markReadLabel}
						className="absolute end-1.5 top-2.5 grid h-10 w-10 place-items-center rounded-full text-[var(--text-muted)] opacity-0 transition-[opacity,background-color] hover:bg-black/[0.06] hover:text-[var(--text-primary)] focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] disabled:opacity-0 group-hover:opacity-100 [@media(hover:none)]:pointer-events-none"
					>
						<Check className="h-4 w-4" aria-hidden="true" />
					</button>
				</>
			)}
		</li>
	)
}

function EmptyState({ title, body }: { title: string; body: string }) {
	return (
		<div className="flex flex-col items-center px-6 py-12 text-center">
			<span className="relative grid h-16 w-16 place-items-center">
				<span aria-hidden="true" className="absolute inset-0 rounded-full bg-black/[0.03]" />
				<span aria-hidden="true" className="absolute inset-2 rounded-full bg-black/[0.04]" />
				<span className="relative grid h-10 w-10 place-items-center rounded-full bg-white text-[var(--text-secondary)] shadow-[var(--elev-1)]">
					<CheckCheck className="h-[1.1rem] w-[1.1rem]" aria-hidden="true" />
				</span>
			</span>
			<p className="mt-4 text-[15px] font-bold text-[var(--text-primary)]">{title}</p>
			<p className="mt-1 max-w-[18rem] text-[13px] leading-6 text-[var(--text-muted)]">{body}</p>
		</div>
	)
}
