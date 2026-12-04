'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { Plus, type LucideIcon } from '@/components/ui/icons'

/**
 * SH-G2 — phones: a section's main «new …» action floats above the bottom
 * bar. It is one ink surface holding the + and the label: on the way down
 * the surface closes onto the + (html[data-shell-hidden]) and opens again on
 * the way up. From 768px the page's own button beside the title is used.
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
	const [mounted, setMounted] = useState(false)
	useEffect(() => setMounted(true), [])
	if (!mounted) return null

	const inner = (
		<>
			<span className="create-fab-btn">
				<Icon className="h-5 w-5" strokeWidth={2.4} aria-hidden="true" />
			</span>
			<span className="create-fab-label">{label}</span>
		</>
	)
	// The surface is clipped, so its focus ring is drawn inside it.
	const className = 'create-fab-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--focus-ring)]'

	return createPortal(
		<div className="create-fab md:hidden">
			{href ? (
				<Link href={href} className={className}>{inner}</Link>
			) : (
				<button type="button" onClick={onClick} className={className}>{inner}</button>
			)}
		</div>,
		document.body,
	)
}
