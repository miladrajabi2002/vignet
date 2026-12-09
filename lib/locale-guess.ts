import type { Locale } from '@/lib/locale'

/**
 * Persian-speaking time zones. The device clock is the signal, not the IP:
 * most visitors from Iran browse through a VPN, which moves the IP abroad but
 * leaves the phone's time zone on Asia/Tehran.
 */
export const PERSIAN_TIME_ZONES = ['Asia/Tehran', 'Asia/Kabul'] as const

/**
 * The language a new account starts in when nothing else decides it:
 * Persian for a Persian browser or a Persian-speaking time zone, English
 * otherwise. A phone (SMS) sign-up is always Persian and never asks this.
 */
export function guessLocale({ timeZone, languages }: { timeZone?: string | null; languages?: readonly (string | null | undefined)[] | null }): Locale {
  if (timeZone && (PERSIAN_TIME_ZONES as readonly string[]).includes(timeZone)) return 'fa'
  if (languages?.some((lang) => /^fa\b/i.test(lang ?? ''))) return 'fa'
  return 'en'
}
