import { prisma } from '@/lib/prisma'

const replyMinutesCache = new Map<string, { minutes: number | null; at: number }>()

/**
 * How long this business's people usually take to answer a handed-off chat:
 * the median minutes from the handoff to the first person-written reply over
 * the last 30 days, rounded up to a friendly step. Null with fewer than three
 * answered handoffs or when the median is over eight hours (no promise then).
 */
export async function typicalHumanReplyMinutes(workspaceId: string): Promise<number | null> {
        const cached = replyMinutesCache.get(workspaceId)
        if (cached && Date.now() - cached.at < 3_600_000) return cached.minutes
        const since = new Date(Date.now() - 30 * 86_400_000)
        const alerts = await prisma.handoffAlert.findMany({
                where: { workspaceId, createdAt: { gte: since } },
                orderBy: { createdAt: 'desc' },
                take: 40,
                select: { conversationId: true, createdAt: true },
        })
        let minutes: number | null = null
        if (alerts.length >= 3) {
                const replies = await prisma.message.findMany({
                        where: {
                                conversationId: { in: alerts.map((alert) => alert.conversationId) },
                                role: 'ASSISTANT',
                                createdAt: { gte: since },
                                metadata: { path: ['operator'], equals: true },
                        },
                        orderBy: { createdAt: 'asc' },
                        select: { conversationId: true, createdAt: true },
                })
                const waits = alerts.flatMap((alert) => {
                        const first = replies.find((reply) => reply.conversationId === alert.conversationId && reply.createdAt > alert.createdAt)
                        return first ? [(first.createdAt.getTime() - alert.createdAt.getTime()) / 60_000] : []
                }).sort((a, b) => a - b)
                if (waits.length >= 3) {
                        const median = waits[Math.floor(waits.length / 2)]
                        const steps = [5, 10, 15, 20, 30, 45, 60, 90, 120, 180, 240, 360, 480]
                        minutes = steps.find((step) => median <= step) ?? null
                }
        }
        replyMinutesCache.set(workspaceId, { minutes, at: Date.now() })
        return minutes
}
