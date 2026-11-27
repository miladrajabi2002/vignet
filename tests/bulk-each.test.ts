import { describe, expect, it } from 'vitest'
import { runEach } from '@/lib/bulk-each'

describe('runEach', () => {
  it('splits items into ok and failed, counting throws as failures', async () => {
    const result = await runEach([1, 2, 3, 4, 5], async (n) => {
      if (n === 4) throw new Error('boom')
      return n % 2 === 1
    })
    expect(result.ok.sort()).toEqual([1, 3, 5])
    expect(result.failed.sort()).toEqual([2, 4])
  })

  it('never runs more than the concurrency cap at once', async () => {
    let running = 0
    let peak = 0
    await runEach(Array.from({ length: 12 }, (_, i) => i), async () => {
      running++
      peak = Math.max(peak, running)
      await new Promise((resolve) => setTimeout(resolve, 5))
      running--
      return true
    }, 3)
    expect(peak).toBeLessThanOrEqual(3)
  })

  it('handles an empty list', async () => {
    expect(await runEach([], async () => true)).toEqual({ ok: [], failed: [] })
  })
})
