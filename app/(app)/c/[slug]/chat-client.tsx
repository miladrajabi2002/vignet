'use client'

/**
 * Public Chat Link experience (/c/[slug]) — a standalone, mobile-first,
 * full-screen chat with one agent. Built for the Instagram-bio use case:
 * opens fast inside in-app browsers, 100dvh layout, safe-area padding,
 * 16px inputs (no iOS zoom), streaming replies with product cards.
 */

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import Link from 'next/link'
import { motion, useReducedMotion } from 'framer-motion'
import { ArrowRight as BackArrow } from 'lucide-react'
import { Check, CheckCheck, ChevronLeft, Globe, History, MapPin, MessageCircle, Plus, RotateCcw, Sparkles, User, Phone } from '@/components/ui/icons'
import { InstagramIcon } from '@/components/marketing/social-links'
import { contrastOn } from '@/lib/widget/config'
import type { ChatLinkSettings } from '@/lib/chat-link/config'
import { toEnglishDigits } from '@/lib/phone'
import { cn } from '@/lib/utils'
import { ChatComposer, type ChatComposerVoiceFailure } from '@/components/chat/chat-composer'
import { ConversationBubble, ConversationText } from '@/components/chat/conversation-bubble'
import { TypingIndicator } from '@/components/chat/typing-indicator'
import { TYPING_PING_MS } from '@/lib/live/typing-store'
import {
	parseProductShowcaseContent,
	type ShowcaseProduct,
} from '@/components/products/product-showcase'
import { ProductShowcaseRail } from '@/components/products/product-showcase-rail'
import { CheckoutCardView } from '@/components/commerce/checkout-card-view'
import { CardPayCardView } from '@/components/commerce/card-pay-view'
import type { CardPayView } from '@/lib/payments/card/pay-card'
import { parseCheckoutDirective, type CheckoutCard } from '@/lib/commerce/checkout-card'
import { LATIN_DIGIT_RE, latinDigitToPersian } from '@/lib/agent/parsers/digits'
import { scrollBoxTo } from '@/lib/scroll-box'
import { keepFocusedFieldInView, useKeyboardFit } from '@/lib/hooks/use-keyboard-fit'
import { EASE } from '@/lib/motion'

// ─── Types ──────────────────────────────────────────────────────────────────

type ProductCard = ShowcaseProduct

type Msg =
	| { id: string; role: 'user'; text: string }
	| {
			id: string
			role: 'assistant'
			text: string
			cards: ProductCard[]
			checkout?: CheckoutCard | null
			cardPay?: CardPayView | null
			done: boolean
			serverId?: string
	  }
	| { id: string; role: 'error'; text: string; retryText?: string }

type RecentChat = { id: string; token: string; title: string; ts: number }
type HistoryMessage = { id: string; role: 'user' | 'assistant'; content: string }
type ChatHistory = { messages: HistoryMessage[]; unseen?: number }
const RECENT_CHAT_LIMIT = 10

function mergeRecentChats(chats: RecentChat[], chat: RecentChat): RecentChat[] {
	return [chat, ...chats.filter((saved) => saved.id !== chat.id)]
		.sort((a, b) => b.ts - a.ts)
		.slice(0, RECENT_CHAT_LIMIT)
}

/** «۱۴:۳۰» today, «دیروز», then a short date — enough to tell chats apart. */
function recentWhen(ts: number): string {
	const now = new Date()
	const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
	if (ts >= today) return new Date(ts).toLocaleTimeString('fa-IR', { hour: '2-digit', minute: '2-digit' })
	if (ts >= today - 864e5) return 'دیروز'
	return new Date(ts).toLocaleDateString('fa-IR', { month: 'short', day: 'numeric' })
}

function restoreMessages(history: ChatHistory): Msg[] {
	return history.messages.slice(-60).map((m) => m.role === 'user'
		? { id: m.id, role: 'user', text: m.content }
		: { id: m.id, role: 'assistant', ...parseAssistant(m.content, true), done: true, serverId: m.id })
}

function fetchChatHistory(slug: string, id: string, token: string, seen = false) {
	return fetch(
		`/api/chat-link/${encodeURIComponent(slug)}/chat?conversationId=${encodeURIComponent(id)}${seen ? '&seen=1' : ''}`,
		{ cache: 'no-store', headers: { Accept: 'application/json', 'X-Vigent-Conversation-Token': token } },
	)
}

type Props = {
	slug: string
	name: string
	avatar: string | null
	welcomeMessage: string | null
	settings: ChatLinkSettings
	/** A few of the agent's products for the intro state (empty = no shelf). */
	showcase?: ShowcaseProduct[]
	/** Opening-hours state at render time; null when the link has no hours. */
	hours?: { open: boolean; until: string } | null
	/** Tracking link the visitor arrived through (`?src=`). */
	source?: string | null
}

// ─── Assistant parsing (mirrors public/widget/loader.js) ────────────────────

function parseAssistant(
	raw: string,
	done: boolean,
): { text: string; cards: ProductCard[]; checkout: CheckoutCard | null; cardPay: CardPayView | null } {
	const checkoutSplit = parseCheckoutDirective(raw)
	const shared = parseProductShowcaseContent(checkoutSplit.text, done)
	return { text: shared.text, cards: done ? shared.products : [], checkout: done ? checkoutSplit.checkout : null, cardPay: done ? shared.cardPay : null }
}

function errorText(code?: string): string {
	switch (code) {
		case 'RATE_LIMIT':
			return 'تعداد پیام‌ها زیاد شد — چند لحظه صبر کنید و دوباره بفرستید.'
		case 'PLAN_BLOCKED':
			return 'ظرفیت گفتگوی این صفحه فعلاً تکمیل است. کمی بعد سر بزنید.'
		case 'OPERATOR_ACTIVE':
			return 'پیامت ثبت شد؛ ادامه این گفتگو در اختیار اپراتور است.'
		default:
			return 'ارسال پیام ناموفق بود. دوباره تلاش کنید.'
	}
}

/**
 * A voice question that failed before its words arrived: the composer's capsule
 * says why (owner's pick P2). Null = not a voice fault; it stays a chat row.
 * No code means the request itself failed, so the same recording can go again.
 */
function voiceFailure(code?: string): ChatComposerVoiceFailure | null {
	switch (code) {
		case 'EMPTY_TRANSCRIPT':
			return { message: 'متوجه نشدم، دوباره بگویید' }
		case 'STT_FAILED':
			return { message: 'تبدیل صدا انجام نشد', retryable: true }
		case 'TOO_LARGE':
			return { message: 'پیام صوتی خیلی طولانی بود' }
		case 'VOICE_DISABLED':
		case 'NO_CREDIT':
			return { message: 'پیام صوتی الان در دسترس نیست' }
		case undefined:
			return { message: 'پیام صوتی ارسال نشد', retryable: true }
		default:
			return null
	}
}

/** What the visitor sees when recording itself fails (before anything is sent). */
function voiceNoteText(code: string): string {
	switch (code) {
		case 'MIC_DENIED':
			return 'دسترسی به میکروفون داده نشد. از تنظیمات مرورگر اجازه بدهید.'
		case 'UNSUPPORTED':
			return 'این مرورگر ضبط صدا را پشتیبانی نمی‌کند؛ لطفاً بنویسید.'
		case 'TOO_SHORT':
			return 'صدا خیلی کوتاه بود.'
		case 'HOLD_HINT':
			return 'برای ضبط، دکمه را نگه دارید و حرف بزنید؛ یا یک بار لمسش کنید.'
		default:
			return 'ضبط صدا انجام نشد. دوباره امتحان کنید یا بنویسید.'
	}
}

function isRetryableError(code?: string): boolean {
	return !['PLAN_BLOCKED', 'OPERATOR_ACTIVE', 'LEAD_REQUIRED', 'WIDGET_DISABLED'].includes(
		code ?? '',
	)
}

let idCounter = 0
const nextId = () => `m${Date.now()}-${++idCounter}`

// ─── Component ───────────────────────────────────────────────────────────────

export function ChatLinkClient({
	slug,
	name,
	avatar,
	welcomeMessage,
	settings,
	showcase = [],
	hours = null,
	source = null,
}: Props) {
	const closed = hours?.open === false
	const accent = settings.primaryColor
	const onAccent = contrastOn(accent)
	const reduce = useReducedMotion()
	// W9: the suggested question just tapped and where its button was. A ref,
	// not a field on the message: messages are saved, and a reload must not
	// replay the move.
	const pickedRef = useRef<{ text: string; rect: DOMRect; at: number } | null>(null)
	const takePicked = useCallback(() => {
		const picked = pickedRef.current
		pickedRef.current = null
		// A send that never showed the message must not move a later one.
		return picked && performance.now() - picked.at < 1500 ? picked.rect : null
	}, [])

	const convKey = `vgt-cl-conv-${slug}`
	const msgsKey = `vgt-cl-msgs-${slug}`
	const leadKey = `vgt-cl-lead-${slug}`
	const recentKey = `vgt-cl-recent-${slug}`

	const [messages, setMessages] = useState<Msg[]>([])
	const [input, setInput] = useState('')
	// Voice questions: on when the owner left «پیام صوتی» on and this browser
	// can record (in-app browsers often cannot: then there is no mic at all).
	const [voiceSupported, setVoiceSupported] = useState(false)
	const [voiceOff, setVoiceOff] = useState(false)
	const [voiceNote, setVoiceNote] = useState('')
	useEffect(() => {
		const can =
			typeof window.MediaRecorder === 'function' &&
			typeof navigator.mediaDevices?.getUserMedia === 'function'
		// eslint-disable-next-line react-hooks/set-state-in-effect -- browser capability, known only after mount
		setVoiceSupported(can)
	}, [])
	useEffect(() => {
		if (!voiceNote) return
		const timer = window.setTimeout(() => setVoiceNote(''), 5000)
		return () => window.clearTimeout(timer)
	}, [voiceNote])
	const [streaming, setStreaming] = useState(false)
	const [hydrated, setHydrated] = useState(false)
	const [view, setView] = useState<'chat' | 'recent'>('chat')
	const [recent, setRecent] = useState<RecentChat[]>([])
	const [openingId, setOpeningId] = useState<string | null>(null)
	const [historyError, setHistoryError] = useState('')
	const recentRef = useRef<RecentChat[]>([])
	// Lead-capture gate: null = not needed / already given, 'pending' = show form
	const [leadPending, setLeadPending] = useState(false)
	const [leadName, setLeadName] = useState('')
	const [leadPhone, setLeadPhone] = useState('')
	// Ticks on the customer's own messages: how many of the latest ones are
	// still unread on our side (one tick); the rest show two. null = not known
	// yet, so every message shows one tick until the server says more.
	const [unseen, setUnseen] = useState<number | null>(null)
	// Messages that never reached us (send failed): no tick, and left out of
	// the count so it does not shift onto the messages before them.
	const [untickedIds, setUntickedIds] = useState<ReadonlySet<string>>(() => new Set())
	// The operator is typing in the panel right now (real server state).
	const [operatorTyping, setOperatorTyping] = useState(false)
	const lastTypingPingRef = useRef(0)
	const messagesRef = useRef<Msg[]>([])
	messagesRef.current = messages

	const convIdRef = useRef<string | null>(null)
	const convTokenRef = useRef<string | null>(null)
	const leadRef = useRef<{ name: string; phone: string } | null>(null)
	const rootRef = useRef<HTMLDivElement>(null)
	const scrollerRef = useRef<HTMLDivElement>(null)
	const historyBtnRef = useRef<HTMLButtonElement>(null)

	const saveRecent = useCallback((chat: RecentChat) => {
		const chats = mergeRecentChats(recentRef.current, chat)
		recentRef.current = chats
		setRecent(chats)
		try { localStorage.setItem(recentKey, JSON.stringify(chats)) } catch {}
	}, [recentKey])

	// Restore the active thread and migrate it into the list for returning visitors.
	useEffect(() => {
		let cancelled = false
		async function hydrate() {
			let storedLead = false
			try {
				const entries: unknown = JSON.parse(localStorage.getItem(recentKey) ?? '[]')
				recentRef.current = Array.isArray(entries) ? entries.filter((chat): chat is RecentChat =>
					typeof chat?.id === 'string' && typeof chat.token === 'string' &&
					typeof chat.title === 'string' && Number.isFinite(chat.ts) && chat.ts >= 0 && chat.ts <= Date.now(),
				).slice(0, RECENT_CHAT_LIMIT) : []
				setRecent(recentRef.current)
			} catch {}
			try {
				const id = localStorage.getItem(convKey)
				const token = localStorage.getItem(`${convKey}:token`)
				convIdRef.current = id
				convTokenRef.current = token
				const lead = localStorage.getItem(leadKey)
				if (lead) {
					leadRef.current = JSON.parse(lead)
					storedLead = Boolean(leadRef.current)
				}
				const cached = JSON.parse(localStorage.getItem(msgsKey) ?? '[]')
				// Error rows are moments, not history: older saves may still hold some.
				let restored: Msg[] = Array.isArray(cached) ? cached.filter((m: Msg) => m?.role !== 'error').slice(-60) : []
				if (id && token && restored.length === 0) {
					const res = await fetchChatHistory(slug, id, token)
					if (res.ok) {
						const history: ChatHistory = await res.json()
						if (cancelled) return
						restored = restoreMessages(history)
						setUnseen(history.unseen ?? null)
					}
				}
				if (cancelled) return
				setMessages(restored)
				if (id && token && !recentRef.current.some((chat) => chat.id === id)) {
					saveRecent({ id, token, title: restored.find((m) => m.role === 'user')?.text.slice(0, 120) ?? '', ts: Date.now() })
				}
			} catch {
				/* Chat can continue when storage or the history endpoint is unavailable. */
			}
			if (!cancelled) {
				setLeadPending(settings.leadCapture && !storedLead && !convTokenRef.current)
				setHydrated(true)
			}
		}
		void hydrate()
		return () => { cancelled = true }
	}, [convKey, leadKey, msgsKey, recentKey, saveRecent, settings.leadCapture, slug])

	// «?q=…» from the digital menu («درباره این غذا بپرسید», «ارسال در
	// گفتگو»): the question is typed in for the customer, never auto-sent.
	useEffect(() => {
		try {
			const prefill = new URLSearchParams(window.location.search).get('q')
			if (prefill) setInput(prefill.slice(0, 300))
		} catch {
			/* malformed URL — nothing to prefill */
		}
	}, [])

	// Persist transcript to localStorage so it survives a tab close / refresh.
	useEffect(() => {
		if (!hydrated) return
		try {
			localStorage.setItem(
				msgsKey,
				JSON.stringify(messages.filter((m) => m.role !== 'error').slice(-60)),
			)
		} catch {
			/* ignore quota */
		}
	}, [messages, msgsKey, hydrated])

	// force=false respects the reader's position: if the visitor scrolled up
	// to read older messages, streaming deltas won't yank them back down.
	const scrollDown = useCallback((smooth = true, force = true) => {
		const el = scrollerRef.current
		if (!el) return
		if (!force) {
			const gap = el.scrollHeight - el.scrollTop - el.clientHeight
			if (gap > 120) return
		}
		requestAnimationFrame(() => {
			scrollBoxTo(el, el.scrollHeight, smooth ? 'smooth' : 'auto')
		})
	}, [])

	// ── Operator-message polling ───────────────────────────────────────────
	// The chat-link page is a request/response channel: when an operator
	// replies from the dashboard CRM, there's no WebSocket/SSE push to the
	// visitor. We poll the GET history endpoint every 8 seconds while:
	//   (a) we have a conversationId, and
	//   (b) we're not currently streaming an AI reply (the AI streams via
	//       its own SSE so polling would only add noise during that phase).
	// New server-side messages (id not seen locally) are appended. This
	// catches operator replies so the visitor sees them without a refresh.
	useEffect(() => {
		if (!hydrated || view !== 'chat') return
		const convId = convIdRef.current
		const convToken = convTokenRef.current
		if (!convId || !convToken) return
		let cancelled = false
		let typingNow = false
		let timer: ReturnType<typeof setTimeout> | undefined
		const poll = async () => {
			// «شروع گفتگوی جدید» clears the conversation; this timer still held
			// the old id and, with the screen now empty, brought every old
			// message back a few seconds later.
			if (cancelled || streaming || convIdRef.current !== convId) return
			try {
				// `seen=1` only while the page is on screen: the operator's
				// second tick means the customer had it in front of them.
				const res = await fetchChatHistory(slug, convId, convToken, !document.hidden)
				if (!res.ok) return
				const data = await res.json()
				if (cancelled || convIdRef.current !== convId || !Array.isArray(data.messages)) return
				if (typeof data.unseen === 'number') setUnseen(data.unseen)
				typingNow = data.operatorTyping === true
				setOperatorTyping(typingNow)
				setMessages((prev) => {
					// Build a set of ids+texts we already have so we only
					// append genuinely new server messages. We key on the
					// server id (when we have it) and fall back to text
					// content for local-only placeholders.
					const seen = new Set<string>()
					for (const m of prev) {
						if (m.role === 'assistant' && m.serverId) seen.add(m.serverId)
						else if (m.role === 'user') seen.add('u:' + m.text.slice(0, 80))
						else seen.add('e:' + m.text.slice(0, 80))
					}
					const additions: Msg[] = []
					for (const sm of data.messages) {
						const id = sm.id as string
						// Skip if we already have this server id
						if (seen.has(id)) continue
						// Skip user echoes (we already show what we typed)
						if (sm.role === 'user') {
							const key = 'u:' + String(sm.content).slice(0, 80)
							if (seen.has(key)) continue
						}
						if (sm.role === 'user') {
							additions.push({
								id,
								role: 'user',
								text: sm.content,
							})
						} else {
							const parsedAssistant = parseAssistant(String(sm.content), true)
							additions.push({
								id,
								role: 'assistant',
								text: parsedAssistant.text,
								cards: parsedAssistant.cards,
								checkout: parsedAssistant.checkout,
								cardPay: parsedAssistant.cardPay,
								done: true,
								serverId: id,
							})
						}
					}
					if (additions.length === 0) return prev
					scrollDown(true, false)
					return [...prev, ...additions]
				})
			} catch {
				/* network error — skip this cycle */
			}
		}
		// Once right away, so a transcript restored from this device gets its
		// ticks (and anything the operator wrote meanwhile) without waiting.
		// Every 8 seconds, and every 2.5 while the operator is typing so
		// their reply lands soon after the dots.
		const loop = async () => {
			await poll()
			if (!cancelled) timer = setTimeout(loop, typingNow ? 2500 : 8000)
		}
		void loop()
		return () => {
			cancelled = true
			if (timer) clearTimeout(timer)
			setOperatorTyping(false)
		}
	}, [hydrated, slug, streaming, scrollDown, view])

	useEffect(() => {
		if (messages.length) scrollDown(false)
	}, [hydrated]) // eslint-disable-line react-hooks/exhaustive-deps

	// ── Mobile keyboard handling ──────────────────────────────────────────
	// The page is a fixed full-screen shell that follows the visible viewport
	// while the keyboard is open (lib/hooks/use-keyboard-fit.ts, same as
	// Vigento): the header stays on screen and the composer sits right above
	// the keyboard instead of iOS pushing the whole page up out of view.
	// With the keyboard up: typing in the composer keeps the newest message in
	// view; a lead-form field is brought into view inside the scroller only
	// (never by scrolling the page).
	// The floating composer's height (safe area included) is room the
	// scroller keeps at its end, so the last message never hides under it.
	const dockObserver = useRef<ResizeObserver | null>(null)
	const dockRef = useCallback(
		(el: HTMLDivElement | null) => {
			dockObserver.current?.disconnect()
			dockObserver.current = null
			const root = rootRef.current
			if (!el) {
				root?.style.removeProperty('--dock-h')
				return
			}
			const apply = () => {
				const previous = rootRef.current?.style.getPropertyValue('--dock-h')
				const next = `${Math.ceil(el.getBoundingClientRect().height)}px`
				if (previous === next) return
				rootRef.current?.style.setProperty('--dock-h', next)
				scrollDown(false, false)
			}
			apply()
			if (typeof ResizeObserver === 'function') {
				dockObserver.current = new ResizeObserver(apply)
				dockObserver.current.observe(el)
			}
		},
		[scrollDown],
	)

	useKeyboardFit(rootRef, {
		onKeyboard: () => {
			const root = rootRef.current
			const scroller = scrollerRef.current
			const active = document.activeElement
			if (!root || !scroller || !(active instanceof HTMLElement)) return
			if (active.tagName === 'TEXTAREA' && !scroller.contains(active)) scrollDown(false)
			else keepFocusedFieldInView(root)
		},
	})

	// ── Send flow ──
	// Tell the operator's panel the customer is typing (best effort, at most
	// once every few seconds). Only for a conversation the server knows.
	const onComposerChange = useCallback(
		(value: string) => {
			setInput(value)
			const id = convIdRef.current
			const token = convTokenRef.current
			if (!id || !token || !value.trim()) return
			const now = Date.now()
			if (now - lastTypingPingRef.current < TYPING_PING_MS) return
			lastTypingPingRef.current = now
			void fetch(`/api/chat-link/${encodeURIComponent(slug)}/chat/typing`, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ conversationId: id, conversationToken: token }),
				keepalive: true,
			}).catch(() => {})
		},
		[slug],
	)

	const send = useCallback(
		async (
			text: string,
			options: {
				appendUser?: boolean
				removeErrorId?: string
				audio?: Blob
				/** A voice question's words are known (or it failed, and why): the composer leaves its transcribing state. */
				onHeard?: (failure?: ChatComposerVoiceFailure) => void
			} = {},
		) => {
			const audio = options.audio
			// Until the transcript arrives, a voice failure belongs to the composer's capsule.
			let heard = false
			let failure: ChatComposerVoiceFailure | undefined
			// A voice question has no bubble until the server sends its transcript:
			// the composer says it is turning speech into text, then the words appear.
			let message = text.trim()
			if ((!message && !audio) || streaming) return void options.onHeard?.()
			if (options.removeErrorId) {
				setMessages((current) => current.filter((item) => item.id !== options.removeErrorId))
			}
			setInput('')
			setStreaming(true)

			const isFirst = !convIdRef.current
			// The message is unread on our side until the agent answers (one
			// tick). A retry puts back the tick its failed attempt took away.
			let userId: string | null = null
			const appendUserBubble = (text: string) => {
				const id = nextId()
				userId = id
				setMessages((m) => [...m, { id, role: 'user', text }])
				setUnseen((n) => (n === null ? null : n + 1))
			}
			if (options.appendUser !== false) {
				if (!audio) appendUserBubble(message)
			} else {
				const lastUser = [...messagesRef.current].reverse().find((m) => m.role === 'user')
				if (lastUser && untickedIds.has(lastUser.id)) {
					userId = lastUser.id
					setUntickedIds((ids) => {
						const next = new Set(ids)
						next.delete(lastUser.id)
						return next
					})
					setUnseen((n) => (n === null ? null : n + 1))
				}
			}
			scrollDown()
			// A voice question that failed leaves no placeholder bubble behind.
			const dropVoiceBubble = () => {
				if (!audio || !userId) return
				const id = userId
				userId = null
				setMessages((current) => current.filter((item) => item.id !== id))
				setUnseen((n) => (n === null ? null : Math.max(0, n - 1)))
			}
			const appendError = (code?: string) => {
				if (audio && code === 'VOICE_DISABLED') setVoiceOff(true)
				const voiceFault = audio && !heard ? voiceFailure(code) : null
				if (voiceFault) {
					failure = voiceFault
					return
				}
				// OPERATOR_ACTIVE is not a failure: the message waits for a person.
				if (userId && code !== 'OPERATOR_ACTIVE') {
					const id = userId
					userId = null
					setUntickedIds((ids) => new Set(ids).add(id))
					setUnseen((n) => (n === null ? null : Math.max(0, n - 1)))
				}
				setMessages((current) => [
					...current,
					{
						id: nextId(),
						role: 'error',
						text: errorText(code),
						...(!audio && isRetryableError(code) ? { retryText: message } : {}),
					},
				])
			}

			const assistantId = nextId()
			let raw = ''
			let started = false
			let serverId: string | undefined
			const upsertAssistant = (done: boolean) => {
				const { text: parsed, cards, checkout, cardPay } = parseAssistant(raw, done)
				setMessages((m) => {
					const idx = m.findIndex((x) => x.id === assistantId)
					const msg: Msg = {
						id: assistantId,
						role: 'assistant',
						text: parsed,
						cards,
						checkout,
						cardPay,
						done,
						...(serverId ? { serverId } : {}),
					}
					if (idx === -1) return [...m, msg]
					const copy = m.slice()
					copy[idx] = msg
					return copy
				})
			}

			try {
				const fields: Record<string, string | undefined> = {
					conversationId: convIdRef.current ?? undefined,
					conversationToken: convTokenRef.current ?? undefined,
					...(isFirst && source ? { source } : {}),
					...(isFirst && leadRef.current
						? {
								visitorName: leadRef.current.name || undefined,
								visitorPhone: leadRef.current.phone || undefined,
							}
						: {}),
				}
				let request: RequestInit
				if (audio) {
					const form = new FormData()
					form.append('audio', audio, `voice.${audio.type.includes('mp4') ? 'm4a' : audio.type.includes('ogg') ? 'ogg' : 'webm'}`)
					for (const [key, value] of Object.entries(fields)) if (value) form.append(key, value)
					request = { method: 'POST', body: form }
				} else {
					request = {
						method: 'POST',
						headers: { 'Content-Type': 'application/json' },
						body: JSON.stringify({ message, ...fields }),
					}
				}
				const res = await fetch(`/api/chat-link/${encodeURIComponent(slug)}/chat`, request)

				if (!res.ok || !res.body) {
					const err = await res.json().catch(() => null)
					dropVoiceBubble()
					appendError(err?.error)
					return
				}
				const issuedToken = res.headers.get('x-vigent-conversation-token')

				const reader = res.body.getReader()
				const decoder = new TextDecoder()
				let buf = ''
				for (;;) {
					const { value, done } = await reader.read()
					if (done) break
					buf += decoder.decode(value, { stream: true })
					const parts = buf.split('\n\n')
					buf = parts.pop() ?? ''
					for (const part of parts) {
						const line = part.trim()
						if (!line.startsWith('data:')) continue
						try {
							const evt = JSON.parse(line.slice(5).trim())
							if (evt.type === 'transcript' && typeof evt.text === 'string') {
								// The voice question's words arrive: they go out as the visitor's text.
								message = evt.text
								heard = true
								if (options.appendUser !== false && !userId) appendUserBubble(evt.text)
								options.onHeard?.()
								scrollDown()
							} else if (evt.type === 'meta' && evt.conversationId) {
								const previousToken = evt.conversationId === convIdRef.current ? convTokenRef.current : null
								const token = issuedToken ?? previousToken
								convIdRef.current = evt.conversationId
								convTokenRef.current = token
								if (token) {
									const title = recentRef.current.find((chat) => chat.id === evt.conversationId)?.title || message.slice(0, 120)
									saveRecent({ id: evt.conversationId, token, title, ts: Date.now() })
									try {
										localStorage.setItem(convKey, evt.conversationId)
										localStorage.setItem(`${convKey}:token`, token)
									} catch {}
								}
							} else if (evt.type === 'delta') {
								raw += evt.text
								// The agent is answering: it has read everything.
								if (!started) setUnseen(0)
								started = true
								upsertAssistant(false)
								scrollDown(true, false)
							} else if (evt.type === 'replace' && typeof evt.text === 'string') {
								raw = evt.text
								if (!started) setUnseen(0)
								started = true
								upsertAssistant(true)
							} else if (evt.type === 'done') {
								if (evt.messageId && typeof evt.messageId === 'string')
									serverId = evt.messageId
								upsertAssistant(true)
							} else if (evt.type === 'error' && !started) {
								appendError(evt.error)
							}
						} catch {
							/* partial frame — ignored */
						}
					}
				}
				if (started) upsertAssistant(true)
			} catch {
				dropVoiceBubble()
				appendError()
			} finally {
				options.onHeard?.(failure)
				setStreaming(false)
				// Respect a reader who scrolled up mid-stream: don't yank them to the
				// bottom just because the reply finished.
				scrollDown(true, false)
			}
		},
		[slug, streaming, convKey, saveRecent, scrollDown, source, untickedIds],
	)

	const submitLead = useCallback(() => {
		// Convert any Persian/Arabic digits to English before validating
		// so the 10-digit length check works for Persian input too.
		const phone = toEnglishDigits(leadPhone).trim()
		const lead = { name: leadName.trim(), phone }
		if (!lead.name || lead.phone.replace(/\D/g, '').length < 10) return
		leadRef.current = lead
		try {
			localStorage.setItem(leadKey, JSON.stringify(lead))
		} catch {}
		setLeadPending(false)
	}, [leadName, leadPhone, leadKey])

	function reset() {
		if (streaming || openingId || !hydrated) return
		convIdRef.current = null
		convTokenRef.current = null
		setMessages([])
		setInput('')
		setUnseen(null)
		setUntickedIds(new Set())
		setLeadPending(settings.leadCaptureRequired && !leadRef.current)
		setView('chat')
		if (view === 'recent') requestAnimationFrame(() => historyBtnRef.current?.focus())
		try {
			localStorage.removeItem(convKey)
			localStorage.removeItem(`${convKey}:token`)
			localStorage.removeItem(msgsKey)
		} catch {}
	}

	// Esc steps back from the recent list to the chat.
	useEffect(() => {
		if (view !== 'recent') return
		const onKey = (event: KeyboardEvent) => {
			if (event.key !== 'Escape' || openingId) return
			setView('chat')
			requestAnimationFrame(() => historyBtnRef.current?.focus())
		}
		window.addEventListener('keydown', onKey)
		return () => window.removeEventListener('keydown', onKey)
	}, [view, openingId])

	async function reopen(chat: RecentChat) {
		if (openingId || streaming) return
		if (chat.id === convIdRef.current && !leadPending && messages.length) {
			setView('chat')
			scrollDown(false)
			requestAnimationFrame(() => historyBtnRef.current?.focus())
			return
		}
		setOpeningId(chat.id)
		setHistoryError('')
		try {
			const res = await fetchChatHistory(slug, chat.id, chat.token)
			if (res.status === 403 || res.status === 404) {
				const remaining = recentRef.current.filter((entry) => entry.id !== chat.id)
				recentRef.current = remaining
				setRecent(remaining)
				try { localStorage.setItem(recentKey, JSON.stringify(remaining)) } catch {}
				setHistoryError('این گفتگو دیگر در دسترس نیست.')
				return
			}
			if (!res.ok) throw new Error('HISTORY_UNAVAILABLE')
			const data: ChatHistory = await res.json()
			const transcript = restoreMessages(data)
			convIdRef.current = chat.id
			convTokenRef.current = chat.token
			setMessages(transcript)
			setInput('')
			setUnseen(data.unseen ?? null)
			setUntickedIds(new Set())
			setLeadPending(false)
			setView('chat')
			try {
				localStorage.setItem(convKey, chat.id)
				localStorage.setItem(`${convKey}:token`, chat.token)
				localStorage.setItem(msgsKey, JSON.stringify(transcript))
			} catch {}
			scrollDown(false)
			requestAnimationFrame(() => historyBtnRef.current?.focus())
		} catch {
			setHistoryError('گفتگو باز نشد. دوباره تلاش کنید.')
		} finally {
			setOpeningId(null)
		}
	}

	const empty = messages.length === 0
	// The last `unseen` delivered customer messages show one tick, the rest two.
	const ticks = useMemo(() => {
		const out = new Map<string, 'sent' | 'seen'>()
		let fromEnd = 0
		// A message the agent has already answered was read, whatever the
		// server count says (or before it has said anything).
		let answered = false
		for (let i = messages.length - 1; i >= 0; i--) {
			const m = messages[i]
			if (m.role === 'assistant') answered = true
			if (m.role !== 'user' || untickedIds.has(m.id)) continue
			out.set(m.id, answered || (unseen !== null && fromEnd >= unseen) ? 'seen' : 'sent')
			fromEnd++
		}
		return out
	}, [messages, unseen, untickedIds])
	const monogram = useMemo(() => (name || '؟').trim().charAt(0), [name])

	// The shared composer paints its send button from --accent-strong, so feeding
	// the owner's accent through that variable keeps this page's branding without
	// forking the component. --vgt-on-accent carries the computed contrast colour
	// for the icon and hover state, which the shared button's `text-white` /
	// `hover:bg-black` pair would get wrong on a light accent.
	const composerAccent = {
		'--accent-strong': accent,
		'--vgt-on-accent': onAccent,
		// Accent as ink on a light surface; a very light accent falls back to text ink.
		'--vgt-accent-ink': onAccent === '#000000' ? '#1a1a1e' : accent,
	} as CSSProperties

	// One "Powered by" line, shown under the composer and, while the lead form
	// is up, on its own.
	const poweredBy = (
		<p dir="ltr" className="mt-2 text-center text-[12px] text-zinc-500">
			Powered by{' '}
			<Link
				href="/"
				className="inline-flex items-center align-middle font-medium text-zinc-700 transition-colors hover:text-zinc-900"
			>
				<svg
					viewBox="174 298 692 126"
					height="11"
					className="inline-block fill-current"
					xmlns="http://www.w3.org/2000/svg"
				aria-label="Vigento AI by Vigent"
				>
					<g transform="matrix(2.4635 0 0 2.4635 512 360.934)">
						<g transform="translate(-111.996 0)">
							<path
								transform="translate(-100 -95.9747)"
								d="M 120.484 70.7747 L 104.14 107.2787 L 106.156 111.3827 L 124.3 70.7747 Z M 100.108 116.4227 L 99.1 114.3347 L 96.364 108.0707 L 79.732 70.7747 L 75.7 70.7747 L 98.164 121.1747 L 102.196 121.1747 L 102.052 120.8147 Z"
							/>
						</g>
						<g transform="translate(-76.644 0)">
							<path
								transform="translate(-100 -95.9747)"
								d="M 101.836 78.5507 L 101.836 70.7747 L 98.164 70.7747 L 98.164 78.5507 Z M 101.836 121.1747 L 101.836 86.7587 L 98.164 86.7587 L 98.164 121.1747 Z"
							/>
						</g>
						<g transform="translate(-40.14 0)">
							<path
								transform="translate(-98.236 -95.9747)"
								d="M 116.776 117.7187 C 118.072 116.9987 119.224 116.0627 120.304 115.0547 L 120.304 96.1907 L 116.776 96.1907 Z M 90.784 76.6787 C 94.24 74.7347 98.128 73.7987 102.448 73.7987 C 105.616 73.7987 108.496 74.3027 111.16 75.2387 C 113.752 76.1747 116.128 77.6867 118.216 79.7747 L 120.52 77.3267 C 118.288 75.0947 115.624 73.3667 112.6 72.2147 C 109.504 70.9907 106.048 70.4147 102.376 70.4147 C 97.336 70.4147 92.8 71.4947 88.84 73.7267 C 84.808 75.9587 81.64 78.9827 79.408 82.8707 C 77.104 86.7587 75.952 91.1507 75.952 95.9747 C 75.952 100.7987 77.104 105.1907 79.408 109.0787 C 81.64 112.9667 84.808 115.9907 88.84 118.2227 C 92.8 120.4547 97.336 121.5347 102.304 121.5347 C 104.68 121.5347 106.912 121.1747 109.072 120.6707 L 109.072 117.2867 C 107.056 117.8627 104.824 118.1507 102.448 118.1507 C 98.128 118.1507 94.24 117.2147 90.784 115.2707 C 87.328 113.3267 84.592 110.6627 82.648 107.2787 C 80.632 103.8947 79.624 100.0787 79.624 95.9747 C 79.624 91.7987 80.632 88.0547 82.576 84.6707 C 84.52 81.2147 87.256 78.6227 90.784 76.6787 Z"
							/>
						</g>
						<g transform="translate(14.364 0)">
							<path
								transform="translate(-101.008 -95.9747)"
								d="M 117.316 74.0867 L 117.316 70.7747 L 84.7 70.7747 L 84.7 74.0867 Z M 117.316 121.1747 L 117.316 117.8627 L 84.7 117.8627 L 84.7 121.1747 Z M 117.316 97.1987 L 117.316 93.9587 L 95.5 93.9587 L 95.5 97.1987 Z M 88.084 81.2147 L 84.7 81.2147 L 84.7 109.9427 L 88.084 109.9427 Z"
							/>
						</g>
						<g transform="translate(66.744 0)">
							<path
								transform="translate(-100 -95.9747)"
								d="M 79.48 121.1747 L 83.152 121.1747 L 83.152 86.1827 L 79.48 81.2147 Z M 116.848 70.7747 L 116.848 114.5507 L 82.576 70.7747 L 79.48 70.7747 L 79.48 72.5027 L 83.152 77.3987 L 117.496 121.1747 L 120.52 121.1747 L 120.52 70.7747 Z"
							/>
						</g>
						<g transform="translate(116.316 0)">
							<path
								transform="translate(-100 -95.9747)"
								d="M 80.02 70.7747 L 80.02 74.0867 L 119.98 74.0867 L 119.98 70.7747 Z M 101.836 121.1747 L 101.836 81.1427 L 98.164 81.1427 L 98.164 121.1747 Z"
							/>
						</g>
					</g>
				</svg>
			</Link>
		</p>
	)

	return (
		<div
			ref={rootRef}
			className="fixed inset-x-0 top-0 flex h-[100dvh] flex-col overflow-hidden overscroll-none bg-[var(--bg-muted)] text-zinc-900"
		>
			<Background kind={settings.background} accent={accent} reduce={Boolean(reduce)} />

			{/* App column */}
			<div className="relative z-10 mx-auto flex h-full w-full max-w-3xl flex-col overflow-hidden bg-[var(--bg-surface)] md:my-4 md:h-[calc(100%-2rem)] md:max-w-[min(45rem,calc(100%-2rem))] md:rounded-sheet md:border md:border-black/[0.08] md:bg-white/55 md:shadow-[var(--elev-2)] md:backdrop-blur-sm">
				{/* Header — pt uses safe-area so it clears the notch/Dynamic Island
                                    in standalone or in-app browsers with viewport-fit=cover. */}
				<header className="flex items-center gap-3 border-b border-black/[0.06] bg-white px-4 pb-3 [padding-top:max(env(safe-area-inset-top),12px)] md:bg-white/82 md:px-5 md:backdrop-blur-2xl">
					<Avatar avatar={avatar} monogram={monogram} accent={accent} size={42} />
					<div className="min-w-0 flex-1">
						<p className="truncate text-[15px] font-bold leading-tight">{name}</p>
						<p className="mt-0.5 flex items-center gap-1.5 text-[12px] text-zinc-500">
							<span className={`h-1.5 w-1.5 rounded-full ${closed ? 'bg-amber-500' : 'bg-emerald-500'}`} />
							{hours
								? closed
									? `بسته · از ${faClock(hours.until)} باز می‌شود`
									: `باز تا ${faClock(hours.until)} · پاسخ فوری`
								: 'آنلاین — پاسخ فوری'}
						</p>
					</div>
					{/* Recent chats ↔ back to the chat: one quiet icon, shown once this
					    browser has a chat, instead of a permanent tab strip. «گفتگوی جدید»
					    lives in that list. */}
					{hydrated && (recent.length > 0 || view === 'recent' || messages.length > 0) && (
						<button
							ref={historyBtnRef}
							type="button"
							aria-pressed={view === 'recent'}
							aria-label={view === 'recent' ? 'بازگشت به گفتگو' : 'گفتگوهای اخیر'}
							title={view === 'recent' ? 'بازگشت به گفتگو' : 'گفتگوهای اخیر'}
							disabled={Boolean(openingId) || (view === 'chat' && streaming)}
							onClick={() => {
								setHistoryError('')
								if (view === 'recent') {
									setView('chat')
									scrollDown(false)
								} else setView('recent')
							}}
							className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-zinc-500 transition-colors hover:bg-black/5 hover:text-zinc-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] disabled:opacity-40 aria-pressed:bg-black/[0.05] aria-pressed:text-zinc-900"
						>
							{view === 'recent' ? <BackArrow className="h-[18px] w-[18px]" aria-hidden /> : <History className="h-[18px] w-[18px]" aria-hidden />}
						</button>
					)}
				</header>

				{view === 'recent' && (
					<motion.section
						aria-labelledby="recent-chats-heading"
						initial={reduce ? false : { opacity: 0, y: 6 }}
						animate={{ opacity: 1, y: 0 }}
						transition={{ duration: 0.2, ease: [0.2, 0.8, 0.2, 1] }}
						className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-6 pt-5 md:px-5"
					>
						<h2 id="recent-chats-heading" className="mx-1 mb-3 text-xs font-semibold text-zinc-500">گفتگوهای اخیر</h2>
						<button
							type="button"
							onClick={reset}
							disabled={Boolean(openingId)}
							className="flex min-h-[52px] w-full items-center gap-3 rounded-2xl border border-black/10 bg-white px-3 text-start text-[13px] font-semibold transition-colors hover:bg-zinc-50 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--focus-ring)] disabled:opacity-45"
						>
							<span className="grid h-[34px] w-[34px] shrink-0 place-items-center rounded-full text-zinc-900" style={{ background: `color-mix(in srgb, ${accent} 14%, white)` }}>
								<Plus className="h-4 w-4" aria-hidden />
							</span>
							گفتگوی جدید
						</button>
						{historyError && <p role="alert" className="mx-1 mt-3 text-center text-[13px] text-red-700">{historyError}</p>}
						{recent.length ? (
							<ul className="mt-4 space-y-0.5">
								{recent.map((chat) => {
									const current = chat.id === convIdRef.current
									return (
										<li key={chat.id}>
											<button
												type="button"
												disabled={Boolean(openingId)}
												aria-current={current || undefined}
												onClick={() => void reopen(chat)}
												className="flex min-h-[60px] w-full items-center gap-3 rounded-2xl px-3 py-2 text-start transition-colors hover:bg-black/[0.035] focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--focus-ring)] disabled:opacity-50 aria-[current=true]:bg-black/[0.035]"
											>
												<span
													className="grid h-[34px] w-[34px] shrink-0 place-items-center rounded-full bg-black/[0.05] text-zinc-500"
													style={current ? { background: `color-mix(in srgb, ${accent} 14%, white)`, color: '#1a1a1e' } : undefined}
												>
													<MessageCircle className="h-4 w-4" aria-hidden />
												</span>
												<span className="flex min-w-0 flex-1 flex-col gap-0.5">
													<bdi className="block truncate text-[13px] font-semibold text-zinc-900">{chat.title || 'گفتگو'}</bdi>
													<span className="flex items-center gap-1.5 text-xs text-zinc-500">
														<time dateTime={new Date(chat.ts).toISOString()}>
															{openingId === chat.id ? 'در حال باز کردن…' : recentWhen(chat.ts)}
														</time>
														{current && <><span aria-hidden>·</span><span className="font-semibold text-zinc-800">گفتگوی فعلی</span></>}
													</span>
												</span>
												<ChevronLeft className="h-4 w-4 shrink-0 text-zinc-400" aria-hidden />
											</button>
										</li>
									)
								})}
							</ul>
						) : <p className="mx-1 mt-4 text-center text-[13px] leading-6 text-zinc-500">گفتگوهای این مرورگر اینجا می‌مانند.</p>}
					</motion.section>
				)}

				{/* Messages / intro */}
				<div
					ref={scrollerRef}
					className={cn(
						'flex-1 overflow-y-auto overscroll-contain px-4 py-5 [@media(max-height:700px)]:py-2',
						!leadPending && '[padding-bottom:calc(var(--dock-h,0px)+1rem)] [@media(max-height:700px)]:[padding-bottom:calc(var(--dock-h,0px)+0.5rem)]',
						view !== 'chat' && 'hidden',
					)}
				>
					{/* While hydrating from localStorage / server history, show a
                                            loading state so the page doesn't look frozen. */}
					{!hydrated ? (
						<LoadingDots accent={accent} />
					) : empty || leadPending ? (
						<Intro
							name={name}
							avatar={avatar}
							monogram={monogram}
							accent={accent}
							onAccent={onAccent}
							tagline={settings.tagline}
							welcomeMessage={welcomeMessage}
							quickReplies={settings.quickReplies}
							showAiBadge={settings.showAiBadge}
							cover={settings.coverUrl}
							actions={settings}
							showcase={showcase}
							closedMessage={closed ? (settings.closedMessage ?? 'الان خارج از ساعت کاری هستیم. پیام بگذارید؛ در اولین فرصت پاسخ می‌دهیم.') : null}
							leadPending={leadPending}
							leadName={leadName}
							leadPhone={leadPhone}
							leadMessage={settings.leadCaptureMessage}
							leadRequired={settings.leadCaptureRequired}
							setLeadName={setLeadName}
							setLeadPhone={setLeadPhone}
							submitLead={submitLead}
							onSkip={() => {
								// Allow skipping — the AI agent will then try to extract name/phone
								// from the conversation (smart identification).
								// Only reachable when leadCaptureRequired is false.
								leadRef.current = null
								setLeadPending(false)
							}}
							onPick={(q, from) => {
								pickedRef.current = from ? { text: q, rect: from, at: performance.now() } : null
								void send(q)
							}}
						/>
					) : (
						<div dir="ltr" className="flex flex-col gap-2.5 pb-2">
							{messages.map((m) => (
								<MessageRow
									key={m.id}
									msg={m}
									tick={ticks.get(m.id)}
									accent={accent}
									onAccent={onAccent}
									takeFlip={m.role === 'user' && pickedRef.current?.text === m.text ? takePicked : undefined}
									onRetry={
										m.role === 'error' && m.retryText
											? () => void send(m.retryText!, { appendUser: false, removeErrorId: m.id })
											: undefined
									}
								/>
							))}
							{streaming && messages[messages.length - 1]?.role === 'user' ? (
								<div className="flex justify-start">
									<TypingIndicator
										label={`${name} در حال نوشتن است`}
										accentColor={accent}
										patient
									/>
								</div>
							) : operatorTyping && !streaming ? (
								<div className="flex justify-start">
									<TypingIndicator
										label="پشتیبانی در حال نوشتن است"
										caption="پشتیبانی در حال نوشتن…"
										accentColor={accent}
									/>
								</div>
							) : null}
						</div>
					)}
				</div>

				{/* Composer. While chatting it floats over the messages as a glass
				    card (.chat-dock, globals.css), inset from the edges like the
				    panel's phone bar; the scroller keeps room for it (--dock-h).
				    Before the lead form is done only the «Powered by» line sits here. */}
				{leadPending ? (
					<div className={cn(view !== 'chat' && 'hidden', 'px-3 [padding-bottom:max(env(safe-area-inset-bottom),12px)] md:px-4')}>
						{poweredBy}
					</div>
				) : (
					<div
						ref={dockRef}
						className={cn(
							view !== 'chat' && 'hidden',
							'pointer-events-none absolute inset-x-0 bottom-0 z-20 px-2 [padding-bottom:max(env(safe-area-inset-bottom),8px)] md:px-3 md:pb-3',
						)}
					>
						<div className="chat-dock pointer-events-auto mx-auto w-full px-2 pb-1 pt-2" style={composerAccent}>
							<ChatComposer
								value={input}
								onChange={onComposerChange}
								onSend={() => void send(input)}
								busy={streaming}
								disabled={leadPending || !hydrated}
								dir="rtl"
								sendLabel="ارسال"
								sendButtonSize={44}
								placeholder="پیام خود را بنویسید…"
								voice={
									settings.voiceInput && voiceSupported && !voiceOff
										? {
												language: 'fa',
												locale: 'fa',
												onAudio: (audio) =>
													new Promise<ChatComposerVoiceFailure | void>((resolve) => {
														setVoiceNote('')
														void send('', { audio, onHeard: resolve })
													}),
												retryLabel: 'دوباره',
												dismissLabel: 'بستن',
												onError: (code) => setVoiceNote(voiceNoteText(code)),
												recordLabel: 'ضبط صدا — نگه دارید و حرف بزنید',
												sendVoiceLabel: 'فرستادن پیام صوتی',
												cancelLabel: 'لغو ضبط',
												recordingLabel: 'در حال ضبط صدا',
												slideCancelLabel: 'برای لغو بکشید',
												slideLockLabel: 'برای قفل بالا ببرید',
												transcribingLabel: 'در حال تبدیل صدا به متن…',
											}
										: undefined
								}
								className="[&_[data-send-button]]:!text-[color:var(--vgt-on-accent)] [&_[data-send-button]:hover:enabled]:!bg-[color:color-mix(in_srgb,var(--accent-strong)_86%,black)] [&_[data-send-button]:disabled]:!bg-[color:color-mix(in_srgb,var(--accent-strong)_13%,white)] [&_[data-send-button]:disabled]:!text-[color:var(--vgt-accent-ink)] [&_[data-send-button]:disabled]:!opacity-100"
								footer={
									<>
										{voiceNote && (
											<p role="status" className="px-2 pt-1.5 text-center text-[12px] leading-5 text-zinc-600">
												{voiceNote}
											</p>
										)}
										{poweredBy}
									</>
								}
							/>
						</div>
					</div>
				)}
			</div>
		</div>
	)
}

// ─── Pieces ──────────────────────────────────────────────────────────────────

function Avatar({
	avatar,
	monogram,
	accent,
	size,
	pulse = false,
}: {
	avatar: string | null
	monogram: string
	accent: string
	size: number
	pulse?: boolean
}) {
	// Same rounded square as the widget header, so one assistant looks the
	// same on both channels.
	const radius = Math.round(size / 3)
	return (
		<span className="relative inline-flex shrink-0" style={{ width: size, height: size }}>
			{pulse && (
				<span
					className="absolute -inset-2 animate-ping opacity-10 [animation-duration:2.4s] [animation-fill-mode:forwards] [animation-iteration-count:2]"
					style={{ backgroundColor: accent, borderRadius: radius + 8 }}
				/>
			)}
			{avatar ? (
				// eslint-disable-next-line @next/next/no-img-element
				<img
					src={avatar}
					alt=""
					width={size}
					height={size}
					decoding="async"
					className="relative object-cover ring-1 ring-black/10"
					style={{ width: size, height: size, borderRadius: radius }}
				/>
			) : (
				<span
					className="relative flex items-center justify-center text-sm font-semibold ring-1 ring-black/10"
					style={{
						width: size,
						height: size,
						borderRadius: radius,
						backgroundColor: accent,
						color: contrastOn(accent),
						fontSize: size * 0.4,
					}}
				>
					{monogram}
				</span>
			)}
		</span>
	)
}

/**
 * The first screen settles in one short cascade (M4, owner's pick): avatar,
 * name, welcome, then the suggested questions, all within half a second on the
 * arriving curve. It used to take about a second before the buttons could be
 * tapped.
 */
const INTRO_IN = { duration: 0.28, ease: EASE.enter }

function Intro(props: {
	name: string
	avatar: string | null
	monogram: string
	accent: string
	onAccent: string
	tagline: string | null
	welcomeMessage: string | null
	quickReplies: string[]
	showAiBadge: boolean
	cover: string | null
	actions: Pick<ChatLinkSettings, 'phone' | 'mapUrl' | 'instagram' | 'website'>
	showcase: ShowcaseProduct[]
	/** Out-of-hours note; null while open or when the link has no hours. */
	closedMessage: string | null
	leadPending: boolean
	leadName: string
	leadPhone: string
	leadMessage: string | null
	leadRequired: boolean
	setLeadName: (v: string) => void
	setLeadPhone: (v: string) => void
	submitLead: () => void
	onSkip: () => void
	/** `from` is the tapped button's place, so the first message can grow out of it (W9). */
	onPick: (q: string, from?: DOMRect) => void
}) {
	const reduce = useReducedMotion()
	const {
		name,
		avatar,
		monogram,
		accent,
		tagline,
		welcomeMessage,
		quickReplies,
		showAiBadge,
		cover,
		actions,
		showcase,
		closedMessage,
		leadPending,
		leadName,
		leadPhone,
		leadMessage,
		leadRequired,
		setLeadName,
		setLeadPhone,
		submitLead,
		onSkip,
		onPick,
	} = props
	const leadReady =
		Boolean(leadName.trim()) && toEnglishDigits(leadPhone).replace(/\D/g, '').length >= 10

	return (
		// The first screen must fit without scrolling on a phone and on desktop.
		// The header above already shows the avatar, name and status, so with
		// the intro form up the hero shows only where the screen is tall enough
		// for both; on short screens it shrinks instead of pushing the welcome
		// and buttons off screen.
		<div className={cn(
			'mx-auto flex min-h-full w-full max-w-xl flex-col items-center justify-center px-1 text-center',
			leadPending ? 'py-2' : 'py-7 [@media(max-height:760px)]:py-3',
		)}>
			<div className={cn('flex w-full flex-col items-center', leadPending && 'hidden [@media(min-height:900px)]:flex')}>
			{/* The cover is the tallest piece: kept for the open intro, left out
			    next to the form. */}
			{cover && !leadPending && (
				// eslint-disable-next-line @next/next/no-img-element
				<img
					src={cover}
					alt=""
					decoding="async"
					className="aspect-[16/7] w-full max-w-sm rounded-card object-cover ring-1 ring-black/[0.06]"
				/>
			)}
			<motion.div
				initial={reduce ? false : { opacity: 0, scale: 0.96 }}
				animate={{ opacity: 1, scale: 1 }}
				transition={{ ...INTRO_IN, delay: 0 }}
				// Over a cover the avatar sits on its lower edge, like a profile photo.
				// zoom (not scale) so the smaller avatar also takes less room.
				className={cn(cover && !leadPending && '-mt-9 rounded-sheet bg-[var(--bg-surface)] p-1', '[@media(max-height:760px)]:[zoom:0.76]')}
			>
				<Avatar avatar={avatar} monogram={monogram} accent={accent} size={76} pulse={!cover} />
			</motion.div>

			{showAiBadge && (
				<motion.span
					initial={reduce ? false : { opacity: 0, y: 8 }}
					animate={{ opacity: 1, y: 0 }}
					transition={{ ...INTRO_IN, delay: 0.04 }}
					className="mt-5 inline-flex min-h-9 items-center gap-1.5 rounded-full [@media(max-height:760px)]:mt-3 border border-black/[0.08] bg-white/85 px-3.5 text-[12px] tracking-wide text-zinc-600 shadow-[var(--elev-1)] md:backdrop-blur"
				>
					<Sparkles className="h-3 w-3" style={{ color: accent }} />
					پاسخ فوری با هوش مصنوعی
				</motion.span>
			)}

			<motion.h1
				initial={reduce ? false : { opacity: 0, y: 8 }}
				animate={{ opacity: 1, y: 0 }}
				transition={{ ...INTRO_IN, delay: 0.08 }}
				className="mt-3 text-2xl font-bold tracking-tight"
			>
				{name}
			</motion.h1>

			{tagline && (
				<motion.p
					initial={reduce ? false : { opacity: 0, y: 8 }}
					animate={{ opacity: 1, y: 0 }}
					transition={{ ...INTRO_IN, delay: 0.12 }}
					className="mt-1.5 max-w-xs text-sm text-zinc-500"
				>
					{tagline}
				</motion.p>
			)}
			</div>

			<QuickActions actions={actions} />

			{closedMessage && (
				<p className="mt-5 w-full max-w-sm rounded-xl bg-amber-50 px-4 py-3 text-start text-[13px] leading-6 text-amber-900">
					{closedMessage}
				</p>
			)}

			{leadPending ? (
				<motion.div
					initial={reduce ? false : { opacity: 0, y: 10 }}
					animate={{ opacity: 1, y: 0 }}
					transition={{ ...INTRO_IN, delay: 0.16 }}
					className="mt-3 w-full max-w-sm rounded-card border border-black/[0.08] bg-white p-4 text-start shadow-[var(--elev-1)] md:max-w-md md:p-5 [@media(max-height:700px)]:!p-4"
				>
					{/* Before asking for a number, say hello and why the number is asked. */}
					{welcomeMessage && (
						<p className="mb-3 rounded-2xl rounded-tr-md bg-zinc-100 px-3.5 py-2.5 text-[13px] leading-6 text-zinc-800">{welcomeMessage}</p>
					)}
					<p className="text-sm text-zinc-700">
						{leadMessage ?? 'برای شروع گفتگو، یک معرفی کوتاه بنویسید:'}
					</p>
					<p className="mt-1 text-[12px] leading-5 text-zinc-500">شماره فقط برای پیگیری همین گفتگو و سفارشتان است.</p>
					<div className="mt-3 space-y-3">
						<div>
							<label htmlFor="cl-lead-name" className="mb-1.5 block px-0.5 text-[13px] font-semibold text-zinc-600">
								نام شما
							</label>
							<div className="flex min-h-12 items-center gap-2.5 rounded-xl border border-black/[0.14] bg-white px-3.5 transition-[border-color,box-shadow] duration-press focus-within:border-zinc-900 focus-within:shadow-[0_0_0_3px_rgba(17,17,17,0.08)]">
								<User className="h-4 w-4 shrink-0 text-zinc-500" />
								<input
									id="cl-lead-name"
									autoComplete="name"
									value={leadName}
									onChange={(e) => setLeadName(e.target.value)}
									placeholder="مثلاً سارا احمدی"
									dir="rtl"
									className="w-full bg-transparent text-start text-[15px] outline-none placeholder:text-zinc-500"
								/>
							</div>
						</div>
						<div>
							<label htmlFor="cl-lead-phone" className="mb-1.5 block px-0.5 text-[13px] font-semibold text-zinc-600">
								شماره موبایل
							</label>
							<div className="flex min-h-12 items-center gap-2.5 rounded-xl border border-black/[0.14] bg-white px-3.5 transition-[border-color,box-shadow] duration-press focus-within:border-zinc-900 focus-within:shadow-[0_0_0_3px_rgba(17,17,17,0.08)]">
								<Phone className="h-4 w-4 shrink-0 text-zinc-500" />
								<input
									id="cl-lead-phone"
									autoComplete="tel"
									value={leadPhone}
									onChange={(e) => setLeadPhone(toEnglishDigits(e.target.value))}
									placeholder={'\u2066۰۹۱۲ ۳۴۵ ۶۷۸۹\u2069'}
									inputMode="tel"
									dir="rtl"
									className="w-full bg-transparent text-start text-[15px] outline-none placeholder:text-zinc-500"
								/>
							</div>
						</div>
						<button
							onClick={submitLead}
							disabled={!leadReady}
							// Design system: a disabled primary is the same button, dimmed
							// (ui-system.css) — never a separate grey button.
							className="min-h-12 w-full rounded-xl text-[15px] font-semibold transition-[transform,opacity] duration-press active:scale-[0.98] disabled:opacity-[0.38] disabled:active:scale-100"
							style={{ backgroundColor: accent, color: props.onAccent }}
						>
							شروع گفتگو
						</button>
						{!leadRequired && (
							<button
								onClick={onSkip}
								className="-mt-1 min-h-10 w-full text-[13px] text-zinc-500 transition-colors hover:text-zinc-800"
							>
								رد کردن و شروع گفتگو
							</button>
						)}
					</div>
				</motion.div>
			) : (
				<>
					{welcomeMessage && (
						<motion.div
							initial={reduce ? false : { opacity: 0, y: 10 }}
							animate={{ opacity: 1, y: 0 }}
							transition={{ ...INTRO_IN, delay: 0.16 }}
							className="mt-7 max-w-sm rounded-card rounded-es-[6px] border [@media(max-height:760px)]:mt-4 border-black/[0.07] bg-white/92 px-4 py-3.5 text-start text-sm leading-7 text-zinc-800 shadow-[var(--elev-1)] md:backdrop-blur"
						>
							{welcomeMessage}
						</motion.div>
					)}

					{showcase.length > 0 && (
						<div className="mt-5 w-full max-w-md text-start">
							<ProductShowcaseRail products={showcase} locale="fa" accent={accent} onAccent={props.onAccent} compact />
						</div>
					)}

					{quickReplies.length > 0 && (
						<div className="mt-5 flex max-w-md flex-wrap items-center justify-center gap-2">
							{quickReplies.map((q, i) => (
								<motion.button
									key={q}
									initial={reduce ? false : { opacity: 0, y: 8 }}
									animate={{ opacity: 1, y: 0 }}
									transition={{ ...INTRO_IN, duration: 0.24, delay: 0.18 + i * 0.03 }}
									onClick={(event) => onPick(q, event.currentTarget.getBoundingClientRect())}
									className="min-h-11 rounded-full border border-black/10 bg-white/85 px-4 py-2 text-[13px] text-zinc-700 shadow-sm transition-[border-color,box-shadow,transform] duration-press hover:border-black/25 hover:shadow active:scale-[0.97]"
								>
									{q}
								</motion.button>
							))}
						</div>
					)}
				</>
			)}
		</div>
	)
}

/** One-tap ways to reach the business, under its name on the intro state. */
function QuickActions({ actions }: { actions: Pick<ChatLinkSettings, 'phone' | 'mapUrl' | 'instagram' | 'website'> }) {
	const items = [
		actions.phone && { href: `tel:${actions.phone}`, label: 'تماس', icon: Phone },
		actions.mapUrl && { href: actions.mapUrl, label: 'مسیریابی', icon: MapPin },
		actions.instagram && { href: `https://instagram.com/${actions.instagram}`, label: 'اینستاگرام', icon: InstagramIcon },
		actions.website && { href: actions.website, label: 'سایت', icon: Globe },
	].filter((item): item is { href: string; label: string; icon: typeof Phone } => Boolean(item))
	if (!items.length) return null
	return (
		<div className="mt-4 flex flex-wrap items-center justify-center gap-2">
			{items.map((item) => (
				<a
					key={item.label}
					href={item.href}
					{...(item.href.startsWith('http') ? { target: '_blank', rel: 'noreferrer' } : {})}
					className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-black/10 bg-white/85 px-3.5 text-[13px] font-semibold text-zinc-800 shadow-sm transition-[border-color,transform] duration-press hover:border-black/25 active:scale-[0.97]"
				>
					<item.icon className="h-4 w-4" />
					{item.label}
				</a>
			))}
		</div>
	)
}

/** '09:30' → '۹:۳۰' */
function faClock(value: string): string {
	const [hour, minute] = value.split(':')
	return `${Number(hour)}:${minute}`.replace(LATIN_DIGIT_RE, latinDigitToPersian)
}

function MessageRow({
	msg,
	tick,
	accent,
	onAccent,
	onRetry,
	takeFlip,
}: {
	msg: Msg
	/** The customer's own message: reached us (one tick) or read (two). */
	tick?: 'sent' | 'seen'
	accent: string
	onAccent: string
	onRetry?: () => void
	/** W9: this message was a suggested question; returns where its button was. */
	takeFlip?: () => DOMRect | null
}) {
	const flipRef = useRef<HTMLDivElement>(null)
	const flipping = Boolean(takeFlip)
	useLayoutEffect(() => {
		const from = takeFlip?.()
		const bubble = flipRef.current
		if (!from || !bubble || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
		// The tapped button becomes this bubble: it starts where the button was
		// and settles into place on the arriving curve. One even scale, so the
		// words never stretch on the way.
		const to = bubble.getBoundingClientRect()
		if (!to.width || !to.height) return
		const dx = from.left + from.width / 2 - (to.left + to.width / 2)
		const dy = from.top + from.height / 2 - (to.top + to.height / 2)
		const scale = Math.min(1, Math.max(0.85, from.height / to.height))
		bubble.animate(
			[
				{ transform: `translate(${dx}px, ${dy}px) scale(${scale})`, opacity: 0.6 },
				{ transform: 'none', opacity: 1 },
			],
			{ duration: 320, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' },
		)
		// Only on mount: the button is gone once this row exists.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [])
	if (msg.role === 'error') {
		return (
			<motion.div
				dir="rtl"
				initial={{ opacity: 0, y: 8 }}
				animate={{ opacity: 1, y: 0 }}
				className="mx-auto flex max-w-[92%] items-center gap-2 rounded-2xl border border-red-100 bg-red-50 px-4 py-2 text-xs text-red-700"
			>
				<span>{msg.text}</span>
				{onRetry && (
					<button
						type="button"
						onClick={onRetry}
					className="inline-flex min-h-11 shrink-0 items-center gap-1 rounded-xl border border-red-200 bg-white px-3 font-semibold text-red-700 transition-colors hover:bg-red-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500"
					>
						<RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
						تلاش مجدد
					</button>
				)}
			</motion.div>
		)
	}

	const isUser = msg.role === 'user'
	return (
		<motion.div
			initial={flipping ? false : { opacity: 0, y: 10 }}
			animate={{ opacity: 1, y: 0 }}
			transition={{ duration: 0.3, ease: 'easeOut' }}
			className={isUser ? 'flex justify-end' : 'flex justify-start'}
		>
			<div
				ref={flipRef}
				className={
					isUser
						? 'max-w-[min(85%,35rem)]'
						: `space-y-2 ${msg.cards.length ? 'w-full max-w-[min(92vw,680px)]' : 'max-w-[min(85%,35rem)]'}`
				}
			>
				{(isUser || msg.text) && (
					<ConversationBubble
						side={isUser ? 'end' : 'start'}
						tone={isUser ? 'accent' : 'light'}
						// The tail has to come after the radius: tailwind-merge drops any
						// per-corner class that precedes a full `rounded-*`.
						className={`rounded-card px-4 text-[15px] leading-7 ${isUser ? 'rounded-ee-[6px]' : 'rounded-es-[6px]'}`}
						style={isUser ? { backgroundColor: accent, color: onAccent } : undefined}
					>
						<ConversationText
							text={msg.text}
							markdown={!isUser}
							className={!isUser ? '[&_p]:leading-7 [&_p]:text-right' : undefined}
						/>
						{isUser && tick && (
							<span
								role="img"
								aria-label={tick === 'seen' ? 'خوانده شد' : 'ارسال شد'}
								title={tick === 'seen' ? 'خوانده شد' : 'ارسال شد'}
								className={cn('-mb-1 mt-0.5 flex justify-end', tick === 'seen' ? 'opacity-100' : 'opacity-60')}
							>
								{tick === 'seen'
									? <CheckCheck className="h-4 w-4" strokeWidth={2.25} aria-hidden="true" />
									: <Check className="h-4 w-4" strokeWidth={2.25} aria-hidden="true" />}
							</span>
						)}
					</ConversationBubble>
				)}
				{!isUser && msg.checkout && (
					<CheckoutCardView card={msg.checkout} accent={accent} onAccent={onAccent} />
				)}
				{!isUser && msg.cardPay && (
					<CardPayCardView card={msg.cardPay} accent={accent} onAccent={onAccent} />
				)}
				{!isUser && msg.cards.length > 0 && (
					<ProductShowcaseRail
						products={msg.cards}
						locale="fa"
						accent={accent}
						onAccent={onAccent}
					/>
				)}
			</div>
		</motion.div>
	)
}

// Subtle full-area loading state shown while the transcript hydrates from
// localStorage / the server, so the page never looks frozen on a cold visit.
function LoadingDots({ accent }: { accent: string }) {
	return (
		<div className="flex h-full items-center justify-center py-12">
			<div className="flex items-center gap-1.5">
				{[0, 1, 2].map((i) => (
					<span
						key={i}
						className="h-2 w-2 animate-bounce rounded-full"
						style={{
							backgroundColor: accent,
							animationDelay: `${i * 0.15}s`,
						}}
					/>
				))}
			</div>
		</div>
	)
}

/** Ambient page background — quiet, slow, never competing with the chat. */
function Background({
	kind,
	accent,
	reduce,
}: {
	kind: ChatLinkSettings['background']
	accent: string
	reduce: boolean
}) {
	if (kind === 'minimal') return null

	if (kind === 'dots') {
		return (
			<div
				aria-hidden
				className="pointer-events-none absolute inset-0 opacity-[0.5]"
				style={{
					backgroundImage: 'radial-gradient(rgba(0,0,0,0.10) 1px, transparent 1px)',
					backgroundSize: '22px 22px',
					maskImage: 'radial-gradient(ellipse 90% 70% at 50% 30%, black, transparent)',
					WebkitMaskImage:
						'radial-gradient(ellipse 90% 70% at 50% 30%, black, transparent)',
				}}
			/>
		)
	}

	// aurora / mesh: two soft drifting blobs (accent-tinted for mesh).
	const blobA = kind === 'mesh' ? accent : '#94a3b8'
	const blobB = kind === 'mesh' ? '#f59e0b' : accent
	return (
		<div aria-hidden className="pointer-events-none absolute inset-0 hidden overflow-hidden md:block">
			<motion.div
				className="absolute -top-32 start-[-15%] h-[420px] w-[420px] rounded-full blur-[110px]"
				style={{ backgroundColor: blobA, opacity: 0.14 }}
				animate={reduce ? undefined : { x: [0, 40, 0], y: [0, 24, 0] }}
				transition={{ duration: 18, repeat: Infinity, ease: 'easeInOut' }}
			/>
			<motion.div
				className="absolute bottom-[-20%] end-[-10%] h-[380px] w-[380px] rounded-full blur-[110px]"
				style={{ backgroundColor: blobB, opacity: 0.1 }}
				animate={reduce ? undefined : { x: [0, -32, 0], y: [0, -20, 0] }}
				transition={{ duration: 22, repeat: Infinity, ease: 'easeInOut' }}
			/>
		</div>
	)
}
