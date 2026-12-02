'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { Plus, type LucideIcon } from 'lucide-react'

/**
 * SH-G2 — phones: a section's main «new …» action floats above the bottom
 * bar. On the way down its label folds into the + (html[data-shell-hidden]);
 * from 768px the page's own button beside the title is used instead.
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
	const className = 'spatial-press flex items-center rounded-[1.125rem] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] focus-visible:ring-offset-2'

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
