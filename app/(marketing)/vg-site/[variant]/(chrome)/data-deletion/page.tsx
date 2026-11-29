import type { Metadata } from 'next'
import { LegalPage, type LegalSection } from '@/components/marketing/legal-page'
import { DeletionCodeNotice } from '@/components/marketing/deletion-code-notice'
import { siteAlternates } from '@/lib/marketing/site-urls'
import { enterSite, type SiteParams } from '@/lib/marketing/enter-site'
import { COMPANY_ADDRESS, COMPANY_NAME, CONTACT_EMAIL } from '@/lib/marketing/contact'

/*
 * Data Deletion Instructions — the URL Meta's App Review asks for. It also
 * receives people back from Meta's automatic deletion callback
 * (/api/instagram/data-deletion) with their confirmation code.
 */

type Copy = { title: string; description: string; eyebrow: string; h1: string; hero: string; updatedAt: string; sections: LegalSection[] }

const COPY: Record<'fa' | 'en', Copy> = {
	fa: {
		title: 'حذف داده‌ها',
		description: 'راه‌های حذف داده‌های شما از ویجنت: حذف خودکار از تنظیمات اینستاگرام، قطع اتصال در داشبورد، یا درخواست با ایمیل.',
		eyebrow: 'Data deletion',
		h1: 'راهنمای حذف داده‌ها',
		hero: 'هر زمان بخواهید می‌توانید اتصال‌ها و داده‌هایتان را از ویجنت پاک کنید. سه راه دارد.',
		updatedAt: 'آخرین به‌روزرسانی: ۱۸ آبان ۱۴۰۵',
		sections: [
			{
				title: 'از تنظیمات اینستاگرام یا فیسبوک',
				items: [
					'در اینستاگرام به Settings ← Website permissions ← Apps and websites بروید (در فیسبوک: Settings & privacy ← Settings ← Apps and websites).',
					'ویجنت را انتخاب و Remove کنید، سپس گزینهٔ حذف داده‌ها را بزنید.',
					'متا درخواست را برای ما می‌فرستد؛ اتصال، توکن‌ها و گفتگوهای اینستاگرامِ آن حساب همان لحظه حذف می‌شوند و یک کد پیگیری می‌گیرید که در همین صفحه تأیید می‌شود.',
				],
			},
			{
				title: 'از داشبورد ویجنت',
				items: [
					'در داشبورد به ایجنت‌ها ← اتصال‌ها بروید و اتصال موردنظر را قطع کنید؛ توکن‌های آن فوراً حذف می‌شوند.',
					'گفتگوها را از صندوق گفتگو حذف کنید.',
					'برای بستن کامل حساب و حذف همهٔ داده‌های فضای کاری، از پشتیبانی داخل داشبورد درخواست بدهید.',
				],
			},
			{
				title: 'با ایمیل',
				paragraphs: [
					`به ${CONTACT_EMAIL.fa} ایمیل بزنید و نام کاربری اینستاگرام یا ایمیل/شمارهٔ حسابتان را بنویسید. حداکثر ظرف ۳۰ روز داده‌ها حذف و نتیجه به شما اعلام می‌شود.`,
					'سوابق مالی که قانون نگه‌داری‌شان را الزامی کرده، تا پایان مدت قانونی نگه داشته می‌شوند.',
				],
			},
		],
	},
	en: {
		title: 'Data Deletion Instructions',
		description: 'How to request deletion of data held by Vigent, including data received through the Instagram integration.',
		eyebrow: 'Data deletion',
		h1: 'Data Deletion Instructions',
		hero: 'Ask us to delete data held by Vigent, including data received through the Instagram integration.',
		updatedAt: 'Last updated 29 November 2026',
		sections: [
			{
				title: 'Request deletion',
				paragraphs: [
					`Email ${CONTACT_EMAIL.en} with the subject “Instagram Data Deletion Request”. You can request deletion of data Vigent received through Instagram, such as messages, comments and related profile information, even if you do not have a Vigent account or can no longer sign in.`,
					'Include your Instagram username, the business’s Instagram username if known, and what you want deleted. If you have a reference code from Meta, include it. If the request concerns your Vigent workspace, include the email address you use to sign in. Keep passwords and access tokens private.',
					'You can also contact support from the Vigent dashboard to request deletion of Instagram data or closure of your workspace.',
				],
				links: [{ href: `mailto:${CONTACT_EMAIL.en}?subject=Instagram%20Data%20Deletion%20Request`, label: 'Email a deletion request' }],
			},
			{
				title: 'What happens to your request',
				paragraphs: [
					'We may ask for information needed to verify the request. If a business controls the data you ask us to delete, we will direct the request to that business or help it respond.',
					'We handle verified requests promptly and tell you the outcome. If we must keep information for a legal obligation, we will explain what we keep and why.',
					`You can also write to ${COMPANY_NAME} at ${COMPANY_ADDRESS}.`,
				],
			},
			{
				title: 'Disconnect an Instagram account',
				paragraphs: [
					'If you manage a connected account, go to Agents → Channels in Vigent and disconnect Instagram to stop the connection. To request deletion of data already held by Vigent, use the instructions above.',
				],
				links: [{ href: '/privacy', label: 'Privacy Policy' }],
			},
		],
	},
}

export async function generateMetadata({ params }: { params: SiteParams }): Promise<Metadata> {
	const { locale } = await enterSite(params)
	const copy = COPY[locale]
	const alternates = siteAlternates(locale, '/data-deletion')
	return {
		title: copy.title,
		description: copy.description,
		alternates,
		openGraph: { type: 'website', url: alternates.canonical, title: copy.title, description: copy.description },
	}
}

export default async function DataDeletionPage({ params }: { params: SiteParams }) {
	const { locale } = await enterSite(params)
	const copy = COPY[locale]
	return (
		<LegalPage
			eyebrow={copy.eyebrow}
			title={copy.h1}
			description={copy.hero}
			updatedAt={copy.updatedAt}
			sections={copy.sections}
			notice={<DeletionCodeNotice locale={locale} />}
		/>
	)
}
