import { describe, expect, it } from 'vitest'
import { hostProblems, parseMeminfo } from '@/lib/observability/host-resources'

const MEMINFO = `MemTotal:        7937024 kB
MemFree:          957440 kB
MemAvailable:    3260416 kB
SwapTotal:       4194300 kB
SwapFree:        2345000 kB
`

describe('host resource watchdog', () => {
  it('reads MemAvailable, not MemFree', () => {
    const mem = parseMeminfo(MEMINFO)!
    expect(Math.round(mem.availablePct)).toBe(41)
    expect(Math.round(mem.swapUsedPct)).toBe(44)
  })

  it('flags disk at 90% and escalates at 95%', () => {
    const base = { mem: parseMeminfo(MEMINFO), inbound: { waiting: 0, failed: 0, oldestWaitingMs: null } }
    expect(hostProblems({ ...base, disk: { pct: 89, freeGb: 4 } })).toEqual([])
    expect(hostProblems({ ...base, disk: { pct: 90.4, freeGb: 3.6 } }).map((p) => p.key)).toEqual(['disk'])
    expect(hostProblems({ ...base, disk: { pct: 96, freeGb: 1.5 } }).map((p) => p.key)).toEqual(['disk-critical'])
  })

  it('flags low RAM, heavy swap and a stale inbound queue', () => {
    const keys = hostProblems({
      disk: { pct: 50, freeGb: 19 },
      mem: { availablePct: 5, availableMb: 400, swapUsedPct: 90, swapUsedMb: 3700 },
      inbound: { waiting: 3, failed: 0, oldestWaitingMs: 6 * 60_000 },
    }).map((p) => p.key)
    expect(keys).toEqual(['memory', 'swap', 'inbound-backlog'])
  })
})
