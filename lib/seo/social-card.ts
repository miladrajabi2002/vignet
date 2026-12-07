import type { Locale } from '@/lib/locale'

const SOCIAL_CARD_ALT = {
	fa: 'ویجنت، هوش مصنوعی برای فروش و پشتیبانی',
	en: 'Vigent — AI for sales and support',
} as const

export function socialCard(locale: Locale) {
	return {
		url: '/og-image.png?v=2',
		alt: SOCIAL_CARD_ALT[locale],
		width: 1200,
		height: 630,
		type: 'image/png',
	}
}
