import { describe, expect, it } from 'vitest'
import { isEmojiOnly } from '@/lib/instagram/emoji'

describe('isEmojiOnly', () => {
  it.each(['🔥', '🔥 ❤️', '👍🏽', '👨‍👩‍👧‍👦', '🇮🇷', '1️⃣', '☕️'])('accepts %s', (value) => {
    expect(isEmojiOnly(value)).toBe(true)
  })

  it.each(['', 'hello', '🔥 عالیه', '123', '#', 'سلام ❤️', '️'])('rejects %s', (value) => {
    expect(isEmojiOnly(value)).toBe(false)
  })

  it('accepts long emoji runs and skin-toned ZWJ sequences', () => {
    expect(isEmojiOnly('❤️'.repeat(200))).toBe(true)
    expect(isEmojiOnly('👩🏽‍💻 🙏🏻🙏🏻 ❤️‍🔥')).toBe(true)
  })

  // Regression: ~90 «❤️» followed by text froze the worker (catastrophic
  // backtracking) until the BullMQ job stalled out.
  it('rejects a long emoji run followed by text without backtracking', () => {
    const value = `${'❤️'.repeat(90)}خیلی مبارکمون باشه ${'❤️'.repeat(60)}`
    const started = performance.now()
    expect(isEmojiOnly(value)).toBe(false)
    expect(performance.now() - started).toBeLessThan(50)
  })
})
