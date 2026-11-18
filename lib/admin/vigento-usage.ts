import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { PERSIAN_DATE_LOCALE } from '@/lib/localized-date'
import { resolveSiteAgentId } from '@/lib/marketing/site-agent'
import { adminVisibleWorkspaceSql } from '@/lib/admin/reporting-scope'
import { VIGENTO_VOICE_MARK } from '@/lib/vigento/workspace-repository'
import { SITE_ASK_STT_PREFIX, VIGENTO_STT_PREFIX } from '@/lib/voice/stt-sources'

/**
 * How Vigent's own assistant is used, for the owner dashboard:
 *  - the homepage «از ویجنت بپرس» chat (Vigent's site agent on WEB_WIDGET),
 *  - Vigento in the business panel (WorkspaceVigentoThread/Message + VigentoRun).
 * Voice turns are told apart by the STT idempotency key prefix (homepage) and
 * by the stored voice mark (panel).
 */

const TZ = process.env.DASHBOARD_TZ || 'Asia/Tehran'

export type VigentoUsageDay = { key: string; label: string; homepage: number; panel: number }

export type VigentoUsageReport = {
  days: number
  series: VigentoUsageDay[]
  homepage: {
    available: boolean
    conversations: number
    questions: number
    engaged: number
    voice: number
    handedOff: number
    costUSD: number
    recent: { conversationId: string; question: string; at: Date }[]
  }
  panel: {
    questions: number
    conversations: number
    workspaces: number
    voice: number
    runs: number
    failed: number
    avgSeconds: number
    costUSD: number
    tools: { name: string; count: number }[]
    top: { workspaceId: string; name: string; questions: number }[]
  }
}

function dayKey(date: Date): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(date)
}

function dayLabel(date: Date): string {
  return new Intl.DateTimeFormat(PERSIAN_DATE_LOCALE, { timeZone: TZ, month: 'short', day: 'numeric' }).format(date)
}

const DAY_SQL = (column: Prisma.Sql) => Prisma.sql`to_char(date_trunc('day', (${column} AT TIME ZONE 'UTC') AT TIME ZONE ${TZ}), 'YYYY-MM-DD')`

export async function getVigentoUsageReport(days = 30): Promise<VigentoUsageReport> {
  const since = new Date(Date.now() - days * 86_400_000)
  const siteAgentId = await resolveSiteAgentId().catch(() => null)
  const visible = adminVisibleWorkspaceSql(Prisma.sql`t."workspaceId"`)
  const voiceLike = `${VIGENTO_VOICE_MARK}%`

  const homepageWhere = siteAgentId
    ? Prisma.sql`c."agentId" = ${siteAgentId} AND c.channel = 'WEB_WIDGET' AND c."isPlayground" = false AND c."deletedAt" IS NULL`
    : Prisma.sql`false`

  const [
    homeTotals,
    homeDaily,
    homeVoice,
    homeCost,
    homeRecent,
    panelTotals,
    panelDaily,
    runTotals,
    toolRows,
    panelCost,
    topRows,
  ] = await Promise.all([
    prisma.$queryRaw<{ conversations: bigint; handed: bigint; questions: bigint; engaged: bigint }[]>`
      SELECT count(DISTINCT c.id) AS conversations,
             count(DISTINCT c.id) FILTER (WHERE c."handedOff") AS handed,
             count(m.id) AS questions,
             (SELECT count(*) FROM (
                SELECT m2."conversationId" FROM "Message" m2 JOIN "Conversation" c ON c.id = m2."conversationId"
                WHERE ${homepageWhere} AND m2.role = 'USER' AND m2."createdAt" >= ${since}
                GROUP BY 1 HAVING count(*) >= 2) e) AS engaged
      FROM "Message" m JOIN "Conversation" c ON c.id = m."conversationId"
      WHERE ${homepageWhere} AND m.role = 'USER' AND m."createdAt" >= ${since}`,
    prisma.$queryRaw<{ d: string; n: bigint }[]>`
      SELECT ${DAY_SQL(Prisma.sql`m."createdAt"`)} AS d, count(*) AS n
      FROM "Message" m JOIN "Conversation" c ON c.id = m."conversationId"
      WHERE ${homepageWhere} AND m.role = 'USER' AND m."createdAt" >= ${since}
      GROUP BY 1`,
    prisma.usageLog.count({ where: { type: 'STT', date: { gte: since }, idempotencyKey: { startsWith: SITE_ASK_STT_PREFIX } } }),
    siteAgentId
      ? prisma.$queryRaw<{ cost: number | null }[]>`
          SELECT sum(u.cost)::float AS cost FROM "UsageLog" u
          WHERE u."agentId" = ${siteAgentId} AND u.date >= ${since}
            AND (u."idempotencyKey" LIKE ${`${SITE_ASK_STT_PREFIX}%`}
              OR u."conversationId" IN (SELECT c.id FROM "Conversation" c WHERE ${homepageWhere}))`
      : Promise.resolve([{ cost: 0 }]),
    prisma.$queryRaw<{ conversationId: string; content: string; at: Date }[]>`
      SELECT DISTINCT ON (m."conversationId") m."conversationId", m.content, m."createdAt" AS at
      FROM "Message" m JOIN "Conversation" c ON c.id = m."conversationId"
      WHERE ${homepageWhere} AND m.role = 'USER' AND m."createdAt" >= ${since}
      ORDER BY m."conversationId", m."createdAt" ASC`,
    prisma.$queryRaw<{ questions: bigint; voice: bigint; workspaces: bigint }[]>`
      SELECT count(*) AS questions,
             count(*) FILTER (WHERE m.content LIKE ${voiceLike}) AS voice,
             count(DISTINCT t."workspaceId") AS workspaces
      FROM "WorkspaceVigentoMessage" m JOIN "WorkspaceVigentoThread" t ON t.id = m."threadId"
      WHERE m.role = 'USER' AND m."createdAt" >= ${since} AND ${visible}`,
    prisma.$queryRaw<{ d: string; n: bigint }[]>`
      SELECT ${DAY_SQL(Prisma.sql`m."createdAt"`)} AS d, count(*) AS n
      FROM "WorkspaceVigentoMessage" m JOIN "WorkspaceVigentoThread" t ON t.id = m."threadId"
      WHERE m.role = 'USER' AND m."createdAt" >= ${since} AND ${visible}
      GROUP BY 1`,
    prisma.$queryRaw<{ runs: bigint; failed: bigint; avg_ms: number | null; threads: bigint }[]>`
      SELECT count(*) AS runs,
             count(*) FILTER (WHERE t.status = 'FAILED') AS failed,
             avg(t."durationMs")::float AS avg_ms,
             (SELECT count(*) FROM "WorkspaceVigentoThread" t WHERE t."createdAt" >= ${since} AND ${visible}) AS threads
      FROM "VigentoRun" t
      WHERE t."createdAt" >= ${since} AND ${visible}`,
    prisma.$queryRaw<{ name: string; n: bigint }[]>`
      SELECT tool AS name, count(*) AS n
      FROM "VigentoRun" t, unnest(t."toolNames") AS tool
      WHERE t."createdAt" >= ${since} AND ${visible}
      GROUP BY 1 ORDER BY 2 DESC LIMIT 6`,
    prisma.$queryRaw<{ cost: number | null }[]>`
      SELECT sum(t.cost)::float AS cost FROM "UsageLog" t
      WHERE t.date >= ${since} AND ${visible}
        AND (t.type = 'VIGENTO_ASSISTANT' OR (t.type = 'STT' AND t."idempotencyKey" LIKE ${`${VIGENTO_STT_PREFIX}%`}))`,
    prisma.$queryRaw<{ workspaceId: string; name: string; n: bigint }[]>`
      SELECT t."workspaceId", w.name, count(*) AS n
      FROM "WorkspaceVigentoMessage" m
      JOIN "WorkspaceVigentoThread" t ON t.id = m."threadId"
      JOIN "Workspace" w ON w.id = t."workspaceId"
      WHERE m.role = 'USER' AND m."createdAt" >= ${since} AND ${visible}
      GROUP BY 1, 2 ORDER BY 3 DESC LIMIT 5`,
  ])

  const homeByDay = new Map(homeDaily.map((row) => [row.d, Number(row.n)]))
  const panelByDay = new Map(panelDaily.map((row) => [row.d, Number(row.n)]))
  const series: VigentoUsageDay[] = []
  for (let i = days - 1; i >= 0; i--) {
    const date = new Date(Date.now() - i * 86_400_000)
    const key = dayKey(date)
    series.push({ key, label: dayLabel(date), homepage: homeByDay.get(key) ?? 0, panel: panelByDay.get(key) ?? 0 })
  }

  const home = homeTotals[0]
  const panel = panelTotals[0]
  const runs = runTotals[0]
  return {
    days,
    series,
    homepage: {
      available: Boolean(siteAgentId),
      conversations: Number(home?.conversations ?? 0),
      questions: Number(home?.questions ?? 0),
      engaged: Number(home?.engaged ?? 0),
      voice: homeVoice,
      handedOff: Number(home?.handed ?? 0),
      costUSD: homeCost[0]?.cost ?? 0,
      recent: homeRecent
        .sort((a, b) => b.at.getTime() - a.at.getTime())
        .slice(0, 6)
        .map((row) => ({ conversationId: row.conversationId, question: row.content.slice(0, 140), at: row.at })),
    },
    panel: {
      questions: Number(panel?.questions ?? 0),
      conversations: Number(runs?.threads ?? 0),
      workspaces: Number(panel?.workspaces ?? 0),
      voice: Number(panel?.voice ?? 0),
      runs: Number(runs?.runs ?? 0),
      failed: Number(runs?.failed ?? 0),
      avgSeconds: runs?.avg_ms ? runs.avg_ms / 1000 : 0,
      costUSD: panelCost[0]?.cost ?? 0,
      tools: toolRows.map((row) => ({ name: row.name, count: Number(row.n) })),
      top: topRows.map((row) => ({ workspaceId: row.workspaceId, name: row.name, questions: Number(row.n) })),
    },
  }
}
