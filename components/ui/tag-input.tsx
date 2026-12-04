'use client'

import { useState, type KeyboardEvent } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { X } from '@/components/ui/icons'
import { EASE } from '@/lib/motion'
import { cn } from '@/lib/utils'

/**
 * Words as removable chips inside one field. Enter or a comma (Latin or
 * Persian) adds the typed word; Backspace on an empty field removes the last.
 *
 * Motion: a new chip grows in from 0.95 (160ms); a removed one fades out in
 * 120ms while the chips after it slide into the gap at the same time
 * (popLayout + layout="position"). The remove button is drawn at 20px but
 * takes taps across 28px.
 */
export function TagInput({
	value,
	onChange,
	placeholder,
	max = 20,
	maxLength = 40,
	id,
	locale = 'fa',
	className,
	'aria-label': ariaLabel,
}: {
	value: readonly string[]
	onChange: (next: string[]) => void
	placeholder?: string
	max?: number
	maxLength?: number
	id?: string
	locale?: 'fa' | 'en'
	className?: string
	'aria-label'?: string
}) {
	const [draft, setDraft] = useState('')
	const fa = locale === 'fa'
	const reduceMotion = useReducedMotion()
	const move = { duration: reduceMotion ? 0 : 0.22, ease: EASE.move }

	function commit(raw: string) {
		const words = raw.split(/[,،\n]/).map((word) => word.trim().slice(0, maxLength)).filter(Boolean)
		if (!words.length) return
		const next = [...value]
		for (const word of words) if (!next.includes(word) && next.length < max) next.push(word)
		onChange(next)
		setDraft('')
	}

	function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
		if (event.key === 'Enter' || event.key === ',' || event.key === '،') {
			event.preventDefault()
			commit(draft)
		} else if (event.key === 'Backspace' && !draft && value.length) {
			onChange(value.slice(0, -1))
		}
	}

	return (
		<div className={cn('input relative flex h-auto min-h-11 flex-wrap items-center gap-1.5 py-1.5', className)}>
			<AnimatePresence mode="popLayout" initial={false}>
			{value.map((word) => (
				<motion.span
					key={word}
					layout="position"
					initial={reduceMotion ? false : { opacity: 0, scale: 0.95 }}
					animate={{ opacity: 1, scale: 1, transition: { duration: reduceMotion ? 0 : 0.16, ease: EASE.enter, layout: move } }}
					exit={reduceMotion ? { opacity: 0, transition: { duration: 0 } } : { opacity: 0, scale: 0.9, transition: { duration: 0.12, ease: EASE.exit } }}
					transition={{ layout: move }}
					className="inline-flex items-center gap-1 rounded-full bg-black/[0.06] py-0.5 pe-1 ps-2.5 text-[12px] font-medium text-[var(--text-primary)]"
				>
					{word}
					<button
						type="button"
						onClick={() => onChange(value.filter((item) => item !== word))}
						aria-label={fa ? `حذف ${word}` : `Remove ${word}`}
						className="relative grid h-5 w-5 place-items-center rounded-full text-[var(--text-muted)] after:absolute after:left-1/2 after:top-1/2 after:h-7 after:w-7 after:-translate-x-1/2 after:-translate-y-1/2 after:rounded-full after:content-[''] hover:bg-black/10 hover:text-[var(--text-primary)]"
					>
						<X className="h-3 w-3" />
					</button>
				</motion.span>
			))}
			</AnimatePresence>
			<motion.input
				layout="position"
				transition={{ layout: move }}
				id={id}
				value={draft}
				onChange={(event) => setDraft(event.target.value)}
				onKeyDown={onKeyDown}
				onBlur={() => commit(draft)}
				placeholder={value.length >= max ? '' : placeholder}
				disabled={value.length >= max}
				aria-label={ariaLabel}
				maxLength={maxLength}
				className="min-w-[7rem] flex-1 border-0 bg-transparent p-0 text-[13px] outline-none placeholder:text-[var(--text-hint)] focus:ring-0"
			/>
		</div>
	)
}
