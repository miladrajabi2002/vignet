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
	/** A sheet or drawer sliding in (--ease-sheet). */
	sheet: [0.32, 0.72, 0, 1],
} as const

/** Seconds, for framer-motion transitions. */
export const DURATION = {
	modalIn: 0.22,
	modalOut: 0.16,
	sheetIn: 0.32,
	sheetOut: 0.2,
} as const

/** The one profile for phone sheets: slide in, slide out, settle after a drag. */
export const SHEET_IN = { duration: DURATION.sheetIn, ease: EASE.sheet } as const
export const SHEET_OUT = { duration: DURATION.sheetOut, ease: EASE.exit } as const
/**
 * Leaving after a drag: the sheet is already moving, so it keeps going on the
 * sheet curve, which starts fast. SHEET_OUT's ease-in would hold it still for
 * a few frames first. (The phone «More» sheet does the same in CSS.)
 */
export const SHEET_DRAG_OUT = { duration: DURATION.sheetOut, ease: EASE.sheet } as const
export const SHEET_SNAP = { type: 'spring', stiffness: 520, damping: 42, mass: 0.8 } as const

/** A mark that pops in (a check, an icon) and settles without a bounce. */
export const SETTLE = { type: 'spring', bounce: 0, duration: 0.32 } as const

/**
 * Inline style for a `.progress-fill` bar (app/globals.css): the fill is the
 * track's full width and slides in with `transform`, so a changing value never
 * re-lays-out the page and the rounded leading edge keeps its shape.
 */
export function progressStyle(percent: number, extra?: CSSProperties): CSSProperties {
	const value = Number.isFinite(percent) ? Math.max(0, Math.min(100, percent)) : 0
	return { ...extra, ['--progress' as string]: value }
}
