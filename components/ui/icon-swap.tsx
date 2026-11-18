import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

/**
 * Two icons in one grid cell that cross-fade through a deep scale (0.3 → 1),
 * opacity and a 3px blur when `active` flips: copy → check, send → spinner.
 * Both stay mounted, so both directions animate and nothing around them moves;
 * the first paint shows the current icon without playing anything.
 * Styles: `.icon-swap` in app/globals.css (off under reduced motion).
 *
 * For state-driven icons only, never for navigation icons or text labels.
 * Decorative: the button around it carries the accessible label.
 */
export function IconSwap({
	active,
	idle,
	done,
	className,
}: {
	/** true shows `done`, false shows `idle`. */
	active: boolean
	idle: ReactNode
	done: ReactNode
	className?: string
}) {
	return (
		<span aria-hidden="true" className={cn('icon-swap', className)} data-active={active ? 'true' : 'false'}>
			<span data-layer="idle">{idle}</span>
			<span data-layer="done">{done}</span>
		</span>
	)
}
