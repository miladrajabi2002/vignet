import type { Metadata } from 'next'
import { getLocale } from 'next-intl/server'
import { LegalPage, type LegalSection } from '@/components/marketing/legal-page'
import { siteAlternates } from '@/lib/marketing/site-urls'
import { enterSite, type SiteParams } from '@/lib/marketing/enter-site'
import {
	COMPANY_ADDRESS,
	COMPANY_NAME,
	CONTACT_EMAIL,
	COMPANY_NUMBER,
	COMPANY_URL,
	SUPPORT_PHONE_DISPLAY,
	UK_PHONE_DISPLAY,
} from '@/lib/marketing/contact'


// Solar is CC BY 4.0: the panel's icons (components/ui/icons.tsx) credit it here.
const SOLAR_LINKS = [
	{ href: 'https://www.figma.com/community/file/1166831539721848736', label: 'Solar Icon Set — 480 Design' },
	{ href: 'https://creativecommons.org/licenses/by/4.0/', label: 'CC BY 4.0' },
]
type AboutCopy = {
	title: string
	description: string
	eyebrow: string
	h1: string
	heroDescription: string
	updatedAt: string
	sections: LegalSection[]
}

const COPY: Record<'fa' | 'en', AboutCopy> = {
	fa: {
		title: 'درباره ما',
		description: 'ویجنت، ایجنت هوش مصنوعی برای فروش، پشتیبانی و CRM، و مشخصات شرکت ثبت‌شدهٔ آن.',
		eyebrow: 'About Vigent',
		h1: 'درباره ویجنت',
		heroDescription: 'ویجنت ایجنت هوش مصنوعی برای فروش، پشتیبانی و CRM کسب‌وکارهاست؛ مکالمهٔ مشتریان را در یک صندوق گرد می‌آورد و کارهای تکراری را خودکار می‌کند.',
		updatedAt: 'آخرین به‌روزرسانی: ۱۸ آبان ۱۴۰۵',
		sections: [
			{
				title: 'ما کیستیم',
				paragraphs: [
					`ویجنت محصول شرکت ${COMPANY_NAME} است؛ یک شرکت خصوصی با مسئولیت محدود که در انگلیس ثبت شده است. مشخصات ثبتی ما در سامانهٔ رسمی Companies House قابل استعلام است.`,
				],
			},
			{
				title: 'مشخصات شرکت',
				items: [
					`نام شرکت: ${COMPANY_NAME}`,
					`شماره ثبت: ${COMPANY_NUMBER}`,
					'نوع شرکت: شرکت خصوصی با مسئولیت محدود (Private limited company)',
					'محل ثبت: انگلیس',
					'تاریخ تأسیس: ۱۳ آبان ۱۴۰۵ (۴ نوامبر ۲۰۲۶)',
					`دفتر ثبتی: ${COMPANY_ADDRESS}`,
					`استعلام رسمی: ${COMPANY_URL}`,
				],
			},
			{
				title: 'تماس با ما',
				items: [
					`ایمیل: ${CONTACT_EMAIL.fa}`,
					`ایمیل (انگلیس): ${CONTACT_EMAIL.en}`,
					`تلفن پشتیبانی (ایران): ${SUPPORT_PHONE_DISPLAY}`,
					`تلفن (انگلیس): ${UK_PHONE_DISPLAY}`,
				],
			},
			{
				title: 'اعتبار طراحی',
				paragraphs: [
					'آیکون‌های پنل ویجنت از مجموعهٔ Solar Icon Set ساختهٔ ‎480 Design هستند و با مجوز Creative Commons Attribution 4.0 (CC BY 4.0) استفاده شده‌اند.',
				],
				links: SOLAR_LINKS,
			},
		],
	},
	en: {
		title: 'About us',
		description: 'Vigent, an AI agent for sales, support and CRM, and the details of the company behind it.',
		eyebrow: 'About Vigent',
		h1: 'About Vigent',
		heroDescription: 'Vigent is an AI agent for sales, support and CRM. It brings customer conversations into one inbox and automates the repetitive work.',
		updatedAt: 'Last updated: 9 November 2026',
		sections: [
			{
				title: 'Who we are',
				paragraphs: [
					`Vigent is a product of ${COMPANY_NAME}, a private limited company registered in England and Wales. Our registration details can be verified on the official Companies House register.`,
				],
			},
			{
				title: 'Company details',
				items: [
					`Company name: ${COMPANY_NAME}`,
					`Company number: ${COMPANY_NUMBER}`,
					'Company type: Private company limited by shares',
					'Place of registration: England and Wales',
					'Incorporated: 4 November 2026',
					`Registered office: ${COMPANY_ADDRESS}`,
					`Official record: ${COMPANY_URL}`,
				],
			},
			{
				title: 'Contact',
				items: [
					`Email: ${CONTACT_EMAIL.en}`,
					`Phone: ${UK_PHONE_DISPLAY}`,
					`Post: ${COMPANY_NAME}, ${COMPANY_ADDRESS}`,
				],
			},
			{
				title: 'Credits',
				paragraphs: [
					'The icons in the Vigent panel are from the Solar Icon Set by 480 Design, used under the Creative Commons Attribution 4.0 licence (CC BY 4.0).',
				],
				links: SOLAR_LINKS,
			},
		],
	},
}

export async function generateMetadata({ params }: { params: SiteParams }): Promise<Metadata> {
	await enterSite(params)
	const locale = (await getLocale()) === 'en' ? 'en' : 'fa'
	const copy = COPY[locale]
	const alternates = siteAlternates(locale, '/about')
	const url = alternates.canonical
	return {
		title: copy.title,
		description: copy.description,
		alternates,
		openGraph: { type: 'website', url, title: copy.title, description: copy.description },
	}
}

export default async function AboutPage({ params }: { params: SiteParams }) {
	await enterSite(params)
	const locale = (await getLocale()) === 'en' ? 'en' : 'fa'
	const copy = COPY[locale]
	return (
		<LegalPage
			eyebrow={copy.eyebrow}
			title={copy.h1}
			description={copy.heroDescription}
			updatedAt={copy.updatedAt}
			sections={copy.sections}
		/>
	)
}
