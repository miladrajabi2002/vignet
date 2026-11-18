import type { Metadata } from 'next'
import { getMainWorkspaceId as getWorkspaceId } from '@/lib/blog/workspace'
import { prisma } from '@/lib/prisma'
import { SocialLinks } from '@/components/marketing/social-links'
import { PublicBlogIndex } from '@/components/blog/public-blog-index'
import { MarketingHeroPill } from '@/components/marketing/animated-pill'
import { toSearchablePublicPost } from '@/lib/blog/public-post'
import { localizeCategory, localizePost, publishedPostWhere } from '@/lib/blog/localized'
import { siteAlternates } from '@/lib/marketing/site-urls'
import { enterSite, type SiteParams } from '@/lib/marketing/enter-site'

// ISR: the index re-renders at most every 5 minutes (publishing a post via the
// admin API revalidates it immediately). vigent.ir lists the Persian posts,
// vigent.me the posts that have an English version.
export const revalidate = 300

const COPY = {
        fa: {
                title: 'بلاگ ویجنت — هوش مصنوعی، فروش و پشتیبانی',
                description:
                        'مقاله‌ها و راهنماهای کاربردی درباره ایجنت‌های هوش مصنوعی فارسی، اتوماسیون فروش و پشتیبانی، CRM و ارتباط با مشتری در اینستاگرام و تلگرام.',
                pill: 'بلاگ',
                h1: 'بلاگ ویجنت',
                lead: 'مقالات و آموزش‌های هوش مصنوعی، چت‌بات‌ها و اتوماسیون فروش',
                follow: 'ما را دنبال کنید',
                followSub: 'جدیدترین مقالات در اینستاگرام و تلگرام',
        },
        en: {
                title: 'Vigent Blog — AI for Sales and Customer Support',
                description:
                        'Practical articles and guides on AI agents, sales and support automation, CRM and customer conversations on Instagram, Telegram and your website.',
                pill: 'Blog',
                h1: 'The Vigent blog',
                lead: 'Articles and guides on AI agents, chatbots and sales automation',
                follow: 'Follow us',
                followSub: 'New articles on Instagram and Telegram',
        },
} as const

export async function generateMetadata({ params }: { params: SiteParams }): Promise<Metadata> {
        const { locale } = await enterSite(params)
        // Static-renderable: no cookies()/headers() here (that would force
        // dynamic rendering and defeat the ISR cache).
        const { title, description } = COPY[locale]
        const alternates = siteAlternates(locale, '/blog')
        return {
                title,
                description,
                alternates,
                openGraph: { title, description, type: 'website', url: alternates.canonical },
        }
}

export default async function PublicBlogIndexPage({ params }: { params: SiteParams }) {
        const { locale } = await enterSite(params)
        const copy = COPY[locale]
        const wsId = await getWorkspaceId()

        const [posts, categories] = await Promise.all([
                wsId
                        ? prisma.blogPost.findMany({
                                        where: publishedPostWhere(wsId, locale),
                                        orderBy: { publishedAt: 'desc' },
                                        include: { category: { select: { name: true, nameEn: true, slug: true } } },
                                        take: 30,
                                })
                        : [],
                wsId
                        ? prisma.blogCategory.findMany({
                                        where: { workspaceId: wsId },
                                        orderBy: { name: 'asc' },
                                        select: { id: true, name: true, nameEn: true, slug: true },
                                })
                        : [],
        ])
        const followCard = (
                <div className="rounded-card border border-black/[0.08] bg-white px-5 py-5 shadow-[var(--elev-1)]">
                        <div>
                                <p className="text-sm font-bold text-vg-ink">{copy.follow}</p>
                                <p className="mt-1 text-[13px] leading-6 text-vg-cap">{copy.followSub}</p>
                        </div>
                        <SocialLinks variant="default" className="mt-4" />
                </div>
        )
        return (
                <div className="marketing-page-shell min-h-screen px-3 pb-24 pt-24 sm:px-5 sm:pt-28">
                        <div className="mx-auto max-w-[1200px]">
                        <header className="relative mb-6 border-b border-black/[0.08] px-1 pb-6 pt-2 sm:mb-10 sm:px-2 sm:pb-12 sm:pt-4">
                                <div className="relative grid gap-8 lg:grid-cols-[1.25fr_0.75fr] lg:items-end">
                                <div>
                                <MarketingHeroPill>{copy.pill}</MarketingHeroPill>
                                <h1 className="mt-4 text-[clamp(1.75rem,7.6vw,2.25rem)] font-bold leading-[1.3] text-vg-ink sm:mt-5 sm:text-5xl lg:text-6xl">
                                        {copy.h1}
                                </h1>
                                <p className="mt-2 max-w-2xl text-[15px] leading-8 text-vg-sub sm:mt-4 sm:text-[18px]">
                                        {copy.lead}
                                </p>
                                </div>
                                {/* Beside the title on a wide screen. On phones it moves under the
                                    articles: a reader arriving from search sees an article first. */}
                                <div className="max-lg:hidden">{followCard}</div>
                                </div>
                        </header>

                        <PublicBlogIndex
                                posts={posts.map((post) => toSearchablePublicPost(localizePost(post, locale)))}
                                categories={categories.map((category) => localizeCategory(category, locale))}
                                locale={locale}
                        />
                        <div className="mt-10 lg:hidden">{followCard}</div>
                        </div>
                </div>
        )
}
