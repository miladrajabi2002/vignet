import { NextResponse } from 'next/server'
import { z } from 'zod'
import { prisma } from '@/lib/prisma'
import { customerUnseenCount, markCustomerSeen } from '@/lib/conversations/seen'
import { clearTyping, readTyping } from '@/lib/conversations/typing'
import { rateLimit } from '@/lib/ratelimit'
import { startChat } from '@/lib/ai/chat-engine'
import { normalizeChatLinkSettings, normalizeSourceKey } from '@/lib/chat-link/config'
import { tagConversationSource } from '@/lib/chat-link/stats'
import { resolveCustomerIdentificationPolicy } from '@/lib/customer-identification-policy'
import { toEnglishDigits } from '@/lib/phone'
import { getClientIp } from '@/lib/security/request-ip'
import {
        createPublicConversationToken,
        verifyPublicConversationToken,
} from '@/lib/security/public-conversation'
import { transcribeAudio } from '@/lib/voice/stt'
import { prefixSseEvent } from '@/lib/ai/sse-prefix'

type Params = { params: Promise<{ slug: string }> }

const bodySchema = z.object({
        message: z.string().min(1).max(4000),
        conversationId: z.string().nullish(),
        conversationToken: z.string().max(128).nullish(),
        // Pre-chat lead form (sent with the first message when lead capture is on).
        visitorName: z.string().max(60).nullish(),
        visitorPhone: z.string().max(30).nullish(),
        // Tracking link the visitor arrived through (`/c/slug?src=ig`), first message only.
        source: z.string().max(24).nullish(),
})

// A voice question arrives as multipart `audio` (no `message`), like the
// widget's: transcribed on the business's credit and answered as text.
const MAX_AUDIO_BYTES = 6 * 1024 * 1024

type ParsedBody = z.infer<typeof bodySchema> & { audio?: Blob }

async function readBody(req: Request): Promise<ParsedBody | null> {
        if ((req.headers.get('content-type') ?? '').includes('multipart/form-data')) {
                const form = await req.formData().catch(() => null)
                const audio = form?.get('audio')
                if (!(audio instanceof Blob) || audio.size === 0) return null
                const field = (name: string) => {
                        const value = form?.get(name)
                        return typeof value === 'string' && value ? value : null
                }
                const parsed = bodySchema.omit({ message: true }).safeParse({
                        conversationId: field('conversationId'),
                        conversationToken: field('conversationToken'),
                        visitorName: field('visitorName'),
                        visitorPhone: field('visitorPhone'),
                        source: field('source'),
                })
                return parsed.success ? { ...parsed.data, message: '', audio } : null
        }
        const parsed = bodySchema.safeParse(await req.json().catch(() => null))
        return parsed.success ? parsed.data : null
}

/**
 * GET — fetch the persisted message history for a conversation.
 *
 * This lets the public /c/[slug] page restore the transcript after a refresh
 * or a tab close (the client stores a local copy too, but this is the source
 * of truth — works across devices and survives localStorage being cleared).
 *
 * Query: ?conversationId=<cuid>
 * Returns: { messages: [{ id, role: 'USER'|'ASSISTANT', content }] }
 */
export async function GET(req: Request, props: Params) {
        const params = await props.params
        const url = new URL(req.url)
        const conversationId = url.searchParams.get('conversationId')
        const conversationToken = req.headers.get('x-vigent-conversation-token')
        if (!conversationId) {
                return NextResponse.json({ error: 'INVALID' }, { status: 400 })
        }
        if (!verifyPublicConversationToken('chat-link', conversationId, params.slug, conversationToken)) {
                return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 })
        }

        // Resolve the chat link → its agent, then verify the conversation belongs
        // to that agent (so a visitor can't read another link's messages by
        // guessing a conversationId).
        const link = await prisma.chatLink.findUnique({
                where: { slug: params.slug },
                select: { id: true, agentId: true },
        })
        if (!link) {
                return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 })
        }

        const conversation = await prisma.conversation.findFirst({
                where: {
                        id: conversationId,
                        agentId: link.agentId,
                        channel: 'CHAT_LINK',
                },
                select: {
                        id: true,
                        messages: {
                                orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
                                take: 100,
                                select: {
                                        id: true,
                                        role: true,
                                        content: true,
                                        createdAt: true,
                                },
                        },
                },
        })
        if (!conversation) {
                return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 })
        }
        // The page polls with `seen=1` only while it is visible, so what this
        // answer carries is on the customer's screen: the operator's second tick.
        const newest = conversation.messages[0]
        if (url.searchParams.get('seen') === '1' && newest) {
                void markCustomerSeen(conversation.id, newest.createdAt).catch(() => {})
        }

        const messages = conversation.messages
                .reverse()
                .filter((m) => m.role !== 'SYSTEM')
                .map((m) => ({
                        id: m.id,
                        role: m.role === 'USER' ? 'user' : 'assistant',
                        // Keep product markers so rich cards survive a reload.
                        content: m.content,
                }))

        // How many of the customer's latest messages still show one tick.
        const [unseen, typing] = await Promise.all([
                customerUnseenCount(conversation.id).catch(() => null),
                readTyping(conversation.id),
        ])
        return NextResponse.json({ messages, ...(unseen === null ? {} : { unseen }), operatorTyping: typing.operator })
}

// Public standalone chat page (/c/[slug]) — same engine as the web widget but
// addressed by slug, so the agent id never appears in the shareable URL.
export async function POST(req: Request, props: Params) {
        const params = await props.params
        const ip = getClientIp(req.headers)

        // Public endpoint → fail closed if Redis is down (an open limiter here lets
        // anyone drain the workspace's OpenRouter credit).
        const allowed = await rateLimit(`chatlink:${params.slug}:${ip}`, 20, 60, {
                failClosed: true,
        })
        if (!allowed) {
                return NextResponse.json({ error: 'RATE_LIMIT' }, { status: 429 })
        }

        const body = await readBody(req)
        if (!body) {
                return NextResponse.json({ error: 'INVALID' }, { status: 400 })
        }
        if (body.audio && body.audio.size > MAX_AUDIO_BYTES) {
                return NextResponse.json({ error: 'TOO_LARGE' }, { status: 413 })
        }
        const parsed = { data: body }
        const authorizedConversationId = parsed.data.conversationId && verifyPublicConversationToken(
                'chat-link',
                parsed.data.conversationId,
                params.slug,
                parsed.data.conversationToken,
        )
                ? parsed.data.conversationId
                : undefined

        const link = await prisma.chatLink.findUnique({
                where: { slug: params.slug },
                select: {
                        enabled: true,
                        settings: true,
                        agent: {
                                select: {
                                        id: true,
                                        workspaceId: true,
                                        active: true,
                                        systemPrompt: true,
                                        language: true,
                                        model: true,
                                        temperature: true,
                                        maxTokens: true,
                                        fallbackMessage: true,
                                        handoffEnabled: true,
                                        handoffMessage: true,
                                        handoffKeywords: true,
                                        promptConfig: true,
                                        roleTemplate: true,
                                        requireCustomerInfo: true,
                                        customerInfoPrompt: true,
                                        productAccessEnabled: true,
                                        orderTrackingEnabled: true,
                                },
                        },
                },
        })
        if (!link || !link.enabled || !link.agent.active) {
                return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 })
        }
        const agent = link.agent

        // Per-agent daily ceiling as a second abuse backstop (IP keys are spoofable
        // behind some proxies). Shares the widget cap env knob.
        const dailyCap = Number(process.env.WIDGET_DAILY_MESSAGE_CAP || 1000)
        const underDailyCap = await rateLimit(`chatlink-daily:${agent.id}`, dailyCap, 86_400, {
                failClosed: true,
        })
        if (!underDailyCap) {
                return NextResponse.json({ error: 'RATE_LIMIT' }, { status: 429 })
        }

        // Only trust the lead fields when the owner actually enabled the form.
        const settings = normalizeChatLinkSettings(link.settings)
        const identificationPolicy = resolveCustomerIdentificationPolicy(settings, agent)

        // ── Server-side lead-capture enforcement (FIRST MESSAGE ONLY) ─────────
        // When the workspace has turned on "require name + phone", the FIRST
        // message of a new conversation must carry a valid visitorName +
        // visitorPhone (sent from the pre-chat lead form). Subsequent messages
        // in an EXISTING conversation don't need to resend the lead fields —
        // the conversation already has a linked Contact. We gate on
        // `!conversationId` so follow-up messages are never rejected with
        // LEAD_REQUIRED (which was the bug: message 2+ failed because the
        // client only sends lead fields on the first message).
        if (
                identificationPolicy.leadCapture &&
                identificationPolicy.leadCaptureRequired &&
                !authorizedConversationId
        ) {
                const vName = (parsed.data.visitorName ?? '').trim()
                const vPhone = (parsed.data.visitorPhone ?? '').trim()
                const phoneDigits = toEnglishDigits(vPhone).replace(/\D/g, '')
                if (vName.length < 2 || phoneDigits.length < 10) {
                        return NextResponse.json({ error: 'LEAD_REQUIRED' }, { status: 400 })
                }
        }

        // Voice: only when the owner left «پیام صوتی» on for this link.
        let message = parsed.data.message
        let transcript: string | null = null
        if (parsed.data.audio) {
                if (!settings.voiceInput) {
                        return NextResponse.json({ error: 'VOICE_DISABLED' }, { status: 403 })
                }
                if (!(await rateLimit(`chatlink-voice:${params.slug}:${ip}`, 6, 60, { failClosed: true }))) {
                        return NextResponse.json({ error: 'RATE_LIMIT' }, { status: 429 })
                }
                try {
                        transcript = (await transcribeAudio({
                                audio: Buffer.from(await parsed.data.audio.arrayBuffer()),
                                mime: parsed.data.audio.type || 'audio/webm',
                                filename: 'chat-link-voice.webm',
                                workspaceId: agent.workspaceId,
                                agentId: agent.id,
                                conversationId: authorizedConversationId,
                        })).replace(/\s+/g, ' ').trim().slice(0, 4000)
                } catch (error) {
                        const code = error instanceof Error && error.message === 'NO_CREDIT' ? 'NO_CREDIT' : 'STT_FAILED'
                        if (code !== 'NO_CREDIT') console.error('[chat-link/chat] transcription failed:', error)
                        return NextResponse.json({ error: code }, { status: code === 'NO_CREDIT' ? 402 : 502 })
                }
                if (transcript.length < 2) {
                        return NextResponse.json({ error: 'EMPTY_TRANSCRIPT' }, { status: 422 })
                }
                message = transcript
        }

        // Their message is here: the dashboard stops showing «در حال نوشتن…».
        if (authorizedConversationId) void clearTyping(authorizedConversationId, 'customer', agent.workspaceId)
        const result = await startChat({
                workspaceId: agent.workspaceId,
                agent: {
                        ...agent,
                        promptConfig: (agent.promptConfig ?? null) as Parameters<
                                typeof startChat
                        >[0]['agent']['promptConfig'],
                },
                message,
                conversationId: authorizedConversationId,
                channel: 'CHAT_LINK',
                contactName: identificationPolicy.leadCapture
                        ? (parsed.data.visitorName ?? undefined)
                        : undefined,
                contactPhone: identificationPolicy.leadCapture
                        ? (parsed.data.visitorPhone ?? undefined)
                        : undefined,
        })

        if ('error' in result) {
                const status = result.error === 'AI_UNAVAILABLE'
                        ? 503
                        : result.error === 'OPERATOR_ACTIVE'
                                ? 409
                        : result.error === 'PLAN_BLOCKED' || result.error === 'NO_CREDIT'
                                ? 402
                                : 400
                return NextResponse.json({ error: result.error }, { status })
        }

        const source = normalizeSourceKey(parsed.data.source)
        if (source && !authorizedConversationId) tagConversationSource(result.conversationId, source)

        const nextToken = createPublicConversationToken('chat-link', result.conversationId, params.slug)
        // A voice question's transcript goes out as the first event.
        return new Response(transcript ? prefixSseEvent(result.stream, { type: 'transcript', text: transcript }) : result.stream, {
                headers: {
                        'Content-Type': 'text/event-stream; charset=utf-8',
                        'Cache-Control': 'no-cache, no-transform',
                        Connection: 'keep-alive',
                        'X-Vigent-Conversation-Token': nextToken,
                },
        })
}
