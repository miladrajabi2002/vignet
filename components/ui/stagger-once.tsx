'use client'

import { useEffect, useState, type ReactNode } from 'react'

/**
 * M2 (owner's pick): a list's rows arrive one after another the first time it
 * shows in this page load, 40ms apart on the arriving curve (`.ui-stagger` in
 * app/ui-system.css). Opening a conversation remounts the inbox beside it, and
 * that must not replay the cascade, so each list plays it once per `id`.
 */
const played = new Set<string>()

/** The last row starts at 320ms and runs 280ms: after this the cascade is over. */
const CASCADE_MS = 700

export function useStaggerOnce(id: string, fade = false): string {
	const [className, setClassName] = useState(() =>
		typeof window !== 'undefined' && played.has(id) ? '' : fade ? 'ui-stagger ui-stagger-fade' : 'ui-stagger',
	)
	useEffect(() => {
		played.add(id)
		if (!className) return
		// Rows added later (a search, the next page) show at once, not 320ms late.
		const timer = window.setTimeout(() => setClassName(''), CASCADE_MS)
		return () => window.clearTimeout(timer)
	}, [id, className])
	return className
}

export function StaggerOnce({
	id,
	as: Tag = 'div',
	fade = false,
	className,
	children,
}: {
	id: string
	as?: 'div' | 'tbody' | 'ul'
	/** Table rows only fade: a moving row would drag its borders with it. */
	fade?: boolean
	className?: string
	children: ReactNode
}) {
	const stagger = useStaggerOnce(id, fade)
	const merged = [className, stagger].filter(Boolean).join(' ')
	return <Tag className={merged || undefined}>{children}</Tag>
}
