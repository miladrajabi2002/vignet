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
// K-1: the browser bar takes the dark colour too, before and after the
// viewport <meta> is parsed (Next may place it after this script).
export const siteThemeScript = `try{if(localStorage.getItem(${JSON.stringify(SITE_THEME_KEY)})==='dark'){document.documentElement.dataset.theme='dark';var f=function(){var m=document.querySelector('meta[name="theme-color"]');if(m)m.setAttribute('content',${JSON.stringify(SITE_THEME_COLOR.dark)})};f();document.addEventListener('DOMContentLoaded',f)}}catch(e){}`
