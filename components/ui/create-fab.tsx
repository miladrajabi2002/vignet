'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useState, type MouseEvent } from 'react'
import { createPortal } from 'react-dom'
import { Plus, UserPlus, type LucideIcon } from '@/components/ui/icons'
import { openPageFromFab } from '@/components/ui/fab-page'

/**
 * SH-G2 — phones: a section's main «new …» action floats above the bottom
 * bar. It is one ink surface holding the + and the label: on the way down
 * the surface closes onto the + (html[data-shell-hidden]) and opens again on
 * the way up. From 768px the page's own button beside the title is used.
 * Two kinds: `onClick` opens a sheet, which rises from the bottom edge;
 * `href` opens a page, and the button grows into it (fab-page.ts).
 * Styles: app/globals.css, "Panel shell".
 */
export function CreateFab({
	label,
	href,
	onClick,
	icon: Icon = Plus,
}: {
	label: string
	href?: string
	onClick?: () => void
	icon?: LucideIcon
}) {
	const router = useRouter()
	const [mounted, setMounted] = useState(false)
	useEffect(() => setMounted(true), [])
	if (!mounted) return null

	const inner = (
		<>
			{/* Only a + turns when the button folds: the whole mark when it is the +,
			    or just the + badge of «add person», so the person stays upright.
			    Any other mark stays still rather than end up on its side. */}
			<span className="create-fab-btn" data-spin={Icon === Plus ? 'mark' : Icon === UserPlus ? 'badge' : undefined}>
				<Icon className="h-5 w-5" strokeWidth={2.4} aria-hidden="true" />
			</span>
			<span className="create-fab-label">{label}</span>
		</>
	)
	function openPage(event: MouseEvent<HTMLAnchorElement>) {
		// New tab, new window, download: the browser's own.
		if (!href || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
		const target = href
		if (openPageFromFab(event.currentTarget, () => router.push(target))) event.preventDefault()
	}
	// The surface is clipped, so its focus ring is drawn inside it.
	const className = 'create-fab-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--focus-ring)]'

	return createPortal(
		<div className="create-fab md:hidden">
			{href ? (
				<Link href={href} onClick={openPage} className={className}>{inner}</Link>
			) : (
				<button type="button" onClick={onClick} className={className}>{inner}</button>
			)}
		</div>,
		document.body,
	)
}
