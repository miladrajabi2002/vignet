'use client'

import { useEffect, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { RefreshCw } from 'lucide-react'
import { cn } from '@/lib/utils'

const REFRESH_MS = 60_000

function since(checkedAt: string, now: number, fa: boolean): string {
	const seconds = Math.max(0, Math.round((now - new Date(checkedAt).getTime()) / 1000))
	const n = (value: number) => value.toLocaleString(fa ? 'fa-IR' : 'en-US')
	if (seconds < 10) return fa ? 'همین الان' : 'just now'
	if (seconds < 60) return fa ? `${n(seconds)} ثانیه پیش` : `${seconds}s ago`
	const minutes = Math.round(seconds / 60)
	return fa ? `${n(minutes)} دقیقه پیش` : `${minutes} min ago`
}

/**
 * «Checked just now · refresh»: the page re-runs its checks every minute while
 * it is in view, and on demand. The age line ticks on the client, so a page
 * left open never claims a stale check is fresh.
 */
export function StatusLive({ checkedAt, locale }: { checkedAt: string; locale: 'fa' | 'en' }) {
	const fa = locale === 'fa'
	const router = useRouter()
	const [pending, startTransition] = useTransition()
	const [now, setNow] = useState(() => new Date(checkedAt).getTime())

	useEffect(() => {
		const first = window.setTimeout(() => setNow(Date.now()), 0)
		const tick = window.setInterval(() => setNow(Date.now()), 5_000)
		const refresh = window.setInterval(() => {
			if (document.visibilityState === 'visible') startTransition(() => router.refresh())
		}, REFRESH_MS)
		return () => {
			window.clearTimeout(first)
			window.clearInterval(tick)
			window.clearInterval(refresh)
		}
	}, [checkedAt, router])

	return (
		<div className="flex items-center gap-1 text-[13px] text-vg-cap">
			<span aria-live="polite">
				{fa ? 'آخرین بررسی' : 'Checked'} {since(checkedAt, now, fa)}
			</span>
			<button
				type="button"
				onClick={() => startTransition(() => router.refresh())}
				disabled={pending}
				aria-label={fa ? 'بررسی دوباره' : 'Check again'}
				title={fa ? 'بررسی دوباره' : 'Check again'}
				className="vg-navlink vg-press inline-grid size-9 place-items-center rounded-full text-vg-sub focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] disabled:opacity-60"
			>
				<RefreshCw aria-hidden className={cn('size-4', pending && 'animate-spin motion-reduce:animate-none')} strokeWidth={1.8} />
			</button>
		</div>
	)
}
