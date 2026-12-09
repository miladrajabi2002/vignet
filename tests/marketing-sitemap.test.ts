import { describe, expect, it, vi } from 'vitest'
import { siteAlternates } from '@/lib/marketing/site-urls'
import sitemap from '@/app/sitemap'

const updatedAt = new Date('2026-11-29T10:00:00Z')

vi.mock('next/cache', () => ({ unstable_cache: (read: unknown) => read }))
vi.mock('@/lib/blog/workspace', () => ({ getMainWorkspaceId: async () => 'workspace' }))
vi.mock('@/lib/prisma', () => ({
        prisma: {
                blogPost: {
                        findMany: async () => [
                                { slug: 'persian-post', updatedAt, enTitle: null, enContent: null },
                                { slug: 'translated-post', updatedAt, enTitle: 'Title', enContent: 'Body' },
                        ],
                },
                blogCategory: { findMany: async () => [] },
        },
}))

describe('marketing sitemap', () => {
        it('lists both homepages with the same language alternates as their HTML', async () => {
                const entries = await sitemap()

                for (const locale of ['fa', 'en'] as const) {
                        const { canonical, languages } = siteAlternates(locale, '/')
                        const entry = entries.find(({ url }) => url === canonical)
                        expect(entry?.alternates?.languages).toEqual(languages)
                        expect(entry).not.toHaveProperty('lastModified')
                }
        })

        it('uses the article timestamp and lists English URLs only for translated posts', async () => {
                const entries = await sitemap()
                const persian = siteAlternates('fa', '/blog/persian-post').canonical
                const missing = siteAlternates('en', '/blog/persian-post').canonical
                const translated = siteAlternates('en', '/blog/translated-post')

                expect(entries.find(({ url }) => url === persian)).toMatchObject({ lastModified: updatedAt })
                expect(entries.find(({ url }) => url === missing)).toBeUndefined()
                expect(entries.find(({ url }) => url === translated.canonical)).toMatchObject({
                        lastModified: updatedAt,
                        alternates: { languages: translated.languages },
                })
        })
})
