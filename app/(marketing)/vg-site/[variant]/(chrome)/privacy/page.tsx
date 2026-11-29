import type { Metadata } from 'next'
import { getLocale } from 'next-intl/server'
import { LegalPage, type LegalSection } from '@/components/marketing/legal-page'
import { siteAlternates } from '@/lib/marketing/site-urls'
import { COMPANY_ADDRESS, COMPANY_NAME, COMPANY_NUMBER, CONTACT_EMAIL, UK_PHONE_DISPLAY } from '@/lib/marketing/contact'
import { enterSite, type SiteParams } from '@/lib/marketing/enter-site'


type LegalCopy = {
	title: string
	description: string
	ogTitle: string
	ogDescription: string
	eyebrow: string
	h1: string
	heroDescription: string
	updatedAt: string
	sections: LegalSection[]
}

const COPY: Record<'fa' | 'en', LegalCopy> = {
	fa: {
		title: 'حریم خصوصی',
		description: 'سیاست حریم خصوصی ویجنت و توضیح نحوه جمع‌آوری، استفاده، نگهداری و حفاظت از داده‌ها.',
		ogTitle: 'حریم خصوصی ویجنت',
		ogDescription: 'نحوه جمع‌آوری، استفاده، نگهداری و حفاظت از داده‌ها در ویجنت.',
		eyebrow: 'Vigent Privacy',
		h1: 'حریم خصوصی',
		heroDescription: 'شفاف می‌گوییم چه داده‌ای برای ارائه سرویس لازم است، چرا پردازش می‌شود و چه انتخاب‌هایی در اختیار شماست.',
		updatedAt: 'آخرین به‌روزرسانی: ۳۱ تیر ۱۴۰۵',
		sections: [
			{
				title: 'دامنه این سیاست',
				paragraphs: [
					'این سیاست توضیح می‌دهد ویجنت هنگام استفاده شما از وب‌سایت، داشبورد، ایجنت‌های هوشمند و اتصال‌های ارتباطی چه داده‌هایی را دریافت می‌کند و چگونه از آن‌ها استفاده می‌شود.',
				],
			},
			{
				title: 'داده‌هایی که دریافت می‌کنیم',
				items: [
					'اطلاعات حساب و فضای کاری، مانند نام، شماره تلفن و تنظیمات کسب‌وکار.',
					'محتوایی که خودتان وارد می‌کنید؛ از جمله اسناد دانش، محصولات، قوانین پاسخ‌گویی و تنظیمات ایجنت.',
					'پیام‌ها و اطلاعات مخاطبان که از کانال‌های متصل برای ارائه سرویس پردازش می‌شوند.',
					'اطلاعات فنی و کاربردی مانند رخدادهای امنیتی، گزارش خطا، نوع مرورگر، زمان استفاده و مصرف سرویس.',
					'اطلاعات پرداخت و اشتراک؛ اطلاعات حساس کارت بانکی مستقیماً توسط درگاه پرداخت پردازش می‌شود.',
				],
			},
			{
				title: 'هدف استفاده از داده‌ها',
				items: [
					'ارائه، نگهداری و بهبود قابلیت‌های ویجنت و پاسخ‌گویی به درخواست‌های شما.',
					'اجرای اتوماسیون‌ها، پردازش گفتگوها و نمایش گزارش‌های فضای کاری شما.',
					'حفاظت از حساب‌ها، جلوگیری از سوءاستفاده و بررسی رخدادهای امنیتی.',
					'مدیریت اشتراک، محاسبه مصرف و انجام الزامات مالی و قانونی.',
					'ارسال پیام‌های ضروری درباره سرویس، امنیت یا تغییرات مهم شرایط استفاده.',
				],
			},
			{
				title: 'سرویس‌دهندگان و انتقال داده',
				paragraphs: [
					'برای ارائه سرویس ممکن است از ارائه‌دهندگان زیرساخت، پایگاه داده، هوش مصنوعی، پیام‌رسان، ایمیل و پرداخت استفاده کنیم. فقط داده لازم برای انجام همان خدمت در اختیار آن‌ها قرار می‌گیرد و هر اتصال تابع سیاست‌های سرویس‌دهنده مربوط نیز هست.',
					'ویجنت اطلاعات شخصی شما را برای تبلیغات به اشخاص ثالث نمی‌فروشد. افشای اطلاعات فقط در چارچوب ارائه سرویس، درخواست معتبر قانونی یا حفاظت از حقوق و امنیت کاربران انجام می‌شود.',
				],
			},
			{
				title: 'نگهداری و امنیت',
				paragraphs: [
					'داده‌ها تا زمانی نگهداری می‌شوند که برای ارائه سرویس، انجام تعهدات قراردادی، حل اختلاف یا رعایت الزامات قانونی لازم باشند. مدت نگهداری می‌تواند بسته به نوع داده و وضعیت حساب متفاوت باشد.',
					'از کنترل دسترسی، ثبت رخداد، ارتباطات رمزگذاری‌شده و تدابیر فنی متناسب برای کاهش خطر دسترسی غیرمجاز استفاده می‌کنیم؛ با این حال هیچ سامانه اینترنتی امنیت مطلق را تضمین نمی‌کند.',
				],
			},
			{
				title: 'انتخاب‌ها و حقوق شما',
				items: [
					'می‌توانید اطلاعات حساب و تنظیمات فضای کاری را از داخل داشبورد مشاهده یا اصلاح کنید.',
					'برای دریافت نسخه داده‌ها، اصلاح اطلاعات نادرست یا درخواست حذف حساب می‌توانید از مسیر پشتیبانی داخل ویجنت درخواست ثبت کنید.',
					'ممکن است بخشی از اطلاعات برای انجام تعهدات قانونی، امنیتی یا مالی حتی پس از درخواست حذف نگهداری شود.',
				],
			},
			{
				title: 'کوکی‌ها، کاربران خردسال و تغییرات',
				paragraphs: [
					'ویجنت از کوکی‌ها و فناوری‌های مشابه برای ورود امن، حفظ نشست و عملکرد اصلی محصول استفاده می‌کند. این سرویس برای استفاده مستقل افراد زیر سن قانونی طراحی نشده است.',
					'ممکن است این سیاست با تکامل محصول یا الزامات قانونی اصلاح شود. نسخه جدید در همین نشانی منتشر و تاریخ به‌روزرسانی آن اعلام خواهد شد.',
				],
			},
			{
				title: 'تماس با ما',
				paragraphs: [
					`برای پرسش‌های حریم خصوصی یا درخواست مرتبط با داده‌های خود، از بخش پشتیبانی داخل داشبورد ویجنت پیام بفرستید یا به ${CONTACT_EMAIL.fa} ایمیل بزنید تا درخواست به شکل قابل پیگیری بررسی شود. راه حذف داده‌ها در صفحهٔ «حذف داده‌ها» آمده است.`,
					`ویجنت محصول شرکت ${COMPANY_NAME} است؛ ثبت‌شده در انگلیس با شماره ثبت ${COMPANY_NUMBER}، به نشانی ${COMPANY_ADDRESS}.`,
				],
			},
		],
	},
	en: {
		title: 'Privacy Policy',
		description: `How ${COMPANY_NAME} (Vigent) collects, uses, shares, keeps and protects personal data, and the rights you have under UK GDPR.`,
		ogTitle: 'Vigent Privacy Policy',
		ogDescription: 'How data is collected, used, retained and protected in Vigent.',
		eyebrow: 'Vigent Privacy',
		h1: 'Privacy Policy',
		heroDescription: 'We state plainly which data the service needs, why it is processed, who receives it and the rights you have.',
		updatedAt: 'Last updated 29 November 2026',
		sections: [
			{
				title: 'Who we are',
				paragraphs: [
					`Vigent is operated by ${COMPANY_NAME}, a private limited company registered in England and Wales (company number ${COMPANY_NUMBER}), registered office ${COMPANY_ADDRESS}. For the personal data of our own customers and website visitors, ${COMPANY_NAME} is the data controller.`,
					`When a business uses Vigent to talk to its own customers, that business is the controller of its customers' data and ${COMPANY_NAME} processes it on the business's behalf, as its processor.`,
					`Contact: ${CONTACT_EMAIL.en} · ${UK_PHONE_DISPLAY} · ${COMPANY_NAME}, ${COMPANY_ADDRESS}.`,
				],
			},
			{
				title: 'Data we receive',
				items: [
					'Account and workspace information: your name, email address or phone number, business name and settings.',
					'Content you add: knowledge documents, products, reply policies and agent settings.',
					'Conversation data from the channels you connect (Instagram, Telegram, the website widget and chat links): messages, the sender’s public profile name and identifier, and attachments the customer sends.',
					'Technical and usage information: security events, error reports, browser type, IP address, usage times and service consumption.',
					'Billing information: plan, invoices and payment status. Card and wallet details are handled by the payment provider and never stored by Vigent.',
				],
			},
			{
				title: 'Why we use it, and our lawful basis',
				items: [
					'To provide the service you signed up for: running your agents, processing conversations, showing your inbox and reports (performance of a contract).',
					'To keep accounts and the platform secure, prevent abuse and fix faults (legitimate interests).',
					'To manage subscriptions, invoices and accounting records (legal obligation and contract).',
					'To send essential service, security and policy notices (contract and legitimate interests).',
					'Marketing emails only with your consent, which you can withdraw at any time.',
				],
			},
			{
				title: 'Data from Meta platforms',
				paragraphs: [
					'When a business connects an Instagram professional account, we use the permissions it grants through Meta to obtain account identifiers and profile details, information about its posts and reels, and the direct messages, comments, attachments and sender details available through the integration. We store access tokens to keep the connection working.',
					'We use this information on behalf of the connected business to show conversations and contact records in its workspace, let its team reply, and run the comment and messaging automations it configures. When the business uses AI features such as automatic replies or conversation review, relevant parts of the conversation and supported attachments may be processed by AI service providers to perform that task.',
					'If the business uses campaign tools, Vigent can use selected contact records and existing conversations to identify recipients and deliver messages for that business. Meta’s messaging rules govern which Instagram messages the business may send.',
					'The business can disconnect the account in the Vigent dashboard. If you want to delete data already stored in Vigent, follow the deletion instructions below. You can make a request even if you do not have a Vigent account.',
				],
				links: [{ href: '/data-deletion', label: 'Data Deletion Instructions' }],
			},
			{
				title: 'Who receives data',
				paragraphs: [
					'We use providers for hosting, databases, messaging, transactional email and payments. For AI features, OpenRouter routes requests to model providers. Depending on the feature, a request may include message text, relevant conversation history, or a supported attachment. The connected business can access its own conversations and contact records in Vigent.',
					`${COMPANY_NAME} does not sell personal data. We may disclose information where the law requires it. For other disclosures of data received from Meta, the applicable Meta terms govern what we can share.`,
				],
			},
			{
				title: 'International transfers',
				paragraphs: [
					`Some providers may process personal data outside the UK. Contact ${CONTACT_EMAIL.en} for details about the countries and safeguards relevant to the processing of your data.`,
				],
			},
			{
				title: 'How long we keep it',
				paragraphs: [
					'We keep account data while your account is active and conversation records while they are needed to provide the service. Removing a conversation from the inbox moves it to a seven-day recovery period before it becomes eligible for permanent removal from the active database. To request erasure of Instagram data or closure of a workspace, follow the Data Deletion Instructions. We keep billing records for as long as the law requires.',
				],
			},
			{
				title: 'Security',
				paragraphs: [
					`We use access controls, encryption in transit, encrypted storage of channel tokens and event logging. You can report suspected security issues to ${CONTACT_EMAIL.en}. If a breach affects your data, we will notify you and the regulator where the law requires it.`,
				],
			},
			{
				title: 'Your rights',
				items: [
					'Access a copy of your personal data, and have inaccurate data corrected.',
					'Have your data erased, or its processing restricted.',
					'Receive your data in a portable format, and object to processing based on legitimate interests.',
					'Withdraw consent at any time where processing is based on consent.',
					`To use any of these rights, email ${CONTACT_EMAIL.en}. We reply within one month. You can also complain to the Information Commissioner’s Office (ico.org.uk).`,
				],
			},
			{
				title: 'Cookies, children and changes',
				paragraphs: [
					'Vigent uses essential cookies for secure sign-in, session continuity and core product functions; it does not use advertising cookies. The service is not intended for children under 16.',
					'We may update this policy as the product or the law changes. The new version is published at this address with its date.',
				],
			},
		],
	},
}

export async function generateMetadata({ params }: { params: SiteParams }): Promise<Metadata> {
	await enterSite(params)
	const locale = (await getLocale()) === 'en' ? 'en' : 'fa'
	const copy = COPY[locale]
	const alternates = siteAlternates(locale, '/privacy')
	const url = alternates.canonical
	return {
		title: copy.title,
		description: copy.description,
		alternates,
		openGraph: {
			type: 'website',
			url,
			title: copy.ogTitle,
			description: copy.ogDescription,
		},
	}
}

export default async function PrivacyPage({ params }: { params: SiteParams }) {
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
