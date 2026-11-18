import { describe, expect, it, vi } from 'vitest'

const host = vi.hoisted(() => ({ value: 'vigent.ir' }))
vi.mock('next/headers', () => ({ headers: async () => new Headers({ host: host.value }) }))

import robots from '@/app/robots'

describe('robots product media access', () => {
	it('names each domain\'s own sitemap', async () => {
		host.value = 'vigent.me'
		expect((await robots()).sitemap).toBe('https://vigent.me/sitemap.xml')
		host.value = 'vigent.ir'
		expect((await robots()).sitemap).toBe('https://vigent.ir/sitemap.xml')
	})

	it('allows public product images while keeping the rest of /api blocked', async () => {
		const metadata = await robots()
		const rules = Array.isArray(metadata.rules) ? metadata.rules : [metadata.rules]
		const wildcardRule = rules.find(
			(rule) => !Array.isArray(rule.userAgent) && rule.userAgent === '*',
		)

		expect(wildcardRule).toBeDefined()
		expect(wildcardRule?.allow).toContain('/api/uploads/products/')
		expect(wildcardRule?.disallow).toContain('/api')
	})
})
