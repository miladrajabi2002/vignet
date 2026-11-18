import type { MetadataRoute } from 'next'
import { headers } from 'next/headers'
import { isEnglishHost, siteUrl } from '@/lib/marketing/site-urls'

// Each domain names its own sitemap and host (vigent.ir / vigent.me).
export const dynamic = 'force-dynamic'

export default async function robots(): Promise<MetadataRoute.Robots> {
	const base = siteUrl(isEnglishHost((await headers()).get('host')) ? 'en' : 'fa')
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
