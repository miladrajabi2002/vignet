import type { Locale } from '@/lib/locale'

function origin(value: string | undefined, fallback: string): string {
	return (value?.trim() || fallback).replace(/\/+$/, '')
}

export const SITE_ORIGIN = origin(process.env.NEXT_PUBLIC_EN_SITE_URL, 'https://vigent.me')
export const FA_SITE_URL = SITE_ORIGIN
export const EN_SITE_URL = `${SITE_ORIGIN}/en`

export const FA_SITE_HOST = new URL(FA_SITE_URL).host
export const EN_SITE_HOST = new URL(EN_SITE_URL).host

/** The parent domain of an origin (panel.vigent.me → vigent.me). */
function registrableDomain(host: string): string {
	return host.toLowerCase().split(':')[0].split('.').slice(-2).join('.')
}

const EN_DOMAIN = registrableDomain(EN_SITE_HOST)

/** The current site's domain, used to keep its session separate from legacy .ir cookies. */
export function isEnglishHost(host: string | null | undefined): boolean {
	if (!host) return false
	const bare = host.toLowerCase().split(':')[0]
	return bare === EN_DOMAIN || bare.endsWith(`.${EN_DOMAIN}`)
}

export function siteUrl(locale: Locale): string {
	return locale === 'en' ? EN_SITE_URL : FA_SITE_URL
}

/** Absolute URL of an unprefixed path in the requested language. */
export function siteHref(locale: Locale, path: string): string {
	return `${siteUrl(locale)}${path === '/' ? '' : path}`
}

export interface AlternatePaths {
	/** Unprefixed path of the Persian page; null when there is none. */
	fa: string | null
	/** Path of the English page on vigent.me; null when there is none. */
	en: string | null
}

/**
 * Metadata `alternates` for a page: a self-referencing canonical and the translated URL.
 * A page with no translation only lists itself. x-default points at the
 * Persian page (F-2): the main market is Persian-speaking, so a visitor whose
 * language matches neither lands on the site most of the audience uses.
 */
export function siteAlternates(locale: Locale, paths: AlternatePaths | string) {
	const resolved: AlternatePaths = typeof paths === 'string' ? { fa: paths, en: paths } : paths
	const own = resolved[locale] ?? resolved.fa ?? resolved.en ?? '/'
	const languages: Record<string, string> = {}
	if (resolved.fa) languages.fa = siteHref('fa', resolved.fa)
	if (resolved.en) languages.en = siteHref('en', resolved.en)
	const hasPair = Boolean(resolved.fa && resolved.en)
	if (hasPair) languages['x-default'] = siteHref('fa', resolved.fa!)
	return {
		canonical: siteHref(locale, own),
		...(hasPair ? { languages } : {}),
	}
}

/**
 * Both languages describe the same Organization node.
 */
export const ORGANIZATION_ID = `${SITE_ORIGIN}/#organization`
