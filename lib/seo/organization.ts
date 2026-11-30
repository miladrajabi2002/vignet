import type { Locale } from '@/lib/locale'
import { SOCIAL_URLS } from '@/components/marketing/social-links'
import {
	COMPANY_NAME,
	COMPANY_NUMBER,
	COMPANY_POSTAL_ADDRESS,
	COMPANY_URL,
	CONTACT_EMAIL,
	SUPPORT_PHONE_E164,
	UK_PHONE_E164,
} from '@/lib/marketing/contact'
import { EN_SITE_URL, FA_SITE_URL, ORGANIZATION_ID, SITE_ORIGIN, siteUrl } from '@/lib/marketing/site-urls'

/*
 * One brand, two sites. Both vigent.ir and vigent.me print an Organization
 * node with the SAME @id, legal name, company number and sameAs list, so
 * search engines merge them into one entity (one knowledge panel) instead of
 * two unrelated companies competing for "vigent". Only the contact points
 * differ: each site lists the channels it serves.
 */

const LOGO_URL = `${SITE_ORIGIN}/android-chrome-512x512.png`

export function organizationJsonLd(locale: Locale) {
	const contactPoint = [
		...(locale === 'fa'
			? [{
				'@type': 'ContactPoint',
				telephone: SUPPORT_PHONE_E164,
				email: CONTACT_EMAIL.fa,
				contactType: 'customer support',
				areaServed: 'IR',
				availableLanguage: ['fa'],
			}]
			: []),
		{
			'@type': 'ContactPoint',
			telephone: UK_PHONE_E164,
			email: CONTACT_EMAIL.en,
			contactType: 'customer support',
			availableLanguage: ['en'],
		},
	]

	return {
		'@context': 'https://schema.org',
		'@type': 'Organization',
		'@id': ORGANIZATION_ID,
		name: 'Vigent',
		alternateName: locale === 'fa' ? ['ویجنت', 'Vigent AI'] : ['Vigent AI'],
		legalName: COMPANY_NAME,
		url: siteUrl(locale),
		logo: { '@type': 'ImageObject', url: LOGO_URL, width: 512, height: 512 },
		image: LOGO_URL,
		email: CONTACT_EMAIL[locale],
		identifier: {
			'@type': 'PropertyValue',
			propertyID: 'Companies House company number',
			value: COMPANY_NUMBER,
		},
		address: { '@type': 'PostalAddress', ...COMPANY_POSTAL_ADDRESS },
		contactPoint,
		// Identical on both sites: the sister domain, the social profiles and the
		// public company record all describe this same organization.
		sameAs: [FA_SITE_URL, EN_SITE_URL, SOCIAL_URLS.instagram, SOCIAL_URLS.telegram, COMPANY_URL].filter(
			(url) => url !== siteUrl(locale),
		),
	}
}

/** The WebSite node of one domain; its publisher is the shared organization. */
export function websiteJsonLd(locale: Locale, alternateName: string) {
	const url = siteUrl(locale)
	return {
		'@context': 'https://schema.org',
		'@type': 'WebSite',
		'@id': `${url}/#website`,
		name: 'Vigent',
		alternateName,
		url,
		inLanguage: locale === 'fa' ? 'fa-IR' : 'en',
		publisher: { '@id': ORGANIZATION_ID },
	}
}
