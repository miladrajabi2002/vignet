import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * Every search field has one look, written once in app/globals.css
 * (`.search-field`, `.search-row`; owner's picks S1, D-A). A page's own CSS
 * that reshapes its search loses or wins by selector weight, which is how
 * the payments search ended up a pill on phones while the inbox's was not.
 */
const SHAPE = /(?:^|[;{\s])(border-radius|border|background(?:-color)?|box-shadow|height|min-height)\s*:/
const SEARCH_SELECTOR = /search-field|search-box|search-row|type=['"]?search/

function cssFiles(dir: string): string[] {
	return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
		const path = join(dir, entry.name)
		if (entry.isDirectory()) return entry.name === 'node_modules' ? [] : cssFiles(path)
		return entry.name.endsWith('.css') ? [path] : []
	})
}

/** Innermost `selector { body }` pairs, comments dropped. */
function rules(css: string): { selector: string; body: string }[] {
	const clean = css.replace(/\/\*[\s\S]*?\*\//g, '')
	return [...clean.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((match) => ({ selector: match[1].trim(), body: match[2] }))
}

/** A selector that only excludes search fields (`:not(.search-field)`) does not style them. */
function targetsSearch(selector: string): boolean {
	return SEARCH_SELECTOR.test(selector.replace(/:not\((?:[^()]|\([^()]*\))*\)/g, ''))
}

describe('search field rules', () => {
	it('only app/globals.css shapes a search field', () => {
		const offenders = ['app', 'components']
			.flatMap(cssFiles)
			.filter((file) => file !== join('app', 'globals.css'))
			.flatMap((file) =>
				rules(readFileSync(file, 'utf8'))
					.filter((rule) => targetsSearch(rule.selector) && SHAPE.test(rule.body))
					.map((rule) => `${file}: ${rule.selector.replace(/\s+/g, ' ')}`),
			)
		expect(offenders).toEqual([])
	})

	it('globals.css holds the phone row, the desktop height and one solid fill', () => {
		const css = readFileSync(join('app', 'globals.css'), 'utf8')
		expect(css).toMatch(/\.search-row input\.search-field/)
		expect(css).toMatch(/--search-fill:\s*#ebebea/)
		const shared = rules(css).find((rule) => rule.selector.startsWith('input.search-field,'))
		expect(shared?.body).toMatch(/background:\s*var\(--search-fill\)/)
	})

	it('lists that put their search on the page colour on phones use .search-row', () => {
		for (const file of [
			'components/payments/payments-search-form.tsx',
			'components/dashboard/conversation-filters.tsx',
			'components/crm/contacts-view.tsx',
			'components/services/service-catalog.tsx',
		]) {
			expect(readFileSync(file, 'utf8'), file).toMatch(/className="[^"]*\bsearch-row\b/)
		}
	})
})
