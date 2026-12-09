import { describe, expect, it } from 'vitest'
import { guessLocale } from '@/lib/locale-guess'

describe('new account language', () => {
  it('is Persian on an Iranian device clock, even behind a VPN abroad', () => {
    expect(guessLocale({ timeZone: 'Asia/Tehran', languages: ['en-US'] })).toBe('fa')
    expect(guessLocale({ timeZone: 'Asia/Kabul', languages: ['en-US'] })).toBe('fa')
  })

  it('is Persian for a Persian browser abroad', () => {
    expect(guessLocale({ timeZone: 'Europe/Berlin', languages: ['fa-IR', 'en'] })).toBe('fa')
  })

  it('is English for everyone else', () => {
    expect(guessLocale({ timeZone: 'Europe/London', languages: ['en-GB'] })).toBe('en')
    expect(guessLocale({ timeZone: null, languages: null })).toBe('en')
  })
})
