/**
 * Consecutive provider failures (moved from chat-engine.ts): after a streak
 * the owner is notified and the failing conversations go to an operator.
 */
import { getRedis } from '@/lib/redis'
import { notifyWorkspace } from '@/lib/notifications/create'

// ─ A4: consecutive provider-failure escalation ──────────────────────────────
// A single failed completion answers with the fallback text. But consecutive
// failures (provider outage, bad platform key, exhausted daily budget) must
// surface to the workspace owner AND hand the current conversation to an
// operator so customers do not keep receiving the apology text forever.
const PROVIDER_FAILURE_STREAK_WINDOW_S = 30 * 60
const PROVIDER_FAILURE_STREAK_THRESHOLD = 3
const providerFailureStreakKey = (workspaceId: string) => `provider-fail-streak:${workspaceId}`

export async function resetProviderFailureStreak(workspaceId: string): Promise<void> {
        await getRedis().del(providerFailureStreakKey(workspaceId)).catch(() => {})
}

export async function trackProviderFailureStreak(workspaceId: string): Promise<number | null> {
        try {
                const redis = getRedis()
                const key = providerFailureStreakKey(workspaceId)
                const streak = await redis.incr(key)
                if (streak === 1) await redis.expire(key, PROVIDER_FAILURE_STREAK_WINDOW_S).catch(() => {})
                if (streak < PROVIDER_FAILURE_STREAK_THRESHOLD) return null
                if (streak === PROVIDER_FAILURE_STREAK_THRESHOLD) {
                        void notifyWorkspace({
                                workspaceId,
                                type: 'SYSTEM',
                                title: 'خطای پیوسته در سرویس هوش مصنوعی',
                                body: `در ۳۰ دقیقه اخیر ${streak} پاسخ با خطای سرویس هوش مصنوعی مواجه شد.`,
                                link: '/conversations',
                        }).catch(() => {})
                }
                return streak
        } catch (e) {
                console.error('[chat-engine] failure streak tracking failed:', e)
                return null
        }
}
