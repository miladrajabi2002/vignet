'use client'

import { useLayoutEffect, useMemo, useRef } from 'react'

/**
 * A number whose changed digits roll: up when the value grows, down when it
 * shrinks; digits that stay the same hold still. Each digit is a window one
 * row tall over a 0–9–0–9 column moved with `transform` (ease-move, 320ms), so
 * nothing re-renders per frame and nothing beside it shifts (tabular figures).
 * The first paint and reduced motion show the value as is.
 *
 * Digits come from Intl.NumberFormat(locale), so fa-IR rolls ۰–۹ with its own
 * separators. The real value is in a visually hidden span for screen readers.
 * Styles: `.rolling-number` in app/globals.css.
 */

const ROWS = 20 // two runs of ten, so a carry (9 → 0) can keep rolling the same way
const STEP = 100 / ROWS // one row, as a percentage of the column's own height
const ROLL_MS = 320

type Dir = 'up' | 'down' | null

function reduced() {
	return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

function DigitColumn({ digit, dir, digits, fresh }: { digit: number; dir: Dir; digits: string[]; fresh: boolean }) {
	const stackRef = useRef<HTMLSpanElement>(null)
	const posRef = useRef(digit)
	const snapRef = useRef<number | null>(null)
	// Read through a ref: a re-render that changes nothing (dir back to null)
	// must not cut a roll short, so the effect only listens to the digit.
	const dirRef = useRef(dir)
	dirRef.current = dir

	useLayoutEffect(() => {
		const stack = stackRef.current
		if (!stack) return
		const place = (row: number, animate: boolean) => {
			if (!animate) stack.style.transition = 'none'
			stack.style.transform = `translateY(${-row * STEP}%)`
			posRef.current = row
			if (!animate) {
				void stack.offsetHeight
				stack.style.transition = ''
			}
		}
		if (snapRef.current !== null) {
			window.clearTimeout(snapRef.current)
			snapRef.current = null
		}
		const current = posRef.current % 10
		if (posRef.current >= 10) place(current, false)
		const dir = dirRef.current
		if (digit === current || !dir || reduced()) {
			place(digit, false)
			return
		}
		if (dir === 'up') {
			if (digit > current) place(digit, true)
			else {
				// 8 → 2 going up rolls through 9, 0, 1 on the second run, then snaps back.
				place(digit + 10, true)
				snapRef.current = window.setTimeout(() => {
					snapRef.current = null
					place(digit, false)
				}, ROLL_MS + 20)
			}
		} else if (digit < current) place(digit, true)
		else {
			// 1 → 9 going down starts from the second run's copy and rolls back.
			place(current + 10, false)
			place(digit, true)
		}
	}, [digit])

	useLayoutEffect(() => () => {
		if (snapRef.current !== null) window.clearTimeout(snapRef.current)
	}, [])

	return (
		<span className="rn-col" data-fresh={fresh || undefined}>
			<span ref={stackRef} className="rn-stack" style={{ transform: `translateY(${-digit * STEP}%)` }}>
				{Array.from({ length: ROWS }, (_, row) => (
					<span key={row}>{digits[row % 10]}</span>
				))}
			</span>
		</span>
	)
}

export function RollingNumber({
	value,
	locale,
	className,
}: {
	value: number
	locale: string
	className?: string
}) {
	const formatter = useMemo(() => new Intl.NumberFormat(locale), [locale])
	const digits = useMemo(() => {
		const plain = new Intl.NumberFormat(locale, { useGrouping: false })
		return Array.from({ length: 10 }, (_, d) => plain.format(d))
	}, [locale])

	const previous = useRef<{ value: number; length: number } | null>(null)
	const text = formatter.format(value)
	const chars = Array.from(text)
	const prev = previous.current
	const dir: Dir = prev === null || prev.value === value ? null : value > prev.value ? 'up' : 'down'
	const firstPaint = prev === null
	const prevLength = prev?.length ?? chars.length

	useLayoutEffect(() => {
		previous.current = { value, length: chars.length }
	})

	return (
		<span className={className}>
			<span className="sr-only">{text}</span>
			<span aria-hidden="true" className="rolling-number">
				{chars.map((char, index) => {
					const fromRight = chars.length - 1 - index
					const digit = digits.indexOf(char)
					if (digit < 0) return <span key={`s${fromRight}-${char}`} className="rn-static">{char}</span>
					return (
						<DigitColumn
							key={`d${fromRight}`}
							digit={digit}
							dir={dir}
							digits={digits}
							fresh={!firstPaint && fromRight >= prevLength}
						/>
					)
				})}
			</span>
		</span>
	)
}
