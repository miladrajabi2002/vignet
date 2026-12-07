import 'dotenv/config'
import { Worker } from 'bullmq'
import { QUEUE_NAMES, createQueueConnection } from '@/lib/queue/connection'
import { processIngestion } from '@/lib/knowledge/ingest'
import { processProductEmbed } from '@/lib/products/catalog'
import { processSummary } from '@/lib/conversations/summary'
import { processImprovement } from '@/lib/improvement/review'
import { prisma } from '@/lib/prisma'
import { processNotification } from '@/lib/notifications/notify'
import { handleInbound, handleInstagramGlobalInbound } from '@/lib/channels/handler'
import { processCampaign } from '@/lib/campaigns/process'
import { processWooWebhookBatch } from '@/lib/integrations/woocommerce'
import { startScheduler } from '@/worker/scheduler'
import { captureError } from '@/lib/errors/capture'
import { installProcessErrorObservers } from '@/lib/observability/process-errors'
import { flushSentry } from '@/lib/observability/sentry'

/**
 * Standalone BullMQ worker. Run with: npm run worker
 * Processes knowledge ingestion, product re-embedding, conversation summaries,
 * and notification jobs. Also runs the node-cron scheduler for periodic tasks.
 */

const connection = createQueueConnection()
const improvementWorker = new Worker(QUEUE_NAMES.improvement, async (job) => {
  await processImprovement(job.data)
}, { connection, concurrency: 2 })
installProcessErrorObservers('worker')

const ingestionWorker = new Worker(
  QUEUE_NAMES.ingestion,
  async (job) => {
    console.log(`[worker] ingestion job ${job.id}`)
    await processIngestion(job.data)
  },
  { connection, concurrency: 2 },
)

const productWorker = new Worker(
  QUEUE_NAMES.productEmbed,
  async (job) => {
    console.log(`[worker] product-embed job ${job.id}`)
    await processProductEmbed(job.data)
  },
  { connection, concurrency: 2 },
)

const summaryWorker = new Worker(
  QUEUE_NAMES.conversationSummary,
  async (job) => {
    console.log(`[worker] summary job ${job.id}`)
    await processSummary(job.data)
  },
  { connection, concurrency: 2 },
)

const notificationWorker = new Worker(
  QUEUE_NAMES.notifications,
  async (job) => {
    console.log(`[worker] notification job ${job.id}`)
    await processNotification(job.data)
  },
  { connection, concurrency: 4 },
)

const inboundWorker = new Worker(
  QUEUE_NAMES.inboundMessage,
  async (job) => {
    console.log(`[worker] inbound-message job ${job.id}`)
    const data = job.data as {
      global?: 'INSTAGRAM'
      unified?: boolean
      type?: Parameters<typeof handleInbound>[0]
      token?: string
      body: unknown
    }
    // Global Meta webhooks (signature already verified at the route) carry no
    // per-channel token — they demux to the owning tenant inside the handler.
    if (data.global === 'INSTAGRAM') {
      await handleInstagramGlobalInbound(data.body, data.unified)
    } else if (data.type && data.token) {
      await handleInbound(data.type, data.token, data.body)
    }
  },
  // Each job may hold an LLM round-trip — allow real parallelism.
  { connection, concurrency: 8 },
)

const campaignWorker = new Worker(
  QUEUE_NAMES.campaigns,
  async (job) => {
    console.log(`[worker] campaign job ${job.id}`)
    await processCampaign(job.data)
  },
  // Provider calls are rate-limited inside the processor. One campaign per
  // worker avoids bursts and keeps per-recipient ordering predictable.
  { connection, concurrency: 1 },
)

const wooWebhookWorker = new Worker(
  QUEUE_NAMES.wooWebhook,
  async (job) => {
    console.log(`[worker] woo-webhook job ${job.id}`)
    await processWooWebhookBatch(job.data)
  },
  { connection, concurrency: 3 },
)

for (const [name, w] of [
  ['improvement', improvementWorker],
  ['ingestion', ingestionWorker],
  ['product-embed', productWorker],
  ['summary', summaryWorker],
  ['notifications', notificationWorker],
  ['inbound-message', inboundWorker],
  ['campaigns', campaignWorker],
  ['woo-webhook', wooWebhookWorker],
] as const) {
  w.on('failed', (job, err) => {
    if (name === 'improvement' && job && job.attemptsMade >= (job.opts.attempts ?? 1)) {
      void prisma.improvementRun.updateMany({ where: { id: job.data.runId, status: { in: ['QUEUED', 'RUNNING'] } }, data: { status: 'ERROR', error: 'WORKER_FAILED' } }).catch(() => {})
    }
    captureError(`worker:${name}:job-failed`, err, {
      metadata: { jobId: job?.id, attemptsMade: job?.attemptsMade },
    })
  })
  w.on('error', (error) => {
    captureError(`worker:${name}:runtime`, error)
  })
}

const stopScheduler = startScheduler()

console.log('[worker] started — listening for jobs')

// Prefer `node --import tsx worker/index.ts` (see package.json) over the
// `tsx` CLI: the CLI wrapper gives the child ~60 ms to acknowledge a SIGINT
// and SIGKILLs it otherwise, so a worker whose event loop is momentarily busy
// dies mid-job instead of draining. (A loop frozen outright — e.g. the old
// emoji regex — is killed either way; that was fixed at the source.)
// Graceful close waits for active jobs; the deadline stays under pm2's
// kill_timeout (60 s) so we exit on our own terms, not by SIGKILL.
const SHUTDOWN_DEADLINE_MS = 50_000
let shuttingDown = false
async function shutdown(signal: NodeJS.Signals) {
  if (shuttingDown) return
  shuttingDown = true
  console.log(`[worker] ${signal} — shutting down, waiting for active jobs…`)
  setTimeout(() => {
    console.error('[worker] graceful shutdown timed out — exiting with jobs still active')
    process.exit(1)
  }, SHUTDOWN_DEADLINE_MS).unref()
  stopScheduler()
  await Promise.all([
    improvementWorker.close(),
    ingestionWorker.close(),
    productWorker.close(),
    summaryWorker.close(),
    notificationWorker.close(),
    inboundWorker.close(),
    campaignWorker.close(),
    wooWebhookWorker.close(),
  ])
  await flushSentry()
  process.exit(0)
}
process.on('SIGTERM', () => void shutdown('SIGTERM'))
process.on('SIGINT', () => void shutdown('SIGINT'))
