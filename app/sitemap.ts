import type { MetadataRoute } from 'next'
import { headers } from 'next/headers'
import { unstable_cache } from 'next/cache'
import { prisma } from '@/lib/prisma'
import { SOLUTIONS, hasEnglishSolution } from '@/lib/marketing/solutions'
import { DOCS_NAV, FA_ONLY_DOCS } from '@/lib/docs/nav'
import { getMainWorkspaceId } from '@/lib/blog/workspace'
import { isEnglishHost, siteHref } from '@/lib/marketing/site-urls'
import type { Locale } from '@/lib/locale'

// Stays dynamic (a static sitemap would need the DB at build time), but the
// DB reads below are cached for an hour — crawlers hit sitemaps aggressively.
// Each domain serves its own sitemap: vigent.ir/sitemap.xml lists the Persian
// pages, vigent.me/sitemap.xml the English ones, and every page that exists in
// both languages carries its hreflang pair.
export const dynamic = 'force-dynamic'

// The platform's own blog workspace. Shared with every blog page and the admin
// blog API via lib/blog/workspace — a second local copy here is what let the
// sitemap advertise posts the pages could not find.
const getWorkspaceId = getMainWorkspaceId

const getBlogEntries = unstable_cache(
        async () => {
                const wsId = await getWorkspaceId()
                if (!wsId) return { posts: [], categories: [] }
                const [posts, categories] = await Promise.all([
                        prisma.blogPost.findMany({
                                where: { workspaceId: wsId, status: 'PUBLISHED' },
                                select: { slug: true, updatedAt: true, enTitle: true, enContent: true },
                        }),
                        prisma.blogCategory.findMany({
                                where: { workspaceId: wsId },
                                select: { slug: true, updatedAt: true },
                        }),
                ])
                return {
                        posts: posts.map((post) => ({ slug: post.slug, updatedAt: post.updatedAt, english: Boolean(post.enTitle && post.enContent) })),
                        categories,
                }
        },
        ['sitemap-blog-entries-v2'],
        { revalidate: 3600 },
)

type Freq = NonNullable<MetadataRoute.Sitemap[number]['changeFrequency']>

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
        const locale: Locale = isEnglishHost((await headers()).get('host')) ? 'en' : 'fa'
        const entries: MetadataRoute.Sitemap = []

        /** One page of this site; `paired` adds its hreflang counterpart. */
        const add = (path: string, changeFrequency: Freq, priority: number, paired = true, lastModified: Date = new Date()) => {
                entries.push({
                        url: siteHref(locale, path),
                        lastModified,
                        changeFrequency,
                        priority,
                        ...(paired ? { alternates: { languages: { fa: siteHref('fa', path), en: siteHref('en', path) } } } : {}),
                })
        }

        add('/', 'weekly', 1)
        add('/pricing', 'monthly', 0.8)
        add('/solutions', 'monthly', 0.9)
        add('/blog', 'daily', 0.8)
        add('/docs', 'weekly', 0.6)
        add('/about', 'yearly', 0.3)
        add('/privacy', 'yearly', 0.2)
        add('/terms', 'yearly', 0.2)
        add('/data-deletion', 'yearly', 0.2)

        for (const s of SOLUTIONS) {
                const english = hasEnglishSolution(s.slug)
                if (locale === 'en' && !english) continue
                add(`/solutions/${s.slug}`, 'monthly', 0.8, english)
        }

        for (const doc of DOCS_NAV) {
                if (doc.href === '/docs') continue
                const english = !FA_ONLY_DOCS.has(doc.slug)
                if (locale === 'en' && !english) continue
                add(doc.href, 'monthly', 0.55, english)
        }

        // Blog URLs come from the hourly cache — a DB failure degrades to the
        // static entries instead of 500ing the whole sitemap.
        try {
                const { posts, categories } = await getBlogEntries()
                for (const p of posts) {
                        if (locale === 'en' && !p.english) continue
                        add(`/blog/${p.slug}`, 'monthly', 0.7, p.english, p.updatedAt)
                }
                for (const c of categories) {
                        add(`/blog/category/${c.slug}`, 'weekly', 0.5, true, c.updatedAt)
                }
        } catch (e) {
                console.error('[sitemap] blog entries unavailable:', e)
        }

        return entries
}
