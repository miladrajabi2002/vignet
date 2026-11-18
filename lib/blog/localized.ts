import type { Locale } from '@/lib/locale'
import { HAS_ENGLISH_POST } from '@/lib/blog/helpers'

/*
 * One post row serves both sites: vigent.ir reads its Persian columns,
 * vigent.me its en* columns (same slug, cover and status). Every public blog
 * surface localizes through these helpers so the two never drift.
 */

type CategoryRow = { name: string; slug: string; nameEn?: string | null }

type LocalizablePost = {
	title: string
	excerpt: string | null
	content: string
	seoTitle: string | null
	seoDescription: string | null
	seoKeywords: string[]
	readingMinutes: number
	enTitle: string | null
	enExcerpt: string | null
	enContent: string | null
	enSeoTitle: string | null
	enSeoDescription: string | null
	enSeoKeywords: string[]
	enReadingMinutes: number
	category?: CategoryRow | null
}

/** Published posts of a site: vigent.me lists only posts with an English version. */
export function publishedPostWhere(workspaceId: string, locale: Locale) {
	return { workspaceId, status: 'PUBLISHED' as const, ...(locale === 'en' ? HAS_ENGLISH_POST : {}) }
}

export function hasEnglishVersion(post: { enTitle: string | null; enContent: string | null }): boolean {
	return Boolean(post.enTitle && post.enContent)
}

/** "website-and-messengers" → "Website and messengers", for a category not yet named in English. */
function humanizeSlug(slug: string): string {
	const words = slug.split('-').filter(Boolean)
	const text = words.map((word) => (word === 'ai' ? 'AI' : word)).join(' ')
	return text.charAt(0).toUpperCase() + text.slice(1)
}

export function categoryName(category: CategoryRow, locale: Locale): string {
	if (locale === 'fa') return category.name
	return category.nameEn?.trim() || humanizeSlug(category.slug)
}

export function localizeCategory<T extends CategoryRow>(category: T, locale: Locale): T {
	return { ...category, name: categoryName(category, locale) }
}

/** The post with its title, body and SEO fields in the site's language. */
export function localizePost<T extends LocalizablePost>(post: T, locale: Locale): T {
	const category = post.category ? localizeCategory(post.category, locale) : post.category
	if (locale === 'fa' || !hasEnglishVersion(post)) return { ...post, category }
	return {
		...post,
		title: post.enTitle!,
		excerpt: post.enExcerpt,
		content: post.enContent!,
		seoTitle: post.enSeoTitle,
		seoDescription: post.enSeoDescription,
		seoKeywords: post.enSeoKeywords,
		readingMinutes: post.enReadingMinutes || post.readingMinutes,
		category,
	}
}
