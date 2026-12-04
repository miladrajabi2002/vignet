'use client'

import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { Bot, MessageSquareText } from '@/components/ui/icons'
import { useLocale, useTranslations } from 'next-intl'
import { TestPlayground } from '@/components/agent-builder/test-playground'
import { SHEET_IN, SHEET_OUT } from '@/lib/motion'

const PHONE = '(max-width: 767px)'

/**
 * The agent's test chat on its overview tab.
 *
 *  - AG-C2, phones: a small card with the suggested questions. Tapping it
 *    (or a question) opens the test chat full screen, sliding up like a
 *    sheet, so there is never a scroller inside the page's scroll.
 *  - AG-E2, from 1280px: the chat sits in its own column beside the quick
 *    settings and sticks under the header and tabs, so a setting changed
 *    further down can be tried right away.
 *
 * Only one TestPlayground is mounted at a time (each one keeps a session).
 */
export function AgentTestPanel({
	agentId,
	welcomeMessage,
	suggestedPrompts,
}: {
	agentId: string
	welcomeMessage?: string | null
	suggestedPrompts: string[]
}) {
	const t = useTranslations('agents.playground')
	const fa = useLocale() !== 'en'
	const reduce = useReducedMotion()
	const [phone, setPhone] = useState<boolean | null>(null)
	const [open, setOpen] = useState<{ prompt?: string } | null>(null)
	const trigger = useRef<HTMLButtonElement>(null)

	useEffect(() => {
		const query = window.matchMedia(PHONE)
		const update = () => setPhone(query.matches)
		update()
		query.addEventListener('change', update)
		return () => query.removeEventListener('change', update)
	}, [])

	// Full screen: the page under it does not scroll, Escape closes it.
	useEffect(() => {
		if (!open) return
		const previous = document.body.style.overflow
		document.body.style.overflow = 'hidden'
		const onKey = (event: KeyboardEvent) => {
			if (event.key === 'Escape') setOpen(null)
		}
		window.addEventListener('keydown', onKey)
		return () => {
			document.body.style.overflow = previous
			window.removeEventListener('keydown', onKey)
		}
	}, [open])

	if (phone === null) {
		// Before hydration: the card on phones, the chat's footprint elsewhere.
		return (
			<>
				<div className="md:hidden"><PhoneCard t={t} prompts={suggestedPrompts} onOpen={() => {}} /></div>
				<div aria-hidden="true" className="spatial-surface hidden h-[640px] rounded-card md:block" />
			</>
		)
	}

	if (!phone) {
		return (
			<div className="xl:sticky-aside">
				<TestPlayground
					agentId={agentId}
					welcomeMessage={welcomeMessage}
					suggestedPrompts={suggestedPrompts}
					heightClass="h-[640px] max-h-[calc(100dvh-7rem)] min-h-[480px] xl:h-[calc(100dvh-var(--sfx-under-header)-var(--tabs-h)-2.5rem)] xl:max-h-[46rem]"
				/>
			</div>
		)
	}

	return (
		<>
			<PhoneCard t={t} prompts={suggestedPrompts} triggerRef={trigger} onOpen={(prompt) => setOpen({ prompt })} />
			{createPortal(
				<AnimatePresence onExitComplete={() => trigger.current?.focus()}>
					{open && (
						<motion.div
							key="test-chat"
							role="dialog"
							aria-modal="true"
							aria-label={t('title')}
							initial={reduce ? { opacity: 0 } : { y: '100%' }}
							animate={reduce ? { opacity: 1 } : { y: 0, transition: SHEET_IN }}
							exit={reduce ? { opacity: 0 } : { y: '100%', transition: SHEET_OUT }}
							className="fixed inset-0 z-[95] bg-[var(--bg-base)]"
						>
							<TestPlayground
								agentId={agentId}
								welcomeMessage={welcomeMessage}
								suggestedPrompts={suggestedPrompts}
								variant="screen"
								autoSend={open.prompt}
								onClose={() => setOpen(null)}
							/>
						</motion.div>
					)}
				</AnimatePresence>,
				document.body,
			)}
			<span className="sr-only">{fa ? 'آزمایش ایجنت تمام‌صفحه باز می‌شود' : 'The test chat opens full screen'}</span>
		</>
	)
}

function PhoneCard({
	t,
	prompts,
	onOpen,
	triggerRef,
}: {
	t: ReturnType<typeof useTranslations>
	prompts: string[]
	onOpen: (prompt?: string) => void
	triggerRef?: React.RefObject<HTMLButtonElement | null>
}) {
	return (
		<section className="spatial-surface rounded-card p-4" aria-label={t('title')}>
			<div className="flex items-center gap-3">
				<span className="relative grid h-10 w-10 shrink-0 place-items-center rounded-control border border-[var(--border-default)] bg-white text-[var(--text-primary)] shadow-[var(--shadow-xs)]">
					<Bot className="h-[1.1rem] w-[1.1rem]" aria-hidden="true" />
					<span className="absolute -end-0.5 -top-0.5 flex h-2.5 w-2.5" aria-hidden="true">
						<span className="ui-live-ring text-success" />
						<span className="relative inline-flex h-2.5 w-2.5 rounded-full border-2 border-white bg-success" />
					</span>
				</span>
				<div className="min-w-0">
					<h2 className="truncate text-sm font-bold text-[var(--text-primary)]">{t('title')}</h2>
					<p className="truncate text-[12px] text-[var(--text-muted)]">{t('sessionHint')}</p>
				</div>
			</div>
			{prompts.length > 0 && (
				<div role="group" aria-label={t('suggestions')} className="mt-3 flex flex-wrap gap-1.5">
					{prompts.slice(0, 3).map((prompt) => (
						<button
							key={prompt}
							type="button"
							onClick={() => onOpen(prompt)}
							className="spatial-press min-h-9 max-w-full truncate rounded-full border border-[var(--border-default)] bg-white px-3 text-[12.5px] font-semibold text-[var(--text-primary)]"
						>
							{prompt}
						</button>
					))}
				</div>
			)}
			<button
				ref={triggerRef}
				type="button"
				onClick={() => onOpen()}
				className="spatial-press mt-3 flex min-h-12 w-full items-center gap-2.5 rounded-control border border-[var(--border-default)] bg-[var(--bg-base)] px-3.5 text-start text-[13px] text-[var(--text-muted)]"
			>
				<MessageSquareText className="h-4 w-4 shrink-0" aria-hidden="true" />
				<span className="min-w-0 flex-1 truncate">{t('placeholder')}</span>
			</button>
		</section>
	)
}
