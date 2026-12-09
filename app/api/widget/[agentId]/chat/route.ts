import { NextResponse } from 'next/server'
import { z } from 'zod'
import { prisma } from '@/lib/prisma'
import { customerUnseenCount } from '@/lib/conversations/seen'
import { clearTyping, readTyping } from '@/lib/conversations/typing'
import { rateLimit } from '@/lib/ratelimit'
import { startChat } from '@/lib/ai/chat-engine'
import { corsHeaders, corsOptions } from '@/lib/cors'
import {
        normalizeWidgetSettings,
        isOriginAllowed,
        hostnameOf,
} from '@/lib/widget/config'
import { publicSiteUrl } from '@/lib/public-site-url'
import { getClientIp } from '@/lib/security/request-ip'
import { resolveCustomerIdentificationPolicy } from '@/lib/customer-identification-policy'
import { toEnglishDigits } from '@/lib/phone'
import {
        createPublicConversationToken,
        verifyPublicConversationToken,
} from '@/lib/security/public-conversation'
import { transcribeAudio } from '@/lib/voice/stt'
import { prefixSseEvent } from '@/lib/ai/sse-prefix'

type Params = { params: Promise<{ agentId: string }> }

const bodySchema = z.object({
        message: z.string().min(1).max(4000),
        // Accept null too: older/embedded widgets send `conversationId: null` on the
        // first turn, which `.optional()` alone would reject as INVALID.
        conversationId: z.string().nullish(),
        conversationToken: z.string().max(128).nullish(),
        // Pre-chat lead form (sent with the first message when lead capture is on).
        visitorName: z.string().max(60).nullish(),
        visitorPhone: z.string().max(30).nullish(),
})

// G-6: a voice question arrives as multipart `audio` (no `message`); it is
// transcribed on the business's credit and answered as text.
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
                })
                return parsed.success ? { ...parsed.data, message: '', audio } : null
        }
        const parsed = bodySchema.safeParse(await req.json().catch(() => null))
        return parsed.success ? parsed.data : null
}

export function OPTIONS() {
        return corsOptions()
}

/**
 * GET — fetch the persisted message history for a conversation.
 *
 * Lets the embeddable widget restore the transcript after a page refresh.
 * The visitor's conversationId is stored in localStorage; this endpoint
 * validates it belongs to the agent before returning messages.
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
                return NextResponse.json({ error: 'INVALID' }, { status: 400, headers: corsHeaders })
        }
        if (!verifyPublicConversationToken('widget', conversationId, params.agentId, conversationToken)) {
                return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403, headers: corsHeaders })
        }

        // Verify the conversation belongs to this agent (so a visitor can't read
        // another agent's messages by guessing a conversationId).
        const conversation = await prisma.conversation.findFirst({
                where: {
                        id: conversationId,
                        agentId: params.agentId,
                        channel: 'WEB_WIDGET',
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
                                },
                        },
                },
        })
        if (!conversation) {
                return NextResponse.json(
                        { error: 'NOT_FOUND' },
                        { status: 404, headers: corsHeaders },
                )
        }

        const messages = conversation.messages
                .reverse()
                .filter((m) => m.role !== 'SYSTEM')
                .map((m) => ({
                        id: m.id,
                        role: m.role === 'USER' ? 'user' : 'assistant',
                        // Keep product markers for this authenticated public
                        // conversation so cards survive refresh/polling.
                        content: m.content,
                }))

        // How many of the visitor's latest messages still show one tick.
        const [unseen, typing] = await Promise.all([
                customerUnseenCount(conversation.id).catch(() => null),
                readTyping(conversation.id),
        ])
        return NextResponse.json(
                { messages, ...(unseen === null ? {} : { unseen }), operatorTyping: typing.operator },
                { headers: corsHeaders },
        )
}

export async function POST(req: Request, props: Params) {
        const params = await props.params
        const ip = getClientIp(req.headers)

        // Public endpoint → fail closed if Redis is down (an open limiter here lets
        // anyone drain the workspace's OpenRouter credit).
        const allowed = await rateLimit(`widget:${params.agentId}:${ip}`, 20, 60, {
                failClosed: true,
        })
        if (!allowed) {
                return NextResponse.json(
                        { error: 'RATE_LIMIT' },
                        { status: 429, headers: corsHeaders },
                )
        }

        // Per-agent daily ceiling as a second abuse backstop (IP keys are spoofable
        // behind some proxies). Configurable via WIDGET_DAILY_MESSAGE_CAP.
        const dailyCap = Number(process.env.WIDGET_DAILY_MESSAGE_CAP || 1000)
        const underDailyCap = await rateLimit(
                `widget-daily:${params.agentId}`,
                dailyCap,
                86_400,
                { failClosed: true },
        )
        if (!underDailyCap) {
                return NextResponse.json(
                        { error: 'RATE_LIMIT' },
                        { status: 429, headers: corsHeaders },
                )
        }

        const body = await readBody(req)
        if (!body) {
                return NextResponse.json({ error: 'INVALID' }, { status: 400, headers: corsHeaders })
        }
        if (body.audio && body.audio.size > MAX_AUDIO_BYTES) {
                return NextResponse.json({ error: 'TOO_LARGE' }, { status: 413, headers: corsHeaders })
        }
        const parsed = { data: body }
        const authorizedConversationId = parsed.data.conversationId && verifyPublicConversationToken(
                'widget',
                parsed.data.conversationId,
                params.agentId,
                parsed.data.conversationToken,
        )
                ? parsed.data.conversationId
                : undefined

        const agent = await prisma.agent.findUnique({
                where: { id: params.agentId },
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
                        // ─ F1: layered prompt
                        promptConfig: true,
                        roleTemplate: true,
                        // ─ F3: customer identification
                        requireCustomerInfo: true,
                        customerInfoPrompt: true,
                        productAccessEnabled: true,
                        orderTrackingEnabled: true,
                        channels: {
                                where: { type: 'WEB_WIDGET' },
                                select: { id: true, config: true, active: true },
                                take: 1,
                        },
                },
        })
        if (!agent || !agent.active) {
                return NextResponse.json(
                        { error: 'NOT_FOUND' },
                        { status: 404, headers: corsHeaders },
                )
        }

        // The widget channel must exist AND be active. Disabling the widget in the
        // dashboard deletes/deactivates this row — without this check the endpoint
        // kept answering (draining AI credit) for anyone holding the public
        // agentId, and normalizeWidgetSettings(undefined) silently reverted to
        // defaults: an EMPTY domain allowlist (= allow every origin) and lead
        // capture off. Turning the widget off must close the door, not open it.
        const widgetChannel = agent.channels[0]
        if (!widgetChannel || widgetChannel.active === false) {
                return NextResponse.json(
                        { error: 'WIDGET_DISABLED' },
                        { status: 404, headers: corsHeaders },
                )
        }

        // Anti-abuse: if the owner configured an allowlist, only embed-able from those
        // domains. Empty allowlist = open (the dashboard warns it is unprotected).
        const settings = normalizeWidgetSettings(widgetChannel.config)
        const identificationPolicy = resolveCustomerIdentificationPolicy(settings, agent)
        if (
                !isOriginAllowed(
                        req.headers.get('origin'),
                        req.headers.get('referer'),
                        settings.allowedDomains,
                )
        ) {
                return NextResponse.json(
                        { error: 'FORBIDDEN_ORIGIN' },
                        { status: 403, headers: corsHeaders },
                )
        }

        // Trust on first use: an open widget locks itself to the first real site
        // it is used on, so a copied embed code cannot spend this owner's credit
        // elsewhere. Vigent's own pages (dashboard preview, chat demos) never
        // count as that first site. The owner can edit the list in the widget's
        // Security tab.
        if (settings.allowedDomains.length === 0) {
                const host = hostnameOf(req.headers.get('origin') || '') || hostnameOf(req.headers.get('referer') || '')
                const platformHost = hostnameOf(publicSiteUrl())
                if (host && host !== platformHost && host !== 'localhost') {
                        const config = (widgetChannel.config && typeof widgetChannel.config === 'object' && !Array.isArray(widgetChannel.config))
                                ? widgetChannel.config as Record<string, unknown>
                                : {}
                        await prisma.agentChannel.update({
                                where: { id: widgetChannel.id },
                                data: { config: { ...config, allowedDomains: [host] } },
                        }).catch(() => {})
                }
        }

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
                        return NextResponse.json(
                                { error: 'LEAD_REQUIRED' },
                                { status: 400, headers: corsHeaders },
                        )
                }
        }

        // Voice: only when the owner left «پیام صوتی» on for this widget.
        let message = parsed.data.message
        let transcript: string | null = null
        if (parsed.data.audio) {
                if (!settings.voiceInput) {
                        return NextResponse.json({ error: 'VOICE_DISABLED' }, { status: 403, headers: corsHeaders })
                }
                if (!(await rateLimit(`widget-voice:${params.agentId}:${ip}`, 6, 60, { failClosed: true }))) {
                        return NextResponse.json({ error: 'RATE_LIMIT' }, { status: 429, headers: corsHeaders })
                }
                try {
                        transcript = (await transcribeAudio({
                                audio: Buffer.from(await parsed.data.audio.arrayBuffer()),
                                mime: parsed.data.audio.type || 'audio/webm',
                                filename: 'widget-voice.webm',
                                workspaceId: agent.workspaceId,
                                agentId: agent.id,
                                conversationId: authorizedConversationId,
                        })).replace(/\s+/g, ' ').trim().slice(0, 4000)
                } catch (error) {
                        const code = error instanceof Error && error.message === 'NO_CREDIT' ? 'NO_CREDIT' : 'STT_FAILED'
                        if (code !== 'NO_CREDIT') console.error('[widget/chat] transcription failed:', error)
                        return NextResponse.json({ error: code }, { status: code === 'NO_CREDIT' ? 402 : 502, headers: corsHeaders })
                }
                if (transcript.length < 2) {
                        return NextResponse.json({ error: 'EMPTY_TRANSCRIPT' }, { status: 422, headers: corsHeaders })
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
                channel: 'WEB_WIDGET',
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
                return NextResponse.json({ error: result.error }, { status, headers: corsHeaders })
        }

        const nextToken = createPublicConversationToken('widget', result.conversationId, params.agentId)
        // A voice question's transcript goes out as the first event.
        return new Response(transcript ? prefixSseEvent(result.stream, { type: 'transcript', text: transcript }) : result.stream, {
                headers: {
                        ...corsHeaders,
                        'Content-Type': 'text/event-stream; charset=utf-8',
                        'Cache-Control': 'no-cache, no-transform',
                        Connection: 'keep-alive',
                        'X-Vigent-Conversation-Token': nextToken,
                },
        })
}
