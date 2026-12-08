import Link from '@/components/marketing/marketing-link'
import { formatPhone } from '@/lib/phone'
import { getLocale } from 'next-intl/server'
import { ExternalLink, Mail, Phone } from 'lucide-react'
import { InstagramGlyph, SOCIAL_URLS, TelegramIcon } from '@/components/marketing/social-links'
import {
	COMPANY_ADDRESS,
	COMPANY_NAME,
	COMPANY_NUMBER,
	COMPANY_URL,
	CONTACT_EMAIL,
	SUPPORT_PHONE_DISPLAY,
	SUPPORT_PHONE_E164,
	UK_PHONE_DISPLAY,
	UK_PHONE_E164,
} from '@/lib/marketing/contact'
import { Logo } from '@/components/ui/logo'
import { EnamadSeal } from '@/components/marketing/enamad-seal'
import { SisterSiteLink } from '@/components/marketing/sister-site-link'
import { faNum, toSiteLocale } from '@/components/marketing/site/ui'

const COPY = {
	fa: {
		tagline: 'ایجنت هوش مصنوعی برای فروش، پشتیبانی و CRM',
		status: 'همهٔ سرویس‌ها فعال',
		statusShort: 'سرویس‌ها فعال',
		nav: 'پیوندهای پایین صفحه',
		links: [
			{ href: '/#capabilities', label: 'قابلیت‌ها' },
			{ href: '/solutions', label: 'راهکارها' },
			{ href: '/#pricing', label: 'قیمت‌ها' },
			{ href: '/blog', label: 'بلاگ' },
			{ href: '/docs', label: 'راهنما' },
			{ href: '/solutions/woocommerce', label: 'افزونهٔ وردپرس', desktop: true },
		],
		about: 'درباره ما',
		privacy: 'حریم خصوصی',
		terms: 'شرایط استفاده',
		termsShort: 'شرایط',
		dataDeletion: 'حذف داده‌ها',
		copyright: '© ۱۴۰۵ ویجنت',
		call: 'تماس با پشتیبانی ویجنت به شماره',
		instagram: 'اینستاگرام ویجنت',
		telegram: 'تلگرام ویجنت',
		enamad: 'نماد اعتماد الکترونیکی',
		enamadBadge: 'مورد تایید',
		companyNote: 'ثبت‌شده در انگلیس · شماره ثبت',
		companyLabel: 'مشخصات ثبتی ویجنت در Companies House',
	},
	en: {
		tagline: 'An AI agent for sales, support and CRM',
		nav: 'Footer links',
		links: [
			{ href: '/#capabilities', label: 'Features' },
			{ href: '/solutions', label: 'Solutions' },
			{ href: '/#pricing', label: 'Pricing' },
			{ href: '/blog', label: 'Blog' },
			{ href: '/docs', label: 'Docs' },
			{ href: '/solutions/woocommerce', label: 'WordPress plugin', desktop: true },
		],
		about: 'About',
		privacy: 'Privacy',
		terms: 'Terms of use',
		termsShort: 'Terms',
		dataDeletion: 'Data deletion',
		copyright: `© 2026 ${COMPANY_NAME}`,
		call: 'Call Vigent at',
		email: 'Email Vigent at',
		instagram: 'Vigent on Instagram',
		telegram: 'Vigent on Telegram',
		persian: 'فارسی',
		registered: 'Registered in England and Wales',
		companyNo: 'Company No.',
		office: 'Registered office',
		companiesHouse: 'View on Companies House',
	},
} as const

const iconBtn = 'vg-press inline-flex size-11 items-center justify-center rounded-full border border-vg-line bg-white text-vg-sub lg:size-10'
const legalLink = 'vg-flink inline-flex min-h-10 items-center lg:min-h-0'

/**
 * Public footer. vigent.ir carries the Iranian support line, the eNamad seal
 * and the company line; vigent.me carries the UK company's registration,
 * office, email and UK number instead, plus a link to the Persian site.
 * Server-rendered; content-visibility keeps it out of the first paint.
 */
export async function Footer() {
	const locale = toSiteLocale(await getLocale())
	return locale === 'en' ? <EnglishFooter /> : <PersianFooter />
}

function Brand({ tagline }: { tagline: string }) {
	return (
		<div className="flex flex-col items-center gap-2.5 lg:flex-row lg:gap-[18px]">
			<Logo className="vg-ink-logo h-6 w-[104px] lg:h-[26px] lg:w-[116px]" />
			<span aria-hidden className="hidden h-[22px] w-px bg-black/[0.12] lg:block" />
			<p className="text-[13px] leading-[1.9] text-vg-cap lg:text-[15px]">{tagline}</p>
		</div>
	)
}

function Socials({ instagram, telegram }: { instagram: string; telegram: string }) {
	return (
		<>
			<a href={SOCIAL_URLS.instagram} target="_blank" rel="noopener noreferrer" aria-label={instagram} className={iconBtn}><InstagramGlyph className="size-[18px]" strokeWidth={1.8} /></a>
			<a href={SOCIAL_URLS.telegram} target="_blank" rel="noopener noreferrer" aria-label={telegram} className={iconBtn}><TelegramIcon className="size-[18px]" /></a>
		</>
	)
}

function NavLinks({ links }: { links: readonly { href: string; label: string; desktop?: boolean }[] }) {
	return (
		<ul className="flex flex-wrap items-center justify-center gap-x-2.5 text-[13px] lg:gap-x-[30px] lg:text-[15px]">
			{links.map((link, i) => (
				<li key={link.href} className={link.desktop ? 'hidden lg:block' : 'flex items-center gap-x-2.5'}>
					{i > 0 && !link.desktop ? <span aria-hidden className="text-black/20 lg:hidden">·</span> : null}
					<Link href={link.href} className="vg-flink inline-flex min-h-10 items-center text-vg-sub transition-colors duration-press lg:min-h-0">{link.label}</Link>
				</li>
			))}
		</ul>
	)
}

function PersianFooter() {
	const c = COPY.fa
	return (
		<footer className="vg-cv overflow-hidden px-4 pb-6 pt-9 text-center lg:px-0 lg:pb-8 lg:pt-0 lg:text-start">
			<div className="vg-rv mx-auto max-w-[1200px] border-t border-black/[0.08] lg:border-t-0">
				<div className="lg:flex lg:items-center lg:gap-10 lg:border-t lg:border-black/[0.08] lg:pt-11">
					<div className="lg:min-w-0 lg:flex-1">
						<div className="flex flex-col items-center pt-8 lg:flex-row lg:justify-between lg:pb-[30px] lg:pt-0">
							<Brand tagline={c.tagline} />
							<div className="order-last mt-3 flex items-center gap-2 lg:order-none lg:mt-0">
								<Link href="/status" className="vg-press inline-flex h-11 items-center gap-2 rounded-full border border-vg-line bg-white px-3.5 text-[13px] text-vg-sub lg:h-10 lg:text-[13px]">
									<span aria-hidden className="vg-ping relative inline-flex size-2">
										<span className="vg-ring absolute inset-0 rounded-full bg-[#22c55e]" />
										<span className="relative size-2 rounded-full bg-[#16a34a]" />
									</span>
									<span className="lg:hidden">{c.statusShort}</span>
									<span className="hidden lg:inline">{c.status}</span>
								</Link>
								<Socials instagram={c.instagram} telegram={c.telegram} />
							</div>
						</div>

						<nav aria-label={c.nav} className="mt-2.5 flex flex-col items-center lg:mt-0 lg:flex-row lg:justify-between">
							<NavLinks links={c.links} />
							<a href={`tel:${SUPPORT_PHONE_E164}`} aria-label={`${c.call} ${faNum('fa', SUPPORT_PHONE_DISPLAY)}`} className="mt-3 inline-flex min-h-10 items-center gap-2 text-[15px] font-medium text-vg-ink lg:mt-0">
								<bdi dir="ltr">{formatPhone(SUPPORT_PHONE_DISPLAY)}</bdi>
								<Phone aria-hidden className="size-4 text-vg-cap" strokeWidth={1.8} />
							</a>
						</nav>
					</div>
					<EnamadSeal label={c.enamad} badge={c.enamadBadge} className="mt-3 lg:mt-0" />
				</div>

				<div className="mt-1.5 flex flex-wrap justify-center gap-x-3.5 gap-y-1 text-[12px] text-vg-cap lg:mt-[26px] lg:justify-between lg:border-t lg:border-black/[0.06] lg:pt-[18px] lg:text-[13px]">
					<span className="flex flex-wrap items-center justify-center gap-x-3.5 lg:gap-4">
						<span>{c.copyright}</span>
						<Link href="/about" className={legalLink}>{c.about}</Link>
						<Link href="/privacy" className={legalLink}>{c.privacy}</Link>
						<Link href="/terms" className={legalLink}><span className="lg:hidden">{c.termsShort}</span><span className="hidden lg:inline">{c.terms}</span></Link>
						<Link href="/data-deletion" className={legalLink}>{c.dataDeletion}</Link>
						<SisterSiteLink lang="en" className={legalLink}>English</SisterSiteLink>
					</span>
					<a href={COMPANY_URL} target="_blank" rel="noopener noreferrer" aria-label={c.companyLabel} className="vg-flink inline-flex min-h-10 items-center gap-1.5 lg:min-h-0">
						<span dir="ltr">{COMPANY_NAME}</span>
						<span aria-hidden>·</span>
						<span>{c.companyNote}</span>
						<bdi dir="ltr">{COMPANY_NUMBER}</bdi>
					</a>
				</div>
			</div>
		</footer>
	)
}

function EnglishFooter() {
	const c = COPY.en
	return (
		<footer className="vg-cv overflow-hidden px-4 pb-6 pt-9 text-center lg:px-0 lg:pb-8 lg:pt-0 lg:text-start">
			<div className="vg-rv mx-auto max-w-[1200px] border-t border-black/[0.08] lg:border-t-0">
				<div className="lg:border-t lg:border-black/[0.08] lg:pt-11">
					<div className="flex flex-col items-center pt-8 lg:flex-row lg:justify-between lg:pb-[30px] lg:pt-0">
						<Brand tagline={c.tagline} />
						<div className="order-last mt-3 flex items-center gap-2 lg:order-none lg:mt-0">
							<Socials instagram={c.instagram} telegram={c.telegram} />
						</div>
					</div>

					<nav aria-label={c.nav} className="mt-2.5 flex flex-col items-center gap-1 lg:mt-0 lg:flex-row lg:justify-between">
						<NavLinks links={c.links} />
						<div className="mt-2 flex flex-wrap items-center justify-center gap-x-5 lg:mt-0">
							<a href={`mailto:${CONTACT_EMAIL.en}`} aria-label={`${c.email} ${CONTACT_EMAIL.en}`} className="inline-flex min-h-10 items-center gap-2 text-[15px] font-medium text-vg-ink">
								<Mail aria-hidden className="size-4 text-vg-cap" strokeWidth={1.8} />
								{CONTACT_EMAIL.en}
							</a>
							<a href={`tel:${UK_PHONE_E164}`} aria-label={`${c.call} ${UK_PHONE_DISPLAY}`} className="inline-flex min-h-10 items-center gap-2 text-[15px] font-medium text-vg-ink">
								<Phone aria-hidden className="size-4 text-vg-cap" strokeWidth={1.8} />
								{UK_PHONE_DISPLAY}
							</a>
						</div>
					</nav>
				</div>

				{/* The legal identity a reviewer looks for: name, number and office
				    exactly as Companies House lists them. */}
				<address className="mt-5 flex flex-col items-center gap-1 rounded-card border border-vg-line bg-white px-4 py-4 text-[13px] not-italic leading-6 text-vg-sub lg:mt-7 lg:flex-row lg:justify-between lg:gap-6 lg:px-6 lg:text-[13px]">
					<span className="flex flex-col items-center gap-x-2 lg:flex-row">
						<b className="font-semibold text-vg-ink">{COMPANY_NAME}</b>
						<span className="hidden text-black/20 lg:inline" aria-hidden>·</span>
						<span>{c.registered}</span>
						<span className="hidden text-black/20 lg:inline" aria-hidden>·</span>
						<span>{c.companyNo} {COMPANY_NUMBER}</span>
					</span>
					<span>{c.office}: {COMPANY_ADDRESS}</span>
					<a href={COMPANY_URL} target="_blank" rel="noopener noreferrer" className="vg-flink inline-flex min-h-10 items-center gap-1.5 font-medium text-vg-ink lg:min-h-0">
						{c.companiesHouse}
						<ExternalLink aria-hidden className="size-3.5" strokeWidth={2} />
					</a>
				</address>

				<div className="mt-3 flex flex-wrap justify-center gap-x-3.5 gap-y-1 text-[12px] text-vg-cap lg:mt-5 lg:justify-between lg:text-[13px]">
					<span className="flex flex-wrap items-center justify-center gap-x-3.5 lg:gap-4">
						<span>{c.copyright}</span>
						<Link href="/about" className={legalLink}>{c.about}</Link>
						<Link href="/privacy" className={legalLink}>{c.privacy}</Link>
						<Link href="/terms" className={legalLink}><span className="lg:hidden">{c.termsShort}</span><span className="hidden lg:inline">{c.terms}</span></Link>
						<Link href="/data-deletion" className={legalLink}>{c.dataDeletion}</Link>
					</span>
					<SisterSiteLink lang="fa" className={legalLink}>{c.persian}</SisterSiteLink>
				</div>
			</div>
		</footer>
	)
}
