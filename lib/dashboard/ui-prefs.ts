/*
 * Panel preferences the server must know before the first paint, so the page
 * never flashes the wrong state: the theme, the collapsed sidebar and the
 * conversation details column. Stored as plain cookies (one year), written by
 * the client when the user changes them.
 */
export type PanelTheme = 'light' | 'dark'

export const THEME_COOKIE = 'vg-theme'
export const RAIL_COOKIE = 'vg-rail'
/** The owner console keeps its own rail state (/admin). */
export const ADMIN_RAIL_COOKIE = 'vg-admin-rail'
export const CV_INFO_COOKIE = 'vg-cv-info'

const YEAR = 60 * 60 * 24 * 365

export function readTheme(value: string | undefined | null): PanelTheme {
	return value === 'dark' ? 'dark' : 'light'
}

export function readFlag(value: string | undefined | null): boolean {
	return value === '1'
}

/** Client only: remember a preference for the next server render. */
export function writePref(name: string, value: string) {
	if (typeof document === 'undefined') return
	document.cookie = `${name}=${encodeURIComponent(value)}; path=/; max-age=${YEAR}; samesite=lax`
}
