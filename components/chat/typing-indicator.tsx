'use client'

import { useEffect, useState } from 'react'
import { cn } from '@/lib/utils'

/**
 * The one typing rhythm of every first-party surface (panel, chat link, test
 * chat; the widget mirrors it in plain CSS): three 7px dots in currentColor,
 * 1.2 s wave, 2px lift. Styles live in globals.css (`.typing-dots`).
 */
export function TypingDots({ className }: { className?: string }) {
	return (
		<span aria-hidden="true" className={cn('typing-dots', className)}>
			<i />
			<i />
			<i />
		</span>
	)
}

type TypingIndicatorProps = {
	/** Read to screen readers; nothing is printed in the bubble. */
	label: string
	/** The brand colour of the dots (chat link); defaults to ink. */
	accentColor?: string
	className?: string
	/** light: white card (chat link, test chat on a screen); app: the panel's grey. */
	variant?: 'light' | 'app'
	/** A quiet line under the bubble from the start, e.g. «پشتیبانی در حال نوشتن…». */
	caption?: string | null
	/**
	 * T4-C: when the reply takes a while, a line comes in under the bubble
	 * (after 5 s, then a second one after 15 s) so a long wait never feels stuck.
	 */
	patient?: boolean
	locale?: 'fa' | 'en'
}

const PATIENT_STEPS = [
	{ after: 5_000, fa: 'دارد دقیق جواب می‌دهد…', en: 'Working on a careful answer…' },
	{ after: 15_000, fa: 'کمی بیشتر طول می‌کشد…', en: 'Taking a little longer…' },
] as const

/**
 * A compact typing bubble in the exact shape of the reply that replaces it
 * (same corners, same tail), so the answer lands where the dots were.
 */
export function TypingIndicator({
	label,
	accentColor,
	className,
	variant = 'light',
	caption = null,
	patient = false,
	locale = 'fa',
}: TypingIndicatorProps) {
	const [step, setStep] = useState(-1)
	useEffect(() => {
		if (!patient) return
		const timers = PATIENT_STEPS.map((s, index) => window.setTimeout(() => setStep(index), s.after))
		return () => timers.forEach((timer) => window.clearTimeout(timer))
	}, [patient])
	const note = caption ?? (step >= 0 ? PATIENT_STEPS[step][locale] : null)

	return (
		<div role="status" aria-live="polite" aria-label={label} className={cn('chat-typing-indicator flex flex-col items-start gap-1', className)}>
			<div
				className={cn(
					'flex w-fit items-center rounded-card rounded-es-[6px] px-4 py-3.5',
					variant === 'app'
						? 'bg-[var(--bg-muted)] text-[var(--text-secondary)]'
						: 'border border-black/[0.07] bg-white text-zinc-900 shadow-sm',
				)}
				style={accentColor ? { color: accentColor } : undefined}
			>
				<TypingDots />
			</div>
			{note && (
				<span key={note} aria-hidden="true" dir={locale === 'fa' ? 'rtl' : 'ltr'} className="chat-typing-note px-1 text-[12px] leading-5 text-zinc-500">
					{note}
				</span>
			)}
		</div>
	)
}
