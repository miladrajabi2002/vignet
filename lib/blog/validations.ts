import { z } from 'zod'

/**
 * اعتبارسنجی عکس: هم URL مطلق (https://example.com/img.png)
 * و هم مسیر نسبی آپلودشده داخل سایت (/uploads/blog/xxx.png) رو قبول می‌کند.
 *
 * دلیل: endpoint آپلود یک مسیر نسبی برمی‌گرداند تا عکس‌ها روی هر دامنه‌ای
 * کار کنند، ولی z.string().url() مسیرهای نسبی را رد می‌کند.
 */
const imageRefine = z.string().refine(
	(v) => {
		if (!v) return false
		try {
			// URL مطلق؟
			new URL(v)
			return true
		} catch {
			// مسیر نسبی که با / شروع می‌شود (فایل آپلودشده داخل سایت)
			return v.startsWith('/')
		}
	},
	{ message: 'invalid image' },
)

const optionalText = (max: number) => z.string().max(max).nullish()

export const blogPostSchema = z.object({
	title: z.string().min(3).max(200),
	slug: z
		.string()
		.min(3)
		.max(80)
		.regex(/^[\u0600-\u06FFa-z0-9-]+$/, 'invalid slug'),
	excerpt: z.string().max(500).nullish(),
	content: z.string().min(1).max(200_000),
	coverImage: imageRefine.nullish().or(z.literal('')),
	categoryId: z.string().nullish(),
	status: z.enum(['DRAFT', 'PUBLISHED', 'SCHEDULED', 'ARCHIVED']).default('DRAFT'),
	seoTitle: z.string().max(80).nullish(),
	seoDescription: z.string().max(200).nullish(),
	seoKeywords: z.array(z.string().max(60)).max(20).default([]),
	canonicalUrl: z.string().url().nullish().or(z.literal('')),
	ogImage: imageRefine.nullish().or(z.literal('')),
	featured: z.boolean().default(false),
	publishedAt: z.string().datetime().nullish(),
	// English version for vigent.me (same slug). Optional: a post without it
	// stays on vigent.ir only.
	enTitle: optionalText(200),
	enExcerpt: optionalText(500),
	enContent: optionalText(200_000),
	enSeoTitle: optionalText(80),
	enSeoDescription: optionalText(200),
	enSeoKeywords: z.array(z.string().max(60)).max(20).default([]),
}).superRefine((post, ctx) => {
	const title = post.enTitle?.trim() ?? ''
	const content = post.enContent?.trim() ?? ''
	if (!title && !content) return
	if (title.length < 3) ctx.addIssue({ code: 'custom', path: ['enTitle'], message: 'english title required' })
	if (!content) ctx.addIssue({ code: 'custom', path: ['enContent'], message: 'english content required' })
})

export type BlogPostInput = z.infer<typeof blogPostSchema>
