import Link from '@/components/marketing/marketing-link'
import { notFound } from 'next/navigation'
import { prisma } from '@/lib/prisma'
import { PublicPostCard } from '@/components/blog/public-post-card'
import { toPublicPost } from '@/lib/blog/public-post'
import { getMainWorkspaceId } from '@/lib/blog/workspace'
import { MarketingHeroPill } from '@/components/marketing/animated-pill'
import { enterSite } from '@/lib/marketing/enter-site'
import { categoryName, localizePost, publishedPostWhere } from '@/lib/blog/localized'
import { siteAlternates } from '@/lib/marketing/site-urls'

// ISR: category pages re-render at most every 5 minutes; admin publishes
// revalidate them immediately.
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

const getWorkspaceId = getMainWorkspaceId

export async function generateMetadata(props: Props) {
    const { locale } = await enterSite(props.params)
    const params = await props.params;
    const wsId = await getWorkspaceId()
    if (!wsId) return {}
    const cat = await prisma.blogCategory.findFirst({
                where: { workspaceId: wsId, slug: params.slug },
        })
    if (!cat) return {}
    const name = categoryName(cat, locale)
    const description = (locale === 'fa' ? cat.description : cat.descriptionEn) ?? name
    // The sitemap lists category pages, so they need a canonical and OG tags
    // like every other indexable route.
    const alternates = siteAlternates(locale, `/blog/category/${cat.slug}`)
    return {
                title: name,
                description,
                alternates,
                openGraph: {
                        title: name,
                        description,
                        type: 'website',
                        url: alternates.canonical,
                },
        }
}

export default async function PublicBlogCategoryPage(props: Props) {
    const { locale } = await enterSite(props.params)
    const params = await props.params;
    const wsId = await getWorkspaceId()
    if (!wsId) notFound()

    const category = await prisma.blogCategory.findFirst({
                where: { workspaceId: wsId, slug: params.slug },
        })
    if (!category) notFound()

    const posts = await prisma.blogPost.findMany({
                where: { ...publishedPostWhere(wsId, locale), categoryId: category.id },
                orderBy: { publishedAt: 'desc' },
                include: { category: { select: { name: true, nameEn: true, slug: true } } },
                take: 50,
        })

    return (
        <div className="marketing-page-shell min-h-screen px-3 pb-24 pt-24 sm:px-5 sm:pt-28">
                        <div className="mx-auto max-w-[1200px]">
                        <header className="relative mb-6 border-b border-black/[0.08] px-1 pb-6 pt-2 sm:mb-10 sm:px-2 sm:pb-12 sm:pt-4">
                                <MarketingHeroPill>{locale === 'fa' ? 'بلاگ' : 'Blog'}</MarketingHeroPill>
                                <h1 className="mt-4 text-[clamp(1.75rem,7.6vw,2.25rem)] font-bold leading-[1.3] text-vg-ink sm:text-5xl">
                                        {categoryName(category, locale)}
                                </h1>
                                {(locale === 'fa' ? category.description : category.descriptionEn) && (
                                        <p className="mt-3 max-w-2xl text-[15px] leading-8 text-vg-sub">{locale === 'fa' ? category.description : category.descriptionEn}</p>
                                )}
                        </header>

                        <div className="mb-8">
                                <Link
                                        href={`/blog`}
                                        className="inline-flex min-h-11 items-center rounded-full border border-black/10 px-4 text-xs text-black/55 hover:text-black"
                                >
                                        {locale === 'fa' ? '← همه پست‌ها' : '← All posts'}
                                </Link>
                        </div>

                        {posts.length === 0 ? (
                                <div className="rounded-card border border-dashed border-black/15 bg-[#f7f7f5] p-16 text-center text-black/40">
                                        {locale === 'fa' ? 'هیچ پستی در این دسته نیست.' : 'No posts in this category.'}
                                </div>
                        ) : (
                                <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{posts.map((post) => <PublicPostCard key={post.id} post={toPublicPost(localizePost(post, locale))} locale={locale} />)}</div>
                        )}
                        </div>
                </div>
        )
}
