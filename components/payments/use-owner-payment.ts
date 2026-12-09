'use client'

import { useCallback, useEffect, useSyncExternalStore } from 'react'
import type { OwnerPayment } from '@/lib/payments/card/owner-payment'

/**
 * One payment, followed live for the owner. The receipt in the thread and the
 * bar over the reply box often show the same payment: they share one entry
 * per authority, so the server is asked once, every 5 s while the payment is
 * open (15 s with the tab hidden, 30 s while an expired one still waits for a
 * late SMS), and never again once it is final.
 */
type Entry = {
	data: OwnerPayment | null
	missing: boolean
	listeners: Set<() => void>
	timer: number | null
	loading: boolean
}

const entries = new Map<string, Entry>()

function entryOf(key: string): Entry {
	let entry = entries.get(key)
	if (!entry) {
		entry = { data: null, missing: false, listeners: new Set(), timer: null, loading: false }
		entries.set(key, entry)
	}
	return entry
}

function nextDelay(data: OwnerPayment | null): number | null {
	if (!data) return 15_000
	if (data.status === 'PENDING' || data.status === 'CLAIMED') return document.hidden ? 15_000 : 5_000
	if (data.status === 'EXPIRED' && Date.parse(data.holdUntil) > Date.now()) return 30_000
	return null
}

function emit(entry: Entry) {
	entry.listeners.forEach((listener) => listener())
}

async function load(key: string) {
	const entry = entryOf(key)
	if (entry.loading) return
	entry.loading = true
	if (entry.timer) window.clearTimeout(entry.timer)
	entry.timer = null
	try {
		const response = await fetch(`/api/payments/${encodeURIComponent(key)}`, { cache: 'no-store' })
		if (response.status === 404) {
			entry.missing = true
			emit(entry)
			return
		}
		if (response.ok) {
			entry.data = (await response.json()) as OwnerPayment
			emit(entry)
		}
	} catch { /* offline: the next round asks again */ } finally {
		entry.loading = false
	}
	if (entry.listeners.size && !entry.missing) {
		const delay = nextDelay(entry.data)
		if (delay != null) entry.timer = window.setTimeout(() => void load(key), delay)
	}
}

/** Ask now (after a decision), and wake the polling of a payment that had gone quiet. */
export function reloadOwnerPayment(key: string) {
	if (entries.has(key)) void load(key)
}

export function useOwnerPayment(key: string, initial: OwnerPayment | null = null) {
	const entry = entryOf(key)
	if (initial && !entry.data) entry.data = initial

	const subscribe = useCallback((listener: () => void) => {
		const current = entryOf(key)
		current.listeners.add(listener)
		if (current.listeners.size === 1 && !current.missing) void load(key)
		return () => {
			current.listeners.delete(listener)
			if (!current.listeners.size && current.timer) {
				window.clearTimeout(current.timer)
				current.timer = null
			}
		}
	}, [key])
	const data = useSyncExternalStore(subscribe, () => entryOf(key).data, () => initial)
	const missing = useSyncExternalStore(subscribe, () => entryOf(key).missing, () => false)

	// A hidden tab polls slowly; coming back asks at once.
	useEffect(() => {
		const wake = () => { if (!document.hidden) reloadOwnerPayment(key) }
		document.addEventListener('visibilitychange', wake)
		return () => document.removeEventListener('visibilitychange', wake)
	}, [key])

	return { payment: data, missing, reload: () => reloadOwnerPayment(key) }
}
