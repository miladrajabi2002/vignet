'use client'

import { useState, type ReactNode } from 'react'

/**
 * The words inside a StatusChip. When the chip's state changes in place (a
 * payment approved, an order delivered), the new label is remounted and
 * settles in (`.ui-chip-label[data-changed]`, app/globals.css) while the
 * chip's colours cross over. The first paint stays still.
 */
export function ChipLabel({ state, children }: { state: string; children: ReactNode }) {
	const [first] = useState(state)
	const changed = first !== state
	return (
		<span key={state} className="ui-chip-label" data-changed={changed ? '' : undefined}>
			{children}
		</span>
	)
}
