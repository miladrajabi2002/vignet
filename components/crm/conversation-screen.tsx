'use client'

import { createContext, useCallback, useContext, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { MessageSquareText, UserRound, X } from '@/components/ui/icons'
import { CV_INFO_COOKIE, writePref } from '@/lib/dashboard/ui-prefs'
import { cn } from '@/lib/utils'

/*
 * An open conversation (artifact «پنل طلایی» · notes 2, 9, 10).
 *
 * Desktop: one surface split by hairlines — the inbox, the conversation and,
 * when wanted, the customer's details. The button beside the name (or ⌘I)
 * opens and closes the details; the choice is remembered.
 *
 * Phones and tablets: the conversation's own full-width bar, then full-width
 * «گفتگو / جزئیات» tabs; the open tab's body follows.
 *
 * The live thread and the details render once; CSS places them for each width.
 */

type Tab = 'thread' | 'details'
type ScreenState = { info: boolean; toggleInfo: () => void }

const ScreenContext = createContext<ScreenState | null>(null)

/** The details toggle of the surrounding screen, if any (desktop). */
export function useConversationScreen() {
	return useContext(ScreenContext)
}

/**
 * The head of the desktop details pane (D1-A): «جزئیات» level with the
 * conversation's bar, and a close button beside it (⌘I does the same).
 * Hidden on phones, where the «جزئیات» tab already names the page.
 */
export function DetailsPaneHead({ locale }: { locale: 'fa' | 'en' }) {
	const screen = useContext(ScreenContext)
	const fa = locale === 'fa'
	if (!screen) return null
	const close = fa ? 'بستن جزئیات' : 'Close details'
	return (
		<div className="cv-info-head">
			<h2>{fa ? 'جزئیات' : 'Details'}</h2>
			<button type="button" onClick={screen.toggleInfo} aria-label={close} title={`${close} · ⌘I`}>
				<X className="h-4 w-4" aria-hidden="true" />
			</button>
		</div>
	)
}

export function ConversationScreen({
	locale,
	initialInfo,
	inbox,
	bar,
	banner,
	thread,
	details,
}: {
	locale: 'fa' | 'en'
	initialInfo: boolean
	inbox?: ReactNode
	bar: ReactNode
	banner?: ReactNode
	thread: ReactNode
	details: ReactNode
}) {
	const id = useId()
	const fa = locale === 'fa'
	const [info, setInfo] = useState(initialInfo)
	const [tab, setTab] = useState<Tab>('thread')
	const [enterFrom, setEnterFrom] = useState<'start' | 'end' | null>(null)
	const scrollByTab = useRef<Partial<Record<Tab, number>>>({})
	const switched = useRef(false)
	const barRef = useRef<HTMLDivElement>(null)

	const toggleInfo = useCallback(() => {
		setInfo((value) => {
			writePref(CV_INFO_COOKIE, value ? '0' : '1')
			return !value
		})
	}, [])

	// ⌘I / Ctrl+I opens and closes the customer's details.
	useEffect(() => {
		function onKey(event: KeyboardEvent) {
			if ((event.metaKey || event.ctrlKey) && (event.key === 'i' || event.key === 'I')) {
				event.preventDefault()
				toggleInfo()
			}
		}
		window.addEventListener('keydown', onKey)
		return () => window.removeEventListener('keydown', onKey)
	}, [toggleInfo])

	function selectTab(next: Tab) {
		if (next === tab) return
		scrollByTab.current[tab] = window.scrollY
		switched.current = true
		setEnterFrom(next === 'details' ? 'end' : 'start')
		setTab(next)
	}

	// Each tab keeps its own scroll position (phones scroll the page).
	useLayoutEffect(() => {
		if (!switched.current) return
		switched.current = false
		const bar = barRef.current
		if (!bar || getComputedStyle(bar).display === 'none') return
		const saved = scrollByTab.current[tab]
		window.scrollTo({ top: saved ?? 0, behavior: 'auto' })
	}, [tab])

	const tabs: Array<{ key: Tab; label: string; icon: typeof MessageSquareText }> = [
		{ key: 'thread', label: fa ? 'گفتگو' : 'Conversation', icon: MessageSquareText },
		{ key: 'details', label: fa ? 'جزئیات' : 'Details', icon: UserRound },
	]

	function moveTab(event: React.KeyboardEvent<HTMLButtonElement>, index: number) {
		if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return
		event.preventDefault()
		let nextIndex = index
		if (event.key === 'Home') nextIndex = 0
		else if (event.key === 'End') nextIndex = tabs.length - 1
		else {
			const visual = event.key === 'ArrowRight' ? 1 : -1
			nextIndex = (index + (fa ? -visual : visual) + tabs.length) % tabs.length
		}
		selectTab(tabs[nextIndex].key)
		event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('[role="tab"]')[nextIndex]?.focus()
	}

	return (
		<ScreenContext.Provider value={{ info, toggleInfo }}>
			<div className="cv-screen" data-route="thread" data-info={info ? 'true' : 'false'} data-tab={tab}>
				{inbox}
				<section className="cv-thread" aria-label={fa ? 'گفتگو' : 'Conversation'}>
					{bar}
					<div ref={barRef} role="tablist" aria-label={fa ? 'بخش‌های گفتگو' : 'Conversation sections'} className="cv-tabs ui-ftabs">
						{tabs.map(({ key, label, icon: Icon }, index) => (
							<button
								key={key}
								type="button"
								role="tab"
								id={`${id}-${key}-tab`}
								aria-controls={`${id}-${key}-panel`}
								aria-selected={tab === key}
								tabIndex={tab === key ? 0 : -1}
								onClick={() => selectTab(key)}
								onKeyDown={(event) => moveTab(event, index)}
								className="ui-ftab"
							>
								<Icon className="h-[15px] w-[15px]" aria-hidden="true" />
								{label}
							</button>
						))}
					</div>
					{banner && <div className="cv-banner">{banner}</div>}
					<div
						id={`${id}-thread-panel`}
						role="tabpanel"
						aria-labelledby={`${id}-thread-tab`}
						data-enter={tab === 'thread' && enterFrom ? enterFrom : undefined}
						className={cn('cv-thread-body conv-pane')}
					>
						{thread}
					</div>
				</section>
				<aside
					id={`${id}-details-panel`}
					role="tabpanel"
					aria-labelledby={`${id}-details-tab`}
					aria-label={fa ? 'جزئیات مشتری' : 'Customer details'}
					data-enter={tab === 'details' && enterFrom ? enterFrom : undefined}
					className="cv-info conv-pane"
				>
					{details}
				</aside>
			</div>
		</ScreenContext.Provider>
	)
}
