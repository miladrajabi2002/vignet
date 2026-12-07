/**
 * The full report of one Instagram automation, for its report sheet:
 * people per day, the busiest hours, what people wrote when they set it
 * off, the latest people it answered, and the period before for a trend.
 * Read from InstagramAutomationRun and the conversation's messages; the
 * headline totals come from lib/instagram/automation-report.ts.
 */
import { prisma } from '@/lib/prisma'

export interface AutomationReportDay {
  /** YYYY-MM-DD, Tehran time. */
  date: string
  people: number
}

export interface AutomationReportPerson {
  id: string
  username: string | null
  outcome: 'SENT' | 'GATED' | 'FOLLOW_CONFIRMED' | 'FAILED'
  at: string
  conversationId: string | null
  /** What they wrote that set the scenario off, when the message was kept. */
  said: string | null
  /** The first thing they wrote after the answer (within 7 days), if anything. */
  reply: string | null
}

export interface AutomationReportPhrase {
  text: string
  count: number
}

export interface AutomationReportDetail {
  days: AutomationReportDay[]
  /** People per hour of the day (0–23, Tehran time). */
  hours: number[]
  previousPeople: number
  /** What people wrote most often after the scenario answered (whole window). */
  phrases: AutomationReportPhrase[]
  recent: AutomationReportPerson[]
}

const TZ = 'Asia/Tehran'

function tehranDate(date: Date) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(date)
}

export async function getAutomationReportDetail(params: {
  workspaceId: string
  automationId: string
  days?: number
}): Promise<AutomationReportDetail> {
  const days = params.days ?? 30
  const now = Date.now()
  const since = new Date(now - days * 86_400_000)
  const before = new Date(now - 2 * days * 86_400_000)

  // Every day of the window, so quiet days show as empty bars.
  const series: AutomationReportDay[] = []
  for (let i = days - 1; i >= 0; i--) series.push({ date: tehranDate(new Date(now - i * 86_400_000)), people: 0 })
  const detail: AutomationReportDetail = { days: series, hours: Array(24).fill(0), previousPeople: 0, phrases: [], recent: [] }

  try {
    const [daily, hourly, previous, runs, phrases] = await Promise.all([
      prisma.$queryRaw<Array<{ d: string; people: bigint }>>`
        SELECT to_char(("createdAt" AT TIME ZONE 'UTC') AT TIME ZONE ${TZ}, 'YYYY-MM-DD') AS d,
          COUNT(DISTINCT "igUserId") AS people
        FROM "InstagramAutomationRun"
        WHERE "workspaceId" = ${params.workspaceId} AND "automationId" = ${params.automationId}
          AND "createdAt" >= ${since}
        GROUP BY 1`,
      prisma.$queryRaw<Array<{ h: number; people: bigint }>>`
        SELECT EXTRACT(HOUR FROM ("createdAt" AT TIME ZONE 'UTC') AT TIME ZONE ${TZ})::int AS h,
          COUNT(DISTINCT "igUserId") AS people
        FROM "InstagramAutomationRun"
        WHERE "workspaceId" = ${params.workspaceId} AND "automationId" = ${params.automationId}
          AND "createdAt" >= ${since}
        GROUP BY 1`,
      prisma.$queryRaw<Array<{ people: bigint }>>`
        SELECT COUNT(DISTINCT "igUserId") AS people
        FROM "InstagramAutomationRun"
        WHERE "workspaceId" = ${params.workspaceId} AND "automationId" = ${params.automationId}
          AND "createdAt" >= ${before} AND "createdAt" < ${since}`,
      // Each person's latest run, with the message that set it off (their
      // last message up to a few seconds after the run) and the first thing
      // they wrote after the answer.
      prisma.$queryRaw<Array<{
        id: string
        username: string | null
        outcome: AutomationReportPerson['outcome']
        at: Date
        conversationId: string | null
        said: string | null
        reply: string | null
      }>>`
        WITH latest AS (
          SELECT DISTINCT ON ("igUserId") id, "igUserId", outcome, "createdAt", "conversationId",
            MAX("igUsername") OVER (PARTITION BY "igUserId") AS username
          FROM "InstagramAutomationRun"
          WHERE "workspaceId" = ${params.workspaceId} AND "automationId" = ${params.automationId}
            AND "createdAt" >= ${since}
          ORDER BY "igUserId", "createdAt" DESC
        )
        SELECT l.id, l.username, l.outcome::text AS outcome, l."createdAt" AS at, l."conversationId",
          (SELECT m.content FROM "Message" m
            WHERE m."conversationId" = l."conversationId" AND m.role = 'USER'
              AND m."createdAt" <= l."createdAt" + INTERVAL '10 seconds'
              AND m."createdAt" >= l."createdAt" - INTERVAL '10 minutes'
            ORDER BY m."createdAt" DESC LIMIT 1) AS said,
          (SELECT m.content FROM "Message" m
            WHERE m."conversationId" = l."conversationId" AND m.role = 'USER'
              AND m."createdAt" > l."createdAt" + INTERVAL '1 minute'
              AND m."createdAt" < l."createdAt" + INTERVAL '7 days'
            ORDER BY m."createdAt" ASC LIMIT 1) AS reply
        FROM latest l
        ORDER BY l."createdAt" DESC
        LIMIT 15`,
      // What people wrote first after the answer, across the whole window:
      // one reply per person, short texts only (a question, a choice).
      prisma.$queryRaw<Array<{ text: string; n: bigint }>>`
        WITH touch AS (
          SELECT DISTINCT ON ("igUserId") "igUserId", "conversationId", "createdAt"
          FROM "InstagramAutomationRun"
          WHERE "workspaceId" = ${params.workspaceId} AND "automationId" = ${params.automationId}
            AND "createdAt" >= ${since} AND "conversationId" IS NOT NULL
            AND outcome IN ('SENT', 'GATED', 'FOLLOW_CONFIRMED')
          ORDER BY "igUserId", "createdAt" ASC
        ), replies AS (
          SELECT (SELECT m.content FROM "Message" m
            WHERE m."conversationId" = t."conversationId" AND m.role = 'USER'
              AND m."createdAt" > t."createdAt" + INTERVAL '1 minute'
              AND m."createdAt" < t."createdAt" + INTERVAL '7 days'
            ORDER BY m."createdAt" ASC LIMIT 1) AS c
          FROM touch t
        )
        SELECT MIN(btrim(c)) AS text, COUNT(*) AS n
        FROM replies
        WHERE c IS NOT NULL AND length(btrim(c)) BETWEEN 1 AND 80 AND btrim(c) NOT LIKE '[%'
        GROUP BY lower(regexp_replace(translate(btrim(c), 'يك', 'یک'), '\\s+', ' ', 'g'))
        ORDER BY n DESC
        LIMIT 6`,
    ])

    const byDate = new Map(daily.map((row) => [row.d, Number(row.people)]))
    for (const day of series) day.people = byDate.get(day.date) ?? 0
    for (const row of hourly) if (row.h >= 0 && row.h < 24) detail.hours[row.h] = Number(row.people)
    detail.previousPeople = Number(previous[0]?.people ?? 0)
    detail.recent = runs.map((run) => ({
      id: run.id,
      username: run.username,
      outcome: run.outcome,
      at: run.at.toISOString(),
      conversationId: run.conversationId,
      said: run.said ? run.said.slice(0, 240) : null,
      reply: run.reply ? run.reply.slice(0, 240) : null,
    }))
    detail.phrases = phrases.map((row) => ({ text: row.text, count: Number(row.n) }))
  } catch {
    // Before the migration the run table does not exist: an empty report.
  }
  return detail
}
