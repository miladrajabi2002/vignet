'use client'

/**
 * «از ویجنت بپرس» — the homepage talks to Vigent's own agent (the one that
 * answers Vigent's Instagram). Desktop: invite and ready questions on one side,
 * the chat window on the other. Phones: a short card that opens the chat in a
 * bottom sheet (springs up, dark backdrop, drag down to close, page scroll kept).
 *
 * Composer: the main button is on the reading-start side (right in Persian) —
 * a microphone while the field is empty, send once something is typed. A voice
 * question is transcribed, shown as the visitor's message, and answered in text.
 *
 * Other parts of the page open it with `window.dispatchEvent(new Event('vg:ask'))`
 * (the header's «از من بپرس» and the phone bar's «بپرس»).
 */
import { useCallback, useEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react'
import { ArrowUp, Loader2, Mic, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { useVoiceRecorder } from '@/components/vigento/use-voice-recorder'
import { ASK_INTENT_KEY, type AskIntent } from '@/components/marketing/ask-link'
import type { SiteLocale } from '../ui'
import { scrollBoxTo } from '@/lib/scroll-box'
import { useKeyboardFit } from '@/lib/hooks/use-keyboard-fit'

type Msg = { id: string; role: 'user' | 'assistant'; content: string; voice?: boolean }

const STORE_KEY = 'vg-site-ask'
const BARS = 22

const COPY = {
	fa: {
		pill: 'گفتگوی زنده',
		title: 'از خود ویجنت بپرسید',
		lead: 'همان ایجنتی که دایرکت اینستاگرام ویجنت را جواب می‌دهد، اینجا هم جواب می‌دهد. سؤالتان را بنویسید یا بگویید.',
		ready: 'سؤال‌های آماده',
		questions: [
			'ویجنت برای فروشگاه اینستاگرامی من چه کار می‌کند؟',
			'قیمت پلن‌ها چقدر است و چه فرقی دارند؟',
			'چطور اینستاگرامم را وصل کنم؟',
			'با سایت وردپرسی و ووکامرس کار می‌کند؟',
		],
		note: 'اگر جوابی را نداند، گفتگو را به پشتیبانی ویجنت می‌سپارد.',
		agent: 'ویجنت',
		online: 'آنلاین · معمولاً در چند ثانیه',
		empty: 'سلام! دربارهٔ ویجنت، قیمت‌ها یا راه‌اندازی بپرسید.',
		placeholder: 'سؤالتان را بنویسید…',
		send: 'ارسال',
		record: 'پرسیدن با صدا',
		stop: 'ارسال صدا',
		cancel: 'لغو ضبط',
		recording: 'در حال ضبط',
		listening: 'دارم گوش می‌دهم…',
		thinking: 'دارم می‌نویسم…',
		voice: 'پیام صوتی',
		close: 'بستن',
		openCard: 'سؤالتان را بپرسید…',
		errors: {
			RATE_LIMIT: 'چند پیام پشت هم فرستادید؛ یک دقیقهٔ دیگر دوباره بپرسید.',
			MIC_DENIED: 'اجازهٔ میکروفون داده نشد.',
			UNSUPPORTED: 'این مرورگر ضبط صدا را پشتیبانی نمی‌کند.',
			TOO_SHORT: 'صدا خیلی کوتاه بود.',
			EMPTY_TRANSCRIPT: 'صدایی شنیده نشد؛ دوباره امتحان کنید.',
			OPERATOR_ACTIVE: 'همکار پشتیبانی همین حالا جواب می‌دهد.',
			FAILED: 'الان جواب نیامد؛ چند لحظهٔ دیگر دوباره بپرسید.',
		},
	},
	en: {
		pill: 'Live chat',
		title: 'Ask Vigent itself',
		lead: 'The same agent that answers Vigent’s Instagram DMs answers here. Type or say your question.',
		ready: 'Ready questions',
		questions: [
			'What can Vigent do for my Instagram shop?',
			'How much are the plans and how do they differ?',
			'How do I connect Instagram?',
			'Does it work with WordPress and WooCommerce?',
		],
		note: 'If it does not know, it hands the chat to Vigent support.',
		agent: 'Vigent',
		online: 'Online · usually replies in seconds',
		empty: 'Hi! Ask about Vigent, pricing or setup.',
		placeholder: 'Type your question…',
		send: 'Send',
		record: 'Ask by voice',
		stop: 'Send voice',
		cancel: 'Cancel recording',
		recording: 'Recording',
		listening: 'Listening…',
		thinking: 'Writing…',
		voice: 'Voice message',
		close: 'Close',
		openCard: 'Ask your question…',
		errors: {
			RATE_LIMIT: 'Too many messages; try again in a minute.',
			MIC_DENIED: 'Microphone access was denied.',
			UNSUPPORTED: 'This browser cannot record audio.',
			TOO_SHORT: 'That was too short.',
			EMPTY_TRANSCRIPT: 'No speech was heard; please try again.',
			OPERATOR_ACTIVE: 'A support teammate is replying now.',
			FAILED: 'No reply right now; please try again shortly.',
		},
	},
} as const

type ErrorKey = keyof typeof COPY.fa.errors

/** Agent replies are plain text here: drop Markdown marks and card markers. */
function clean(text: string): string {
	return text.replace(/\[\[[^\]]*\]\]/g, '').replace(/\*\*|__|`/g, '').replace(/^#+\s*/gm, '').trim()
}

function useSiteChat(locale: SiteLocale) {
	const t = COPY[locale]
	const [messages, setMessages] = useState<Msg[]>([])
	const [busy, setBusy] = useState<null | 'text' | 'voice'>(null)
	const [error, setError] = useState<ErrorKey | null>(null)
	// The mic shows only while the owner keeps voice on (widget settings).
	const [voice, setVoice] = useState(true)
	const conv = useRef<{ id: string | null; token: string | null }>({ id: null, token: null })

	useEffect(() => {
		void fetch('/api/site/ask?config=1')
			.then((res) => (res.ok ? res.json() : null))
			.then((data: { voice?: boolean } | null) => {
				if (data && data.voice === false) setVoice(false)
			})
			.catch(() => null)
	}, [])

	// Restore the visitor's last conversation.
	useEffect(() => {
		try {
			const saved = JSON.parse(localStorage.getItem(STORE_KEY) || 'null') as { id?: string; token?: string } | null
			if (!saved?.id || !saved.token) return
			conv.current = { id: saved.id, token: saved.token }
			void fetch(`/api/site/ask?conversationId=${encodeURIComponent(saved.id)}`, { headers: { 'x-vigent-conversation-token': saved.token } })
				.then((res) => (res.ok ? res.json() : null))
				.then((data: { messages?: Msg[] } | null) => {
					if (data?.messages?.length) setMessages((current) => (current.length ? current : data.messages!.map((m) => ({ ...m, content: m.role === 'assistant' ? clean(m.content) : m.content }))))
				})
				.catch(() => null)
		} catch {
			/* storage blocked: a fresh chat */
		}
	}, [])

	const send = useCallback(async (input: { text?: string; audio?: Blob }) => {
		const text = (input.text ?? '').trim()
		if (busy || (!text && !input.audio)) return
		setError(null)
		const userId = `u-${Date.now()}`
		const botId = `a-${Date.now()}`
		setMessages((m) => [...m, { id: userId, role: 'user', content: text || t.voice, voice: Boolean(input.audio) }])
		setBusy(input.audio ? 'voice' : 'text')
		let raw = ''
		const upsert = () => setMessages((m) => (m.some((x) => x.id === botId) ? m.map((x) => (x.id === botId ? { ...x, content: clean(raw) } : x)) : [...m, { id: botId, role: 'assistant', content: clean(raw) }]))
		try {
			let res: Response
			if (input.audio) {
				const body = new FormData()
				body.set('audio', new File([input.audio], `voice.${input.audio.type.includes('mp4') ? 'm4a' : 'webm'}`, { type: input.audio.type }))
				if (conv.current.id) body.set('conversationId', conv.current.id)
				if (conv.current.token) body.set('conversationToken', conv.current.token)
				res = await fetch('/api/site/ask', { method: 'POST', body })
			} else {
				res = await fetch('/api/site/ask', {
					method: 'POST',
					headers: { 'Content-Type': 'application/json' },
					body: JSON.stringify({ message: text, conversationId: conv.current.id, conversationToken: conv.current.token }),
				})
			}
			if (!res.ok || !res.body) {
				const data = (await res.json().catch(() => ({}))) as { error?: string }
				throw Object.assign(new Error('FAILED'), { code: data.error })
			}
			const token = res.headers.get('x-vigent-conversation-token')
			if (token) conv.current.token = token
			setBusy('text')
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
						const evt = JSON.parse(line.slice(5).trim()) as { type: string; text?: string; conversationId?: string; error?: string }
						// A voice question's transcript arrives first, before the reply.
						if (evt.type === 'transcript' && evt.text) {
							const heard = evt.text
							setMessages((m) => m.map((x) => (x.id === userId ? { ...x, content: heard } : x)))
						} else if (evt.type === 'meta' && evt.conversationId) conv.current.id = evt.conversationId
						else if (evt.type === 'delta' && evt.text) {
							raw += evt.text
							upsert()
						} else if (evt.type === 'replace' && typeof evt.text === 'string') {
							raw = evt.text
							upsert()
						} else if (evt.type === 'error' && !raw) throw Object.assign(new Error('FAILED'), { code: 'FAILED' })
					} catch (e) {
						if ((e as { code?: string }).code) throw e
					}
				}
			}
			if (!raw) throw Object.assign(new Error('FAILED'), { code: 'FAILED' })
			try {
				if (conv.current.id && conv.current.token) localStorage.setItem(STORE_KEY, JSON.stringify(conv.current))
			} catch {
				/* fine */
			}
		} catch (e) {
			const code = (e as { code?: string }).code
			setError(code && code in t.errors ? (code as ErrorKey) : 'FAILED')
			if (input.audio) setMessages((m) => m.filter((x) => x.id !== userId))
		} finally {
			setBusy(null)
		}
	}, [busy, t])

	return { messages, busy, error, setError, send, voice }
}

export function AskVigent({ locale }: { locale: SiteLocale }) {
	const t = COPY[locale]
	const fa = locale === 'fa'
	const chat = useSiteChat(locale)
	// null = closed; otherwise what opened it (a question to type in, or the mic).
	const [sheet, setSheet] = useState<AskIntent | null>(null)
	const [deskPrefill, setDeskPrefill] = useState<{ text: string; id: number } | null>(null)
	const sectionRef = useRef<HTMLElement>(null)
	const deskInput = useRef<HTMLTextAreaElement>(null)
	// Stable, so the sheet's scroll-lock effect doesn't re-run on every streamed token.
	const closeSheet = useCallback(() => setSheet(null), [])

	const openAsk = useCallback((intent: AskIntent = {}) => {
		if (window.matchMedia('(min-width: 1024px)').matches) {
			const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
			if (intent.q) setDeskPrefill({ text: intent.q, id: Date.now() })
			sectionRef.current?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'center' })
			window.setTimeout(() => {
				const input = deskInput.current
				if (!input) return
				input.focus({ preventScroll: true })
				input.setSelectionRange(input.value.length, input.value.length)
			}, reduce ? 0 : 450)
		} else {
			setSheet(intent)
		}
	}, [])

	useEffect(() => {
		const onAsk = (event: Event) => openAsk((event as CustomEvent<AskIntent | null>).detail ?? {})
		// The hero's «از ویجنت بپرس» and links to /#ask land here too; a
		// question picked on another page waits in sessionStorage.
		const onHash = () => {
			if (window.location.hash !== '#ask') return
			window.history.replaceState(null, '', window.location.pathname + window.location.search)
			let intent: AskIntent = {}
			try {
				const saved = JSON.parse(sessionStorage.getItem(ASK_INTENT_KEY) || 'null') as AskIntent | null
				sessionStorage.removeItem(ASK_INTENT_KEY)
				if (typeof saved?.q === 'string') intent = { q: saved.q.slice(0, 200) }
			} catch {
				/* storage blocked */
			}
			openAsk(intent)
		}
		window.addEventListener('vg:ask', onAsk)
		window.addEventListener('hashchange', onHash)
		if (window.location.hash === '#ask') window.setTimeout(onHash, 300)
		return () => {
			window.removeEventListener('vg:ask', onAsk)
			window.removeEventListener('hashchange', onHash)
		}
	}, [openAsk])

	return (
		<section ref={sectionRef} id="ask" aria-labelledby="ask-title" className="relative mx-auto max-w-[1200px] scroll-mt-28 px-4 py-14 lg:py-24">
			<div className="grid items-center gap-8 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] lg:gap-14">
				<div>
					<span className="inline-flex items-center gap-2 rounded-full border border-black/[0.08] bg-white px-3 py-1 text-[13px] font-medium text-vg-sub">
						<span className="relative inline-flex size-2">
							<span className="absolute inset-0 animate-ping rounded-full bg-emerald-500/60 motion-reduce:animate-none" />
							<span className="relative size-2 rounded-full bg-emerald-500" />
						</span>
						{t.pill}
					</span>
					<h2 id="ask-title" className="mt-4 text-[28px] font-bold leading-[1.4] text-vg-ink lg:text-[36px] lg:leading-[1.3]">{t.title}</h2>
					<p className="mt-3 max-w-[34rem] text-[15px] leading-[1.95] text-vg-sub lg:text-[18px]">{t.lead}</p>

					{/* Phones: a short card that opens the sheet */}
					<button
						type="button"
						onClick={() => setSheet({})}
						className="vg-press mt-6 flex w-full items-center gap-3 rounded-card border border-black/[0.09] bg-white p-2 pe-4 text-start shadow-[var(--elev-1)] lg:hidden"
					>
						{/* Mic on the reading-start side (right in Persian), like the composer */}
						<span className="grid size-11 shrink-0 place-items-center rounded-full bg-vg-ink text-white">{chat.voice ? <Mic className="size-5" aria-hidden="true" /> : <ArrowUp className="size-5" aria-hidden="true" />}</span>
						<span className="min-w-0 flex-1 truncate text-[15px] text-vg-sub">{t.openCard}</span>
					</button>

					<p className="mt-6 text-[13px] font-semibold text-vg-sub lg:mt-8">{t.ready}</p>
					<ul className="mt-2.5 flex flex-wrap gap-2 lg:flex-col lg:items-start">
						{t.questions.map((q) => (
							<li key={q}>
								<button
									type="button"
									onClick={() => {
										void chat.send({ text: q })
										if (!window.matchMedia('(min-width: 1024px)').matches) setSheet({})
									}}
									className="vg-press rounded-full border border-black/[0.08] bg-white px-3.5 py-2 text-start text-[15px] text-vg-ink transition-colors hover:border-vg-signal/40 lg:rounded-xl lg:px-4 lg:py-2.5 lg:text-[15px]"
								>
									{q}
								</button>
							</li>
						))}
					</ul>
					<p className="mt-4 text-[13px] text-vg-sub">{t.note}</p>
				</div>

				{/* Desktop: the chat window in place */}
				<div className="hidden h-[34rem] lg:block">
					<ChatWindow locale={locale} chat={chat} inputRef={deskInput} prefill={deskPrefill} />
				</div>
			</div>

			{sheet && <AskSheet locale={locale} intent={sheet} onClose={closeSheet} chat={chat} fa={fa} />}
		</section>
	)
}

type Chat = ReturnType<typeof useSiteChat>

function ChatWindow({
	locale,
	chat,
	inputRef,
	onClose,
	prefill,
	autoRecord = false,
}: {
	locale: SiteLocale
	chat: Chat
	inputRef?: React.RefObject<HTMLTextAreaElement | null>
	onClose?: () => void
	/** A sample question to type into the box (never sent on its own). */
	prefill?: { text: string; id: number } | null
	/** Opened from the mic: start recording straight away. */
	autoRecord?: boolean
}) {
	const t = COPY[locale]
	const fa = locale === 'fa'
	const [text, setText] = useState('')
	const [recording, setRecording] = useState(false)
	const scrollRef = useRef<HTMLDivElement>(null)
	const ownInput = useRef<HTMLTextAreaElement>(null)
	const ta = inputRef ?? ownInput
	const rec = useVoiceRecorder({
		bars: BARS,
		onDone: (audio) => void chat.send({ audio }),
		onError: (code) => chat.setError(code === 'MIC_DENIED' || code === 'UNSUPPORTED' || code === 'TOO_SHORT' ? code : 'FAILED'),
	})

	useEffect(() => {
		const el = scrollRef.current
		if (el) scrollBoxTo(el, el.scrollHeight, 'smooth')
	}, [chat.messages, chat.busy])

	const prefillId = prefill?.id
	const prefillText = prefill?.text
	useEffect(() => {
		if (!prefillId || !prefillText) return
		setText(prefillText)
		const frame = requestAnimationFrame(() => {
			const el = ta.current
			if (!el) return
			el.style.height = ''
			el.style.height = `${Math.min(el.scrollHeight, 132)}px`
		})
		return () => cancelAnimationFrame(frame)
	}, [prefillId, prefillText, ta])

	// Started from the tap that opened the sheet, so the browser still counts
	// it as the visitor's gesture (the mic prompt and audio meter need that).
	const autoStarted = useRef(false)
	const startRecording = rec.start
	useEffect(() => {
		// Decided once, on open: a reply still streaming then means no auto-start
		// later (recording must never begin without the visitor's tap).
		if (!autoRecord || autoStarted.current) return
		autoStarted.current = true
		if (!chat.voice || chat.busy) return
		void startRecording().then((ok) => setRecording(ok))
	}, [autoRecord, chat.voice, chat.busy, startRecording])

	const typed = text.trim().length > 0
	const nf = new Intl.NumberFormat(fa ? 'fa-IR' : 'en-US', { minimumIntegerDigits: 2 })
	const clock = `${nf.format(Math.floor(rec.seconds / 60))}:${nf.format(rec.seconds % 60)}`

	const submit = () => {
		if (!typed || chat.busy) return
		void chat.send({ text })
		setText('')
		if (ta.current) ta.current.style.height = ''
	}

	return (
		<div className="flex h-full flex-col overflow-hidden rounded-sheet border border-black/[0.08] bg-white shadow-[var(--elev-2)]">
			<div className="flex shrink-0 items-center gap-3 border-b border-black/[0.06] px-4 py-3">
				<span className="relative grid size-10 place-items-center rounded-full bg-vg-ink text-[15px] font-bold text-white">
					{fa ? 'و' : 'V'}
					<span className="absolute -bottom-0.5 -end-0.5 size-3 rounded-full border-2 border-white bg-emerald-500" />
				</span>
				<div className="min-w-0 flex-1">
					<p className="text-[15px] font-bold text-vg-ink">{t.agent}</p>
					<p className="text-[13px] text-vg-sub">{t.online}</p>
				</div>
				{onClose && (
					<button type="button" onClick={onClose} aria-label={t.close} className="vg-press grid size-11 place-items-center rounded-full text-vg-sub hover:bg-black/[0.05]">
						<X className="size-5" />
					</button>
				)}
			</div>

			<div ref={scrollRef} className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain bg-[#fafaf8] px-4 py-4" aria-live="polite">
				{chat.messages.length === 0 && (
					<div className="flex justify-end">
						<p className="max-w-[85%] rounded-card rounded-ee-md bg-white px-4 py-2.5 text-[15px] leading-7 text-vg-ink shadow-[0_1px_2px_rgba(0,0,0,0.05)]">{t.empty}</p>
					</div>
				)}
				{chat.messages.map((m) => (
					// The visitor on the right, Vigent on the left (mirrored in English).
					<div key={m.id} className={cn('flex', (m.role === 'user') === fa ? 'justify-start' : 'justify-end')}>
						<div
							className={cn(
								'max-w-[85%] whitespace-pre-line break-words rounded-card px-4 py-2.5 text-[15px] leading-7',
								m.role === 'user'
									? cn('bg-vg-ink text-white', fa ? 'rounded-ss-md' : 'rounded-se-md')
									: cn('bg-white text-vg-ink shadow-[0_1px_2px_rgba(0,0,0,0.05)]', fa ? 'rounded-ee-md' : 'rounded-es-md'),
							)}
							dir="auto"
						>
							{m.voice && <span className="mb-0.5 flex items-center gap-1 text-[12px] font-bold text-white/70"><Mic className="size-3.5" aria-hidden="true" />{t.voice}</span>}
							{m.content}
						</div>
					</div>
				))}
				{chat.busy && chat.messages[chat.messages.length - 1]?.role !== 'assistant' && (
					<div className={cn('flex', fa ? 'justify-end' : 'justify-start')}>
						<span className="inline-flex items-center gap-2 rounded-card bg-white px-4 py-2.5 text-[15px] text-vg-sub shadow-[0_1px_2px_rgba(0,0,0,0.05)]">
							<Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
							{chat.busy === 'voice' ? t.listening : t.thinking}
						</span>
					</div>
				)}
			</div>

			<div className="shrink-0 border-t border-black/[0.06] p-2.5">
				{chat.error && (
					<p role="alert" className="mb-2 flex items-center gap-2 rounded-xl bg-red-50 px-3 py-2 text-[13px] text-red-700">
						<span className="min-w-0 flex-1">{t.errors[chat.error]}</span>
						<button type="button" onClick={() => chat.setError(null)} aria-label={t.close} className="grid size-6 place-items-center rounded-full hover:bg-black/[0.06]"><X className="size-3.5" /></button>
					</p>
				)}
				<div className={cn('flex items-end gap-1 rounded-sheet border border-black/[0.09] bg-white p-1.5 focus-within:border-vg-ink/30', !fa && 'flex-row-reverse')}>
					<button
						type="button"
						onClick={() => {
							if (recording) {
								rec.stop()
								setRecording(false)
							} else if (typed || !chat.voice) submit()
							else void rec.start().then((ok) => setRecording(ok))
						}}
						disabled={(Boolean(chat.busy) && !recording) || (!chat.voice && !typed)}
						aria-label={recording ? t.stop : typed || !chat.voice ? t.send : t.record}
						className={cn(
							'relative grid size-11 shrink-0 place-items-center rounded-full transition-[background-color,color,scale] duration-press active:scale-95 disabled:opacity-50',
							recording || typed || !chat.voice ? 'bg-vg-ink text-white' : 'text-vg-ink hover:bg-black/[0.05]',
						)}
					>
						{recording || typed || !chat.voice ? <ArrowUp className="size-5" strokeWidth={2.5} /> : <Mic className="size-5" strokeWidth={2.1} />}
					</button>
					{recording ? (
						<>
							<div className="flex h-11 min-w-0 flex-1 items-center gap-2.5 px-1.5" role="status" aria-label={t.recording}>
								<span className="vg-rec-dot size-2.5 shrink-0 rounded-full bg-red-500" />
								<span className="w-10 shrink-0 text-[15px] font-bold tabular-nums text-vg-ink">{clock}</span>
								<span className="flex h-7 min-w-0 flex-1 items-center justify-end gap-[3px] overflow-hidden" dir="ltr" aria-hidden>
									{Array.from({ length: BARS }, (_, i) => (
										<span key={i} ref={rec.barRef(i)} className="h-full w-[3px] shrink-0 origin-center rounded-full bg-vg-signal transition-transform duration-press" style={{ transform: 'scaleY(0.14)' }} />
									))}
								</span>
							</div>
							<button type="button" onClick={() => { rec.stop(true); setRecording(false) }} aria-label={t.cancel} className="grid size-11 shrink-0 place-items-center rounded-full text-vg-sub hover:bg-red-50 hover:text-red-600">
								<X className="size-5" />
							</button>
						</>
					) : (
						<textarea
							ref={ta}
							value={text}
							rows={1}
							maxLength={1000}
							dir={fa && !text ? 'rtl' : 'auto'}
							onChange={(e) => {
								setText(e.target.value)
								e.target.style.height = ''
								e.target.style.height = `${Math.min(e.target.scrollHeight, 132)}px`
							}}
							onKeyDown={(e) => {
								if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && !('ontouchstart' in window)) {
									e.preventDefault()
									submit()
								}
							}}
							placeholder={t.placeholder}
							aria-label={t.placeholder}
							className="h-11 max-h-[132px] min-w-0 flex-1 resize-none bg-transparent px-2 py-2.5 text-[15px] leading-6 text-vg-ink outline-none placeholder:text-vg-sub/80"
						/>
					)}
				</div>
			</div>
		</div>
	)
}

/**
 * Phone sheet: rises over 480ms on the sheet curve, dims the page, closes on
 * the backdrop, Escape or a downward drag, and leaves the page scroll where it was.
 */
function AskSheet({ locale, chat, intent, onClose, fa }: { locale: SiteLocale; chat: Chat; intent: AskIntent; onClose: () => void; fa: boolean }) {
	const [prefill] = useState(() => (intent.q ? { text: intent.q, id: Date.now() } : null))
	const [shown, setShown] = useState(false)
	const [dragY, setDragY] = useState(0)
	// Phones: the sheet's frame follows the visible viewport while the keyboard
	// is open, so the chat sits above it with its header on screen.
	const frameRef = useRef<HTMLDivElement>(null)
	useKeyboardFit(frameRef, { query: '(max-width: 1023px)', page: false })
	const drag = useRef<{ y: number; t: number } | null>(null)
	const closing = useRef(false)

	const close = useCallback(() => {
		if (closing.current) return
		closing.current = true
		setDragY(0)
		setShown(false)
		const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
		delete document.documentElement.dataset.vgAskOpen
		window.setTimeout(onClose, reduce ? 0 : 320)
	}, [onClose])

	useEffect(() => {
		const id = requestAnimationFrame(() => setShown(true))
		// The phone dock sinks away while the sheet rises in its place.
		document.documentElement.dataset.vgAskOpen = ''
		// Lock the page without losing its place.
		const y = window.scrollY
		const body = document.body
		const prev = { position: body.style.position, top: body.style.top, width: body.style.width }
		body.style.position = 'fixed'
		body.style.top = `-${y}px`
		body.style.width = '100%'
		const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close()
		window.addEventListener('keydown', onKey)
		return () => {
			cancelAnimationFrame(id)
			window.removeEventListener('keydown', onKey)
			delete document.documentElement.dataset.vgAskOpen
			body.style.position = prev.position
			body.style.top = prev.top
			body.style.width = prev.width
			// The site sets smooth scroll on <html>; the restore must be instant.
			window.scrollTo({ top: y, behavior: 'instant' })
		}
	}, [close])

	const onDown = (e: ReactPointerEvent<HTMLDivElement>) => {
		drag.current = { y: e.clientY, t: performance.now() }
		e.currentTarget.setPointerCapture(e.pointerId)
	}
	const onMove = (e: ReactPointerEvent<HTMLDivElement>) => {
		if (!drag.current) return
		setDragY(Math.max(0, e.clientY - drag.current.y))
	}
	const onUp = (e: ReactPointerEvent<HTMLDivElement>) => {
		if (!drag.current) return
		const dy = Math.max(0, e.clientY - drag.current.y)
		const v = dy / Math.max(1, performance.now() - drag.current.t)
		drag.current = null
		if (dy > 120 || (dy > 24 && v > 0.6)) close()
		else setDragY(0)
	}

	// Rises out of the dock: it starts a little low and a little small from its
	// bottom edge, so the dock seems to grow into the chat.
	const panelStyle: CSSProperties = {
		transform: shown ? `translate3d(0, ${dragY}px, 0)` : 'translate3d(0, 9%, 0) scale(0.94)',
		opacity: shown ? 1 : 0,
		transformOrigin: '50% 100%',
		transition: drag.current ? 'none' : 'transform 440ms var(--motion-sheet-ease, cubic-bezier(0.32, 0.72, 0, 1)), opacity 220ms ease',
	}

	return (
		<div ref={frameRef} className="sheet-overlay fixed inset-0 z-[80] lg:hidden" role="dialog" aria-modal="true" aria-label={COPY[locale].title} dir={fa ? 'rtl' : 'ltr'}>
			<div
				className="absolute inset-0 bg-black/50 transition-opacity duration-enter motion-reduce:transition-none"
				style={{ opacity: shown ? Math.max(0.3, 1 - dragY / 500) : 0 }}
				onClick={close}
				aria-hidden
			/>
			<div className="sheet-panel absolute inset-x-0 bottom-0 flex h-[min(92dvh,46rem)] flex-col px-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] motion-reduce:!transition-none" style={panelStyle}>
				<div className="flex justify-center py-2 touch-none" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
					<span className="h-1.5 w-11 rounded-full bg-white/70" aria-hidden />
				</div>
				<div className="min-h-0 flex-1">
					<ChatWindow locale={locale} chat={chat} onClose={close} prefill={prefill} autoRecord={Boolean(intent.voice)} />
				</div>
			</div>
		</div>
	)
}
