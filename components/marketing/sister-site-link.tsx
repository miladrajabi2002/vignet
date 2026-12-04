'use client'

import { useEffect, useState, type ReactNode } from 'react'
import type { Locale } from '@/lib/locale'
import { rememberSiteLocale } from '@/lib/marketing/language-preference'
import { siteHref } from '@/lib/marketing/site-urls'
import { useSitePathname } from '@/components/marketing/site/use-site-pathname'

/**
 * A link to the same page on the other domain (vigent.me → vigent.ir). The
 * footer is prerendered once per locale, so it cannot know the current path
 * on the server: it renders the other site's homepage and points at the
 * current path once mounted. Same-path pages exist on both sites (blog posts
 * share their slug), and a page without a counterpart 404s into that site's
 * own navigation.
 */
export function SisterSiteLink({ className, children, lang, 'aria-label': ariaLabel }: { className?: string; children: ReactNode; lang: Locale; 'aria-label'?: string }) {
	const pathname = useSitePathname()
	const target = siteHref(lang, pathname)
	const [suffix, setSuffix] = useState('')
	useEffect(() => {
		setSuffix(window.location.search + window.location.hash)
	}, [target])
	return (
		<a href={target + suffix} onClick={() => rememberSiteLocale(lang)} hrefLang={lang} lang={lang} aria-label={ariaLabel} className={className}>
			{children}
		</a>
	)
}
