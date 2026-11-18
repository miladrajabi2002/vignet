import { notFound } from 'next/navigation'
import type { Metadata } from 'next'
import { getLocale } from 'next-intl/server'
import { DocContent } from '@/components/docs/doc-content'
import { DOCS, getDoc, type Locale } from '@/lib/docs/content'
import { jsonLdScript } from '@/lib/seo/json-ld'
import { ORGANIZATION_ID, siteAlternates, siteUrl } from '@/lib/marketing/site-urls'
import { FA_ONLY_DOCS } from '@/lib/docs/nav'
import { enterSite } from '@/lib/marketing/enter-site'

export function generateStaticParams() {
  return DOCS.filter((d) => d.slug !== 'introduction').map((d) => ({
    slug: d.slug,
  }))
}

export async function generateMetadata(
  props: {
    params: Promise<{ slug: string; variant: string }>
  }
): Promise<Metadata> {
  const params = await props.params;
  await enterSite(props.params)
  const page = getDoc(params.slug)
  if (!page) return {}
  const locale = (await getLocale()) as Locale
  const title = locale === 'fa' ? page.title.fa : page.title.en
  const description = locale === 'fa' ? page.description.fa : page.description.en
  return {
    // `absolute` bypasses the root layout's '%s — Vigent' template, which was
    // producing '… — Vigent Docs — Vigent' on all 17 doc pages.
    title: { absolute: `${title} — Vigent Docs` },
    description,
    alternates: siteAlternates(locale === 'en' ? 'en' : 'fa', {
      fa: `/docs/${page.slug}`,
      en: FA_ONLY_DOCS.has(page.slug) ? null : `/docs/${page.slug}`,
    }),
    openGraph: { title, description, type: 'article', url: `/docs/${page.slug}` },
  }
}

export default async function DocPageRoute(
  props: {
    params: Promise<{ slug: string; variant: string }>
  }
) {
  const params = await props.params;
  await enterSite(props.params)
  const page = getDoc(params.slug)
  if (!page || page.slug === 'introduction') notFound()

  const locale = (await getLocale()) as Locale
  if (locale === 'en' && FA_ONLY_DOCS.has(page.slug)) notFound()
  const base = siteUrl(locale === 'en' ? 'en' : 'fa')
  const title = locale === 'fa' ? page.title.fa : page.title.en
  const description = locale === 'fa' ? page.description.fa : page.description.en
  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'TechArticle',
        headline: title,
        description,
        inLanguage: locale === 'fa' ? 'fa-IR' : 'en',
        url: `${base}/docs/${page.slug}`,
        publisher: { '@id': ORGANIZATION_ID },
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: locale === 'fa' ? 'ویجنت' : 'Vigent', item: base },
          { '@type': 'ListItem', position: 2, name: locale === 'fa' ? 'راهنما' : 'Docs', item: `${base}/docs` },
          { '@type': 'ListItem', position: 3, name: title, item: `${base}/docs/${page.slug}` },
        ],
      },
    ],
  }
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdScript(jsonLd) }} />
      <DocContent page={page} locale={locale} />
    </>
  )
}
