import type { BusinessType, ChannelType } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { createHandoffAlert } from '@/lib/conversations/handoff-alert'
import type { ChatAgent } from '@/lib/ai/chat-types'
import {
        analyzeSalesConversation,
        loadSalesConversationContext,
        normalizeSalesText,
        persistConversationSalesInsight,
        type SalesConversationAnalysis,
} from '@/lib/ai/sales-intelligence'
import { HANDOFF_REPLIES, HANDOFF_REPLIES_FORMAL_FA, typicalReplySentence } from '@/lib/ai/handoff-replies'

/**
 * Human-handoff policy. The decision uses observable conversation behaviour,
 * not personality profiling, and shares the bounded sales-intelligence read.
 */

export const LONG_CHAT_THRESHOLD = Number.parseInt(
        process.env.LONG_CHAT_THRESHOLD ?? '10',
        10,
) || 10

export type HandoffReasonCode =
        | 'KEYWORD'
        | 'EXPLICIT_REQUEST'
        | 'HIGH_RISK'
        | 'DISTRESS'
        | 'UNANSWERED'
        | 'REPEATED_REQUEST'
        | 'LOW_CONFIDENCE'
        | 'NEGOTIATION_AUTHORITY'
        | 'LONG_CHAT'
        | 'ORDER_ISSUE'
        | 'MANUAL'

const UNANSWERED_PHRASES = [
        'اطلاعاتم کامل نیست',
        'اطلاعات این محصول را ندارم',
        'اطلاعات محصولات ما در حال',
        'اطلاعات در این مورد کامل نیست',
        "I don't have information",
        'catalog is being updated',
]

export function detectUnanswered(reply: string, fallback: string | null): boolean {
        if (fallback && reply.trim() === fallback.trim()) return true
        const lower = reply.toLowerCase()
        return UNANSWERED_PHRASES.some((phrase) => lower.includes(phrase.toLowerCase()))
}

export interface HandoffDecision {
        handoff: boolean
        /** Recommended even if the workspace's handoff master switch is off. */
        recommended: boolean
        code: HandoffReasonCode | ''
        reasonCodes: HandoffReasonCode[]
        reason: string
        score: number
        priority: 'normal' | 'high' | 'urgent'
        salesInsight?: SalesConversationAnalysis
}

export interface HandoffPolicyInput {
        analysis: SalesConversationAnalysis
        businessType: BusinessType
        language?: string
        messageCount: number
        customKeyword?: string | null
}

/**
 * Signals that must always respect the customer's safety/agency, even when an
 * older agent has proactive handoff disabled. Less urgent recommendations
 * (negotiation, repeated friction, long chats) still follow the agent setting.
 */
const REQUIRED_HANDOFF_REASONS = new Set<HandoffReasonCode>([
        'EXPLICIT_REQUEST',
        'HIGH_RISK',
        'DISTRESS',
        'UNANSWERED',
        // A9 — an armed order-issue budget or an angry order complaint must
        // transfer regardless of the agent's proactive-handoff setting.
        'ORDER_ISSUE',
])

export function shouldActivateHandoff(
        decision: Pick<HandoffDecision, 'recommended' | 'reasonCodes'>,
        proactiveHandoffEnabled: boolean,
): boolean {
        if (!decision.recommended) return false
        return proactiveHandoffEnabled ||
                decision.reasonCodes.some((code) => REQUIRED_HANDOFF_REASONS.has(code))
}

function handoffThreshold(businessType: BusinessType): number {
        if (businessType === 'SUPPORT' || businessType === 'APPOINTMENTS') {
                return 4
        }
        return 5
}

function formatReason(
        codes: HandoffReasonCode[],
        analysis: SalesConversationAnalysis,
        language: string,
        customKeyword?: string | null,
): string {
        const fa: Partial<Record<HandoffReasonCode, string>> = {
                KEYWORD: customKeyword ? `کلمه کلیدی تنظیم‌شده: ${customKeyword}` : 'کلمه کلیدی انتقال',
                EXPLICIT_REQUEST: 'درخواست صریح ارتباط با اپراتور انسانی',
                HIGH_RISK: `موضوع حساس یا پرریسک (${analysis.riskFlags.join('، ')})`,
                DISTRESS: 'نارضایتی یا تنش شدید مشتری',
                UNANSWERED: `پاسخ ناموفق متوالی (${analysis.operational.consecutiveUnanswered} بار)`,
                REPEATED_REQUEST: 'تکرار درخواست حل‌نشده مشتری',
                LOW_CONFIDENCE: `اطمینان پایین تحلیل (${Math.round(analysis.confidence * 100)}٪) همراه با اصطکاک`,
                NEGOTIATION_AUTHORITY: 'مذاکره نیازمند اختیار قیمت یا شرایط انسانی',
                LONG_CHAT: 'طولانی‌شدن گفتگو همراه با اصطکاک',
                ORDER_ISSUE: 'مشکل سفارش، ارسال یا وجه',
        }
        const en: Partial<Record<HandoffReasonCode, string>> = {
                KEYWORD: customKeyword ? `configured keyword: ${customKeyword}` : 'configured handoff keyword',
                EXPLICIT_REQUEST: 'explicit request for a human operator',
                HIGH_RISK: `sensitive or high-risk topic (${analysis.riskFlags.join(', ')})`,
                DISTRESS: 'severe customer distress or anger',
                UNANSWERED: `${analysis.operational.consecutiveUnanswered} consecutive unsuccessful replies`,
                REPEATED_REQUEST: 'repeated unresolved customer request',
                LOW_CONFIDENCE: `low analysis confidence (${Math.round(analysis.confidence * 100)}%) with friction`,
                NEGOTIATION_AUTHORITY: 'negotiation requiring human pricing or terms authority',
                LONG_CHAT: 'long conversation with additional friction',
                ORDER_ISSUE: 'order, delivery or payment problem',
        }
        const english = language.toLowerCase().startsWith('en')
        const dictionary = english ? en : fa
        const reasons = codes
                .map((code) => dictionary[code])
                .filter((value): value is string => Boolean(value))
        reasons.push(english
                ? `buyer probability ${analysis.buyerProbability}%`
                : `احتمال خرید ${analysis.buyerProbability}٪`)
        return reasons.join('؛ ')
}

/**
 * Pure, testable policy. Conversation length alone is deliberately insufficient
 * to transfer ownership, preventing routine discovery chats from over-handoff.
 */
export function evaluateHandoffPolicy(input: HandoffPolicyInput): HandoffDecision {
        const { analysis } = input
        const codes: HandoffReasonCode[] = []
        let score = 0
        let hardTrigger = false
        const add = (code: HandoffReasonCode, points: number, hard = false) => {
                if (!codes.includes(code)) codes.push(code)
                score += points
                hardTrigger ||= hard
        }

        if (input.customKeyword) add('KEYWORD', 10, true)
        if (analysis.operational.explicitHumanRequest) add('EXPLICIT_REQUEST', 10, true)
        if (analysis.riskFlags.length > 0) add('HIGH_RISK', 10, true)
        if (analysis.operational.severeDistress) add('DISTRESS', 8, true)
        if (analysis.operational.consecutiveUnanswered >= 3) add('UNANSWERED', 8, true)

        // ─ A9: order/money problems.
        // A complaint that ALSO carries anger/distress (or a payment dispute risk)
        // transfers immediately — matching the reference incident where a customer
        // waited four hours while the bot kept re-asking the order number. A calm
        // order problem is NOT a hard trigger: it arms a one-reply budget (set in
        // shouldHandoff) so the AI gets exactly one info-gathering answer, and the
        // following customer message transfers the thread to a human.
        if (analysis.operational.orderIssue) {
                const angry = analysis.operational.severeDistress
                        || analysis.sentiment === 'NEGATIVE'
                        || analysis.operational.negativeSignalCount >= 2
                        || analysis.riskFlags.length > 0
                add('ORDER_ISSUE', angry ? 12 : 6, angry)
        }

        if (!hardTrigger) {
                if (analysis.operational.consecutiveUnanswered === 2) add('UNANSWERED', 3)
                if (analysis.operational.repeatedRequest) add('REPEATED_REQUEST', 3)
                // Ordinary dissatisfaction contributes friction but is not labeled
                // as urgent distress; only the severe lexicon above earns that code.
                if (analysis.sentiment === 'NEGATIVE') score += 2
                if (analysis.operational.requiresHumanAuthority) add('NEGOTIATION_AUTHORITY', 5)
                if (analysis.urgency === 'HIGH') score += 1

                const friction =
                        analysis.operational.repeatedRequest ||
                        analysis.operational.consecutiveUnanswered > 0 ||
                        analysis.sentiment === 'NEGATIVE' ||
                        analysis.operational.requiresHumanAuthority

                if (
                        analysis.confidence < 0.42 &&
                        friction &&
                        !analysis.operational.latestUserIsGreetingOrInfoOnly &&
                        input.messageCount >= 4
                ) add('LOW_CONFIDENCE', 1)

                if (
                        input.messageCount >= LONG_CHAT_THRESHOLD &&
                        friction &&
                        !analysis.operational.latestUserIsGreetingOrInfoOnly
                ) add('LONG_CHAT', 1)
        }

        const threshold = handoffThreshold(input.businessType)
        const recommended = hardTrigger || score >= threshold
        const priorityOrder: HandoffReasonCode[] = [
                'EXPLICIT_REQUEST',
                'HIGH_RISK',
                'DISTRESS',
                'UNANSWERED',
                'ORDER_ISSUE',
                'KEYWORD',
                'REPEATED_REQUEST',
                'NEGOTIATION_AUTHORITY',
                'LOW_CONFIDENCE',
                'LONG_CHAT',
        ]
        const code = recommended
                ? priorityOrder.find((candidate) => codes.includes(candidate)) ?? 'LONG_CHAT'
                : ''
        const priority: HandoffDecision['priority'] =
                codes.includes('HIGH_RISK') || codes.includes('DISTRESS')
                        ? 'urgent'
                        : hardTrigger || score >= threshold + 2
                                ? 'high'
                                : 'normal'

        return {
                handoff: recommended,
                recommended,
                code,
                reasonCodes: recommended ? codes : [],
                reason: recommended
                        ? formatReason(codes, analysis, input.language ?? 'fa', input.customKeyword)
                        : '',
                score,
                priority,
                salesInsight: analysis,
        }
}

/**
 * Text the system appended to the customer's message (a photo or story
 * description from machine vision) starts with one of these labels. Keyword
 * and phrase matching must never read it: a vision line «انسان: ندارد» once
 * matched the owner's keyword «انسان» and handed a product photo to a person.
 */
const MACHINE_CONTEXT_LABELS = [
        '[محتوای تصویر ارسالی مشتری',
        '[Customer-sent image content',
        '[استوری‌ای که مشتری رویش پیام داده',
        '[Story the customer replied to',
]

/** The customer's own words in a stored or inbound USER message. */
export function customerAuthoredText(text: string): string {
        let end = text.length
        for (const label of MACHINE_CONTEXT_LABELS) {
                const at = text.indexOf(label)
                if (at >= 0 && at < end) end = at
        }
        return text.slice(0, end).trim()
}

export async function shouldHandoff(
        agent: ChatAgent,
        conversationId: string,
        userMessage: string,
): Promise<HandoffDecision> {
        userMessage = customerAuthoredText(userMessage)
        const normalizedMessage = normalizeSalesText(userMessage)
        const customKeyword = agent.handoffKeywords.find((keyword) => {
                const normalizedKeyword = normalizeSalesText(keyword)
                return normalizedKeyword.length > 0 && normalizedMessage.includes(normalizedKeyword)
        }) ?? null

        let context: Awaited<ReturnType<typeof loadSalesConversationContext>> = null
        try {
                context = await loadSalesConversationContext(conversationId)
        } catch (error) {
                // Insight availability must never take down the customer-facing AI.
                console.error('[handoff] sales context load failed:', error)
        }

        const messages = context
                ? context.messages.map((message) => message.role === 'USER'
                        ? { ...message, content: customerAuthoredText(message.content) }
                        : message)
                : [{ role: 'USER' as const, content: userMessage }]
        const lastUser = [...messages].reverse().find((message) => message.role === 'USER')
        if (!lastUser || normalizeSalesText(lastUser.content) !== normalizedMessage) {
                messages.push({ role: 'USER', content: userMessage })
        }

        const analysisInput = {
                messages,
                businessType: context?.businessType ?? 'CUSTOM',
                language: context?.language ?? agent.language,
                roleTemplate: context?.roleTemplate ?? agent.roleTemplate,
                facts: context?.facts,
        }
        // Policy runs on keywords alone: transferring a customer to a human
        // must never depend on what the reply model reported about itself.
        const analysis = analyzeSalesConversation({ ...analysisInput, heuristicOnly: true })
        // The stored snapshot and the coaching note use the full reading.
        const insight = analyzeSalesConversation(analysisInput)
        const candidate = evaluateHandoffPolicy({
                analysis,
                businessType: context?.businessType ?? 'CUSTOM',
                language: context?.language ?? agent.language,
                messageCount: Math.max(context?.messageCount ?? 0, messages.length),
                customKeyword,
        })

        // ─ A9: one-reply budget for calm order/money problems.
        // If the previous turn armed `orderIssueBudget` (a calm order problem that
        // already received its single AI info-gathering reply), THIS turn
        // transfers to a human no matter what. If the current turn is a fresh
        // calm order problem that did not reach the recommendation threshold,
        // arm the budget so the NEXT customer message hands off.
        const freshOrderIssue = analysis.operational.orderIssue
        let budgetArmed = false
        try {
                const conversationRow = await prisma.conversation.findUnique({
                        where: { id: conversationId },
                        select: { metadata: true },
                })
                const metadata = (conversationRow?.metadata ?? {}) as Record<string, unknown>
                budgetArmed = metadata.orderIssueBudget === 1

                if (budgetArmed) {
                        const reasonCodes: HandoffReasonCode[] = candidate.reasonCodes.includes('ORDER_ISSUE')
                                ? candidate.reasonCodes
                                : [...candidate.reasonCodes, 'ORDER_ISSUE' as HandoffReasonCode]
                        // Clear the armed budget — the transfer below consumes it.
                        await prisma.conversation.update({
                                where: { id: conversationId },
                                data: {
                                        metadata: { ...metadata, orderIssueBudget: 0 },
                                },
                        })
                        return {
                                ...candidate,
                                reasonCodes,
                                code: candidate.recommended ? candidate.code : 'ORDER_ISSUE',
                                reason: candidate.reason || 'مشکل سفارش پس از پاسخ اطلاعاتی؛ انتقال به اپراتور',
                                handoff: true,
                        }
                }

                if (!candidate.recommended && freshOrderIssue) {
                        await prisma.conversation.update({
                                where: { id: conversationId },
                                data: {
                                        metadata: { ...metadata, orderIssueBudget: 1 },
                                },
                        }).catch(() => {})
                }
        } catch (error) {
                console.error('[handoff] order-issue budget state failed:', error)
        }

        if (context) {
                await persistConversationSalesInsight(context, insight, {
                        handoffRecommended: candidate.recommended,
                        handoffReasonCodes: candidate.reasonCodes,
                }).catch((error) => console.error('[handoff] sales insight persist failed:', error))
        }

        return {
                ...candidate,
                salesInsight: insight,
                // Customer-requested, safety-critical and repeatedly-unanswered
                // turns always transfer. The setting controls proactive/soft
                // recommendations, not the customer's right to reach a human.
                handoff: shouldActivateHandoff(candidate, agent.handoffEnabled),
        }
}

/** The agent's «رسمی / متعادل / خودمانی» choice, read without trusting the stored JSON shape. */
function agentIsFormal(agent: ChatAgent): boolean {
        const config = agent.promptConfig as { conversation?: { formality?: unknown } } | null | undefined
        return config?.conversation?.formality === 'formal'
}

/**
 * The line the customer gets when the chat goes to a person. Built-in lines
 * follow the agent's formality (C-10) and, when the business has a typical
 * reply time, say it (C-8): «…معمولاً تا ۲۰ دقیقه جواب می‌ده.»
 */
export function handoffReplyText(
        decision: HandoffDecision,
        agent: ChatAgent,
        options: { replyMinutes?: number | null } = {},
): string {
        const english = agent.language.toLowerCase().startsWith('en')
        const formal = agentIsFormal(agent)
        const lang = english ? 'en' : 'fa'
        const wait = options.replyMinutes ? ` ${typicalReplySentence(options.replyMinutes, lang, formal)}` : ''
        if (agent.handoffMessage) {
                // A workspace's single custom transfer line («این مورد نیاز به
                // بررسی دقیق‌تر داره…») reads cold to an upset customer with a
                // broken product. Keep the owner's wording, but open with one
                // human sentence when the trigger was distress or an order issue.
                const upset = decision.reasonCodes.some((code) => code === 'DISTRESS' || code === 'ORDER_ISSUE' || code === 'HIGH_RISK')
                if (upset && !/(?:متأسف|متاسف|ببخشید|عذر|sorry|apolog)/iu.test(agent.handoffMessage)) {
                        const sorry = english ? 'I’m really sorry about this.' : formal ? 'واقعاً متأسفم که این پیش آمده است.' : 'واقعاً متأسفم که این پیش اومده.'
                        return `${sorry} ${agent.handoffMessage}`
                }
                return agent.handoffMessage
        }
        const key: keyof typeof HANDOFF_REPLIES = decision.code === 'EXPLICIT_REQUEST'
                ? 'explicit'
                : decision.code === 'ORDER_ISSUE'
                        ? 'order'
                        : decision.code === 'HIGH_RISK' || decision.code === 'DISTRESS'
                                ? 'risk'
                                : decision.code === 'UNANSWERED' || decision.code === 'REPEATED_REQUEST'
                                        ? 'unanswered'
                                        : decision.code === 'NEGOTIATION_AUTHORITY'
                                                ? 'negotiation'
                                                : 'fallback'
        const line = lang === 'fa' && formal ? HANDOFF_REPLIES_FORMAL_FA[key] : HANDOFF_REPLIES[key][lang]
        return `${line}${wait}`
}

export async function notifyHandoff(params: {
        workspaceId: string
        conversationId: string
        agentId: string
        agentName: string
        channel: ChannelType
        contactId: string | null
        contactName: string | null
        contactPhone: string | null
        reason: string
        summary?: string | null
        kind?: 'handoff' | 'order'
}): Promise<string | null> {
        return createHandoffAlert({
                workspaceId: params.workspaceId,
                conversationId: params.conversationId,
                agentId: params.agentId,
                agentName: params.agentName,
                channel: params.channel,
                contactId: params.contactId,
                contactName: params.contactName,
                contactPhone: params.contactPhone,
                reason: params.reason,
                summary: params.summary,
                kind: params.kind,
        }).catch(() => null)
}
