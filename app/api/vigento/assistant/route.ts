import { NextResponse } from 'next/server'
import { z } from 'zod'
import { getCurrentUser } from '@/lib/session'
import { prisma } from '@/lib/prisma'
import { rateLimit } from '@/lib/ratelimit'
import { getPlatformOpenRouterKey } from '@/lib/ai/openrouter'
import { getPlatformAiConfig, hasPlatformAiBudget } from '@/lib/ai/platform-config'
import { createWorkspaceVigentoContext } from '@/lib/vigento/access'
import { VIGENTO_USER_SKILL_VERSION, vigentoToolLabels } from '@/lib/vigento/profiles'
import { VIGENTO_VOICE_MARK, WorkspaceVigentoRepository } from '@/lib/vigento/workspace-repository'
import { runWorkspaceVigento } from '@/lib/vigento/workspace-agent'
import type { UserActionProposal } from '@/lib/vigento/user-actions'
import { randomUUID } from 'node:crypto'
import { transcribeAudio } from '@/lib/voice/stt'
import { VIGENTO_STT_PREFIX } from '@/lib/voice/stt-sources'

export const dynamic = 'force-dynamic'

const MAX_AUDIO_BYTES = 12 * 1024 * 1024

const textSchema = z.object({
  message: z.string().trim().min(2).max(1000),
  language: z.enum(['fa', 'en']).default('fa'),
  conversationId: z.string().trim().min(8).max(80).nullish(),
}).strict()

const idSchema = z.string().trim().min(8).max(80)

type CurrentUser = NonNullable<Awaited<ReturnType<typeof getCurrentUser>>>

function createRuntime(user: CurrentUser) {
  const context = createWorkspaceVigentoContext(user)
  return { context, repository: new WorkspaceVigentoRepository(context) }
}

async function fallbackAnswer(
  repository: WorkspaceVigentoRepository,
  language: 'fa' | 'en',
): Promise<string> {
  const overview = await repository.getOverview(1)
  const conversationCount = Object.values(overview.conversations)
    .reduce((sum, count) => sum + count, 0)
  return language === 'fa'
    ? `در ۲۴ ساعت اخیر ${conversationCount.toLocaleString('fa-IR')} گفتگو و ${overview.messages.toLocaleString('fa-IR')} پیام ثبت شده است. ${overview.activeAppointments.toLocaleString('fa-IR')} رزرو فعال دارید و هزینهٔ ثبت‌شدهٔ AI ${overview.ai.chargedToman.toLocaleString('fa-IR')} تومان بوده است.`
    : `In the last 24 hours, ${conversationCount} conversations and ${overview.messages} messages were recorded. You have ${overview.activeAppointments} active bookings, and recorded AI cost was ${overview.ai.chargedToman} toman.`
}

function failureCode(error: unknown): string {
  const value = error instanceof Error ? error.message : 'VIGENTO_FAILED'
  return /^[A-Z0-9_]+$/.test(value) ? value.slice(0, 80) : 'VIGENTO_FAILED'
}

/**
 * GET                     → the owner's conversations («گفتگوهای قبلی»)
 * GET ?conversationId=…   → that conversation's messages
 */
export async function GET(request: Request) {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401 })
  const { repository } = createRuntime(user)
  const conversationId = new URL(request.url).searchParams.get('conversationId')
  if (conversationId) {
    const id = idSchema.safeParse(conversationId)
    if (!id.success) return NextResponse.json({ error: 'INVALID' }, { status: 400 })
    const messages = await repository.loadMessages(id.data)
    if (!messages.length) return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 })
    return NextResponse.json({ conversationId: id.data, messages })
  }
  return NextResponse.json({ conversations: await repository.listConversations() })
}

/** DELETE ?conversationId=… removes one conversation; without it, all of them. */
export async function DELETE(request: Request) {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401 })
  const { repository } = createRuntime(user)
  const conversationId = new URL(request.url).searchParams.get('conversationId')
  if (conversationId) {
    const id = idSchema.safeParse(conversationId)
    if (!id.success) return NextResponse.json({ error: 'INVALID' }, { status: 400 })
    const deleted = await repository.deleteConversation(id.data)
    return NextResponse.json({ ok: deleted }, { status: deleted ? 200 : 404 })
  }
  await repository.clearHistory()
  return NextResponse.json({ ok: true })
}

type ParsedInput =
  | { ok: true; message: string; language: 'fa' | 'en'; conversationId: string | null; voice: boolean }
  | { ok: false; response: NextResponse }

/** A typed question (JSON) or a voice question (multipart, transcribed here). */
async function readInput(request: Request, user: CurrentUser): Promise<ParsedInput> {
  const type = request.headers.get('content-type') ?? ''
  if (!type.includes('multipart/form-data')) {
    const parsed = textSchema.safeParse(await request.json().catch(() => null))
    if (!parsed.success) return { ok: false, response: NextResponse.json({ error: 'INVALID' }, { status: 400 }) }
    return { ok: true, message: parsed.data.message, language: parsed.data.language, conversationId: parsed.data.conversationId ?? null, voice: false }
  }

  const form = await request.formData().catch(() => null)
  const audio = form?.get('audio')
  const language = form?.get('language') === 'en' ? 'en' : 'fa'
  const rawConversation = form?.get('conversationId')
  const conversation = typeof rawConversation === 'string' && rawConversation ? idSchema.safeParse(rawConversation) : null
  if (!(audio instanceof Blob) || audio.size === 0) return { ok: false, response: NextResponse.json({ error: 'NO_AUDIO' }, { status: 400 }) }
  if (audio.size > MAX_AUDIO_BYTES) return { ok: false, response: NextResponse.json({ error: 'TOO_LARGE' }, { status: 413 }) }
  if (conversation && !conversation.success) return { ok: false, response: NextResponse.json({ error: 'INVALID' }, { status: 400 }) }
  if (!(await rateLimit(`stt:${user.workspaceId}`, 30, 60))) {
    return { ok: false, response: NextResponse.json({ error: 'RATE_LIMIT' }, { status: 429 }) }
  }
  try {
    const text = await transcribeAudio({
      audio: Buffer.from(await audio.arrayBuffer()),
      mime: audio.type || 'audio/webm',
      filename: 'vigento.webm',
      workspaceId: user.workspaceId,
      language,
      idempotencyKey: `${VIGENTO_STT_PREFIX}${randomUUID()}`,
    })
    const message = text.replace(/\s+/g, ' ').trim().slice(0, 1000)
    if (message.length < 2) return { ok: false, response: NextResponse.json({ error: 'EMPTY_TRANSCRIPT' }, { status: 422 }) }
    return { ok: true, message, language, conversationId: conversation?.success ? conversation.data : null, voice: true }
  } catch (error) {
    const code = error instanceof Error ? error.message : 'STT_FAILED'
    if (code === 'NO_CREDIT') return { ok: false, response: NextResponse.json({ error: 'NO_CREDIT' }, { status: 402 }) }
    if (code === 'PLATFORM_AI_NOT_CONFIGURED') return { ok: false, response: NextResponse.json({ error: 'AI_UNAVAILABLE' }, { status: 503 }) }
    console.error('[vigento/assistant] transcription failed:', error)
    return { ok: false, response: NextResponse.json({ error: 'STT_FAILED' }, { status: 500 }) }
  }
}

export async function POST(request: Request) {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401 })
  if (!(await rateLimit(`vigento-assistant:${user.workspaceId}:${user.id}`, 8, 60))) {
    return NextResponse.json({ error: 'RATE_LIMIT' }, { status: 429 })
  }
  const input = await readInput(request, user)
  if (!input.ok) return input.response

  const startedAt = Date.now()
  const { context, repository } = createRuntime(user)
  const { message, language, voice } = input
  // An unknown or foreign id starts a fresh conversation rather than leaking one.
  const history = await repository.loadHistory(18, input.conversationId)
  const conversationId = await repository.saveMessage('USER', voice ? `${VIGENTO_VOICE_MARK}${message}` : message, input.conversationId)

  const reply = async (answer: string, extra: { tools?: string[]; source: string; modelAlias?: string; proposals?: UserActionProposal[] }) => {
    await repository.saveMessage('ASSISTANT', answer, conversationId)
    return NextResponse.json({
      conversationId,
      // The transcript of a voice question, so the chat shows what was heard.
      question: { content: message, voice },
      answer,
      tools: extra.tools ?? [],
      source: extra.source,
      modelAlias: extra.modelAlias,
      skillVersion: VIGENTO_USER_SKILL_VERSION,
      // Confirmation cards: drafted only, nothing has changed yet.
      proposals: extra.proposals ?? [],
    })
  }

  const answerWithFallback = async (code: string) => {
    const answer = await fallbackAnswer(repository, language)
    await prisma.vigentoRun.create({
      data: {
        workspaceId: user.workspaceId,
        status: 'FAILED',
        skillVersion: VIGENTO_USER_SKILL_VERSION,
        toolNames: [],
        principalKind: context.kind,
        durationMs: Date.now() - startedAt,
        failureCode: code,
      },
    }).catch(() => null)
    return reply(answer, { source: 'facts', tools: vigentoToolLabels(['get_workspace_overview'], language) })
  }

  if (!getPlatformOpenRouterKey()) return answerWithFallback('PLATFORM_AI_NOT_CONFIGURED')

  try {
    const config = await getPlatformAiConfig()
    if (!(await hasPlatformAiBudget(config))) return answerWithFallback('PLATFORM_AI_BUDGET_REACHED')

    const result = await runWorkspaceVigento({ repository, language, history, message })
    await Promise.all([
      prisma.usageLog.create({
        data: {
          workspaceId: user.workspaceId,
          type: 'VIGENTO_ASSISTANT',
          model: result.providerModel,
          promptTokens: result.usage.promptTokens,
          completionTokens: result.usage.completionTokens,
          reasoningTokens: result.usage.reasoningTokens,
          cachedTokens: result.usage.cachedTokens,
          providerRequestId: result.usage.providerRequestId,
          cost: result.usage.costUSD,
        },
      }).catch(() => null),
      prisma.vigentoRun.create({
        data: {
          workspaceId: user.workspaceId,
          status: 'SUCCEEDED',
          modelAlias: result.modelAlias,
          skillVersion: VIGENTO_USER_SKILL_VERSION,
          toolNames: result.toolNames,
          principalKind: context.kind,
          durationMs: Date.now() - startedAt,
        },
      }).catch(() => null),
    ])
    return reply(result.answer, {
      source: 'ai',
      modelAlias: result.modelAlias,
      tools: vigentoToolLabels(result.toolNames, language),
      proposals: result.proposals,
    })
  } catch (error) {
    return answerWithFallback(failureCode(error))
  }
}
