/*
 * The public site's theme: light unless the visitor picked dark with the
 * navbar toggle (components/marketing/theme-toggle.tsx). The pages are static,
 * so the choice lives in localStorage and an inline script applies it before
 * the first paint; it never follows the OS setting on its own.
 */

export type SiteTheme = 'light' | 'dark'

export const SITE_THEME_KEY = 'vg-site-theme'
export const SITE_THEME_EVENT = 'vigent:site-theme'
export const SITE_THEME_COLOR: Record<SiteTheme, string> = { light: '#ffffff', dark: '#171614' }

/** Runs in <head> before the page paints. */
export const siteThemeScript = `try{if(localStorage.getItem(${JSON.stringify(SITE_THEME_KEY)})==='dark')document.documentElement.dataset.theme='dark'}catch(e){}`
