import { describe, expect, it } from 'vitest'
import { telegramMarkdownToHtml } from '@/lib/channels/telegram-like'
import { isHumanOwnedConversation } from '@/lib/ai/conversation'
import { getBusinessServiceOptions, getDashboardModules, getDashboardNavigationModules, legacyCapabilities } from '@/lib/verticals/registry'

describe('operator ownership gate', () => {
  it('keeps both handed-off representations under human control', () => {
    expect(isHumanOwnedConversation({ status: 'HANDED_OFF', handedOff: false })).toBe(true)
    expect(isHumanOwnedConversation({ status: 'OPEN', handedOff: true })).toBe(true)
    expect(isHumanOwnedConversation({ status: 'OPEN', handedOff: false })).toBe(false)
  })
})

describe('Telegram response formatting', () => {
  it('converts agent markdown bold to Telegram HTML without changing bullets', () => {
    expect(telegramMarkdownToHtml('- **پلن استارتر:** ۸۹۰,۰۰۰ تومان'))
      .toBe('- <b>پلن استارتر:</b> ۸۹۰,۰۰۰ تومان')
  })

  it('escapes unsafe HTML before adding supported markup', () => {
    expect(telegramMarkdownToHtml('قیمت < ۱۰۰ & **قطعی**'))
      .toBe('قیمت &lt; ۱۰۰ &amp; <b>قطعی</b>')
  })

  it('does not expose Markdown line-break escapes in Telegram', () => {
    expect(telegramMarkdownToHtml('سلام\\\n\\\n**محصول**'))
      .toBe('سلام\n\n<b>محصول</b>')
  })
})

describe('additive business capabilities', () => {
  it('does not remove products when booking is selected', () => {
    const modules = getDashboardModules(legacyCapabilities('COMMERCE', ['رزرو و نوبت‌دهی']))
    expect(modules).toContain('products')
    expect(modules).toContain('appointments')
    expect(modules).toContain('services')
  })

  it('keeps services as a capability without showing a duplicate destination', () => {
    expect(getDashboardModules(legacyCapabilities('APPOINTMENTS'))).toContain('services')
    expect(getDashboardNavigationModules(legacyCapabilities('APPOINTMENTS'))).toContain('appointments')
    expect(getDashboardNavigationModules(legacyCapabilities('APPOINTMENTS'))).not.toContain('services')
  })

  it('reads a retired restaurant profile as a custom business with its other capabilities', () => {
    const modules = getDashboardModules(legacyCapabilities('FOOD', ['مدیریت و فروش در اینستاگرام']))
    expect(modules).toEqual(expect.arrayContaining(['products', 'instagram']))
    expect(modules).not.toContain('menu')
  })

  it('offers every cross-business capability while prioritizing relevant ones', () => {
    const commerce = getBusinessServiceOptions('COMMERCE')
    expect(commerce.map((option) => option.key)).toEqual(expect.arrayContaining(['instagram', 'products', 'services', 'bookings', 'courses', 'support']))
    expect(commerce.map((option) => option.key)).not.toContain('digital-menu')
    expect(commerce[0].recommendedFor).toContain('COMMERCE')
  })
})
