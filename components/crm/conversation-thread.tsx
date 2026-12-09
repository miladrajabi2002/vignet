'use client'

/**
 * Conversation thread — the scrollable message list + the operator reply box.
 *
 * This is a CLIENT component so it can display new operator messages INSTANTLY
 * (optimistic update) without waiting for a full page refresh. The flow:
 *   1. Operator types a reply and hits send.
 *   2. The API persists the message and returns it.
 *   3. `onSent` callback appends the message to `pendingMessages` state →
 *      the bubble appears immediately in the UI.
 *   4. `router.refresh()` runs silently in the background to sync the
 *      conversation status / handoff panel, but the user never waits for it.
 *
 * Messages from the server (`initialMessages`) are merged with locally-added
 * `pendingMessages` and `polledMessages` (new messages fetched by the polling
 * loop), all deduplicated by ID.
 *
 * ── Real-time polling ──
 * The thread polls GET /api/conversations/[id]/messages?since=<lastId> every
 * 5 seconds. This catches new visitor messages on ANY channel (widget,
 * chat-link, WhatsApp, Instagram, Telegram, etc.) and messages from other
 * operator tabs — without a full page refresh. When the operator has scrolled
 * up to read history, new messages show a "new messages ↓" badge instead of
 * yanking the scroll position (matches Telegram/WhatsApp web behavior).
 */

import type { ChannelType } from '@prisma/client'
import { Fragment, useState, useEffect, useRef, useCallback, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { cn } from '@/lib/utils'
import { dayLabel, formatClock } from '@/lib/format'
import { dateKeyInTimeZone, todayDateKey } from '@/lib/localized-date'
import { ConversationBubble, ConversationText } from '@/components/chat/conversation-bubble'
import { parseProductShowcaseContent } from '@/components/products/product-showcase'
import { ProductShowcaseRail } from '@/components/products/product-showcase-rail'
import { CheckoutCardView } from '@/components/commerce/checkout-card-view'
import { CardPayCardView } from '@/components/commerce/card-pay-view'
import { CardPayOwnerActions } from '@/components/payments/payment-actions'
import { OperatorReply, type ComposerTools } from './operator-reply'
import { Headphones, Sparkles } from '@/components/ui/icons'
import {
        ConversationTimelineActivity,
        DeliveryTicks,
        HandoffMarker,
        MessageActivityReceipts,
} from './conversation-activity'
import { inboundSourceLabel, readInboundSource } from '@/lib/conversations/source'
import { presentConversationMessages } from '@/lib/conversations/reactions'
import { InboundMedia } from './inbound-media'
import { MessageReactions } from './message-reactions'
import { OutboundMediaView, type OutboundMediaItem } from './outbound-media'
import { conversationSessionBoundaries } from '@/lib/conversations/session'
import { ConversationSessionDivider } from './conversation-session-divider'
import { readOutboundReceipt } from '@/lib/conversations/outbound-receipt'
import { ScenarioReceiptView } from './scenario-receipt'
import { liveProbeActive, pokeLiveProbe } from '@/components/crm/live-arrivals'
import { clearTypingSource, setTypingSource } from '@/lib/live/typing-store'
import { TypingDots } from '@/components/chat/typing-indicator'

/** While someone is writing, the thread asks this often so the bubble keeps up. */
const TYPING_POLL_MS = 2_000
const POLL_MS = 5_000

/** A retired «operator reply sent» timeline row; older threads still hold them. */
function isOperatorReplyRow(message: { role: string; metadata: Record<string, unknown> | null }): boolean {
        if (message.role !== 'SYSTEM') return false
        const activity = message.metadata?.vigentoActivity
        return !!activity && typeof activity === 'object' && (activity as Record<string, unknown>).kind === 'operator_reply'
}

export type ThreadMessage = {
        id: string
        role: 'USER' | 'ASSISTANT' | 'SYSTEM'
        content: string
        createdAt: string
        contentType: string
        metadata: Record<string, unknown> | null
}

type InboundMediaKind = 'photo' | 'video' | 'voice' | 'sticker' | 'file' | 'audio'

/** Verified channel media reference persisted by the inbound pipeline. */
function readInboundMediaKind(metadata: Record<string, unknown> | null): InboundMediaKind | null {
        const inbound = metadata && typeof metadata === 'object'
                ? (metadata as Record<string, unknown>).vigentoInbound
                : null
        if (!inbound || typeof inbound !== 'object') return null
        const kind = (inbound as Record<string, unknown>).mediaKind
        const hasReference = Boolean(
                (inbound as Record<string, unknown>).mediaUrl
                || (inbound as Record<string, unknown>).mediaFileId,
        )
        if (!hasReference) return null
        return typeof kind === 'string' && ['photo', 'video', 'voice', 'sticker', 'file', 'audio'].includes(kind)
                ? (kind as InboundMediaKind)
                : null
}

/** Media-only turns persist a label instead of text; the media element replaces it. */
function isMediaPlaceholderText(content: string): boolean {
        const t = content.trim()
        return [
                '[عکس]', '[ویدیو]', '[استیکر]', '[فایل]', '[پیام صوتی]', '[فایل صوتی]', '[پیام رسانه‌ای]',
        ].includes(t)
}

/** Receipt placeholder notes the Instagram automation writes for scenario
 *  media. Removed from the displayed text because the actual media (when its
 *  durable URL was persisted — v3.2 receipts) renders above the bubble.
 *  Line-based filter on purpose: the receipts join their entries with blank
 *  lines, and this keeps the file's Persian-regex budget at zero. */
const OUTBOUND_MEDIA_NOTES = new Set(['[تصویر]', '[ویدیو]', '[وویس]'])

function stripOutboundMediaNotes(text: string): string {
        return text
                .split('\n')
                .filter((line) => !OUTBOUND_MEDIA_NOTES.has(line.trim()))
                .join('\n')
                .trim()
}

/** Outbound scenario media the automation actually delivered, persisted by
 *  the Instagram receipt pipeline as metadata.vigentoOutbound.media. Only
 *  https URLs are ever rendered; anything else falls back to the text note. */
function readOutboundMedia(metadata: Record<string, unknown> | null): OutboundMediaItem[] | null {
        const outbound = metadata && typeof metadata === 'object'
                ? (metadata as Record<string, unknown>).vigentoOutbound
                : null
        if (!outbound || typeof outbound !== 'object' || Array.isArray(outbound)) return null
        const media = (outbound as Record<string, unknown>).media
        if (!Array.isArray(media)) return null
        const items = media
                .map((raw): OutboundMediaItem | null => {
                        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
                        const item = raw as Record<string, unknown>
                        const url = typeof item.mediaUrl === 'string' && item.mediaUrl.startsWith('https://')
                                ? item.mediaUrl
                                : ''
                        if (!url) return null
                        if (item.kind === 'photo' || item.kind === 'video' || item.kind === 'audio') {
                                return { kind: item.kind, mediaUrl: url }
                        }
                        return null
                })
                .filter((item): item is OutboundMediaItem => item !== null)
        return items.length ? items : null
}

/** lg and up: the thread card has a fixed height and scrolls its own list. */
const THREAD_SCROLLS_ITSELF = '(min-width: 64rem)'

/** How far the list's end sits below the top of the sticky reply box. */
function pageOverflowBelow(list: HTMLElement, composer: HTMLElement | null) {
        return list.getBoundingClientRect().bottom - (window.innerHeight - (composer?.offsetHeight ?? 0))
}

export function ConversationThread({
        initialMessages,
        conversationId,
        locale,
        embedded = false,
        handoff = null,
        channel,
        commentThread = false,
        tools,
        customerSeenAt = null,
}: {
        /** @deprecated Typing now comes from the server (lib/conversations/typing.ts); ignored. */
        aiReplies?: boolean
        initialMessages: ThreadMessage[]
        /** How far the customer has read (lib/conversations/seen.ts); null when unknown. */
        customerSeenAt?: string | null
        conversationId: string
        locale: 'fa' | 'en'
        /** The conversation's channel; decides how operator product cards are sent. */
        channel?: ChannelType
        /** A public Instagram comment thread; operator replies go out as comment replies. */
        commentThread?: boolean
        /** Which composer helpers are off (no gateway, no products), and why. */
        tools?: ComposerTools
        /** Inside the inbox pane the surrounding card and header already exist. */
        embedded?: boolean
        /**
         * When the agent handed the conversation over. Used only for threads
         * whose handoff predates the timeline row, so the marker still shows.
         */
        handoff?: { at: string; reason: string | null } | null
}) {
        const t = useTranslations('conversations')
        const router = useRouter()
        const reduceMotion = useReducedMotion()
        const [pendingMessages, setPendingMessages] = useState<ThreadMessage[]>([])
        const [polledMessages, setPolledMessages] = useState<ThreadMessage[]>([])
        const [hasNewMessages, setHasNewMessages] = useState(false)
        // How many customer or agent messages arrived while the operator read history.
        const [newCount, setNewCount] = useState(0)
        // Who is writing right now, from the server (the agent's turn, a typing web visitor).
        const [typing, setTyping] = useState({ agent: false, customer: false })
        const typingRef = useRef(typing)
        typingRef.current = typing
        const [seenAt, setSeenAt] = useState<string | null>(customerSeenAt)
        // A server refresh carries the latest watermark too; keep the later one.
        useEffect(() => {
                if (customerSeenAt) setSeenAt((prev) => (prev && prev > customerSeenAt ? prev : customerSeenAt))
        }, [customerSeenAt])
        const scrollRef = useRef<HTMLDivElement>(null)
        const composerRef = useRef<HTMLDivElement>(null)
        const rootRef = useRef<HTMLDivElement>(null)
        const lastMessageIdRef = useRef<string | null>(
                initialMessages.length > 0 ? initialMessages[initialMessages.length - 1].id : null,
        )
        const initialMessageIdsRef = useRef(new Set(initialMessages.map((message) => message.id)))
        const isAtBottomRef = useRef(true)

        // Track whether the operator is scrolled to the bottom of the thread.
        // When they scroll up to read history, we DON'T auto-scroll on new
        // messages — instead we show a "new messages" badge so they can jump
        // down when ready. Matches Telegram/WhatsApp web behavior.
        function handleScroll() {
                const el = scrollRef.current
                if (!el) return
                const atBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 80
                isAtBottomRef.current = atBottom
                if (atBottom) { setHasNewMessages(false); setNewCount(0) }
        }

        const scrollToBottom = useCallback((smooth = true) => {
                const el = scrollRef.current
                if (!el) return
                const behavior = smooth && !reduceMotion ? 'smooth' : 'auto'
                if (window.matchMedia(THREAD_SCROLLS_ITSELF).matches) {
                        el.scrollTo({ top: el.scrollHeight, behavior })
                        return
                }
                // Below lg the list grows with its messages and the page scrolls,
                // so bring the list's end up to just above the sticky reply box.
                // Skipped while the details tab hides the thread.
                if (el.offsetParent === null) return
                window.scrollBy({ top: pageOverflowBelow(el, composerRef.current), behavior })
        }, [reduceMotion])

        // The page-scroll twin of handleScroll for phones and tablets.
        useEffect(() => {
                function onWindowScroll() {
                        const el = scrollRef.current
                        if (!el || el.offsetParent === null || window.matchMedia(THREAD_SCROLLS_ITSELF).matches) return
                        const atBottom = pageOverflowBelow(el, composerRef.current) < 80
                        isAtBottomRef.current = atBottom
                        if (atBottom) { setHasNewMessages(false); setNewCount(0) }
                }
                window.addEventListener('scroll', onWindowScroll, { passive: true })
                return () => window.removeEventListener('scroll', onWindowScroll)
        }, [])

        // The «new messages» pill floats above the sticky reply box on phones.
        useEffect(() => {
                const composer = composerRef.current
                const root = rootRef.current
                if (!composer || !root || typeof ResizeObserver === 'undefined') return
                const observer = new ResizeObserver(() => root.style.setProperty('--composer-h', `${composer.offsetHeight}px`))
                observer.observe(composer)
                return () => observer.disconnect()
        }, [])

        // ── Polling for new messages ───────────────────────────────────────────
        // Polls GET /api/conversations/[id]/messages?since=<lastId> every 5s.
        // Catches new visitor messages on ANY channel (widget, chat-link,
        // WhatsApp, Instagram, Telegram, etc.) + messages from other operator
        // tabs. Deduped by id against the merged list so nothing double-renders.
        useEffect(() => {
                let cancelled = false
                let timer: ReturnType<typeof setTimeout> | undefined
                let controller: AbortController | undefined

                const schedule = () => {
                        const busy = typingRef.current.agent || typingRef.current.customer
                        if (!cancelled) timer = setTimeout(poll, busy ? TYPING_POLL_MS : POLL_MS)
                }

                const poll = async () => {
                        if (cancelled) return
                        if (document.hidden) {
                                schedule()
                                return
                        }

                        const sinceId = lastMessageIdRef.current
                        const url = sinceId
                                ? `/api/conversations/${conversationId}/messages?since=${encodeURIComponent(sinceId)}`
                                : `/api/conversations/${conversationId}/messages`
                        controller = new AbortController()

                        try {
                                const res = await fetch(url, {
                                        cache: 'no-store',
                                        headers: { Accept: 'application/json' },
                                        signal: controller.signal,
                                })
                                if (!res.ok || cancelled) return
                                const data = await res.json()
                                // Read receipts move without new messages, so take the
                                // watermark before the «nothing new» early return.
                                if (!cancelled && data.typing && typeof data.typing === 'object') {
                                        // A reply in this same answer means that writer is done.
                                        const fresh: ThreadMessage[] = Array.isArray(data.messages) ? data.messages : []
                                        const next = {
                                                agent: data.typing.agent === true && !fresh.some((m) => m.role === 'ASSISTANT'),
                                                customer: data.typing.customer === true && !fresh.some((m) => m.role === 'USER'),
                                        }
                                        setTyping((prev) => (prev.agent === next.agent && prev.customer === next.customer ? prev : next))
                                }
                                if (!cancelled && typeof data.customerSeenAt === 'string') {
                                        const next: string = data.customerSeenAt
                                        setSeenAt((prev) => (prev && prev >= next ? prev : next))
                                }
                                if (cancelled || !Array.isArray(data.messages) || data.messages.length === 0) return
                                const newest = data.messages[data.messages.length - 1]
                                if (newest && newest.id) lastMessageIdRef.current = newest.id
                                setPolledMessages((prev) => {
                                        const existing = new Set(prev.map((m) => m.id))
                                        const fresh = data.messages.filter((m: ThreadMessage) => !existing.has(m.id))
                                        return fresh.length ? [...prev, ...fresh] : prev
                                })
                                if (!isAtBottomRef.current) {
                                        setHasNewMessages(true)
                                        setNewCount((count) => count + data.messages.filter((m: ThreadMessage) => m.role !== 'SYSTEM').length)
                                }
                                // A fresh inbound message means the customer is still
                                // talking: silently re-render the server component so the
                                // header status (a resolved thread just reopened, handoff
                                // flags, counters) stops showing stale «closed» state.
                                // With the inbox pane's probe running, it refreshes instead:
                                // one refresh, and its version stays in step (no second one).
                                if (data.messages.some((m: ThreadMessage) => m.role === 'USER')) {
                                        if (liveProbeActive('conversations')) pokeLiveProbe('conversations')
                                        else router.refresh()
                                }
                        } catch (error) {
                                if (!(error instanceof DOMException && error.name === 'AbortError')) {
                                        /* network error — skip this cycle */
                                }
                        } finally {
                                schedule()
                        }
                }

                schedule()
                return () => {
                        cancelled = true
                        if (timer) clearTimeout(timer)
                        controller?.abort()
                }
        }, [conversationId, scrollToBottom, router])

        // Merge server + polled + pending messages (all deduped by ID).
        // Order: server messages first, then polled (new from server), then
        // pending (optimistic operator messages not yet confirmed by server).
        const seenIds = new Set<string>()
        const allMessages: ThreadMessage[] = []
        for (const m of [...initialMessages, ...polledMessages, ...pendingMessages]) {
                if (seenIds.has(m.id)) continue
                seenIds.add(m.id)
                allMessages.push(m)
        }
        allMessages.sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime() || a.id.localeCompare(b.id))
        if (allMessages.length > 0) {
                lastMessageIdRef.current = allMessages[allMessages.length - 1].id
        }
        const { messages: visibleMessages, reactionsByMessageId } = presentConversationMessages(allMessages)
        const sessionBoundaries = conversationSessionBoundaries(allMessages)
        const visibleIds = new Set(visibleMessages.map((message) => message.id))
        // A legacy reaction may start a session even though it is rendered as
        // a badge on an older bubble. Keep its boundary at its real timestamp.
        // «پاسخ شما ارسال شد» rows are retired: the reply's bubble shows its ticks.
        const messages = allMessages.filter((message) =>
                (visibleIds.has(message.id) || sessionBoundaries.has(message.id)) && !isOperatorReplyRow(message),
        )
        // A day pill («امروز», «دیروز», «۱۰ آذر») opens each Tehran day, so the
        // rows under it only carry their clock.
        const todayKey = todayDateKey()
        const dayPillBefore = new Map<string, string>()
        let lastDayKey = ''
        for (const message of messages) {
                const key = dateKeyInTimeZone(message.createdAt)
                if (key && key !== lastDayKey) dayPillBefore.set(message.id, dayLabel(key, todayKey, locale))
                if (key) lastDayKey = key
        }
        const dayPill = (id: string) => {
                const label = dayPillBefore.get(id)
                return label ? <ConversationDayPill label={label} locale={locale} /> : null
        }
        // Second tick: a read receipt where the channel reports one, else the
        // customer writing after a message (they had the chat open to answer).
        let seenUntil = seenAt ? new Date(seenAt).getTime() : null
        for (let i = allMessages.length - 1; i >= 0; i--) {
                if (allMessages[i].role !== 'USER') continue
                const lastInbound = new Date(allMessages[i].createdAt).getTime()
                if (seenUntil === null || lastInbound > seenUntil) seenUntil = lastInbound
                break
        }
        const hasHandoffRow = allMessages.some((message) => {
                const activity = message.metadata && typeof message.metadata === 'object'
                        ? (message.metadata as Record<string, unknown>).vigentoActivity
                        : null
                return message.role === 'SYSTEM' && Boolean(activity) && (activity as Record<string, unknown>).kind === 'handoff_ready'
        })
        // The marker sits before the first message that came after the handoff.
        const handoffTime = handoff && !hasHandoffRow ? new Date(handoff.at).getTime() : null
        const handoffBeforeId = handoffTime === null
                ? null
                : messages.find((message) => visibleIds.has(message.id) && new Date(message.createdAt).getTime() > handoffTime)?.id ?? 'END'
        const handoffMarker = handoff && handoffTime !== null ? (
                <div dir={locale === 'fa' ? 'rtl' : 'ltr'}>
                        <HandoffMarker locale={locale} reason={handoff.reason} dateLabel={formatClock(handoff.at, locale)} />
                </div>
        ) : null

        const aiTyping = !commentThread && typing.agent
        // T2: the open conversation's header shows «در حال نوشتن…» from the same answer.
        useEffect(() => {
                const source = `thread:${conversationId}`
                setTypingSource(source, typing.customer ? [conversationId] : [])
                return () => clearTypingSource(source)
        }, [conversationId, typing.customer])

        // Clean up pending messages that are now in the server list (after refresh).
        useEffect(() => {
                setPendingMessages((prev) =>
                        prev.filter((pm) => !initialMessages.find((im) => im.id === pm.id)),
                )
        }, [initialMessages])

        // Auto-scroll to bottom on initial mount. Polled messages are handled in
        // the polling effect (which respects the isAtBottom flag so we don't yank
        // the scroll position when the operator is reading history).
        useEffect(() => {
                // A frame later, so the router's own scroll-to-top on navigation
                // has already run and the thread opens on its latest message.
                const frame = requestAnimationFrame(() => {
                        if (isAtBottomRef.current) scrollToBottom(false)
                })
                return () => cancelAnimationFrame(frame)
        }, [scrollToBottom])
        // Scroll when the operator sends a message (they expect to see it).
        useEffect(() => {
                if (pendingMessages.length > 0) scrollToBottom()
        }, [pendingMessages.length, scrollToBottom])
        // Polled messages scroll only after React has committed the new bubble,
        // so the final scroll target includes its full animated height.
        useEffect(() => {
                if (polledMessages.length > 0 && isAtBottomRef.current) scrollToBottom()
        }, [polledMessages.length, scrollToBottom])

        function handleSent(message: ThreadMessage) {
                setPendingMessages((prev) => [...prev, message])
        }

        const arrivalInitial = reduceMotion
                ? { opacity: 0.55 }
                : { opacity: 0, transform: 'translate3d(0,9px,0) scale(0.985)' }
        const arrivalTransition = reduceMotion
                ? { opacity: { duration: 0.16 } }
                : {
                        transform: { type: 'spring' as const, duration: 0.4, bounce: 0 },
                        opacity: { duration: 0.2, ease: [0.23, 1, 0.32, 1] as const },
                        layout: { type: 'spring' as const, duration: 0.36, bounce: 0 },
                }

        // overflow-clip below lg: it rounds the corners like hidden but is not a
        // scroll container, so the sticky reply box can stick to the viewport.
        return (
                <div ref={rootRef} className={cn('flex min-w-0 flex-1 flex-col overflow-clip lg:overflow-hidden', embedded ? 'min-h-0' : 'conv-thread spatial-surface min-h-[36rem] rounded-sheet lg:min-h-0')}>
                        {!embedded && (
                                <div className="conv-thread-head flex shrink-0 items-center justify-between gap-3 border-b border-black/[0.06] px-4 py-2.5 sm:py-3 lg:py-2"><div className="min-w-0"><p className="text-xs font-bold text-black/75">{locale === 'fa' ? 'گفتگوی زنده' : 'Live conversation'}</p><p className="mt-0.5 hidden text-[12px] text-[var(--text-muted)] sm:block lg:hidden">{locale === 'fa' ? 'پیام‌های تازه خودکار نمایش داده می‌شوند' : 'New messages appear automatically'}</p></div><span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-[12px] font-bold text-emerald-700"><span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />{locale === 'fa' ? 'آنلاین' : 'Online'}</span></div>
                        )}
                        {/* dir="ltr" pins the bubble sides: the CUSTOMER is always on the
                            visual LEFT and the agent/operator on the RIGHT, identically in
                            every locale. This is the operator's side of the chat, so their
                            own side is the right one, as in any messenger; the widget and
                            chat link mirror it for the customer. Bubble text keeps
                            dir="auto" so Persian still reads RTL. */}
                        <div ref={scrollRef} onScroll={handleScroll} dir="ltr" className="relative min-h-0 flex-1 space-y-3 p-4 lg:overflow-y-auto">
                                <AnimatePresence initial={false}>
                                {messages.map((m) => {
                                        if (!visibleIds.has(m.id)) return <Fragment key={m.id}>{dayPill(m.id)}<ConversationSessionDivider locale={locale} /></Fragment>
                                        const isUser = m.role === 'USER'
                                        const isLiveMessage = !initialMessageIdsRef.current.has(m.id)
                                        if (m.role === 'SYSTEM') {
                                                return (
                                                        <Fragment key={m.id}>
                                                        {dayPill(m.id)}
                                                        {handoffBeforeId === m.id && handoffMarker}
                                                        <motion.div
                                                                id={`message-${m.id}`}
                                                                layout={reduceMotion ? false : 'position'}
                                                                initial={isLiveMessage ? arrivalInitial : false}
                                                                animate={{ opacity: 1, transform: 'translate3d(0,0,0) scale(1)' }}
                                                                transition={arrivalTransition}
                                                                // Timeline rows are centered, so they take the page direction
                                                                // back from the LTR-pinned list to align their own copy.
                                                                dir={locale === 'fa' ? 'rtl' : 'ltr'}
                                                        >
                                                        <ConversationTimelineActivity
                                                                metadata={m.metadata}
                                                                locale={locale}
                                                                dateLabel={formatClock(m.createdAt, locale)}
                                                        />
                                                        </motion.div>
                                                        </Fragment>
                                                )
                                        }
                                        const isOperator =
                                                !!m.metadata &&
                                                typeof m.metadata === 'object' &&
                                                (m.metadata as Record<string, unknown>).operator === true
                                        const sourceLabel = isUser
                                                ? inboundSourceLabel(readInboundSource(m.metadata), locale)
                                                : null
                                        const showcase = isUser
                                                ? { text: m.content, products: [], checkout: null, cardPay: null }
                                                : parseProductShowcaseContent(m.content)
                                        const hasShowcase = showcase.products.length > 0
                                        const reactions = reactionsByMessageId.get(m.id) ?? []
                                        // Verified inbound channel media (photo/video/voice) is
                                        // rendered through the view-time proxy; the placeholder
                                        // label stands in only when the channel reference is
                                        // missing or has expired.
                                        const inboundMediaKind = isUser ? readInboundMediaKind(m.metadata) : null
                                        const mediaOnlyLabel = Boolean(inboundMediaKind) && isMediaPlaceholderText(m.content)
                                        // v3.2: scenario media receipts — render the real photo/video/audio
                                        // the automation sent and drop the bare «[تصویر]» notes from the text.
                                        // A scenario reply with a part-by-part receipt draws every
                                        // piece (Direct text, buttons, media, the public comment
                                        // reply) in its own bubble instead of one joined text.
                                        const scenarioReceipt = isUser ? null : readOutboundReceipt(m.metadata)
                                        const outboundMedia = isUser || scenarioReceipt ? null : readOutboundMedia(m.metadata)
                                        const displayText = scenarioReceipt
                                                ? ''
                                                : outboundMedia
                                                ? stripOutboundMediaNotes(showcase.text)
                                                : showcase.text
                                        const ticks = isUser ? null : (
                                                <DeliveryTicks
                                                        metadata={m.metadata}
                                                        createdAt={m.createdAt}
                                                        seenUntil={seenUntil}
                                                        locale={locale}
                                                        onDark={isOperator && Boolean(displayText)}
                                                        className="ms-1 align-[-3px]"
                                                />
                                        )
                                        return (
                                                <Fragment key={m.id}>
                                                {dayPill(m.id)}
                                                {sessionBoundaries.has(m.id) && <ConversationSessionDivider locale={locale} />}
                                                {handoffBeforeId === m.id && handoffMarker}
                                                <motion.div
                                                        key={m.id}
                                                        id={`message-${m.id}`}
                                                        layout={reduceMotion ? false : 'position'}
                                                        initial={isLiveMessage ? arrivalInitial : false}
                                                        animate={{ opacity: 1, transform: 'translate3d(0,0,0) scale(1)' }}
                                                        transition={arrivalTransition}
                                                        className={cn('flex scroll-mt-28', isUser ? 'justify-start' : 'justify-end')}
                                                >
                                                        <div
                                                                className={cn(
                                                                        'flex max-w-[82%] flex-col',
                                                                        isUser ? 'items-start' : 'items-end',
                                                                        hasShowcase && !isUser && 'w-full max-w-full',
                                                                )}
                                                        >
                                                                {inboundMediaKind && (
                                                                        <div className={cn('mb-1.5 flex max-w-full flex-col', isUser ? 'items-start' : 'items-end')}>
                                                                                <InboundMedia
                                                                                        conversationId={conversationId}
                                                                                        messageId={m.id}
                                                                                        kind={inboundMediaKind}
                                                                                        locale={locale}
                                                                                />
                                                                                {mediaOnlyLabel && (
                                                                                        <MessageTime at={m.createdAt} locale={locale} side={isUser ? 'start' : 'end'} className="mt-1 w-full px-1 text-[var(--text-muted)]" />
                                                                                )}
                                                                        </div>
                                                                )}
                                                                {scenarioReceipt && (
                                                                        <ScenarioReceiptView
                                                                                receipt={scenarioReceipt}
                                                                                locale={locale}
                                                                                dateLabel={formatClock(m.createdAt, locale)}
                                                                                status={ticks}
                                                                                productRail={hasShowcase ? (
                                                                                        <ProductShowcaseRail
                                                                                                products={showcase.products}
                                                                                                locale={locale}
                                                                                                compact
                                                                                                className="max-w-[46rem]"
                                                                                        />
                                                                                ) : undefined}
                                                                        />
                                                                )}
                                                                {outboundMedia && (
                                                                        <div className="mb-1.5 flex max-w-full flex-col items-end gap-1.5">
                                                                                {outboundMedia.map((media, index) => (
                                                                                        <OutboundMediaView
                                                                                                key={`${m.id}-outbound-${index}`}
                                                                                                media={media}
                                                                                                locale={locale}
                                                                                        />
                                                                                ))}
                                                                        </div>
                                                                )}
                                                                {displayText && !mediaOnlyLabel && (
                                                                <div className="relative max-w-full">
                                                                {isLiveMessage && (
                                                                        <motion.span
                                                                                aria-hidden="true"
                                                                                className="pointer-events-none absolute -inset-1 z-0 rounded-card bg-gradient-to-br from-amber-600/24 via-fuchsia-400/12 to-emerald-400/18 blur-[2px]"
                                                                                initial={{ opacity: 0.78, transform: 'scale(0.96)' }}
                                                                                animate={{ opacity: 0, transform: 'scale(1.06)' }}
                                                                                transition={{ duration: reduceMotion ? 0.45 : 1.15, ease: [0.23, 1, 0.32, 1] }}
                                                                        />
                                                                )}
                                                                {/* Voices as in the artifact «پنل طلایی»: the customer is a white
                                                                    card, the agent is quiet grey (a gold name), a person is ink;
                                                                    only an automation (scenario receipt) is soft gold. */}
                                                                <ConversationBubble
                                                                        side={isUser ? 'start' : 'end'}
                                                                        tone={isUser ? 'card' : isOperator ? 'inverse' : 'muted'}
                                                                        className="relative z-[1] max-w-full py-2"
                                                                >
                                                                        {!isUser && (
                                                                                <span dir="auto" className={cn('mb-0.5 flex items-center gap-1 text-[12px] font-medium', isOperator ? 'opacity-60' : 'text-[var(--signal-strong)]')}>
                                                                                        {isOperator ? <Headphones className="h-3 w-3" aria-hidden="true" /> : <Sparkles className="h-3 w-3" aria-hidden="true" />}
                                                                                        {isOperator ? t('operatorBadge') : (locale === 'fa' ? 'ایجنت' : 'Agent')}
                                                                                </span>
                                                                        )}
                                                                        {sourceLabel && (
                                                                                <span dir="auto" className="mb-1 block text-[12px] font-semibold text-[var(--text-secondary)] opacity-75">
                                                                                        {sourceLabel}
                                                                                </span>
                                                                        )}
                                                                        <ConversationText
                                                                                text={displayText}
                                                                                markdown={!isUser}
                                                                        />
                                                                        {/* text-end resolves against the LTR-pinned list, so the
                                                                            timestamp sits in the bubble's trailing corner in both
                                                                            locales instead of following the page direction. */}
                                                                        <MessageTime
                                                                                at={m.createdAt}
                                                                                locale={locale}
                                                                                side={isUser ? 'start' : 'end'}
                                                                                ticks={ticks}
                                                                                className={cn('mt-1', isOperator ? 'text-[var(--bg-base)]' : 'text-[var(--text-muted)]')}
                                                                                dim={isOperator}
                                                                        />
                                                                </ConversationBubble>
                                                                </div>
                                                                )}
                                                                {!isUser && showcase.checkout && (
                                                                        <div className="mt-2">
                                                                                <CheckoutCardView card={showcase.checkout} accent="var(--text-primary, #111111)" onAccent="var(--bg-base, #ffffff)" />
                                                                        </div>
                                                                )}
                                                                {!isUser && showcase.cardPay && (
                                                                        <div className="mt-2">
                                                                                <CardPayCardView
                                                                                        card={showcase.cardPay}
                                                                                        accent="var(--text-primary, #111111)"
                                                                                        onAccent="var(--bg-base, #ffffff)"
                                                                                        canClaim={false}
                                                                                        actions={(status, apply) => <CardPayOwnerActions authority={showcase.cardPay!.authority} status={status} onStatus={apply} />}
                                                                                />
                                                                        </div>
                                                                )}
                                                                {!isUser && hasShowcase && !scenarioReceipt && (
                                                                        <ProductShowcaseRail
                                                                                products={showcase.products}
                                                                                locale={locale}
                                                                                compact
                                                                                // No w-full: the rail shrink-wraps to its cards so a
                                                                                // one/two-card vitrine hugs the agent side (right),
                                                                                // exactly like the bubble above it.
                                                                                className="mt-2 max-w-[46rem]"
                                                                        />
                                                                )}
                                                                {/* An outgoing message with no text bubble (product cards, a
                                                                    payment or checkout card, media) keeps its time and ticks
                                                                    on a line under what it sent. */}
                                                                {!isUser && !displayText && !scenarioReceipt && (
                                                                        <MessageTime at={m.createdAt} locale={locale} side="end" ticks={ticks} className="mt-1 w-full px-1 text-[var(--text-muted)]" />
                                                                )}
                                                                {reactions.length > 0 && (
                                                                        <MessageReactions
                                                                                reactions={reactions}
                                                                                side={isUser ? 'start' : 'end'}
                                                                                locale={locale}
                                                                                // Sit on the bubble's edge only when the text bubble is
                                                                                // the last thing drawn; under cards or a time line it
                                                                                // would cover them, so it drops below instead.
                                                                                overlap={Boolean(displayText) && !mediaOnlyLabel && !showcase.checkout && !showcase.cardPay && !(hasShowcase && !scenarioReceipt)}
                                                                        />
                                                                )}
                                                                {!isUser && (
                                                                        <MessageActivityReceipts
                                                                                metadata={m.metadata}
                                                                                locale={locale}
                                                                        />
                                                                )}
                                                        </div>
                                                </motion.div>
                                                </Fragment>
                                        )
                                })}
                                </AnimatePresence>
                                {handoffBeforeId === 'END' && handoffMarker}
                                {/* T1-A: the agent's next message forming in its own grey bubble, gold name
                                    and all, so the reply lands in the same place. Only while a turn runs. */}
                                {aiTyping && (
                                        <div className="conv-typing flex justify-end" role="status" aria-live="polite" aria-label={locale === 'fa' ? 'ایجنت در حال نوشتن است' : 'The agent is typing'}>
                                                <ConversationBubble side="end" tone="muted" className="flex flex-col items-end gap-0.5 py-2">
                                                        <span dir="auto" className="flex items-center gap-1 text-[12px] font-medium text-[var(--signal-strong)]">
                                                                <Sparkles className="h-3 w-3" aria-hidden="true" />
                                                                {locale === 'fa' ? 'ایجنت' : 'Agent'}
                                                        </span>
                                                        <TypingDots className="text-[var(--text-secondary)]" />
                                                </ConversationBubble>
                                        </div>
                                )}
                                {/* T2-C: a web visitor typing, in the white card their message will come in. */}
                                {typing.customer && !commentThread && (
                                        <div className="conv-typing flex justify-start" role="status" aria-live="polite" aria-label={locale === 'fa' ? 'مشتری در حال نوشتن است' : 'The customer is typing'}>
                                                <ConversationBubble side="start" tone="card" className="flex items-center py-3">
                                                        <TypingDots className="text-[var(--text-primary)]" />
                                                </ConversationBubble>
                                        </div>
                                )}
                                {messages.length === 0 && (
                                        <p className="py-8 text-center text-sm text-[var(--text-muted)]">
                                                {t('noMessages')}
                                        </p>
                                )}
                                {/* Rises 12px into place with the count, which pops as it grows. */}
                                {hasNewMessages && messages.length > 0 && (
                                        <button
                                                dir={locale === 'fa' ? 'rtl' : 'ltr'}
                                                onClick={() => {
                                                        setHasNewMessages(false)
                                                        setNewCount(0)
                                                        scrollToBottom()
                                                }}
                                                className="conv-new-pill sticky bottom-[calc(var(--composer-h,0px)+0.75rem)] left-1/2 z-30 inline-flex -translate-x-1/2 items-center gap-1.5 rounded-full bg-white py-1.5 pe-1.5 ps-3.5 text-xs font-bold text-[var(--text-primary)] shadow-[0_10px_24px_-10px_rgba(17,17,17,0.45)] ring-1 ring-[var(--border-default)] lg:bottom-3 lg:z-10"
                                        >
                                                {locale === 'fa' ? 'پیام جدید' : 'New messages'}
                                                {newCount > 0 && (
                                                        <span key={newCount} className="conv-new-count grid h-5 min-w-5 place-items-center rounded-full bg-[var(--text-primary)] px-1.5 text-[12px] text-white tabular-nums">
                                                                {new Intl.NumberFormat(locale === 'fa' ? 'fa-IR' : 'en-US').format(Math.min(newCount, 99))}
                                                        </span>
                                                )}
                                        </button>
                                )}
                        </div>

                        {/* Below lg the page itself scrolls, so the reply box sticks to the
                            bottom of the screen (the tab bar is hidden here) instead of
                            waiting at the end of the thread. Phones: no card around the
                            thread, and the box floats over the messages, which fade out
                            under it (.conv-composer); a payment waiting for the owner
                            docks above it as a tab («منتظر تأیید شما»), drawn into the
                            peek slot by PaymentReviewSheet. Tablets: its white runs on
                            down past the box, since Safari's see-through toolbar sits
                            under a sticky bottom-0. */}
                        <div ref={composerRef} className={cn('sticky bottom-0 z-20 shrink-0 border-t border-[var(--border-subtle)] bg-white/95 p-3 backdrop-blur [padding-bottom:max(0.75rem,env(safe-area-inset-bottom))] after:pointer-events-none after:absolute after:inset-x-0 after:top-full after:h-[100dvh] after:bg-white lg:static lg:bg-transparent lg:backdrop-blur-none lg:after:hidden', !embedded && 'conv-composer')}>
                                {!embedded && <div data-composer-peek className="conv-peek-slot" />}
                                <OperatorReply
                                        conversationId={conversationId}
                                        channel={channel}
                                        commentThread={commentThread}
                                        tools={tools}
                                        onSent={handleSent}
                                />
                        </div>
                </div>
        )
}

/**
 * The day over its messages (artifact «پنل طلایی», `.day`): a small quiet
 * pill on the canvas, centered. «امروز» can differ between the server and
 * the browser around midnight, so the label may settle after hydration.
 */
function ConversationDayPill({ label, locale }: { label: string; locale: 'fa' | 'en' }) {
        return (
                <div role="separator" aria-label={label} dir={locale === 'fa' ? 'rtl' : 'ltr'} className="conv-day flex justify-center pt-1">
                        <span suppressHydrationWarning className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-0.5 text-[12px] leading-5 text-[var(--text-muted)]">{label}</span>
                </div>
        )
}

/**
 * A message's clock (and our ticks) on the message's own side: the
 * customer's at the left edge, ours at the right with the ticks outermost.
 * The day is on the pill above; the clock is isolated to read in its own
 * direction inside the LTR-pinned list.
 */
function MessageTime({
        at,
        locale,
        side,
        ticks,
        dim = false,
        className,
}: {
        at: string
        locale: 'fa' | 'en'
        side: 'start' | 'end'
        ticks?: ReactNode
        dim?: boolean
        className?: string
}) {
        return (
                // dir="ltr": the bubble's text may be RTL, but left/right here are
                // physical (customer left, us right), like the list itself.
                <span dir="ltr" className={cn('flex items-center gap-1 text-[12px] leading-4 tabular-nums', side === 'end' ? 'justify-end' : 'justify-start', className)}>
                        <bdi dir={locale === 'fa' ? 'rtl' : 'ltr'} suppressHydrationWarning className={cn(dim && 'opacity-40')}>{formatClock(at, locale)}</bdi>
                        {ticks}
                </span>
        )
}
