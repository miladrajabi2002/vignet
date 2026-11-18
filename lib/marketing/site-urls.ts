import type { Locale } from '@/lib/locale'

/*
 * Two domains, one product:
 *   vigent.ir — the Persian site (RTL, Iranian contact details, toman prices);
 *   vigent.me — the English site (UK company details, USD prices).
 *
 * Every public page has exactly one home per language: the Persian page lives
 * on vigent.ir, its English counterpart on vigent.me, and each declares the
 * other through hreflang so search engines treat them as one site in two
 * languages instead of two competing sites. vigent.ir/en/* (the old English
 * URLs) redirects to vigent.me in middleware.
 *
 * Edge-safe: no Node APIs, imported by middleware and next.config.mjs's
 * runtime counterparts.
 */

function origin(value: string | undefined, fallback: string): string {
	return (value?.trim() || fallback).replace(/\/+$/, '')
}

/** https://vigent.ir */
export const FA_SITE_URL = origin(process.env.NEXT_PUBLIC_SITE_URL, 'https://vigent.ir')
/** https://vigent.me */
export const EN_SITE_URL = origin(process.env.NEXT_PUBLIC_EN_SITE_URL, 'https://vigent.me')

export const FA_SITE_HOST = new URL(FA_SITE_URL).host
export const EN_SITE_HOST = new URL(EN_SITE_URL).host

/** The parent domain of an origin (panel.vigent.me → vigent.me). */
function registrableDomain(host: string): string {
	return host.toLowerCase().split(':')[0].split('.').slice(-2).join('.')
}

const EN_DOMAIN = registrableDomain(EN_SITE_HOST)

/** True for vigent.me and any of its subdomains (www, panel). */
export function isEnglishHost(host: string | null | undefined): boolean {
	if (!host) return false
	const bare = host.toLowerCase().split(':')[0]
	return bare === EN_DOMAIN || bare.endsWith(`.${EN_DOMAIN}`)
}

export function siteUrl(locale: Locale): string {
	return locale === 'en' ? EN_SITE_URL : FA_SITE_URL
}

/** Absolute URL of a path on the site of `locale` ('/' → the bare origin). */
export function siteHref(locale: Locale, path: string): string {
	return `${siteUrl(locale)}${path === '/' ? '' : path}`
}

export interface AlternatePaths {
	/** Path of the Persian page on vigent.ir; null when there is none. */
	fa: string | null
	/** Path of the English page on vigent.me; null when there is none. */
	en: string | null
}

/**
 * Metadata `alternates` for a page: a self-referencing absolute canonical on
 * its own domain plus hreflang links to its counterpart on the other domain.
 * A page with no translation only lists itself. x-default points at the
 * English page (the one for visitors whose language matches neither).
 */
export function siteAlternates(locale: Locale, paths: AlternatePaths | string) {
	const resolved: AlternatePaths = typeof paths === 'string' ? { fa: paths, en: paths } : paths
	const own = resolved[locale] ?? resolved.fa ?? resolved.en ?? '/'
	const languages: Record<string, string> = {}
	if (resolved.fa) languages.fa = siteHref('fa', resolved.fa)
	if (resolved.en) languages.en = siteHref('en', resolved.en)
	const hasPair = Boolean(resolved.fa && resolved.en)
	if (hasPair) languages['x-default'] = siteHref('en', resolved.en!)
	return {
		canonical: siteHref(locale, own),
		...(hasPair ? { languages } : {}),
	}
}

/**
 * The one Organization node both sites describe. Its @id is the same string on
 * vigent.ir and vigent.me, so Google merges the two into a single entity.
 */
export const ORGANIZATION_ID = `${FA_SITE_URL}/#organization`
