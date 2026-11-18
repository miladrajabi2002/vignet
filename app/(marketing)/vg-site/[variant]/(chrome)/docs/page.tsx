import { getLocale } from 'next-intl/server'
import type { Metadata } from 'next'
import { DocContent } from '@/components/docs/doc-content'
import { getDoc, type Locale } from '@/lib/docs/content'
import { docsNavFor } from '@/lib/docs/nav'
import { jsonLdScript } from '@/lib/seo/json-ld'
import { siteAlternates, siteUrl } from '@/lib/marketing/site-urls'
import { enterSite, type SiteParams } from '@/lib/marketing/enter-site'

// Locale-aware metadata so /en/docs carries an English <title>/description
// (the page body was already bilingual; the static metadata baked Persian
// into the English URL).
export async function generateMetadata({ params }: { params: SiteParams }): Promise<Metadata> {
  await enterSite(params)
  const locale = ((await getLocale()) === 'en' ? 'en' : 'fa') as Locale
  const isEn = locale === 'en'
  return {
    title: isEn ? 'Documentation — Build Agents, Connect Channels, Manage Costs' : 'راهنمای ویجنت | ساخت ایجنت، اتصال به اینستاگرام و سایت، هزینه‌ها',
    description: isEn
      ? 'Practical guides for building AI agents, knowledge bases, connecting Instagram and messengers, bookings, CRM and cost management in Vigent.'
      : 'راهنمای عملی ساخت ایجنت فارسی، پایگاه دانش، اتصال اینستاگرام و پیام‌رسان‌ها، رزرو، CRM و مدیریت هزینه در ویجنت.',
    alternates: siteAlternates(locale, '/docs'),
  }
}

export default async function DocsHomePage({ params }: { params: SiteParams }) {
  await enterSite(params)
  const locale = (await getLocale()) as Locale
  const page = getDoc('introduction')!
  const base = siteUrl(locale === 'en' ? 'en' : 'fa')
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    name: locale === 'fa' ? 'مرکز راهنمای ویجنت' : 'Vigent Documentation',
    url: `${base}/docs`,
    mainEntity: {
      '@type': 'ItemList',
      itemListElement: docsNavFor(locale).map((doc, index) => ({
        '@type': 'ListItem',
        position: index + 1,
        name: locale === 'fa' ? doc.title.fa : doc.title.en,
        url: `${base}${doc.href}`,
      })),
    },
  }
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdScript(jsonLd) }} />
      <DocContent page={page} locale={locale} />
    </>
  )
}
