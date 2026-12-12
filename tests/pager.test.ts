import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { pageWindow } from '@/components/ui/pager'

/** The one pager rail (owner's pick PG-A): seven slots, so the row never shifts. */
describe('pageWindow', () => {
	it('lists every page up to seven', () => {
		expect(pageWindow(1, 1)).toEqual([1])
		expect(pageWindow(2, 3)).toEqual([1, 2, 3])
		expect(pageWindow(7, 7)).toEqual([1, 2, 3, 4, 5, 6, 7])
	})

	it('keeps seven slots at the start, middle and end of a long list', () => {
		expect(pageWindow(1, 51)).toEqual([1, 2, 3, 4, 5, 'gap', 51])
		expect(pageWindow(4, 51)).toEqual([1, 2, 3, 4, 5, 'gap', 51])
		expect(pageWindow(5, 51)).toEqual([1, 'gap', 4, 5, 6, 'gap', 51])
		expect(pageWindow(48, 51)).toEqual([1, 'gap', 47, 48, 49, 50, 51])
		expect(pageWindow(51, 51)).toEqual([1, 'gap', 47, 48, 49, 50, 51])
		for (let page = 1; page <= 51; page++) expect(pageWindow(page, 51)).toHaveLength(7)
		for (let page = 1; page <= 8; page++) expect(pageWindow(page, 8)).toHaveLength(7)
	})

	it('always includes the current page', () => {
		for (let page = 1; page <= 30; page++) expect(pageWindow(page, 30)).toContain(page)
	})
})

describe('one pager', () => {
	it('the console and the improvement center draw the shared rail', () => {
		for (const file of ['app/(app)/admin/(dash)/ui.tsx', 'components/agents/improvement-center.tsx', 'components/ui/pagination.tsx']) {
			expect(readFileSync(file, 'utf8'), file).toContain('<Pager')
		}
	})
})
