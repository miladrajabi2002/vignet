'use client'

import { MessageSources } from '@/components/crm/message-sources'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import { Bot, ChevronRight, ThumbsUp, ThumbsDown, SquarePen } from '@/components/ui/icons'
import { Mic } from 'lucide-react'
import { cn } from '@/lib/utils'
import { ChatComposer, type ChatComposerHandle } from '@/components/chat/chat-composer'
import { ConversationBubble, ConversationText } from '@/components/chat/conversation-bubble'
import { TypingIndicator } from '@/components/chat/typing-indicator'
import { parseProductShowcaseContent } from '@/components/products/product-showcase'
import { ProductShowcaseRail } from '@/components/products/product-showcase-rail'
import { CheckoutCardView } from '@/components/commerce/checkout-card-view'
import { CardPayCardView } from '@/components/commerce/card-pay-view'
import { detectSttLanguageHint } from '@/lib/ai/turn-language'
import { scrollBoxTo } from '@/lib/scroll-box'

interface Msg {
        role: 'user' | 'assistant'
        content: string
        id?: string
        rating?: 1 | -1 | null
        /** Sent by voice: the bubble shows the transcript under a «پیام صوتی» tag. */
        voice?: boolean
}

/** Voice error code (ChatComposerVoice.onError) → playground message key. */
const VOICE_ERRORS: Record<string, string> = {
        NO_CREDIT: 'noKey',
        AI_UNAVAILABLE: 'noKey',
        MIC_DENIED: 'micDenied',
        UNSUPPORTED: 'voiceUnsupported',
        TOO_SHORT: 'voiceTooShort',
        HOLD_HINT: 'voiceHoldHint',
        EMPTY: 'voiceEmpty',
        RATE_LIMIT: 'voiceRateLimit',
        TOO_LARGE: 'voiceTooLarge',
}

export function TestPlayground({
        agentId,
        welcomeMessage,
        suggestedPrompts = [],
        showSources = false,
        heightClass = 'h-[640px] max-h-[calc(100dvh-7rem)] min-h-[480px]',
        variant = 'card',
        onClose,
        autoSend,
}: {
        agentId: string
        welcomeMessage?: string | null
        /** O-5: «چرا این جواب را داد؟» under each answer (setup's test chat). */
        showSources?: boolean
        /** The card's height; setup gives it a shorter one beside the tone card. */
        heightClass?: string
        suggestedPrompts?: string[]
        /** `screen`: the phone's full-screen test chat (AG-C2), edge to edge. */
        variant?: 'card' | 'screen'
        /** Full screen: the back control at the start of the header. */
        onClose?: () => void
        /** Full screen opened from a suggested question: send it right away. */
        autoSend?: string
}) {
        const t = useTranslations('agents.playground')
        const locale = useLocale() === 'en' ? 'en' : 'fa'

        const [messages, setMessages] = useState<Msg[]>(
                welcomeMessage ? [{ role: 'assistant', content: welcomeMessage }] : [],
        )
        const [input, setInput] = useState('')
        const [streaming, setStreaming] = useState(false)
        const [error, setError] = useState<string | null>(null)
        const conversationId = useRef<string | undefined>(undefined)
        const [activeConversationId, setActiveConversationId] = useState<string | null>(null)
        const scrollRef = useRef<HTMLDivElement>(null)
        const inputRef = useRef<ChatComposerHandle>(null)
        const isAtBottomRef = useRef(true)
        const storageKey = `vigent:test-conversation:${agentId}`

        // Messenger threads have a durable platform externalId. Keep the test
        // playground equally continuous across a page refresh within this tab;
        // only the explicit "new conversation" action clears the thread.
        useEffect(() => {
                let savedConversationId: string | null = null
                try {
                        savedConversationId = window.sessionStorage.getItem(storageKey)
                } catch {
                        // Privacy modes can disable storage; the in-memory ref
                        // still preserves continuity while the page stays open.
                }
                if (!savedConversationId) return
                conversationId.current = savedConversationId
                setMessages([])
                setActiveConversationId(savedConversationId)
        }, [storageKey])

        // Track whether the owner is parked at the bottom. When they scroll up to
        // re-read an answer, streaming deltas must NOT yank them back down.
        // Same rule as the operator inbox thread.
        function handleScroll() {
                const el = scrollRef.current
                if (!el) return
                isAtBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80
        }

        const scrollToBottom = useCallback(() => {
                const el = scrollRef.current
                if (!el) return
                scrollBoxTo(el, el.scrollHeight)
        }, [])

        useEffect(() => {
                if (isAtBottomRef.current) scrollToBottom()
        }, [messages, scrollToBottom])

        // API conversations use persisted history as their return path for
        // operator replies. Once the SSE turn finishes, poll that shared
        // history so a reply sent from CRM appears here without another user
        // request or a page refresh — the same delivery contract as Chat Link
        // and Web Widget.
        useEffect(() => {
                if (!activeConversationId || streaming) return
                let cancelled = false
                let inFlight = false

                async function pollHistory() {
                        if (cancelled || inFlight || document.visibilityState === 'hidden') return
                        inFlight = true
                        try {
                                const res = await fetch(
                                        `/api/conversations/${encodeURIComponent(activeConversationId!)}/messages`,
                                        { headers: { Accept: 'application/json' }, cache: 'no-store' },
                                )
                                if (!res.ok) return
                                const data = await res.json() as { messages?: unknown[] }
                                if (cancelled || !Array.isArray(data.messages)) return
                                const historyMessages = data.messages

                                setMessages((current) => {
                                        const seenIds = new Set(
                                                current.flatMap((message) => message.id ? [message.id] : []),
                                        )
                                        const seenUserText = new Set(
                                                current
                                                        .filter((message) => message.role === 'user')
                                                        .map((message) => message.content),
                                        )
                                        const additions: Msg[] = []

                                        for (const raw of historyMessages) {
                                                if (!raw || typeof raw !== 'object') continue
                                                const row = raw as Record<string, unknown>
                                                const id = typeof row.id === 'string' ? row.id : null
                                                const content = typeof row.content === 'string' ? row.content : null
                                                if (!id || content == null || seenIds.has(id)) continue
                                                if (row.role === 'USER') {
                                                        if (seenUserText.has(content)) continue
                                                        additions.push({ id, role: 'user', content })
                                                } else if (row.role === 'ASSISTANT') {
                                                        additions.push({ id, role: 'assistant', content, rating: null })
                                                }
                                        }

                                        return additions.length > 0 ? [...current, ...additions] : current
                                })
                        } catch {
                                // A transient polling failure must not interrupt the test chat.
                        } finally {
                                inFlight = false
                        }
                }

                void pollHistory()
                const interval = window.setInterval(pollHistory, 5000)
                return () => {
                        cancelled = true
                        window.clearInterval(interval)
                }
        }, [activeConversationId, streaming])

        async function send(override?: string, opts?: { voice?: boolean }) {
                const text = (override ?? input).trim()
                if (!text || streaming) return
                setError(null)
                if (override === undefined) setInput('')
                setMessages((m) => [
                        ...m,
                        { role: 'user', content: text, voice: opts?.voice },
                        { role: 'assistant', content: '' },
                ])
                // Sending is always worth following, even if they had scrolled up.
                isAtBottomRef.current = true
                setStreaming(true)

                try {
                        const res = await fetch('/api/chat', {
                                method: 'POST',
                                headers: { 'Content-Type': 'application/json' },
                                body: JSON.stringify({
                                        agentId,
                                        message: text,
                                        conversationId: conversationId.current,
                                }),
                        })

                        if (!res.ok || !res.body) {
                                const data = await res.json().catch(() => ({}))
                                setError(data.error === 'NO_CREDIT' ? t('noKey') : t('error'))
                                setMessages((m) => m.slice(0, -1))
                                setInput(text)
                                setStreaming(false)
                                return
                        }

                        const reader = res.body.getReader()
                        const decoder = new TextDecoder()
                        let buffer = ''
                        let streamFailed = false

                        while (!streamFailed) {
                                const { done, value } = await reader.read()
                                if (done) break
                                buffer += decoder.decode(value, { stream: true })
                                const parts = buffer.split('\n\n')
                                buffer = parts.pop() ?? ''
                                for (const part of parts) {
                                        const line = part.trim()
                                        if (!line.startsWith('data:')) continue
                                                try {
                                                        const evt = JSON.parse(line.slice(5).trim())
                                                        if (evt.type === 'meta') {
                                                                conversationId.current = evt.conversationId
                                                                setActiveConversationId(evt.conversationId)
                                                                try {
                                                                        window.sessionStorage.setItem(storageKey, evt.conversationId)
                                                                } catch {}
                                                } else if (evt.type === 'delta') {
                                                        setMessages((m) => {
                                                                const next = [...m]
                                                                next[next.length - 1] = {
                                                                        ...next[next.length - 1],
                                                                        content: next[next.length - 1].content + evt.text,
                                                                }
                                                                return next
                                                        })
                                                } else if (evt.type === 'replace' && typeof evt.text === 'string') {
                                                        // The final, guarded reply with trusted product cards.
                                                        const finalText: string = evt.text
                                                        setMessages((m) => {
                                                                const next = [...m]
                                                                next[next.length - 1] = { ...next[next.length - 1], content: finalText }
                                                                return next
                                                        })
                                                } else if (evt.type === 'done' && evt.messageId) {
                                                        setMessages((m) => {
                                                                const next = [...m]
                                                                next[next.length - 1] = {
                                                                        ...next[next.length - 1],
                                                                        id: evt.messageId,
                                                                        rating: null,
                                                                }
                                                                return next
                                                        })
                                                } else if (evt.type === 'error') {
                                                        setError(t('error'))
                                                        streamFailed = true
                                                        break
                                                }
                                        } catch {
                                                /* ignore */
                                        }
                                }
                        }
                        if (streamFailed) {
                                setMessages((m) => m.slice(0, -1))
                                setInput((current) => current || text)
                        }
                } catch {
                        setError(t('error'))
                        setMessages((m) => m.slice(0, -1))
                        setInput((current) => current || text)
                } finally {
                        setStreaming(false)
                }
        }

        function resetSession() {
                if (streaming) return
                inputRef.current?.cancelVoice()
                conversationId.current = undefined
                setActiveConversationId(null)
                try {
                        window.sessionStorage.removeItem(storageKey)
                } catch {}
                setMessages(welcomeMessage ? [{ role: 'assistant', content: welcomeMessage }] : [])
                setInput('')
                setError(null)
                requestAnimationFrame(() => inputRef.current?.focus())
        }

        async function rate(msgId: string, value: 1 | -1, idx: number) {
                setMessages((m) => {
                        const next = [...m]
                        next[idx] = { ...next[idx], rating: value }
                        return next
                })
                await fetch(`/api/messages/${msgId}/rate`, {
                        method: 'PATCH',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ rating: value }),
                }).catch(() => {})
        }

        // Opened from a suggested question (AG-C2): ask it once.
        const autoSent = useRef(false)
        useEffect(() => {
                if (!autoSend || autoSent.current) return
                autoSent.current = true
                void send(autoSend)
                // eslint-disable-next-line react-hooks/exhaustive-deps
        }, [autoSend])

        // Before the first question the canvas is the widget's welcome: the agent's
        // greeting with the suggested questions under it. A restored thread
        // (activeConversationId) is never an intro, even while its history loads.
        const isIntro =
                !streaming &&
                !activeConversationId &&
                messages.every((m) => m.role === 'assistant' && !m.id)
        const introText = messages[0]?.content || ''

        return (
                <section className={cn('flex flex-col overflow-hidden', variant === 'screen' ? 'h-full bg-[var(--bg-base)]' : cn('spatial-surface rounded-card', heightClass))}>
                        {/* One header for the whole card: what this is, that it is live, and a fresh start. */}
                        <div className={cn('flex min-h-16 shrink-0 items-center justify-between gap-3 border-b border-[var(--border-subtle)] bg-white px-4 py-3', variant === 'screen' && 'ps-2 [padding-top:max(0.75rem,env(safe-area-inset-top))]')}>
                                <div className="flex min-w-0 items-center gap-3">
                                        {onClose && (
                                                <button
                                                        type="button"
                                                        onClick={onClose}
                                                        aria-label={locale === 'fa' ? 'بستن آزمایش' : 'Close test chat'}
                                                        className="spatial-press -me-1 grid h-10 w-10 shrink-0 place-items-center rounded-full text-[var(--text-primary)] hover:bg-black/[0.05] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
                                                >
                                                        <ChevronRight className="h-5 w-5 ltr:rotate-180" aria-hidden="true" />
                                                </button>
                                        )}
                                        <span className="relative grid h-10 w-10 shrink-0 place-items-center rounded-control border border-[var(--border-default)] bg-white text-[var(--text-primary)] shadow-[var(--shadow-xs)]">
                                                <Bot className="h-[1.1rem] w-[1.1rem]" aria-hidden="true" />
                                                <span className="absolute -end-0.5 -top-0.5 flex h-2.5 w-2.5" aria-hidden="true">
                                                        <span className="ui-live-ring text-success" />
                                                        <span className="relative inline-flex h-2.5 w-2.5 rounded-full border-2 border-white bg-success" />
                                                </span>
                                        </span>
                                        <div className="min-w-0">
                                                <h2 className="truncate text-sm font-bold text-[var(--text-primary)]">{t('title')}</h2>
                                                <p className="truncate text-[12px] text-[var(--text-muted)]">{t('sessionHint')}</p>
                                        </div>
                                </div>
                                <button
                                        type="button"
                                        onClick={resetSession}
                                        disabled={streaming}
                                        aria-label={t('newSession')}
                                        title={t('newSession')}
                                        className="spatial-press inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-full border border-[var(--border-default)] bg-white px-3 text-[13px] font-semibold text-[var(--text-primary)] shadow-[var(--shadow-xs)] transition-colors hover:border-[var(--border-hover)] hover:bg-[var(--bg-muted)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] disabled:cursor-not-allowed disabled:opacity-40 sm:px-4"
                                >
                                        <SquarePen className="h-4 w-4" aria-hidden="true" />
                                        <span className="hidden sm:inline">{t('newSession')}</span>
                                </button>
                        </div>

                        {/* dir=ltr pins the layout the way a customer sees any chat: their own
                            messages on the visual RIGHT, the agent on the LEFT, in every
                            dashboard locale. Message text keeps its own dir via ConversationText. */}
                        <div
                                ref={scrollRef}
                                onScroll={handleScroll}
                                dir="ltr"
                                className={cn('flex-1 space-y-3 overflow-y-auto px-3 py-4 sm:px-5 sm:py-5', variant === 'screen' ? 'bg-[var(--bg-base)]' : 'bg-white')}
                        >
                                {isIntro ? (
                                        <div className="flex min-h-full flex-col items-center justify-center gap-4 px-2 py-4 text-center motion-safe:animate-[playground-rise_0.35s_var(--ease-spatial)_both]">
                                                <span className="grid h-16 w-16 place-items-center rounded-card border border-[var(--border-default)] bg-white text-[var(--text-primary)] shadow-[var(--shadow-xs)]">
                                                        <Bot className="h-8 w-8" aria-hidden="true" />
                                                </span>
                                                <p dir="auto" className="max-w-sm text-[15px] font-medium leading-7 text-[var(--text-primary)]">
                                                        {introText || t('empty')}
                                                </p>
                                                {!introText && (
                                                        <p dir="auto" className="-mt-2 max-w-xs text-xs leading-5 text-[var(--text-muted)]">
                                                                {t('emptyHint')}
                                                        </p>
                                                )}
                                                {suggestedPrompts.length > 0 && (
                                                        <div
                                                                role="group"
                                                                aria-label={t('suggestions')}
                                                                dir="auto"
                                                                className="flex max-w-lg flex-wrap justify-center gap-2"
                                                        >
                                                                {suggestedPrompts.map((prompt, i) => (
                                                                        <button
                                                                                key={prompt}
                                                                                type="button"
                                                                                onClick={() => void send(prompt)}
                                                                                style={{ animationDelay: `${i * 60}ms` }}
                                                                                className="spatial-press min-h-11 rounded-full border border-[var(--border-default)] bg-white px-4 py-2 text-[13px] font-semibold leading-5 text-[var(--text-primary)] shadow-[var(--shadow-xs)] transition-colors hover:border-[var(--text-primary)] hover:bg-[var(--bg-muted)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] motion-safe:animate-[playground-rise_0.35s_var(--ease-spatial)_both]"
                                                                        >
                                                                                {prompt}
                                                                        </button>
                                                                ))}
                                                        </div>
                                                )}
                                        </div>
                                ) : (
                                        messages.map((m, i) => {
                                                const isUser = m.role === 'user'
                                                // Same rule as the chat link and widget: strip [[product:{…}]]
                                                // markers into real cards, and hold a partial marker back while
                                                // the last message is still streaming so machine syntax never
                                                // flashes on screen.
                                                const showcase = isUser
                                                        ? { text: m.content, products: [], checkout: null, cardPay: null }
                                                        : parseProductShowcaseContent(m.content, !streaming || i !== messages.length - 1)
                                                const hasShowcase = showcase.products.length > 0
                                                // The agent's avatar marks the last bubble of each run of agent messages.
                                                const lastOfRun = !isUser && messages[i + 1]?.role !== 'assistant'
                                                return (
                                                        <div
                                                                key={i}
                                                                className={cn(
                                                                        'flex items-end gap-2',
                                                                        isUser ? 'justify-end' : 'justify-start',
                                                                )}
                                                        >
                                                                {!isUser && (
                                                                        <span
                                                                                aria-hidden="true"
                                                                                className={cn(
                                                                                        'mb-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full bg-[var(--text-primary)] text-white',
                                                                                        !lastOfRun && 'invisible',
                                                                                )}
                                                                        >
                                                                                <Bot className="h-3.5 w-3.5" />
                                                                        </span>
                                                                )}
                                                                <div
                                                                        className={cn(
                                                                                'flex min-w-0 flex-col gap-1',
                                                                                isUser ? 'items-end' : 'items-start',
                                                                                hasShowcase ? 'w-full max-w-[46rem]' : 'max-w-[80%]',
                                                                        )}
                                                                >
                                                                        {showcase.text ? (
                                                                                <ConversationBubble
                                                                                        side={isUser ? 'end' : 'start'}
                                                                                        tone={isUser ? 'inverse' : variant === 'screen' ? 'light' : 'muted'}
                                                                                        className="max-w-full px-4"
                                                                                >
                                                                                        {m.voice && (
                                                                                                <span className="mb-0.5 flex items-center gap-1 text-[12px] font-semibold opacity-70">
                                                                                                        <Mic className="h-3.5 w-3.5" aria-hidden="true" />
                                                                                                        {t('voiceMessage')}
                                                                                                </span>
                                                                                        )}
                                                                                        <ConversationText
                                                                                                text={showcase.text}
                                                                                                markdown={m.role === 'assistant'}
                                                                                        />
                                                                                </ConversationBubble>
                                                                        ) : !hasShowcase ? (
                                                                                <TypingIndicator
                                                                                        label={t('typing')}
                                                                                        variant={variant === 'screen' ? 'light' : 'app'}
                                                                                        patient
                                                                                        locale={locale}
                                                                                />
                                                                        ) : null}
                                                                        {!isUser && showcase.checkout && (
                                                                                <div className="mt-1.5">
                                                                                        <CheckoutCardView card={showcase.checkout} accent="var(--text-primary, #111111)" onAccent="var(--bg-base, #ffffff)" />
                                                                                </div>
                                                                        )}
                                                                        {!isUser && showcase.cardPay && (
                                                                                <div className="mt-1.5">
                                                                                        <CardPayCardView card={showcase.cardPay} accent="var(--text-primary, #111111)" onAccent="var(--bg-base, #ffffff)" />
                                                                                </div>
                                                                        )}
                                                                        {m.role === 'assistant' && hasShowcase && (
                                                                                <ProductShowcaseRail
                                                                                        products={showcase.products}
                                                                                        locale={locale}
                                                                                        compact
                                                                                        // No w-full: shrink-wrap so a one/two-card
                                                                                        // vitrine hugs the agent side.
                                                                                        className="mt-1"
                                                                                />
                                                                        )}
                                                                        {m.role === 'assistant' && m.id && m.content && (
                                                                                <div className="-ms-1 flex items-center">
                                                                                        <RateButton
                                                                                                active={m.rating === 1}
                                                                                                activeClass="text-success"
                                                                                                label={t('rateGood')}
                                                                                                onClick={() => rate(m.id!, 1, i)}
                                                                                        >
                                                                                                <ThumbsUp className="h-3.5 w-3.5" aria-hidden="true" />
                                                                                        </RateButton>
                                                                                        <RateButton
                                                                                                active={m.rating === -1}
                                                                                                activeClass="text-danger"
                                                                                                label={t('rateBad')}
                                                                                                onClick={() => rate(m.id!, -1, i)}
                                                                                        >
                                                                                                <ThumbsDown className="h-3.5 w-3.5" aria-hidden="true" />
                                                                                        </RateButton>
                                                                                </div>
                                                                        )}
                                                                        {showSources && m.role === 'assistant' && m.id && activeConversationId && (
                                                                                <MessageSources conversationId={activeConversationId} messageId={m.id} fa={locale === 'fa'} />
                                                                        )}
                                                                </div>
                                                        </div>
                                                )
                                        })
                                )}
                        </div>

                        {error && (
                                <div role="alert" className="shrink-0 border-t border-danger/20 bg-danger/5 px-4 py-2 text-xs text-danger">
                                        {error}
                                </div>
                        )}

                        <div className="shrink-0 border-t border-[var(--border-subtle)] bg-white">
                                <div className={cn('p-3', variant === 'screen' && '[padding-bottom:max(0.75rem,env(safe-area-inset-bottom))]')}>
                                        <ChatComposer
                                                ref={inputRef}
                                                value={input}
                                                onChange={setInput}
                                                onSend={() => void send()}
                                                placeholder={t('placeholder')}
                                                inputLabel={t('placeholder')}
                                                busy={streaming}
                                                sendLabel={streaming ? t('sending') : t('send')}
                                                dir={input ? 'auto' : locale === 'fa' ? 'rtl' : 'ltr'}
                                                voice={{
                                                        language: detectSttLanguageHint(messages),
                                                        locale,
                                                        // Like Vigento: the recording goes out as the message itself.
                                                        onTranscript: (text) => void send(text, { voice: true }),
                                                        onError: (code) => setError(t(VOICE_ERRORS[code] ?? 'voiceError')),
                                                        recordLabel: t('record'),
                                                        sendVoiceLabel: t('sendVoice'),
                                                        cancelLabel: t('cancelVoice'),
                                                        recordingLabel: t('recording'),
                                                        slideCancelLabel: t('slideCancel'),
                                                        slideLockLabel: t('slideLock'),
                                                        transcribingLabel: t('transcribing'),
                                                }}
                                        />
                                </div>
                        </div>
                </section>
        )
}

/** Thumbs under an agent reply: quiet until chosen, a full touch target on phones. */
function RateButton({
        active,
        activeClass,
        label,
        onClick,
        children,
}: {
        active: boolean
        activeClass: string
        label: string
        onClick: () => void
        children: React.ReactNode
}) {
        return (
                <button
                        type="button"
                        onClick={onClick}
                        aria-label={label}
                        aria-pressed={active}
                        title={label}
                        className={cn(
                                'inline-flex h-11 w-11 items-center justify-center rounded-btn transition-colors hover:bg-black/[0.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] sm:h-8 sm:w-8',
                                active ? activeClass : 'text-[var(--text-muted)] hover:text-[var(--text-secondary)]',
                        )}
                >
                        {children}
                </button>
        )
}
