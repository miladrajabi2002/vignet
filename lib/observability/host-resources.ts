/**
 * Host resource watchdog: catch a filling disk, exhausted RAM/swap or a
 * growing inbound backlog BEFORE customers notice. The worker samples every
 * few minutes (worker/scheduler.ts) and alerts once per problem per cooldown.
 *
 * RAM uses /proc/meminfo MemAvailable — `os.freemem()` counts the page cache
 * as used and would cry wolf on every Linux box.
 */
import { readFile, statfs } from 'fs/promises'

export const HOST_THRESHOLDS = {
  diskPct: 90,
  diskCriticalPct: 95,
  memAvailablePct: 10,
  swapUsedPct: 80,
  inboundWaiting: 200,
  inboundOldestMin: 5,
} as const

export type HostSample = {
  disk: { pct: number; freeGb: number } | null
  mem: { availablePct: number; availableMb: number; swapUsedPct: number; swapUsedMb: number } | null
  inbound: { waiting: number; failed: number; oldestWaitingMs: number | null } | null
}

export type HostProblem = {
  /** Stable key for alert dedupe. */
  key: 'disk' | 'disk-critical' | 'memory' | 'swap' | 'inbound-backlog'
  message: string
}

export function parseMeminfo(text: string): HostSample['mem'] {
  const kb = (name: string) => {
    const m = new RegExp(`^${name}:\\s+(\\d+)\\s+kB`, 'm').exec(text)
    return m ? Number(m[1]) : null
  }
  const total = kb('MemTotal')
  const available = kb('MemAvailable')
  if (!total || available === null) return null
  const swapTotal = kb('SwapTotal') ?? 0
  const swapFree = kb('SwapFree') ?? 0
  const swapUsed = Math.max(0, swapTotal - swapFree)
  return {
    availablePct: (available / total) * 100,
    availableMb: Math.round(available / 1024),
    swapUsedPct: swapTotal > 0 ? (swapUsed / swapTotal) * 100 : 0,
    swapUsedMb: Math.round(swapUsed / 1024),
  }
}

export async function sampleHost(readInbound?: () => Promise<HostSample['inbound']>): Promise<HostSample> {
  let disk: HostSample['disk'] = null
  try {
    const fs = await statfs('/')
    const total = fs.blocks * fs.bsize
    const free = fs.bavail * fs.bsize
    disk = { pct: total > 0 ? ((total - free) / total) * 100 : 0, freeGb: free / 1024 ** 3 }
  } catch {
    disk = null
  }
  const mem = await readFile('/proc/meminfo', 'utf8').then(parseMeminfo).catch(() => null)
  const inbound = readInbound ? await readInbound().catch(() => null) : null
  return { disk, mem, inbound }
}

const pct = (n: number) => `${Math.round(n)}%`

export function hostProblems(sample: HostSample, t = HOST_THRESHOLDS): HostProblem[] {
  const out: HostProblem[] = []
  const { disk, mem, inbound } = sample
  if (disk && disk.pct >= t.diskCriticalPct) {
    out.push({ key: 'disk-critical', message: `Disk CRITICAL: ${pct(disk.pct)} used, ${disk.freeGb.toFixed(1)} GB free — PostgreSQL/Redis writes and deploys will start failing` })
  } else if (disk && disk.pct >= t.diskPct) {
    out.push({ key: 'disk', message: `Disk at ${pct(disk.pct)}, ${disk.freeGb.toFixed(1)} GB free` })
  }
  if (mem && mem.availablePct < t.memAvailablePct) {
    out.push({ key: 'memory', message: `RAM nearly exhausted: ${mem.availableMb} MB available (${pct(mem.availablePct)})` })
  }
  if (mem && mem.swapUsedPct >= t.swapUsedPct) {
    out.push({ key: 'swap', message: `Swap at ${pct(mem.swapUsedPct)} (${mem.swapUsedMb} MB) — the server is short on RAM and slowing down` })
  }
  if (inbound) {
    const oldestMin = inbound.oldestWaitingMs === null ? 0 : inbound.oldestWaitingMs / 60_000
    if (inbound.waiting >= t.inboundWaiting || oldestMin >= t.inboundOldestMin) {
      out.push({
        key: 'inbound-backlog',
        message: `Inbound message backlog: ${inbound.waiting} waiting, oldest ${Math.round(oldestMin)} min — customers are waiting for replies (worker down, stuck or too slow)`,
      })
    }
  }
  return out
}
