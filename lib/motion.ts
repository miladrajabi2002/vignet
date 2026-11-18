import type { CSSProperties } from 'react'

/**
 * Motion tokens for framer-motion, mirroring the CSS custom properties in
 * app/globals.css (--ease-spatial / --ease-exit / --ease-move).
 *
 * enter: anything appearing or responding to input.
 * exit:  anything leaving; pair it with a duration 20–30% shorter than the entrance.
 * move:  something moving or resizing while it stays on screen.
 */
export const EASE = {
	enter: [0.23, 1, 0.32, 1],
	exit: [0.55, 0, 1, 0.45],
	move: [0.77, 0, 0.175, 1],
} as const

/** Seconds, for framer-motion transitions. */
export const DURATION = {
	modalIn: 0.22,
	modalOut: 0.16,
	sheetIn: 0.28,
	sheetOut: 0.2,
} as const

/**
 * Inline style for a `.progress-fill` bar (app/globals.css): the fill is the
 * track's full width and slides in with `transform`, so a changing value never
 * re-lays-out the page and the rounded leading edge keeps its shape.
 */
export function progressStyle(percent: number, extra?: CSSProperties): CSSProperties {
	const value = Number.isFinite(percent) ? Math.max(0, Math.min(100, percent)) : 0
	return { ...extra, ['--progress' as string]: value }
}
