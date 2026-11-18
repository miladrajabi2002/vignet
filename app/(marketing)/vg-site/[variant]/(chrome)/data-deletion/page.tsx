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
		description: 'How to delete your data from Vigent: automatically from your Instagram settings, by disconnecting in the dashboard, or by email.',
		eyebrow: 'Data deletion',
		h1: 'Data Deletion Instructions',
		hero: 'You can delete your connections and data from Vigent at any time. There are three ways to do it.',
		updatedAt: 'Last updated: 9 November 2026',
		sections: [
			{
				title: 'From your Instagram or Facebook settings',
				items: [
					'In Instagram, open Settings → Website permissions → Apps and websites (on Facebook: Settings & privacy → Settings → Apps and websites).',
					'Select Vigent, choose Remove, and request that your data be deleted.',
					'Meta sends us the request. The connection, its access tokens and the Instagram conversations from that account are deleted straight away, and you receive a confirmation code that this page confirms.',
				],
			},
			{
				title: 'From the Vigent dashboard',
				items: [
					'Go to Agents → Channels and disconnect the channel; its access tokens are deleted immediately.',
					'Delete conversations from the inbox.',
					'To close your account and delete all workspace data, send a request through support in the dashboard.',
				],
			},
			{
				title: 'By email',
				paragraphs: [
					`Email ${CONTACT_EMAIL.en} with your Instagram username or the email address of your account. We delete the data and confirm within 30 days.`,
					`Postal requests: ${COMPANY_NAME}, ${COMPANY_ADDRESS}. Billing records that UK law requires us to keep are retained until that period ends.`,
				],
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
