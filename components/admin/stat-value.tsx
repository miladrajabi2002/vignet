'use client'

import { useEffect, useState } from 'react'
import { usePathname } from 'next/navigation'
import { RollingNumber } from '@/components/ui/rolling-number'

/**
 * W1 (owner's pick): a console figure rolls from the value it showed last
 * time to the new one: after switching the range (a fresh page under the
 * console's loading screen) or coming back to the page later. The last value
 * is kept per page and card for this tab's session; the first visit shows the
 * figure as is.
 */
const lastShown = new Map<string, number>()

export function StatValue({ value, id }: { value: number; id: string }) {
	const key = `${usePathname()}|${id}`
	const [shown, setShown] = useState(() => {
		if (typeof window === 'undefined') return value
		return lastShown.get(key) ?? value
	})
	useEffect(() => {
		lastShown.set(key, value)
		if (shown === value) return
		// One frame on the old value, then roll to the new one.
		const frame = window.requestAnimationFrame(() => setShown(value))
		return () => window.cancelAnimationFrame(frame)
	}, [key, value, shown])
	return <RollingNumber value={shown} locale="fa-IR" />
}
