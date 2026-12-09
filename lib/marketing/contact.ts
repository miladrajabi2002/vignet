/**
 * Single source of truth for the public support phone number.
 *
 * Previously this number was hardcoded in five places (homepage JSON-LD,
 * footer aria-labels, footer tel: link and footer display text), which let
 * copies drift apart when the number changed. Import from here everywhere.
 *
 * `e164` is for tel: links and structured data (schema.org telephone).
 * `display` is the human-readable national format shown in the UI.
 *
 * Telegram is reached by username, not by a t.me/+98… phone link: a phone
 * link only resolves when the account lets everyone find it by number.
 */
export const SUPPORT_PHONE_E164 = '+989128352271'
export const SUPPORT_PHONE_DISPLAY = '09128352271'
export const SUPPORT_TELEGRAM_USERNAME = 'vigent_me'
export const SUPPORT_TELEGRAM_URL = `https://t.me/${SUPPORT_TELEGRAM_USERNAME}`

/**
 * Iranian support answers every day from noon to midnight, Tehran time. The
 * sign-in support menu and the panel's support sheet both show these.
 */
export const SUPPORT_OPENS_HOUR = 12
export const SUPPORT_HOURS_FA = 'هر روز، ۱۲ ظهر تا ۱۲ شب'
export function isSupportOnline(now = new Date()): boolean {
	const hour = Number(new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Tehran', hour: 'numeric', hourCycle: 'h23' }).format(now))
	return hour >= SUPPORT_OPENS_HOUR
}

/** The company's UK number: the contact number of vigent.me. */
export const UK_PHONE_E164 = '+447747336160'
export const UK_PHONE_DISPLAY = '+44 7747 336160'

/**
 * Company registration, written exactly as the public Companies House record
 * has it. Business-verification forms compare these character by character,
 * so every page prints them from here.
 */
export const COMPANY_NAME = 'VIGENT LTD'
export const COMPANY_NUMBER = '17562902'
export const COMPANY_ADDRESS_LINES = ['915 High Road', 'London', 'England', 'N12 8QJ'] as const
export const COMPANY_ADDRESS = COMPANY_ADDRESS_LINES.join(', ')
export const COMPANY_POSTAL_ADDRESS = {
	streetAddress: '915 High Road',
	addressLocality: 'London',
	addressRegion: 'England',
	postalCode: 'N12 8QJ',
	addressCountry: 'GB',
} as const
export const COMPANY_URL = `https://find-and-update.company-information.service.gov.uk/company/${COMPANY_NUMBER}`

/** Public contact mailbox of each site (both land in the admin Mail page). */
export const CONTACT_EMAIL = { fa: 'info@vigent.me', en: 'info@vigent.me' } as const
/** @deprecated use CONTACT_EMAIL[locale] */
export const COMPANY_EMAIL = CONTACT_EMAIL.fa
