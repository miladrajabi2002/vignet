/**
 * Per-Instagram-account send breaker.
 *
 * Meta answers a burst of rejected sends with its anti-spam action block
 * (code 368), and every further send while blocked extends it. In Dec 2026 a
 * comment→DM campaign failed ~2,000 sends a day (dead threads, closed 24h
 * windows) until Meta blocked the account, and each failure was logged on its
 * own while nobody was told the account was in trouble.
 *
 * The breaker trips when:
 *   • Meta returns code 368 (cooldown 30 min, doubling per strike up to 6 h)
 *     — pauses every scenario send of the account, or
 *   • ≥ STORM_MIN_FAILURES comment-scenario sends are REJECTED BY META in a
 *     10-minute window and at least STORM_FAIL_RATIO of that window's comment
 *     sends failed (cooldown 15 min, doubling up to 1 h) — pauses comment
 *     scenarios only; DM/story keyword replies keep working.
 * A healthy account has ~0 failures per window, so the ratio rule does not
 * pause it for a handful of single-customer problems. Our own failures (DB
 * down, a bug) never count: they would wrongly blame Meta.
 *
 * While tripped, matching sends are skipped and counted. Each trip raises ONE
 * error (ErrorLog + Sentry) and ONE owner notification; when the pause ends,
 * one warning says how many messages went unanswered. Redis down → fail open.
 */
import { getRedis } from '@/lib/redis'
import { notifyWorkspace } from '@/lib/notifications/create'
import { captureError, captureWarning } from '@/lib/errors/capture'
import {
  isInstagram24hWindowError,
  isInstagramActionBlockedError,
  isInstagramCommentGoneError,
  isInstagramThreadUnavailableError,
  isTemporaryDeliveryError,
} from '@/lib/channels/delivery-errors'

const WINDOW_SEC = 10 * 60
export const STORM_MIN_FAILURES = 25
export const STORM_FAIL_RATIO = 0.8
const BLOCK_BASE_MIN = 30
const STORM_BASE_MIN = 15
const MAX_BLOCK_PAUSE_MIN = 6 * 60
const MAX_STORM_PAUSE_MIN = 60
const STRIKE_TTL_SEC = 24 * 60 * 60

export type SendPauseReason = 'action_blocked' | 'failure_storm'
export type SendPause = { until: number; reason: SendPauseReason }

const key = (channelId: string, part: string) => `ig:send-guard:${channelId}:${part}`

/**
 * The active pause that applies to this send, or null when it may proceed.
 * A failure-storm pause only holds comment scenarios. When no pause is
 * active and sends were skipped by the one that just ended, logs that once.
 */
export async function instagramSendPause(
  channelId: string,
  opts?: { isComment?: boolean; workspaceId?: string },
): Promise<SendPause | null> {
  try {
    const redis = getRedis()
    const raw = await redis.get(key(channelId, 'pause'))
    const pause = raw ? (JSON.parse(raw) as SendPause) : null
    if (pause && pause.until > Date.now()) {
      if (pause.reason === 'action_blocked' || opts?.isComment !== false) return pause
      return null
    }
    if (opts?.workspaceId) {
      const skipped = Number((await redis.getdel(key(channelId, 'skipped'))) ?? 0)
      if (skipped > 0) {
        captureWarning('instagram:send-guard:resumed', `Instagram sends resumed; ${skipped} scenario message(s) were skipped during the pause`, {
          workspaceId: opts.workspaceId,
          metadata: { channelId, skipped },
        })
      }
    }
    return null
  } catch {
    return null
  }
}

/** A send Meta refused — as opposed to our own failure (DB, a bug). */
export function isProviderRejection(error: unknown): boolean {
  return (
    isInstagramActionBlockedError(error) ||
    isInstagram24hWindowError(error) ||
    isInstagramThreadUnavailableError(error) ||
    isInstagramCommentGoneError(error) ||
    isTemporaryDeliveryError(error) ||
    /^INSTAGRAM \S+ failed \(\d{3}/.test(error instanceof Error ? error.message : String(error ?? ''))
  )
}

/** Count a send skipped during a pause; reported with the next trip. */
export async function noteInstagramSendSkipped(channelId: string): Promise<void> {
  try {
    const redis = getRedis()
    const k = key(channelId, 'skipped')
    await redis.incr(k)
    await redis.expire(k, STRIKE_TTL_SEC)
  } catch {
    // best effort
  }
}

/** Strip Meta's opaque per-request blobs so alerts stay readable. */
function shortError(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error ?? '')
  return message
    .replace(/"sentry_block_data"\s*:\s*"[^"]*"/g, '"sentry_block_data":"…"')
    .replace(/"fbtrace_id"\s*:\s*"[^"]*"/g, '"fbtrace_id":"…"')
    .slice(0, 400)
}

export function pauseMinutes(reason: SendPauseReason, priorStrikes: number): number {
  const blocked = reason === 'action_blocked'
  const base = blocked ? BLOCK_BASE_MIN : STORM_BASE_MIN
  return Math.min(base * 2 ** Math.max(0, priorStrikes), blocked ? MAX_BLOCK_PAUSE_MIN : MAX_STORM_PAUSE_MIN)
}

export function isFailureStorm(failed: number, sent: number): boolean {
  return failed >= STORM_MIN_FAILURES && failed / Math.max(1, failed + sent) >= STORM_FAIL_RATIO
}

/**
 * Record the outcome of one scenario execution for this account and trip the
 * breaker when the account is in trouble. Never throws.
 */
export async function recordInstagramSendResult(args: {
  channelId: string
  workspaceId: string
  automationId?: string
  /** Comment scenario? Only those feed the failure-storm rule. */
  isComment: boolean
  ok: boolean
  error?: unknown
}): Promise<void> {
  try {
    const blocked = !args.ok && isInstagramActionBlockedError(args.error)
    // Our own failures never count; DM/story sends only matter for a 368.
    if (!blocked && (!args.isComment || (!args.ok && !isProviderRejection(args.error)))) return
    const redis = getRedis()
    // 368s from DM/story sends also land in the window; harmless, since a
    // 368 trips the breaker on its own anyway.
    const windowKey = key(args.channelId, `w:${Math.floor(Date.now() / 1000 / WINDOW_SEC)}`)
    const results = await redis
      .multi()
      .hincrby(windowKey, args.ok ? 'ok' : 'fail', 1)
      .expire(windowKey, WINDOW_SEC * 2)
      .hgetall(windowKey)
      .exec()
    if (args.ok) return

    const stats = (results?.[2]?.[1] ?? {}) as Record<string, string>
    const failed = Number(stats.fail ?? 0)
    const sent = Number(stats.ok ?? 0)
    const reason: SendPauseReason | null = blocked
      ? 'action_blocked'
      : args.isComment && isFailureStorm(failed, sent)
        ? 'failure_storm'
        : null
    if (!reason) return

    const priorStrikes = Number((await redis.get(key(args.channelId, 'strikes'))) ?? 0)
    const minutes = pauseMinutes(reason, priorStrikes)
    const until = Date.now() + minutes * 60_000
    const claimed = await redis.set(
      key(args.channelId, 'pause'),
      JSON.stringify({ until, reason } satisfies SendPause),
      'EX',
      minutes * 60,
      'NX',
    )
    if (claimed !== 'OK') return // already paused — this incident was reported
    await redis.multi().incr(key(args.channelId, 'strikes')).expire(key(args.channelId, 'strikes'), STRIKE_TTL_SEC).exec()
    const skippedBefore = Number((await redis.getdel(key(args.channelId, 'skipped'))) ?? 0)

    // Stable message so Sentry groups every trip into one issue per reason;
    // the account and counts ride in metadata/tags.
    captureError('instagram:send-guard', new Error(`Instagram sends paused: ${reason}`), {
      workspaceId: args.workspaceId,
      metadata: {
        channelId: args.channelId,
        automationId: args.automationId,
        reason,
        pauseMinutes: minutes,
        pausedUntil: new Date(until).toISOString(),
        strike: priorStrikes + 1,
        windowFailed: failed,
        windowSent: sent,
        skippedDuringPreviousPause: skippedBefore,
        lastError: shortError(args.error),
      },
    })

    const body =
      reason === 'action_blocked'
        ? `متا به‌خاطر حجم بالای ارسال، اکانت اینستاگرام را موقتاً محدود کرده (ضدِ اسپم). برای اینکه محدودیت طولانی‌تر نشود، ارسال خودکار سناریوها ${minutes} دقیقه متوقف شد و بعد خودکار ادامه پیدا می‌کند. اگر کمپین کامنت پرحجمی فعال است، تعداد پیام‌های آن را کم کنید.`
        : `در ۱۰ دقیقهٔ گذشته اینستاگرام ${failed} پیام سناریوهای کامنت را نپذیرفت (فقط ${sent} موفق). برای جلوگیری از محدود شدن اکانت توسط متا، ارسال خودکار برای کامنت‌ها ${minutes} دقیقه متوقف شد و بعد خودکار ادامه پیدا می‌کند. پاسخ دایرکت‌ها ادامه دارد.`
    await notifyWorkspace({
      workspaceId: args.workspaceId,
      type: 'CHANNEL_DOWN',
      title: 'ارسال خودکار اینستاگرام موقتاً متوقف شد',
      body,
      link: '/instagram',
    }).catch(() => {})
  } catch (e) {
    console.error('[instagram:send-guard] record failed:', e instanceof Error ? e.message : e)
  }
}
