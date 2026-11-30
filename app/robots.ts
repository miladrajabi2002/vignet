import type { MetadataRoute } from 'next'
import { SITE_ORIGIN } from '@/lib/marketing/site-urls'

// One site (vigent.me) for both languages; vigent.ir serves the same file so
// crawlers keep following its permanent redirects.
export const dynamic = 'force-dynamic'

export default async function robots(): Promise<MetadataRoute.Robots> {
	const base = SITE_ORIGIN
	return {
		rules: [
			{
				userAgent: '*',
				// Product images are intentionally public: Meta fetches Generic
				// Template images server-side. Keep this more-specific allow rule
				// ahead of the blanket /api exclusion so Instagram cards retain
				// their media while the rest of the private API stays uncrawlable.
				allow: ['/', '/api/uploads/products/'],
				disallow: [
					'/admin',
					'/api',
					'/settings',
					'/billing',
					'/agents',
					'/conversations',
					'/contacts',
					'/products',
				],
			},
		],
		sitemap: `${base}/sitemap.xml`,
		host: base,
	}
}
