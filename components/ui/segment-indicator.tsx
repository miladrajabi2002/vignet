'use client'

import { useLayoutEffect, useRef } from 'react'
import { useSlidingIndicator } from '@/components/ui/sliding-indicator'
import { cn } from '@/lib/utils'

/**
 * The white pill of a segmented control (`.ui-seg`) as one element that
 * slides to the option you pick (280ms, --ease-move, like the section tabs'
 * line), instead of the old option's pill vanishing as the new one appears.
 *
 * Drop it in as the group's last child; it finds the group itself. Options
 * are `.ui-seg-tab` by default and stay current through their own
 * aria-selected / aria-checked / aria-pressed / aria-current / data-active.
 * Until it has measured, the options draw their own pill.
 */
export function SegmentIndicator({ items = '.ui-seg-tab', className }: { items?: string; className?: string }) {
	const cardRef = useRef<HTMLSpanElement>(null)
	const groupRef = useRef<HTMLElement | null>(null)

	// Declared before the indicator's own effects, so they find the group.
	useLayoutEffect(() => {
		const group = cardRef.current?.parentElement ?? null
		group?.setAttribute('data-seg', '')
		groupRef.current = group
	}, [])

	useSlidingIndicator(groupRef, cardRef, { items, onAttr: 'data-seg-on' })
	return <span ref={cardRef} className={cn('ui-seg-indicator', className)} aria-hidden="true" />
}
