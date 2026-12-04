/**
 * Optional Sentry forwarding for server and worker errors.
 *
 * The ErrorLog table stays the source of truth; Sentry is an outside copy that
 * still works when PostgreSQL is the thing that broke, and that alerts, groups
 * repeats and ties each error to the deploy (VIGENT_RELEASE) that caused it.
 *
 * Off unless SENTRY_DSN is set. Only error-level events that passed the
 * storm guard in lib/errors/capture.ts are sent, with the already-redacted
 * metadata, and `dataCollection` turns off every request, user and payload field.
 */
import type * as SentryNode from '@sentry/node'

type SentryReport = {
  source: string
  value: unknown
  message: string
  stack?: string | null
  metadata?: Record<string, unknown>
  workspaceId?: string
}

let sdk: Promise<typeof SentryNode | null> | null = null

// capture.ts redacts secrets, but the ErrorLog metadata may still name the
// person behind an event (OTP identity, IP, phone, email). That stays in our
// own database; it is not sent to a third party.
const PERSONAL_KEY = /^(identity|ip|ipAddress|phone|mobile|email|name|fullName|address|userAgent|ua)$/i

function withoutPersonalData(value: unknown, depth = 0): unknown {
  if (depth > 6 || value === null || typeof value !== 'object') return value
  if (Array.isArray(value)) return value.map((item) => withoutPersonalData(item, depth + 1))
  const out: Record<string, unknown> = {}
  for (const [key, item] of Object.entries(value)) {
    out[key] = PERSONAL_KEY.test(key) ? '[removed]' : withoutPersonalData(item, depth + 1)
  }
  return out
}

function processRole(): string {
  return process.env.VIGENT_PROCESS_ROLE || (process.env.NEXT_RUNTIME ? 'web' : 'node')
}

function loadSentry(): Promise<typeof SentryNode | null> {
  const dsn = process.env.SENTRY_DSN?.trim()
  if (!dsn || process.env.NODE_ENV === 'test') return Promise.resolve(null)
  sdk ??= import('@sentry/node')
    .then((Sentry) => {
      // No default integrations: process-errors.ts already turns uncaught
      // exceptions and rejections into captureError calls, which land here;
      // Sentry's own handlers would report each one twice.
      Sentry.initWithoutDefaultIntegrations({
        dsn,
        release: process.env.VIGENT_RELEASE || process.env.VIGENT_DEPLOYMENT_ID || undefined,
        environment: process.env.SENTRY_ENVIRONMENT || process.env.NODE_ENV || 'production',
        // Sentry 11 collects request data by default. Vigent's events already
        // carry redacted metadata from capture.ts; send nothing else.
        dataCollection: {
          userInfo: false,
          cookies: false,
          httpHeaders: false,
          httpBodies: [],
          urlQueryParams: false,
          graphQL: { document: false, variables: false },
          genAI: { inputs: false, outputs: false },
          mcp: { inputs: false, outputs: false },
          databaseQueryData: false,
          queues: false,
          stackFrameVariables: false,
        },
        integrations: [Sentry.dedupeIntegration()],
        initialScope: { tags: { process: processRole() } },
      })
      return Sentry
    })
    .catch(() => null)
  return sdk
}

export function sentryEnabled(): boolean {
  return Boolean(process.env.SENTRY_DSN?.trim()) && process.env.NODE_ENV !== 'test'
}

/** Fire-and-forget; never throws, never blocks the caller. */
export function reportToSentry(report: SentryReport): void {
  if (!sentryEnabled()) return
  void loadSentry()
    .then((Sentry) => {
      if (!Sentry) return
      Sentry.withScope((scope) => {
        scope.setTag('source', report.source.slice(0, 200))
        if (report.workspaceId) scope.setTag('workspaceId', report.workspaceId)
        if (report.metadata) scope.setContext('metadata', withoutPersonalData(report.metadata) as Record<string, unknown>)
        if (report.value instanceof Error) {
          Sentry.captureException(report.value)
        } else {
          scope.setContext('error', { stack: report.stack ?? null })
          Sentry.captureMessage(`${report.source}: ${report.message}`.slice(0, 1_000), 'error')
        }
      })
    })
    .catch(() => {})
}

/** Give queued events a moment to leave before a worker exits. */
export async function flushSentry(timeoutMs = 2_000): Promise<void> {
  if (!sdk) return
  const Sentry = await sdk
  await Sentry?.flush(timeoutMs).catch(() => false)
}
