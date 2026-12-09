'use client'

/**
 * Vigento chat — one shell for the user panel (/vigento) and the admin
 * console (/admin/vigento). Same layout as a ChatGPT-style thread:
 *  • one-line header: back (phones), conversation title, «گفتگوهای قبلی», «گفتگوی تازه»
 *  • the owner's messages sit on the right in a card; answers are full width,
 *    with «بر اساس …», copy and ask-again under them
 *  • composer: the main button is on the right — a mic while empty, send once
 *    something is typed. Tap = locked recording (cancel | clock + wave | send);
 *    hold = record until release, slide toward the field to cancel, up to lock
 *  • phones: the page covers the panel chrome (header and bottom bar) entirely
 *
 * Both routes speak the same contract:
 *   GET    base                    → { conversations }
 *   GET    base?conversationId=…   → { conversationId, messages }
 *   POST   base  (JSON or multipart audio) → { conversationId, question, answer, tools, … }
 *   DELETE base?conversationId=…
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import Link from 'next/link'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import {
  Check,
  ChevronRight,
  Copy,
  History,
  Loader2,
  RotateCw,
  Search,
  SquarePen,
  Trash2,
  X,
  type LucideIcon,
} from '@/components/ui/icons'
import { SearchLine } from '@/components/ui/search-field-icon'
// The send button keeps Lucide's line glyphs, matching the shared composer.
import { ArrowLeft as BackLeft, ArrowRight as BackRight, ArrowUp, Mic } from 'lucide-react'
import { Spinner, LoadingBlock } from '@/components/ui/spinner'
import { ConversationText } from '@/components/chat/conversation-bubble'
import { SideSheet } from '@/components/ui/side-sheet'
import { cn } from '@/lib/utils'
import { LOCK_PX, useHoldToRecord } from '@/components/vigento/use-hold-to-record'
import { IconSwap } from '@/components/ui/icon-swap'
import { DANGER_ICON_BUTTON } from '@/components/ui/button-styles'
import { scrollBoxTo } from '@/lib/scroll-box'

export type VigentoLocale = 'fa' | 'en'

export interface VigentoChatMessage {
  id: string
  role: 'user' | 'assistant'
  content: string
  voice?: boolean
  tools?: string[]
}

export interface VigentoConversationItem {
  id: string
  title: string | null
  updatedAt: string
  preview: string | null
}

export interface VigentoSuggestion {
  text: string
  icon: LucideIcon
}

/** What the POST route answers with; extra fields (e.g. the admin proposal) pass through. */
export interface VigentoReply {
  conversationId: string | null
  question?: { content: string; voice: boolean }
  answer: string
  tools?: string[]
  [key: string]: unknown
}

export interface VigentoChatApi {
  append: (content: string) => void
  busy: boolean
}

const VOICE_MARK = '[voice] '
const BARS = 26
const COPY = {
  fa: {
    back: 'بازگشت',
    history: 'گفتگوهای قبلی',
    newChat: 'گفتگوی تازه',
    placeholder: 'بپرسید یا بنویسید…',
    send: 'ارسال',
    record: 'ضبط صدا — نگه دارید و حرف بزنید',
    sendVoice: 'ارسال صدا',
    cancelVoice: 'لغو ضبط',
    slideCancel: 'برای لغو بکشید',
    slideLock: 'برای قفل بالا ببرید',
    recording: 'در حال ضبط صدا',
    thinking: 'دارم داده‌ها را می‌خوانم…',
    listening: 'دارم گوش می‌دهم…',
    voiceMessage: 'پیام صوتی',
    voicePending: 'پیام صوتی…',
    basedOn: 'بر اساس',
    and: ' و ',
    comma: '، ',
    copy: 'کپی پاسخ',
    copied: 'کپی شد',
    retry: 'دوباره بپرس',
    more: 'همهٔ متن',
    less: 'کمتر',
    search: 'جست‌وجو در گفتگوها',
    clearSearch: 'پاک کردن جست‌وجو',
    today: 'امروز',
    yesterday: 'دیروز',
    week: 'این هفته',
    older: 'قبل‌تر',
    empty: 'هنوز گفتگویی نیست',
    emptyBody: 'اولین سؤالتان را بپرسید؛ گفتگوها اینجا می‌مانند.',
    noMatch: 'چیزی پیدا نشد',
    noMatchBody: 'کلمهٔ دیگری را امتحان کنید.',
    delete: 'حذف گفتگو',
    confirmDelete: 'حذف؟',
    current: 'گفتگوی فعلی',
    loading: 'در حال باز کردن…',
    dismiss: 'بستن',
    errors: {
      MIC_DENIED: 'دسترسی به میکروفون داده نشد. از تنظیمات مرورگر اجازه بدهید.',
      TOO_SHORT: 'صدا خیلی کوتاه بود.',
      UNSUPPORTED: 'این مرورگر ضبط صدا را پشتیبانی نمی‌کند.',
      HOLD_HINT: 'برای ضبط، دکمه را نگه دارید و حرف بزنید؛ یا یک بار لمسش کنید.',
      NO_CREDIT: 'اعتبار پاسخ تمام شده؛ برای پیام صوتی اعتبار را شارژ کنید.',
      RATE_LIMIT: 'چند پیام پشت هم فرستادید. یک دقیقهٔ دیگر دوباره بپرسید.',
      EMPTY_TRANSCRIPT: 'صدایی شنیده نشد. نزدیک‌تر به میکروفون دوباره امتحان کنید.',
      TOO_LARGE: 'پیام صوتی خیلی طولانی بود.',
      AI_UNAVAILABLE: 'تبدیل صدا به متن الان در دسترس نیست. سؤال را بنویسید.',
      LOAD: 'این گفتگو باز نشد.',
      FAILED: 'ارسال نشد. دوباره امتحان کنید.',
    },
  },
  en: {
    back: 'Back',
    history: 'Previous chats',
    newChat: 'New chat',
    placeholder: 'Ask anything…',
    send: 'Send',
    record: 'Record — hold and speak',
    sendVoice: 'Send voice',
    cancelVoice: 'Cancel recording',
    slideCancel: 'Slide to cancel',
    slideLock: 'Slide up to lock',
    recording: 'Recording',
    thinking: 'Reading your data…',
    listening: 'Listening…',
    voiceMessage: 'Voice message',
    voicePending: 'Voice message…',
    basedOn: 'Based on',
    and: ' and ',
    comma: ', ',
    copy: 'Copy answer',
    copied: 'Copied',
    retry: 'Ask again',
    more: 'Show all',
    less: 'Show less',
    search: 'Search chats',
    clearSearch: 'Clear search',
    today: 'Today',
    yesterday: 'Yesterday',
    week: 'This week',
    older: 'Older',
    empty: 'No chats yet',
    emptyBody: 'Ask your first question; chats stay here.',
    noMatch: 'Nothing found',
    noMatchBody: 'Try another word.',
    delete: 'Delete chat',
    confirmDelete: 'Delete?',
    current: 'Current chat',
    loading: 'Opening…',
    dismiss: 'Dismiss',
    errors: {
      MIC_DENIED: 'Microphone access was denied. Allow it in your browser settings.',
      TOO_SHORT: 'That was too short.',
      UNSUPPORTED: 'This browser cannot record audio.',
      HOLD_HINT: 'Hold the button and speak, or tap it once.',
      NO_CREDIT: 'Your reply credit is used up; top it up for voice messages.',
      RATE_LIMIT: 'Too many messages in a row. Try again in a minute.',
      EMPTY_TRANSCRIPT: 'No speech was heard. Try again closer to the mic.',
      TOO_LARGE: 'The voice message was too long.',
      AI_UNAVAILABLE: 'Speech-to-text is unavailable right now. Please type.',
      LOAD: 'This chat could not be opened.',
      FAILED: 'Not sent. Please try again.',
    },
  },
} as const

type ErrorKey = keyof typeof COPY.fa.errors

function fromStored(message: { id: string; role: 'user' | 'assistant'; content: string }): VigentoChatMessage {
  const voice = message.role === 'user' && message.content.startsWith(VOICE_MARK)
  return { id: message.id, role: message.role, content: voice ? message.content.slice(VOICE_MARK.length) : message.content, voice }
}

const plainText = (s: string) => s.replace(/\*\*|__|`/g, '').replace(/^#+\s*/gm, '').trim()

export function VigentoChat({
  locale,
  apiBase,
  defaultTitle,
  greeting,
  subtitle,
  suggestions,
  note,
  backHref,
  voice: voiceEnabled = true,
  placeholder,
  initial,
  initialQuestion,
  badge,
  onReply,
  onBeforeSend,
  onConversationChange,
  renderAfterMessages,
}: {
  locale: VigentoLocale
  apiBase: string
  defaultTitle: string
  greeting: string
  subtitle: string
  suggestions: VigentoSuggestion[]
  /** One calm line under the starter questions. */
  note?: ReactNode
  /** Where the phone back button goes (the page covers the panel chrome there). */
  backHref: string
  voice?: boolean
  placeholder?: string
  initial?: { conversationId: string; messages: Array<{ id: string; role: 'user' | 'assistant'; content: string }> } | null
  /** Asked once on arrival (e.g. from `?q=`). */
  initialQuestion?: string
  /** A small mark beside the title (e.g. the admin model name). */
  badge?: ReactNode
  onReply?: (reply: VigentoReply) => void
  onBeforeSend?: () => void
  /** The owner started a new conversation or opened another one. */
  onConversationChange?: (conversationId: string | null) => void
  renderAfterMessages?: (api: VigentoChatApi) => ReactNode
}) {
  const fa = locale === 'fa'
  const t = COPY[locale]
  const reduce = useReducedMotion()
  const [conversationId, setConversationId] = useState<string | null>(initial?.conversationId ?? null)
  const [messages, setMessages] = useState<VigentoChatMessage[]>(() => initial?.messages.map(fromStored) ?? [])
  const [text, setText] = useState('')
  const [busy, setBusy] = useState<null | 'text' | 'voice'>(null)
  const [error, setError] = useState<ErrorKey | null>(null)
  const [historyOpen, setHistoryOpen] = useState(false)
  const [conversations, setConversations] = useState<VigentoConversationItem[] | null>(null)
  const [opening, setOpening] = useState(false)
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const rootRef = useRef<HTMLDivElement>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const atBottom = useRef(true)
  const taRef = useRef<HTMLTextAreaElement>(null)
  const textRef = useRef(text)
  const conversationRef = useRef(conversationId)
  useEffect(() => {
    textRef.current = text
  }, [text])
  useEffect(() => {
    conversationRef.current = conversationId
  }, [conversationId])

  // ── Phones: cover the panel chrome and follow the visible viewport, so the
  // composer stays above the keyboard and the page behind never scrolls.
  // Inline height/top are written only while the keyboard is open. iOS often
  // sends no last event with the settled values once the keyboard closes, so
  // a stale `top` used to leave the page one keyboard-height down with the
  // composer under the toolbar: with the keyboard gone the inline values are
  // dropped (CSS top-0 h-dvh takes over), and every focus change re-checks a
  // frame later and again once the keyboard animation is over.
  useLayoutEffect(() => {
    const media = window.matchMedia('(max-width: 767px)')
    const root = rootRef.current
    const vv = window.visualViewport
    if (!root) return
    const html = document.documentElement
    const previous = html.style.overflow
    const release = () => {
      root.style.removeProperty('height')
      root.style.removeProperty('top')
    }
    const fit = () => {
      if (!media.matches) {
        release()
        html.style.overflow = previous
        return
      }
      html.style.overflow = 'hidden'
      if (!vv) return
      // The layout viewport keeps its height under the keyboard; the visual one shrinks.
      const layoutHeight = Math.max(window.innerHeight, html.clientHeight)
      const keyboard = layoutHeight - vv.height > 100 && vv.scale < 1.05
      if (keyboard) {
        root.style.height = `${vv.height}px`
        root.style.top = `${vv.offsetTop}px`
      } else {
        release()
        if (window.scrollY !== 0 || window.scrollX !== 0) window.scrollTo(0, 0)
      }
    }
    let frame = 0
    let late: number | undefined
    const settle = () => {
      fit()
      cancelAnimationFrame(frame)
      window.clearTimeout(late)
      frame = requestAnimationFrame(fit)
      late = window.setTimeout(fit, 400)
    }
    fit()
    media.addEventListener('change', fit)
    vv?.addEventListener('resize', settle)
    vv?.addEventListener('scroll', fit)
    window.addEventListener('resize', settle)
    window.addEventListener('orientationchange', settle)
    root.addEventListener('focusin', settle)
    root.addEventListener('focusout', settle)
    return () => {
      cancelAnimationFrame(frame)
      window.clearTimeout(late)
      media.removeEventListener('change', fit)
      vv?.removeEventListener('resize', settle)
      vv?.removeEventListener('scroll', fit)
      window.removeEventListener('resize', settle)
      window.removeEventListener('orientationchange', settle)
      root.removeEventListener('focusin', settle)
      root.removeEventListener('focusout', settle)
      html.style.overflow = previous
      release()
    }
  }, [])

  // Follow the newest message only while the reader sits at the bottom.
  const onScroll = () => {
    const el = scrollRef.current
    if (el) atBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80
  }
  useEffect(() => {
    const el = scrollRef.current
    if (!el || !atBottom.current) return
    scrollBoxTo(el, el.scrollHeight, reduce || messages.length <= 2 ? 'auto' : 'smooth')
  }, [messages, busy, reduce])

  const loadConversations = useCallback(async () => {
    try {
      const res = await fetch(apiBase, { cache: 'no-store' })
      const data = res.ok ? ((await res.json()) as { conversations?: VigentoConversationItem[] }) : null
      setConversations(Array.isArray(data?.conversations) ? data.conversations : [])
    } catch {
      // The sheet shows its empty state rather than loading forever.
      setConversations([])
    }
  }, [apiBase])

  const send = useCallback(
    async (opts: { text?: string; audio?: Blob }) => {
      const typed = (opts.text ?? '').trim()
      if (busy || (!typed && !opts.audio)) return
      if (typed && typed.length < 2) return
      onBeforeSend?.()
      setError(null)
      atBottom.current = true
      const temp: VigentoChatMessage = { id: `tmp-${Date.now()}`, role: 'user', content: typed || t.voicePending, voice: Boolean(opts.audio) }
      setMessages((m) => [...m, temp])
      if (typed) {
        setText('')
        if (taRef.current) taRef.current.style.height = ''
      }
      setBusy(opts.audio ? 'voice' : 'text')
      try {
        let res: Response
        if (opts.audio) {
          const body = new FormData()
          body.set('audio', new File([opts.audio], `voice.${opts.audio.type.includes('mp4') ? 'm4a' : 'webm'}`, { type: opts.audio.type }))
          body.set('language', locale)
          if (conversationRef.current) body.set('conversationId', conversationRef.current)
          res = await fetch(apiBase, { method: 'POST', body })
        } else {
          res = await fetch(apiBase, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ message: typed, language: locale, conversationId: conversationRef.current }),
          })
        }
        const data = (await res.json().catch(() => ({}))) as Partial<VigentoReply> & { error?: string }
        if (!res.ok || typeof data.answer !== 'string') {
          const code = (data.error && data.error in t.errors ? data.error : 'FAILED') as ErrorKey
          throw Object.assign(new Error(code), { code })
        }
        const reply = data as VigentoReply
        if (reply.conversationId) setConversationId(reply.conversationId)
        setMessages((m) => [
          ...m.map((x) => (x.id === temp.id ? { ...x, id: `u-${Date.now()}`, content: reply.question?.content || x.content } : x)),
          { id: `a-${Date.now()}`, role: 'assistant', content: reply.answer, tools: reply.tools ?? [] },
        ])
        onReply?.(reply)
        if (historyOpen) void loadConversations()
        else setConversations(null)
      } catch (e) {
        setMessages((m) => m.filter((x) => x.id !== temp.id))
        if (typed) setText(typed)
        const code = (e as { code?: ErrorKey }).code
        setError(code && code in t.errors ? code : 'FAILED')
      } finally {
        setBusy(null)
      }
    },
    [apiBase, busy, historyOpen, loadConversations, locale, onBeforeSend, onReply, t],
  )

  // ── Voice
  const { rec, voice, holding, locked, drag, lockP, cancelP, wasHeld, onMicDown, beginVoice, cancelVoice, finishVoice } = useHoldToRecord({
    bars: BARS,
    blocked: Boolean(busy),
    onAudio: (audio) => void send({ audio }),
    onError: (code) => setError(code),
    onBegin: () => {
      taRef.current?.blur()
      setError(null)
    },
  })

  // A question handed over in the URL is asked once.
  const askedInitial = useRef(false)
  useEffect(() => {
    if (askedInitial.current || !initialQuestion?.trim()) return
    askedInitial.current = true
    const url = new URL(window.location.href)
    url.searchParams.delete('q')
    window.history.replaceState(null, '', url.pathname + url.search + url.hash)
    window.setTimeout(() => void send({ text: initialQuestion.slice(0, 1000) }), 0)
  }, [initialQuestion, send])

  const newChat = () => {
    if (busy) return
    cancelVoice()
    setConversationId(null)
    onConversationChange?.(null)
    setMessages([])
    setError(null)
    setHistoryOpen(false)
    window.setTimeout(() => taRef.current?.focus(), 0)
  }

  const openConversation = async (id: string) => {
    setHistoryOpen(false)
    if (id === conversationId) return
    setOpening(true)
    setError(null)
    try {
      const res = await fetch(`${apiBase}?conversationId=${encodeURIComponent(id)}`, { cache: 'no-store' })
      const data = (await res.json()) as { conversationId?: string; messages?: Array<{ id: string; role: 'user' | 'assistant'; content: string }> }
      if (!res.ok || !Array.isArray(data.messages)) throw new Error('LOAD')
      atBottom.current = true
      setConversationId(id)
      onConversationChange?.(id)
      setMessages(data.messages.map(fromStored))
    } catch {
      setError('LOAD')
    } finally {
      setOpening(false)
    }
  }

  const deleteConversation = async (id: string) => {
    setConversations((list) => list?.filter((c) => c.id !== id) ?? list)
    if (id === conversationId) newChat()
    await fetch(`${apiBase}?conversationId=${encodeURIComponent(id)}`, { method: 'DELETE' }).catch(() => null)
  }

  const copy = async (m: VigentoChatMessage) => {
    try {
      await navigator.clipboard.writeText(plainText(m.content))
      setCopiedId(m.id)
      window.setTimeout(() => setCopiedId((c) => (c === m.id ? null : c)), 1400)
    } catch {
      /* clipboard blocked: nothing to do */
    }
  }

  const append = useCallback((content: string) => {
    setMessages((m) => [...m, { id: `a-${Date.now()}`, role: 'assistant', content }])
  }, [])

  const lastAnswerId = [...messages].reverse().find((m) => m.role === 'assistant')?.id
  const lastUser = [...messages].reverse().find((m) => m.role === 'user')
  const firstUser = messages.find((m) => m.role === 'user')
  const title =
    (conversationId && conversations?.find((c) => c.id === conversationId)?.title) ||
    (firstUser && !firstUser.id.startsWith('tmp-') ? firstUser.content.slice(0, 80) : null) ||
    defaultTitle
  const typed = text.trim().length > 0
  const nf = new Intl.NumberFormat(fa ? 'fa-IR' : 'en-US', { minimumIntegerDigits: 1 })
  const clock = `${nf.format(Math.floor(rec.seconds / 60))}:${new Intl.NumberFormat(fa ? 'fa-IR' : 'en-US', { minimumIntegerDigits: 2 }).format(rec.seconds % 60)}`
  const empty = messages.length === 0 && !busy && !opening
  const BackIcon = fa ? BackRight : BackLeft
  const join = (xs: string[]) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(t.comma)}${t.and}${xs[xs.length - 1]}`)
  const userSide = fa ? 'justify-start' : 'justify-end'

  return (
    <div
      ref={rootRef}
      dir={fa ? 'rtl' : 'ltr'}
      className={cn(
        'vigento-chat fixed inset-x-0 top-0 z-[60] flex h-dvh flex-col bg-[var(--bg-base)]',
        'md:relative md:inset-auto md:z-auto md:h-[calc(100dvh-8.75rem)] md:min-h-[32rem] md:overflow-hidden md:rounded-sheet md:border md:border-black/[0.07] md:bg-white md:shadow-[var(--elev-2)] xl:h-[calc(100dvh-9.75rem)]',
      )}
    >
      {/* Header */}
      <div className="flex shrink-0 items-center gap-1 border-b border-[var(--border-subtle)] px-2 pb-1.5 pt-[max(0.5rem,env(safe-area-inset-top))] md:px-3 md:py-2">
        <Link href={backHref} aria-label={t.back} className="grid size-11 shrink-0 place-items-center rounded-full text-[var(--text-primary)] transition-colors hover:bg-black/[0.05] md:hidden">
          <BackIcon className="size-5" />
        </Link>
        <div className="flex min-w-0 flex-1 items-center gap-2 px-1 md:px-2">
          <h1 className="min-w-0 truncate text-[15px] font-bold text-[var(--text-primary)]">{title}</h1>
          {badge}
        </div>
        <button
          type="button"
          onClick={() => {
            setHistoryOpen(true)
            void loadConversations()
          }}
          aria-label={t.history}
          title={t.history}
          className="grid size-11 shrink-0 place-items-center rounded-full text-[var(--text-secondary)] transition-colors hover:bg-black/[0.05] hover:text-[var(--text-primary)]"
        >
          <History className="size-5" />
        </button>
        <button
          type="button"
          onClick={newChat}
          disabled={Boolean(busy)}
          aria-label={t.newChat}
          title={t.newChat}
          className="grid size-11 shrink-0 place-items-center rounded-full text-[var(--text-secondary)] transition-colors hover:bg-black/[0.05] hover:text-[var(--text-primary)] disabled:opacity-40"
        >
          <SquarePen className="size-[1.15rem]" />
        </button>
      </div>

      {/* Messages */}
      <div ref={scrollRef} onScroll={onScroll} className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        {/* Empty state: a flex column at full height so the top gap can shrink
            instead of pushing the welcome a few px past the fold (which drew a
            scrollbar with nothing to scroll). */}
        <div className={cn('mx-auto w-full max-w-3xl space-y-7 px-4 pb-4 pt-5 md:px-6', empty && 'flex min-h-full flex-col')}>
          {opening && (
            <div className="flex items-center justify-center gap-2 py-16 text-[13px] text-[var(--text-muted)]" role="status">
              <Spinner size={16} />
              {t.loading}
            </div>
          )}
          {empty && (
            <motion.div
              initial={reduce ? false : { opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.3, ease: [0.23, 1, 0.32, 1] }}
              className="flex flex-1 flex-col pt-2"
            >
              {/* Up to 24px of extra top room on desktop when it fits, none when it doesn't. */}
              <div aria-hidden className="hidden max-h-6 min-h-0 flex-1 md:block" />
              <h2 className="text-[1.5rem] font-extrabold leading-9 tracking-[-0.01em] text-[var(--text-primary)]">{greeting}</h2>
              <p className="text-[15px] text-[var(--text-muted)]">{subtitle}</p>
              <ul className="mt-5 divide-y divide-[var(--border-subtle)] overflow-hidden rounded-card border border-black/[0.07] bg-white shadow-[var(--shadow-xs)]">
                {suggestions.map(({ text: s, icon: Icon }) => (
                  <li key={s}>
                    <button
                      type="button"
                      onClick={() => void send({ text: s })}
                      className="flex min-h-14 w-full items-center gap-3 px-3.5 py-3 text-start transition-colors hover:bg-[var(--bg-surface)] active:bg-[var(--bg-muted)]"
                    >
                      <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-[var(--bg-muted)] text-[var(--signal)]">
                        <Icon className="size-[1.05rem]" aria-hidden="true" />
                      </span>
                      <span className="min-w-0 flex-1 text-[15px] font-semibold text-[var(--text-primary)]">{s}</span>
                    </button>
                  </li>
                ))}
              </ul>
              {note && <p className="mt-3 text-center text-[13px] leading-6 text-[var(--text-muted)]">{note}</p>}
            </motion.div>
          )}

          <AnimatePresence initial={false}>
            {messages.map((m) => (
              <motion.div
                key={m.id}
                initial={reduce ? false : { opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.22, ease: [0.23, 1, 0.32, 1] }}
              >
                {m.role === 'user' ? (
                  <div className={cn('flex', userSide)}>
                    <div className={cn('max-w-[85%] rounded-card border border-black/[0.07] bg-[var(--bg-surface)] px-4 py-2.5', fa ? 'rounded-ss-md' : 'rounded-se-md')}>
                      {m.voice && (
                        <div className="mb-0.5 flex items-center gap-1 text-[12px] font-bold text-[var(--signal-strong)]">
                          <Mic className="size-3.5" aria-hidden="true" />
                          {t.voiceMessage}
                        </div>
                      )}
                      <UserText text={m.content} more={t.more} less={t.less} />
                    </div>
                  </div>
                ) : (
                  // Answers: no bubble, full width; sources and actions in one quiet line.
                  <div className="min-w-0 space-y-2">
                    <ConversationText text={m.content} markdown className="vigento-answer text-[15px] leading-7 text-[var(--text-primary)] [&_p]:leading-7" />
                    <div className="-ms-2 flex items-center gap-0.5 text-[12px] text-[var(--text-muted)]">
                      <button type="button" onClick={() => void copy(m)} aria-label={t.copy} title={t.copy} className="grid size-9 shrink-0 place-items-center rounded-lg transition-colors hover:bg-black/[0.05] hover:text-[var(--text-primary)]">
                        <IconSwap active={copiedId === m.id} idle={<Copy className="size-3.5" />} done={<Check className="size-3.5 text-[var(--ok)]" strokeWidth={3} />} />
                      </button>
                      {m.id === lastAnswerId && lastUser && !lastUser.voice && (
                        <button type="button" disabled={Boolean(busy)} onClick={() => void send({ text: lastUser.content })} aria-label={t.retry} title={t.retry} className="grid size-9 shrink-0 place-items-center rounded-lg transition-colors hover:bg-black/[0.05] hover:text-[var(--text-primary)] disabled:opacity-40">
                          <RotateCw className="size-3.5" />
                        </button>
                      )}
                      {m.tools && m.tools.length > 0 && <span className="ms-1 min-w-0 flex-1 truncate">{`${t.basedOn} ${join(m.tools)}`}</span>}
                    </div>
                  </div>
                )}
              </motion.div>
            ))}
          </AnimatePresence>

          {busy && (
            <div className="flex items-center gap-2 text-[15px]" role="status" aria-live="polite">
              <Spinner size={14} className="text-[var(--signal)]" />
              <span className="vg-slide-hint font-semibold text-[var(--text-muted)]">{busy === 'voice' ? t.listening : t.thinking}</span>
            </div>
          )}

          {renderAfterMessages?.({ append, busy: Boolean(busy) })}
        </div>
      </div>

      {/* Composer — the main button (mic / send) is on the right. Phones: a
          sheet docked to the bottom edge, like the conversation reply box. */}
      <div className="vigento-dock shrink-0 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2 md:px-6 md:pb-5">
        <div className="mx-auto w-full max-w-3xl">
          {error && (
            <div role="alert" className="mb-2 flex items-start gap-2 rounded-xl bg-[var(--danger-soft)] px-3 py-2 text-[13px] leading-6 text-[var(--danger-ink)]">
              <span className="min-w-0 flex-1">{t.errors[error]}</span>
              <button type="button" onClick={() => setError(null)} aria-label={t.dismiss} className="-me-1 grid size-7 shrink-0 place-items-center rounded-full hover:bg-black/[0.06]">
                <X className="size-3.5" />
              </button>
            </div>
          )}
          {/* The same pill as the conversation reply box (ChatComposer): white,
              hairline border, and on focus a darker border with a soft halo. */}
          <div className="vigento-dock-field rounded-sheet border border-black/[0.09] bg-white px-1.5 py-1.5 shadow-[var(--shadow-xs)] transition-[border-color,box-shadow] focus-within:border-black/25 focus-within:shadow-[0_0_0_3px_rgba(17,17,17,0.06)]">
            <div className={cn('flex items-end gap-2', !fa && 'flex-row-reverse')}>
              <button
                type="button"
                ref={holding ? rec.levelRef : undefined}
                onPointerDown={voiceEnabled && !voice && !typed ? onMicDown : undefined}
                onClick={() => {
                  if (holding) return
                  if (locked) return finishVoice()
                  if (typed || !voiceEnabled) return void send({ text })
                  // Releasing after a hold also fires a click; ignore it.
                  if (wasHeld()) return
                  void beginVoice('locked')
                }}
                onContextMenu={(e) => e.preventDefault()}
                disabled={Boolean(busy) && !voice}
                aria-label={locked ? t.sendVoice : typed || !voiceEnabled ? t.send : t.record}
                style={holding ? { translate: `${drag.x * drag.dir}px ${-Math.min(drag.y, LOCK_PX) * 0.4}px` } : undefined}
                className={cn(
                  'relative grid size-10 shrink-0 touch-none select-none place-items-center rounded-full [-webkit-touch-callout:none]',
                  'transition-[background-color,color,scale] duration-press active:scale-[0.97] data-[pressing]:scale-[0.97] disabled:opacity-50',
                  // One black button like the conversation reply box: mic while empty, arrow once typed.
                  'bg-[var(--accent-strong)] text-white hover:enabled:bg-black',
                  !voiceEnabled && !typed && 'opacity-30',
                  holding && 'z-10 scale-[1.15] bg-[var(--signal)] shadow-[0_10px_28px_-8px_rgba(138,99,0,0.6)] hover:enabled:bg-[var(--signal)]',
                )}
              >
                {holding ? (
                  <span aria-hidden className="absolute -inset-2 -z-10 rounded-full bg-[var(--signal)]/25 transition-[scale] duration-press ease-out" style={{ scale: 'calc(0.9 + var(--lvl, 0) * 0.7)' }} />
                ) : (
                  voiceEnabled && !voice && !typed && <span aria-hidden className="vg-hold-ring" />
                )}
                {busy === 'text' && typed ? (
                  <Loader2 className="size-[18px] animate-spin motion-reduce:animate-none" />
                ) : locked || typed || !voiceEnabled ? (
                  <ArrowUp className="size-[18px]" strokeWidth={2.5} />
                ) : (
                  <Mic className="size-[18px]" strokeWidth={2.25} />
                )}
              </button>

              {holding ? (
                <div className="pointer-events-none flex h-10 min-w-0 flex-1 items-center gap-3 px-1.5" role="status" aria-label={t.recording}>
                  <span className="flex shrink-0 items-center gap-2">
                    <span className="vg-rec-dot size-2.5 rounded-full bg-red-500" />
                    <span className="w-10 text-[15px] font-bold tabular-nums">{clock}</span>
                  </span>
                  <span
                    className="flex min-w-0 flex-1 items-center justify-center gap-1 text-[15px] font-semibold text-[var(--text-muted)]"
                    style={{ translate: `${drag.x * drag.dir * 0.55}px 0`, opacity: 1 - cancelP * 0.9 }}
                  >
                    <ChevronRight className={cn('size-4 shrink-0', drag.dir < 0 && 'rotate-180')} />
                    <span className="vg-slide-hint truncate">{lockP > 0.15 ? t.slideLock : t.slideCancel}</span>
                  </span>
                </div>
              ) : locked ? (
                <>
                  <div className="flex h-10 min-w-0 flex-1 items-center gap-2.5 px-1.5" role="status" aria-label={t.recording}>
                    <span className="vg-rec-dot size-2.5 shrink-0 rounded-full bg-red-500" />
                    <span className="w-9 shrink-0 text-[15px] font-bold tabular-nums">{clock}</span>
                    <span className="flex h-7 min-w-0 flex-1 items-center justify-end gap-[3px] overflow-hidden" dir="ltr" aria-hidden>
                      {Array.from({ length: BARS }, (_, i) => (
                        <span key={i} ref={rec.barRef(i)} className="h-full w-[3px] shrink-0 origin-center rounded-full bg-[var(--signal)] transition-transform duration-press" style={{ transform: 'scaleY(0.14)' }} />
                      ))}
                    </span>
                  </div>
                  <button type="button" onClick={() => cancelVoice()} aria-label={t.cancelVoice} className="grid size-10 shrink-0 place-items-center rounded-full text-[var(--text-muted)] transition-colors hover:bg-[var(--danger-soft)] hover:text-[var(--danger-ink)]">
                    <X className="size-5" />
                  </button>
                </>
              ) : (
                <textarea
                  ref={taRef}
                  value={text}
                  dir={fa && !text ? 'rtl' : 'auto'}
                  maxLength={1000}
                  onChange={(e) => {
                    setText(e.target.value)
                    e.target.style.height = ''
                    e.target.style.height = `${Math.min(e.target.scrollHeight, 132)}px`
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && !('ontouchstart' in window)) {
                      e.preventDefault()
                      if (!busy) void send({ text })
                    }
                  }}
                  rows={1}
                  aria-label={placeholder ?? t.placeholder}
                  placeholder={placeholder ?? t.placeholder}
                  className="h-10 max-h-[132px] min-w-0 flex-1 resize-none bg-transparent px-2 py-2 text-[15px] leading-6 text-[var(--text-primary)] outline-none placeholder:text-[color:color-mix(in_srgb,var(--text-secondary)_70%,transparent)]"
                />
              )}
            </div>
          </div>
        </div>
      </div>

      <AnimatePresence>
      {historyOpen && (
        <SideSheet fit title={t.history} onClose={() => setHistoryOpen(false)} closeLabel={t.dismiss}>
          <HistoryList
            locale={locale}
            conversations={conversations}
            current={conversationId}
            onOpen={(id) => void openConversation(id)}
            onDelete={(id) => void deleteConversation(id)}
          />
        </SideSheet>
      )}
      </AnimatePresence>
    </div>
  )
}

/** Previous chats: search, grouped by day, one line of the last answer, delete with a second tap. */
function HistoryList({
  locale,
  conversations,
  current,
  onOpen,
  onDelete,
}: {
  locale: VigentoLocale
  conversations: VigentoConversationItem[] | null
  current: string | null
  onOpen: (id: string) => void
  onDelete: (id: string) => void
}) {
  const t = COPY[locale]
  const [q, setQ] = useState('')
  const [armed, setArmed] = useState<string | null>(null)
  const groups = useMemo(() => {
    const needle = q.trim().toLowerCase()
    const list = (conversations ?? []).filter((c) => !needle || `${c.title ?? ''} ${c.preview ?? ''}`.toLowerCase().includes(needle))
    const start = new Date()
    start.setHours(0, 0, 0, 0)
    const today = start.getTime()
    const DAY = 86_400_000
    const buckets: { label: string; items: VigentoConversationItem[] }[] = [
      { label: t.today, items: [] },
      { label: t.yesterday, items: [] },
      { label: t.week, items: [] },
      { label: t.older, items: [] },
    ]
    for (const c of list) {
      const at = new Date(c.updatedAt).getTime()
      buckets[at >= today ? 0 : at >= today - DAY ? 1 : at >= today - 6 * DAY ? 2 : 3].items.push(c)
    }
    return buckets.filter((b) => b.items.length)
  }, [conversations, q, t])

  if (conversations === null) {
    return (
      <LoadingBlock minHeight={248}>
        <span className="sr-only">{locale === 'en' ? 'Loading conversations' : 'در حال بارگذاری گفتگوها'}</span>
      </LoadingBlock>
    )
  }

  return (
    <div className="space-y-4">
      <label className="search-box flex h-11 items-center gap-2 px-3 text-[var(--text-muted)]">
        <SearchLine />
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={t.search}
          aria-label={t.search}
          className="h-full min-w-0 flex-1 bg-transparent text-[15px] text-[var(--text-primary)] outline-none placeholder:text-[var(--text-hint)]"
        />
        {q && (
          <button type="button" onClick={() => setQ('')} aria-label={t.clearSearch} className="grid size-7 place-items-center rounded-full hover:bg-black/[0.06]">
            <X className="size-4" />
          </button>
        )}
      </label>
      {groups.map((g) => (
        <section key={g.label} className="space-y-1.5">
          <h3 className="px-1 text-[12px] font-bold text-[var(--text-muted)]">{g.label}</h3>
          <ul className="divide-y divide-[var(--border-subtle)] overflow-hidden rounded-2xl border border-black/[0.07] bg-white">
            {g.items.map((c) => (
              <li key={c.id} className={cn('flex items-center', c.id === current && 'bg-[var(--signal-soft)]')}>
                <button type="button" onClick={() => onOpen(c.id)} aria-current={c.id === current ? 'true' : undefined} className="min-w-0 flex-1 px-4 py-3 text-start hover:bg-[var(--bg-surface)]">
                  <span className="block truncate text-[15px] font-semibold text-[var(--text-primary)]">{c.title || t.newChat}</span>
                  {c.preview && <span className="block truncate text-[13px] text-[var(--text-muted)]">{c.preview}</span>}
                </button>
                <button
                  type="button"
                  onClick={() => (armed === c.id ? onDelete(c.id) : setArmed(c.id))}
                  onBlur={() => setArmed((a) => (a === c.id ? null : a))}
                  aria-label={t.delete}
                  className={cn(
                    DANGER_ICON_BUTTON,
                    'me-2',
                    // Second tap confirms: the circle widens into a soft-red «sure?» pill.
                    armed === c.id && 'w-auto px-2.5 text-[12px] font-bold bg-[var(--danger-soft)] text-[var(--danger-ink)]',
                  )}
                >
                  {armed === c.id ? t.confirmDelete : <Trash2 className="size-4" />}
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
      {!groups.length && (
        <div className="py-10 text-center">
          <span className="mx-auto grid size-11 place-items-center rounded-2xl bg-[var(--signal-soft)] text-[var(--signal)]">
            {q ? <Search className="size-5" /> : <SquarePen className="size-5" />}
          </span>
          <p className="mt-3 text-[15px] font-bold text-[var(--text-primary)]">{q ? t.noMatch : t.empty}</p>
          <p className="mt-1 text-[13px] text-[var(--text-muted)]">{q ? t.noMatchBody : t.emptyBody}</p>
        </div>
      )}
    </div>
  )
}

function UserText({ text, more, less }: { text: string; more: string; less: string }) {
  const [open, setOpen] = useState(false)
  const long = text.length > 420
  return (
    <>
      <p dir="auto" className={cn('whitespace-pre-line break-words text-[15px] leading-7 text-[var(--text-primary)]', long && !open && 'line-clamp-6')}>{text}</p>
      {long && (
        <button type="button" onClick={() => setOpen(!open)} className="mt-1 text-[12px] font-bold text-[var(--signal-strong)]">
          {open ? less : more}
        </button>
      )}
    </>
  )
}
