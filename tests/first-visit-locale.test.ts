import { describe, expect, it } from 'vitest'
import { firstVisitLocaleScript } from '@/lib/marketing/language-preference'

function run({ path = '/', userAgent = 'Mozilla/5.0 (Windows NT 10.0) Chrome/130', languages = ['en-US'], timeZone = 'UTC', cookie = '' } = {}) {
  const replaced: string[] = []
  const doc = { cookie }
  const location = { hostname: 'vigent.me', pathname: path, search: '', hash: '', replace: (url: string) => replaced.push(url) }
  const navigator = { userAgent, languages, language: languages[0], webdriver: false }
  const Intl = { DateTimeFormat: () => ({ resolvedOptions: () => ({ timeZone }) }) }
  new Function('location', 'document', 'navigator', 'Intl', firstVisitLocaleScript)(location, doc, navigator, Intl)
  return replaced
}

describe('first-visit language redirect', () => {
  it('sends a first-time visitor outside Iran to the English homepage', () => {
    expect(run()).toEqual(['/en'])
  })

  it('never redirects crawlers, so the Persian homepage stays indexable', () => {
    expect(run({ userAgent: 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)' })).toEqual([])
    expect(run({ userAgent: 'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; bingbot/2.0)' })).toEqual([])
  })

  it('keeps Persian for a Persian browser abroad and for visitors in Iran', () => {
    expect(run({ languages: ['fa-IR', 'en'] })).toEqual([])
    expect(run({ timeZone: 'Asia/Tehran' })).toEqual([])
  })

  it('follows a saved choice', () => {
    expect(run({ cookie: 'vigent_locale=en', languages: ['fa'] })).toEqual(['/en'])
    expect(run({ cookie: 'vigent_locale=fa' })).toEqual([])
  })

  it('leaves every other page alone', () => {
    expect(run({ path: '/pricing' })).toEqual([])
  })
})
