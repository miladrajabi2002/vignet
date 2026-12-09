import { describe, expect, it, vi } from 'vitest'
import { scrollBoxTo } from '@/lib/scroll-box'

describe('scrollBoxTo', () => {
  it('uses Element.scrollTo when the engine has it', () => {
    const scrollTo = vi.fn()
    const el = { scrollTo, scrollTop: 0 } as unknown as Element
    scrollBoxTo(el, 120, 'smooth')
    expect(scrollTo).toHaveBeenCalledWith({ top: 120, behavior: 'smooth' })
  })

  it('falls back to scrollTop when scrollTo is missing (old WebViews, crawlers)', () => {
    const el = { scrollTop: 0 } as unknown as Element
    expect(() => scrollBoxTo(el, 300)).not.toThrow()
    expect(el.scrollTop).toBe(300)
  })

  it('falls back to scrollTop when scrollTo rejects the options form', () => {
    const el = {
      scrollTop: 0,
      scrollTo: () => {
        throw new TypeError('Failed to execute scrollTo')
      },
    } as unknown as Element
    scrollBoxTo(el, 50)
    expect(el.scrollTop).toBe(50)
  })

  it('ignores a missing element', () => {
    expect(() => scrollBoxTo(null, 10)).not.toThrow()
  })
})
