import type { Locale } from '@/lib/locale'

const SOCIAL_CARDS = {
	fa: {
		url: '/og-image.png',
		alt: 'ویجنت — فروش و پشتیبانی با هوش مصنوعی در اینستاگرام، تلگرام، بله، روبیکا و سایت',
	},
	en: {
		url: '/og-image-en.png',
		alt: 'Vigent — AI sales and customer support',
	},
} as const

export function socialCard(locale: Locale) {
	return { ...SOCIAL_CARDS[locale], width: 1200, height: 630, type: 'image/png' }
}
