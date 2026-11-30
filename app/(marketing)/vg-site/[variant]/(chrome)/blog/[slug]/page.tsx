import { notFound } from 'next/navigation'
import { getMainWorkspaceId as getWorkspaceId } from '@/lib/blog/workspace'
import Link from '@/components/marketing/marketing-link'
import { prisma } from '@/lib/prisma'
import {
        renderMarkdown,
        deriveExcerpt,
        deriveSeoTitle,
        deriveSeoDescription,
        toPersianDigits,
} from '@/lib/blog/helpers'
import { Calendar, Clock, ArrowLeft, ArrowRight, ChevronDown } from 'lucide-react'
import { relativeTime } from '@/lib/format'
import { SocialLinks } from '@/components/marketing/social-links'
import { TrendSpark } from '@/components/blog/trend-spark'
import { MarketingHeroPill } from '@/components/marketing/animated-pill'
import { ViewBeacon } from '@/components/blog/view-beacon'
import { BlogImage } from '@/components/blog/blog-image'
import { jsonLdScript } from '@/lib/seo/json-ld'
import { enterSite } from '@/lib/marketing/enter-site'
import { hasEnglishVersion, localizePost, publishedPostWhere } from '@/lib/blog/localized'
import { ORGANIZATION_ID, siteAlternates, siteUrl } from '@/lib/marketing/site-urls'

// ISR: posts are rendered on demand and cached; edits/publishes via the admin
// API revalidate the affected paths immediately. Views are counted client-side
// (see ViewBeacon) so caching the HTML does not stop the counter.
export const revalidate = 300

// No posts are built ahead of time; each one is rendered on its first visit
// and then served from the cache (Next only caches dynamic segments on demand
// when generateStaticParams exists).
export function generateStaticParams() {
        return []
}

interface Props {
        params: Promise<{ slug: string; variant: string }>
}

/**
 * Gives every H2 of the rendered article an anchor and returns the list for
 * the "in this article" index (side column on desktop, a disclosure on phones).
 */
function withHeadingAnchors(html: string) {
        const toc: { id: string; title: string }[] = []
        const anchored = html.replace(/<h2>([\s\S]*?)<\/h2>/g, (_match, inner: string) => {
                const title = inner.replace(/<[^>]+>/g, '').trim()
                const id = `s-${toc.length + 1}`
                toc.push({ id, title })
                return `<h2 id="${id}">${inner}</h2>`
        })
        return { html: anchored, toc }
}


export async function generateMetadata(props: Props) {
    const { locale } = await enterSite(props.params)
    const params = await props.params;
    const wsId = await getWorkspaceId()
    if (!wsId) return {}
    const row = await prisma.blogPost.findFirst({
                where: { ...publishedPostWhere(wsId, locale), slug: params.slug },
        })
    if (!row) return {}
    const post = localizePost(row, locale)

    const title = post.seoTitle ?? deriveSeoTitle(post.title)
    const description =
                post.seoDescription ?? deriveSeoDescription(post.excerpt, post.content)
    // vigent.ir/blog/<slug> and vigent.me/blog/<slug> name each other once the
    // post has an English version; a Persian-only post lists itself alone.
    const path = `/blog/${post.slug}`
    const alternates = siteAlternates(locale, { fa: path, en: hasEnglishVersion(row) ? path : null })
    const url = alternates.canonical
    const image = post.ogImage ?? post.coverImage

    return {
                title,
                description,
                // A manual canonical override applies to the Persian post only.
                alternates: locale === 'fa' && post.canonicalUrl ? { ...alternates, canonical: post.canonicalUrl } : alternates,
                openGraph: {
                        title,
                        description,
                        url,
                        siteName: 'Vigent',
                        type: 'article',
                        publishedTime: post.publishedAt?.toISOString(),
                        images: image ? [{ url: image, width: 1200, height: 630 }] : undefined,
                },
                twitter: {
                        card: 'summary_large_image',
                        title,
                        description,
                        images: image ? [image] : undefined,
                },
        }
}

export default async function PublicBlogPostPage(props: Props) {
    // The locale comes from the static variant (vigent.me → English), never
    // from cookies()/headers(), which would defeat the ISR cache.
    const { locale } = await enterSite(props.params)
    const params = await props.params;
    const wsId = await getWorkspaceId()
    if (!wsId) notFound()

    const row = await prisma.blogPost.findFirst({
                where: { ...publishedPostWhere(wsId, locale), slug: params.slug },
                include: { category: { select: { name: true, nameEn: true, slug: true } } },
        })
    if (!row) notFound()
    const post = localizePost(row, locale)
    const SITE_URL = siteUrl(locale)

    const { html, toc } = withHeadingAnchors(renderMarkdown(post.content))
    const showToc = toc.length >= 3
    const plainExcerpt = post.excerpt || deriveExcerpt(post.content)

    // JSON-LD structured data for Google rich results.
    const jsonLd = {
                '@context': 'https://schema.org',
                '@type': 'BlogPosting',
                headline: post.title,
                description: post.seoDescription ?? plainExcerpt,
                datePublished: post.publishedAt?.toISOString() ?? post.createdAt.toISOString(),
                dateModified: post.updatedAt.toISOString(),
                inLanguage: locale === 'fa' ? 'fa-IR' : 'en',
                author: { '@id': ORGANIZATION_ID },
                publisher: { '@id': ORGANIZATION_ID },
                mainEntityOfPage: {
                        '@type': 'WebPage',
                        '@id': `${SITE_URL}/blog/${post.slug}`,
                },
                image: post.ogImage ?? post.coverImage ?? undefined,
        }

    // Breadcrumb JSON-LD
    const breadcrumbLd = {
                '@context': 'https://schema.org',
                '@type': 'BreadcrumbList',
                itemListElement: [
                        {
                                '@type': 'ListItem',
                                position: 1,
                                name: locale === 'fa' ? 'خانه' : 'Home',
                                item: SITE_URL,
                        },
                        {
                                '@type': 'ListItem',
                                position: 2,
                                name: locale === 'fa' ? 'بلاگ' : 'Blog',
                                item: `${SITE_URL}/blog`,
                        },
                        {
                                '@type': 'ListItem',
                                position: 3,
                                name: post.title,
                                item: `${SITE_URL}/blog/${post.slug}`,
                        },
                ],
        }

    // Get prev/next posts for internal linking
    const [prev, next] = await Promise.all([
                post.publishedAt
                        ? prisma.blogPost.findFirst({
                                        where: { ...publishedPostWhere(wsId, locale), publishedAt: { lt: post.publishedAt } },
                                        orderBy: { publishedAt: 'desc' },
                                        select: { slug: true, title: true, enTitle: true },
                                })
                        : null,
                post.publishedAt
                        ? prisma.blogPost.findFirst({
                                        where: { ...publishedPostWhere(wsId, locale), publishedAt: { gt: post.publishedAt } },
                                        orderBy: { publishedAt: 'asc' },
                                        select: { slug: true, title: true, enTitle: true },
                                })
                        : null,
        ])

    return (
        <article className="marketing-page-shell mx-auto min-h-screen max-w-[1200px] px-3 pb-24 pt-24 sm:px-5 sm:pt-28">
            <script
                                type="application/ld+json"
                                dangerouslySetInnerHTML={{ __html: jsonLdScript(jsonLd) }}
                        />
            <script
                                type="application/ld+json"
                                dangerouslySetInnerHTML={{ __html: jsonLdScript(breadcrumbLd) }}
                        />
            <ViewBeacon slug={post.slug} />
            {/* Header */}
                        <header className="relative mx-auto mb-10 max-w-5xl px-1 pt-2 sm:px-2 sm:pt-4">
                                {post.category ? (
                                        <MarketingHeroPill href={`/blog/category/${post.category.slug}`} showArrow className="relative z-10">
                                                {post.category.name}
                                        </MarketingHeroPill>
                                ) : (
                                        <MarketingHeroPill className="relative z-10">{locale === 'fa' ? 'بلاگ' : 'Blog'}</MarketingHeroPill>
                                )}
                                <h1 className="relative z-10 mt-6 max-w-4xl text-balance text-[28px] font-bold sm:text-4xl leading-[1.18] tracking-[-0.04em] text-vg-ink lg:text-5xl rtl:leading-[1.4] rtl:tracking-normal">
                                        {post.title}
                                </h1>
                                <p className="relative z-10 mt-5 max-w-3xl text-[15px] leading-8 text-vg-sub">{plainExcerpt}</p>
                                <div className="relative z-10 mt-6 flex items-center justify-between gap-4 border-t border-black/[0.08] pt-5">
                                        <div className="flex flex-wrap items-center gap-4 text-[13px] text-vg-cap">
                                                <span className="inline-flex items-center gap-1">
                                                        <Calendar className="h-3.5 w-3.5" />
                                                        {relativeTime(post.publishedAt ?? post.createdAt, locale)}
                                                </span>
                                                <span className="inline-flex items-center gap-1">
                                                        <Clock className="h-3.5 w-3.5" />
                                                        {locale === 'fa'
                                                                ? `${toPersianDigits(post.readingMinutes)} دقیقه مطالعه`
                                                                : `${post.readingMinutes} min read`}
                                                </span>
                                        </div>
                                        <div className="rounded-full border border-black/[0.06] bg-white px-3 py-1"><TrendSpark seed={post.id} width={80} height={26} /></div>
                                </div>
                        </header>
            {post.coverImage && (
                                // LCP image: device-sized WebP, fetched with high priority.
                                <BlogImage
                                        src={post.coverImage}
                                        alt={post.title}
                                        priority
                                        sizes="(min-width: 1064px) 1024px, calc(100vw - 24px)"
                                        className="mx-auto mb-10 aspect-[16/10] h-auto w-full max-w-5xl rounded-sheet border border-black/10 bg-black/[0.035] object-cover shadow-[var(--elev-2)]"
                                />
                        )}
            {/* Body: the text column starts on the same edge as the title, and the
                column that frees up carries the article index on desktop. */}
            <div className="mx-auto max-w-5xl px-1 sm:px-2 lg:grid lg:grid-cols-[minmax(0,40rem)_15rem] lg:justify-between lg:gap-12">
            {showToc && (
                                <details className="vg-details mb-6 max-w-[40rem] rounded-2xl border border-[var(--border-default)] bg-white px-4 lg:hidden">
                                        <summary className="flex min-h-12 items-center justify-between text-sm font-medium text-[var(--text-primary)]">
                                                {locale === 'fa' ? 'در این مقاله' : 'In this article'}
                                                <ChevronDown className="h-4 w-4 text-[var(--text-muted)]" aria-hidden="true" />
                                        </summary>
                                        <ol className="vg-details-body border-t border-[var(--border-subtle)] py-2">
                                                {toc.map((item) => (
                                                        <li key={item.id}>
                                                                <a href={`#${item.id}`} className="flex min-h-11 items-center text-sm leading-6 text-[var(--text-secondary)]">{item.title}</a>
                                                        </li>
                                                ))}
                                        </ol>
                                </details>
                        )}
            <div className="min-w-0">
            <div
                                dir={locale === 'fa' ? 'rtl' : 'ltr'}
                                className={`blog-content max-w-[40rem] text-[15px] leading-[2.05] text-[#1f2937] sm:text-[18px] sm:leading-[2.1] ${locale === 'fa' ? 'text-right' : 'text-left'}`}
                                dangerouslySetInnerHTML={{ __html: html }}
                        />
            {/* Social follow bar — keep readers connected after they finish */}
            <div className="mt-10 flex max-w-[40rem] flex-col items-center gap-3 rounded-2xl border border-[var(--border-default)] bg-white p-5 shadow-[var(--elev-1)] sm:flex-row sm:justify-between">
                                <div>
                                        <p className="text-sm font-medium text-[var(--text-primary)]">
                                                {locale === 'fa' ? 'ما را دنبال کنید' : 'Follow us'}
                                        </p>
                                        <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                                                {locale === 'fa'
                                                        ? 'جدیدترین مقالات و آموزش‌ها در اینستاگرام و تلگرام'
                                                        : 'Latest articles and tutorials on Instagram and Telegram'}
                                        </p>
                                </div>
                                <SocialLinks variant="default" />
                        </div>
            {/* Footer nav */}
            <footer className="mt-12 max-w-[40rem] border-t border-[var(--border-default)] pt-6">
                                <div className="grid gap-4 sm:grid-cols-2">
                                        {prev ? (
                                                <Link
                                                        href={`/blog/${prev.slug}`}
                                                        className="group flex items-center gap-3 rounded-xl border border-[var(--border-default)] p-3 hover:border-[var(--border-hover)]"
                                                >
                                                        <ArrowRight className="h-5 w-5 text-[var(--text-muted)] group-hover:text-[var(--text-primary)]" />
                                                        <div>
                                                                <div className="text-[12px] text-[var(--text-muted)]">
                                                                        {locale === 'fa' ? 'قبلی' : 'Previous'}
                                                                </div>
                                                                <div className="text-sm text-[var(--text-primary)]">{locale === 'en' ? prev.enTitle ?? prev.title : prev.title}</div>
                                                        </div>
                                                </Link>
                                        ) : (
                                                <div />
                                        )}
                                        {next ? (
                                                <Link
                                                        href={`/blog/${next.slug}`}
                                                        className="group flex items-center justify-end gap-3 rounded-xl border border-[var(--border-default)] p-3 text-end hover:border-[var(--border-hover)]"
                                                >
                                                        <div>
                                                                <div className="text-[12px] text-[var(--text-muted)]">
                                                                        {locale === 'fa' ? 'بعدی' : 'Next'}
                                                                </div>
                                                                <div className="text-sm text-[var(--text-primary)]">{locale === 'en' ? next.enTitle ?? next.title : next.title}</div>
                                                        </div>
                                                        <ArrowLeft className="h-5 w-5 text-[var(--text-muted)] group-hover:text-[var(--text-primary)]" />
                                                </Link>
                                        ) : (
                                                <div />
                                        )}
                                </div>
                        </footer>
            </div>
            {showToc && (
                                <aside className="hidden lg:block">
                                        <nav aria-label={locale === 'fa' ? 'در این مقاله' : 'In this article'} className="sticky top-28 border-s border-black/10 ps-4">
                                                <p className="text-[12px] font-medium text-[var(--text-muted)]">{locale === 'fa' ? 'در این مقاله' : 'In this article'}</p>
                                                <ol className="mt-2 space-y-0.5">
                                                        {toc.map((item) => (
                                                                <li key={item.id}>
                                                                        <a href={`#${item.id}`} className="block rounded-lg py-1.5 text-[13px] leading-6 text-vg-sub transition-colors hover:text-vg-ink">{item.title}</a>
                                                                </li>
                                                        ))}
                                                </ol>
                                        </nav>
                                </aside>
                        )}
            </div>
        </article>
    );
}
