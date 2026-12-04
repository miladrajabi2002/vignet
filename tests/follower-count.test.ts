import { describe, expect, it } from 'vitest'
import { compactFollowers } from '@/lib/format'

describe('compactFollowers', () => {
	it('keeps small counts whole', () => {
		expect(compactFollowers(0)).toBe('0')
		expect(compactFollowers(860)).toBe('860')
		expect(compactFollowers(999)).toBe('999')
	})

	it('writes thousands with k and one decimal under 100k', () => {
		expect(compactFollowers(1_000)).toBe('1k')
		expect(compactFollowers(3_100)).toBe('3.1k')
		expect(compactFollowers(12_400)).toBe('12.4k')
		expect(compactFollowers(99_960)).toBe('100k')
		expect(compactFollowers(124_400)).toBe('124k')
	})

	it('moves to M instead of printing 1000k', () => {
		expect(compactFollowers(999_400)).toBe('999k')
		expect(compactFollowers(999_600)).toBe('1M')
		expect(compactFollowers(1_250_000)).toBe('1.3M')
		expect(compactFollowers(12_000_000)).toBe('12M')
	})
})
