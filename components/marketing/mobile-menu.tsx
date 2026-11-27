'use client'

import Link from 'next/link'
import { useEffect, useRef, type CSSProperties, type RefObject } from 'react'
import { Globe } from 'lucide-react'
import { SisterSiteLink } from '@/components/marketing/sister-site-link'
import { FA_SITE_URL } from '@/lib/marketing/site-urls'
import { cn } from '@/lib/utils'

export type MobileMenuLink = { id: string; href: string; label: string; active: boolean }

/**
 * Phones: the header's menu. A white card drops from under the bar (scale +
 * fade from the top edge) with its rows following a few ms apart; a light
 * scrim behind it closes it. Stays mounted so it can animate out, and is
 * inert while closed.
 */
export function MarketingMobileMenu({
	open,
	onClose,
	triggerRef,
	links,
	authenticated,
	locale,
	copy,
}: {
	open: boolean
	onClose: () => void
	triggerRef: RefObject<HTMLButtonElement | null>
	links: MobileMenuLink[]
	authenticated: boolean
	locale: 'fa' | 'en'
	copy: { menu: string; login: string; lang: string }
}) {
	const panelRef = useRef<HTMLDivElement>(null)

	useEffect(() => {
		if (!open) return
		const frame = window.requestAnimationFrame(() => panelRef.current?.querySelector<HTMLElement>('a')?.focus({ preventScroll: true }))
		const onKey = (event: KeyboardEvent) => {
			if (event.key !== 'Escape') return
			onClose()
			triggerRef.current?.focus({ preventScroll: true })
		}
		document.addEventListener('keydown', onKey)
		return () => {
			window.cancelAnimationFrame(frame)
			document.removeEventListener('keydown', onKey)
		}
	}, [open, onClose, triggerRef])

	const state = open ? 'open' : 'closed'

	return (
		<div className="md:hidden">
			<div aria-hidden data-state={state} onClick={onClose} className="vg-menu-scrim fixed inset-0 -z-10 bg-black/25" />
			<div
				ref={panelRef}
				id="vg-mobile-menu"
				role="dialog"
				aria-label={copy.menu}
				data-state={state}
				inert={!open}
				className="vg-menu absolute inset-x-3 top-full mt-2 overflow-hidden rounded-card border border-black/[0.07] bg-white p-2 text-vg-ink shadow-[var(--elev-2)]"
			>
				<ul>
					{links.map((link, index) => (
						<li key={link.id} className="vg-menu-row" style={{ '--i': index } as CSSProperties}>
							<Link
								href={link.href}
								onClick={onClose}
								aria-current={link.active ? 'page' : undefined}
								className={cn(
									'flex min-h-[3.25rem] items-center justify-between rounded-xl px-3.5 text-[17px] transition-colors duration-200 active:bg-black/[0.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--focus-ring)]',
									link.active ? 'font-bold' : 'font-medium text-vg-ink/80',
								)}
							>
								{link.label}
								{link.active ? <span aria-hidden className="size-1.5 rounded-full bg-vg-signal" /> : null}
							</Link>
						</li>
					))}
				</ul>
				{!authenticated || locale === 'en' ? (
					<div className="vg-menu-row mt-1 flex gap-2 border-t border-black/[0.06] px-1 pt-2" style={{ '--i': links.length } as CSSProperties}>
						{!authenticated ? (
							<Link href="/login" prefetch={false} onClick={onClose} className="vg-press inline-flex h-11 flex-1 items-center justify-center rounded-xl border border-black/10 text-[15px] font-medium">
								{copy.login}
							</Link>
						) : null}
						{locale === 'en' ? (
							<SisterSiteLink origin={FA_SITE_URL} lang="fa" className="vg-press inline-flex h-11 flex-1 items-center justify-center gap-1.5 rounded-xl border border-black/10 text-[15px] font-medium">
								<Globe aria-hidden className="size-4" strokeWidth={1.8} />
								<span lang="fa">{copy.lang}</span>
							</SisterSiteLink>
						) : null}
					</div>
				) : null}
			</div>
		</div>
	)
}
