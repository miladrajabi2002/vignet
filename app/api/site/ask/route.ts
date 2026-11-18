import { NextResponse } from 'next/server'
import { z } from 'zod'
import { prisma } from '@/lib/prisma'
import { rateLimit } from '@/lib/ratelimit'
import { startChat } from '@/lib/ai/chat-engine'
import { getClientIp } from '@/lib/security/request-ip'
import { createPublicConversationToken, verifyPublicConversationToken } from '@/lib/security/public-conversation'
import { resolveSiteAgentId, siteVoiceEnabled } from '@/lib/marketing/site-agent'
import { randomUUID } from 'node:crypto'
import { transcribeAudio } from '@/lib/voice/stt'
import { SITE_ASK_STT_PREFIX } from '@/lib/voice/stt-sources'
import { prefixSseEvent } from '@/lib/ai/sse-prefix'

/**
 * «از ویجنت بپرس» on the public homepage. The same chat engine as the site
 * widget, pinned to Vigent's own agent and to Vigent's own pages, so the
 * homepage does not depend on that widget's domain list. A voice question
 * (multipart `audio`) is transcribed first; the transcript comes back in the
 * X-Vigent-Transcript header and the reply streams as text.
 */
export const dynamic = 'force-dynamic'

const MAX_AUDIO_BYTES = 6 * 1024 * 1024
const textSchema = z.object({
  message: z.string().trim().min(1).max(1000),
  conversationId: z.string().max(80).nullish(),
  conversationToken: z.string().max(128).nullish(),
})

function json(body: unknown, status = 200, headers?: Record<string, string>) {
  return NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store', ...headers } })
}

/** Restore the visitor's conversation after a reload (token-checked). */
export async function GET(req: Request) {
  const agentId = await resolveSiteAgentId()
  if (!agentId) return json({ error: 'UNAVAILABLE' }, 503)
  const url = new URL(req.url)
  // What the chat may offer: the mic follows the site agent's widget switch.
  if (url.searchParams.has('config')) return json({ voice: await siteVoiceEnabled(agentId) })
  const conversationId = url.searchParams.get('conversationId')
  const token = req.headers.get('x-vigent-conversation-token')
  if (!conversationId || !verifyPublicConversationToken('widget', conversationId, agentId, token)) {
    return json({ error: 'FORBIDDEN' }, 403)
  }
  const conversation = await prisma.conversation.findFirst({
    where: { id: conversationId, agentId, channel: 'WEB_WIDGET' },
    select: { messages: { orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: 40, select: { id: true, role: true, content: true } } },
  })
  if (!conversation) return json({ error: 'NOT_FOUND' }, 404)
  return json({
    messages: conversation.messages.reverse().flatMap((message) =>
      message.role === 'USER' || message.role === 'ASSISTANT'
        ? [{ id: message.id, role: message.role === 'USER' ? 'user' : 'assistant', content: message.content }]
        : [],
    ),
  })
}

export async function POST(req: Request) {
  // Only Vigent's own pages talk to this endpoint.
  const site = req.headers.get('sec-fetch-site')
  if (site && site !== 'same-origin') return json({ error: 'FORBIDDEN_ORIGIN' }, 403)
  const agentId = await resolveSiteAgentId()
  if (!agentId) return json({ error: 'UNAVAILABLE' }, 503)

  const ip = getClientIp(req.headers)
  if (!(await rateLimit(`site-ask:${ip}`, 12, 60, { failClosed: true }))) return json({ error: 'RATE_LIMIT' }, 429)
  if (!(await rateLimit('site-ask:daily', Number(process.env.SITE_ASK_DAILY_CAP || 2000), 86_400, { failClosed: true }))) {
    return json({ error: 'RATE_LIMIT' }, 429)
  }

  const agent = await prisma.agent.findUnique({
    where: { id: agentId },
    select: {
      id: true, workspaceId: true, active: true, systemPrompt: true, language: true, model: true, temperature: true,
      maxTokens: true, fallbackMessage: true, handoffEnabled: true, handoffMessage: true, handoffKeywords: true,
      promptConfig: true, roleTemplate: true, requireCustomerInfo: true, customerInfoPrompt: true,
      productAccessEnabled: true, orderTrackingEnabled: true,
    },
  })
  if (!agent?.active) return json({ error: 'UNAVAILABLE' }, 503)

  let message: string
  let conversationId: string | null | undefined
  let conversationToken: string | null | undefined
  let transcript: string | null = null
  if ((req.headers.get('content-type') ?? '').includes('multipart/form-data')) {
    const form = await req.formData().catch(() => null)
    const audio = form?.get('audio')
    if (!(audio instanceof Blob) || audio.size === 0) return json({ error: 'NO_AUDIO' }, 400)
    if (audio.size > MAX_AUDIO_BYTES) return json({ error: 'TOO_LARGE' }, 413)
    if (!(await siteVoiceEnabled(agent.id))) return json({ error: 'VOICE_DISABLED' }, 403)
    if (!(await rateLimit(`site-ask-voice:${ip}`, 6, 60, { failClosed: true }))) return json({ error: 'RATE_LIMIT' }, 429)
    conversationId = typeof form?.get('conversationId') === 'string' ? String(form?.get('conversationId')) : null
    conversationToken = typeof form?.get('conversationToken') === 'string' ? String(form?.get('conversationToken')) : null
    try {
      transcript = (await transcribeAudio({
        audio: Buffer.from(await audio.arrayBuffer()),
        mime: audio.type || 'audio/webm',
        filename: 'site-voice.webm',
        workspaceId: agent.workspaceId,
        agentId: agent.id,
        idempotencyKey: `${SITE_ASK_STT_PREFIX}${randomUUID()}`,
      })).replace(/\s+/g, ' ').trim().slice(0, 1000)
    } catch (error) {
      console.error('[site/ask] transcription failed:', error)
      return json({ error: 'STT_FAILED' }, 502)
    }
    if (transcript.length < 2) return json({ error: 'EMPTY_TRANSCRIPT' }, 422)
    message = transcript
  } else {
    const parsed = textSchema.safeParse(await req.json().catch(() => null))
    if (!parsed.success) return json({ error: 'INVALID' }, 400)
    message = parsed.data.message
    conversationId = parsed.data.conversationId
    conversationToken = parsed.data.conversationToken
  }

  const authorizedConversationId = conversationId && verifyPublicConversationToken('widget', conversationId, agent.id, conversationToken)
    ? conversationId
    : undefined

  const result = await startChat({
    workspaceId: agent.workspaceId,
    // G-2: on the homepage the agent only talks and can hand the chat to
    // support; it never reads a catalog or an order here.
    agent: {
      ...agent,
      productAccessEnabled: false,
      orderTrackingEnabled: false,
      promptConfig: (agent.promptConfig ?? null) as Parameters<typeof startChat>[0]['agent']['promptConfig'],
    },
    message,
    conversationId: authorizedConversationId,
    channel: 'WEB_WIDGET',
  })
  if ('error' in result) {
    const status = result.error === 'AI_UNAVAILABLE' ? 503 : result.error === 'OPERATOR_ACTIVE' ? 409 : result.error === 'PLAN_BLOCKED' || result.error === 'NO_CREDIT' ? 402 : 400
    return json({ error: result.error }, status)
  }

  return new Response(transcript ? prefixSseEvent(result.stream, { type: 'transcript', text: transcript }) : result.stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Vigent-Conversation-Token': createPublicConversationToken('widget', result.conversationId, agent.id),
    },
  })
}
