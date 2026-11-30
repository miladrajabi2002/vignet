import { createHmac } from 'node:crypto'
import { describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/prisma', () => ({ prisma: {} }))
vi.mock('@/lib/errors/capture', () => ({ persistLog: vi.fn() }))

import { isEnglishHost, siteAlternates, siteHref } from '@/lib/marketing/site-urls'
import { parseSignedRequest } from '@/lib/instagram/meta-callbacks'
import { englishPostFields } from '@/lib/blog/helpers'
import { localizePost, categoryName } from '@/lib/blog/localized'
import { planPriceLabel, replyPriceUsd } from '@/lib/marketing/prices'
import { blogPostSchema } from '@/lib/blog/validations'
import { firstVisitLocaleScript } from '@/lib/marketing/language-preference'

describe('two domains', () => {
	it('recognizes the current site and panel hosts', () => {
		expect(isEnglishHost('vigent.me')).toBe(true)
		expect(isEnglishHost('panel.vigent.me')).toBe(true)
		expect(isEnglishHost('www.vigent.me:443')).toBe(true)
		expect(isEnglishHost('vigent.ir')).toBe(false)
		expect(isEnglishHost('panel.vigent.ir')).toBe(false)
		expect(isEnglishHost('notvigent.me')).toBe(false)
		expect(isEnglishHost(null)).toBe(false)
	})

	it('gives each language its own canonical on vigent.me', () => {
		expect(siteAlternates('fa', '/pricing')).toEqual({
			canonical: 'https://vigent.me/pricing',
			languages: { fa: 'https://vigent.me/pricing', en: 'https://vigent.me/en/pricing', 'x-default': 'https://vigent.me/en/pricing' },
		})
		expect(siteAlternates('en', '/').canonical).toBe('https://vigent.me/en')
		expect(siteHref('fa', '/')).toBe('https://vigent.me')
	})

	it('lists a Persian-only page alone', () => {
		expect(siteAlternates('fa', { fa: '/solutions/card-to-card', en: null })).toEqual({
			canonical: 'https://vigent.me/solutions/card-to-card',
		})
	})
})

function visit(path: string, zone: string, cookie = '') {
	const document = { cookie }
	const location = { hostname: 'vigent.me', pathname: path, search: '', hash: '', replace: vi.fn() }
	const intl = { DateTimeFormat: () => ({ resolvedOptions: () => ({ timeZone: zone }) }) }
	new Function('location', 'document', 'Intl', firstVisitLocaleScript)(location, document, intl)
	return { document, location }
}

describe('first visit language', () => {
	it('defaults the homepage to Persian for Tehran and English for other time zones', () => {
		const { location, document } = visit('/', 'Asia/Tehran')
		expect(location.replace).not.toHaveBeenCalled()
		expect(document.cookie).toContain('vigent_locale=fa')
		expect(visit('/', 'Europe/London').location.replace).toHaveBeenCalledWith('/en')
	})

	it('honors saved preferences and keeps direct localized links on their paths', () => {
		expect(visit('/', 'Asia/Tehran', 'vigent_locale=en').location.replace).toHaveBeenCalledWith('/en')
		expect(visit('/', 'Europe/London', 'vigent_locale=fa').location.replace).not.toHaveBeenCalled()
		expect(visit('/solutions/card-to-card', 'Europe/London').location.replace).not.toHaveBeenCalled()
		const direct = visit('/en/status', 'Asia/Tehran')
		expect(direct.location.replace).not.toHaveBeenCalled()
		expect(direct.document.cookie).toContain('vigent_locale=en')
	})
})

describe('Meta signed_request', () => {
	const secret = 'test-secret'
	const sign = (payload: object, key = secret) => {
		const body = Buffer.from(JSON.stringify(payload)).toString('base64url')
		const sig = createHmac('sha256', key).update(body).digest('base64url')
		return `${sig}.${body}`
	}

	it('accepts a correctly signed request', () => {
		expect(parseSignedRequest(sign({ algorithm: 'HMAC-SHA256', user_id: '17841400000000000', issued_at: 1 }), [secret])).toMatchObject({
			user_id: '17841400000000000',
		})
	})

	it('rejects a wrong signature or a missing user', () => {
		expect(parseSignedRequest(sign({ user_id: '1' }, 'other'), [secret])).toBeNull()
		expect(parseSignedRequest(sign({ algorithm: 'HMAC-SHA256' }), [secret])).toBeNull()
		expect(parseSignedRequest('garbage', [secret])).toBeNull()
		expect(parseSignedRequest(sign({ user_id: '1' }), [])).toBeNull()
	})
})

describe('English blog fields', () => {
	it('saves English only when it has a title and a body', () => {
		expect(englishPostFields({ enTitle: '  ', enContent: 'Body' })).toMatchObject({ enTitle: null, enContent: null, enReadingMinutes: 0 })
		const fields = englishPostFields({ enTitle: 'Hello world', enContent: '## Intro\n\nSome text here.', enSeoKeywords: [' a ', ''] })
		expect(fields.enTitle).toBe('Hello world')
		expect(fields.enExcerpt).toBe('Intro Some text here.')
		expect(fields.enSeoKeywords).toEqual(['a'])
		expect(fields.enReadingMinutes).toBe(1)
	})

	it('requires both English title and body when one is given', () => {
		const base = { title: 'عنوان مقاله', slug: 'post-slug', content: 'متن' }
		expect(blogPostSchema.safeParse({ ...base, enTitle: 'English title' }).success).toBe(false)
		expect(blogPostSchema.safeParse({ ...base, enTitle: 'English title', enContent: 'Body' }).success).toBe(true)
		expect(blogPostSchema.safeParse(base).success).toBe(true)
	})

	it('shows the English text and category name on vigent.me', () => {
		const row = {
			title: 'فارسی', excerpt: null, content: 'متن', seoTitle: null, seoDescription: null, seoKeywords: [], readingMinutes: 3,
			enTitle: 'English', enExcerpt: 'Ex', enContent: 'Body', enSeoTitle: null, enSeoDescription: null, enSeoKeywords: [], enReadingMinutes: 2,
			category: { name: 'هوش مصنوعی', slug: 'ai-guide', nameEn: null },
		}
		expect(localizePost(row, 'en')).toMatchObject({ title: 'English', content: 'Body', readingMinutes: 2, category: { name: 'AI guide' } })
		expect(localizePost(row, 'fa')).toMatchObject({ title: 'فارسی', category: { name: 'هوش مصنوعی' } })
		expect(categoryName({ name: 'x', slug: 'sell-in-chat', nameEn: 'Selling in chat' }, 'en')).toBe('Selling in chat')
	})
})

describe('prices per site', () => {
	it('shows toman on vigent.ir and dollars on vigent.me', () => {
		expect(planPriceLabel({ priceIRR: 29_900_000, priceUSD: 15 }, 'en')).toBe('$15')
		expect(planPriceLabel({ priceIRR: 29_900_000, priceUSD: 15 }, 'fa')).toBe('۲٬۹۹۰٬۰۰۰')
	})

	it('converts the reply price with the Pro plan ratio', () => {
		expect(replyPriceUsd(4000, { priceIRR: 29_900_000, priceUSD: 15 })).toBe(0.002)
		expect(replyPriceUsd(4000, { priceIRR: 0, priceUSD: 15 })).toBe(0)
	})
})

describe('auth redirects per domain', () => {
	it('keeps vigent.me sign-out on panel.vigent.me', async () => {
		process.env.PANEL_ORIGIN = 'https://panel.vigent.ir'
		process.env.PANEL_ORIGIN_EN = 'https://panel.vigent.me'
		const { resolveAuthRedirect } = await import('@/lib/auth/panel-host')
		expect(resolveAuthRedirect('/login', 'https://vigent.ir', 'panel.vigent.me')).toBe('https://panel.vigent.me/login')
		expect(resolveAuthRedirect('/login', 'https://vigent.ir', 'panel.vigent.ir')).toBe('https://panel.vigent.ir/login')
		expect(resolveAuthRedirect('https://evil.example/x', 'https://vigent.ir', 'panel.vigent.me')).toBe('https://panel.vigent.me')
		expect(resolveAuthRedirect('//evil.example', 'https://vigent.ir', 'vigent.me')).toBe('https://panel.vigent.me')
		expect(resolveAuthRedirect('https://panel.vigent.me/overview', 'https://vigent.ir', 'vigent.me')).toBe('https://panel.vigent.me/overview')
	})
})
