'use client'

import { useEffect, useState, type ReactNode } from 'react'

/**
 * A link to the same page on the other domain (vigent.me → vigent.ir). The
 * footer is prerendered once per locale, so it cannot know the current path
 * on the server: it renders the other site's homepage and points at the
 * current path once mounted. Same-path pages exist on both sites (blog posts
 * share their slug), and a page without a counterpart 404s into that site's
 * own navigation.
 */
export function SisterSiteLink({ origin, className, children, lang }: { origin: string; className?: string; children: ReactNode; lang: string }) {
	const [href, setHref] = useState(origin)
	useEffect(() => {
		const { pathname, search, hash } = window.location
		setHref(`${origin}${pathname === '/' ? '' : pathname}${search}${hash}`)
	}, [origin])
	return (
		<a href={href} hrefLang={lang} lang={lang} className={className}>
			{children}
		</a>
	)
}
