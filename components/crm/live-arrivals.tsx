'use client'

import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
  type ReactNode,
} from 'react'
import { useRouter } from 'next/navigation'
import { createPortal } from 'react-dom'
import { ArrowUp } from 'lucide-react'
import { scrollToPageTop } from '@/components/dashboard/scroll-fx'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { Sparkles } from '@/components/ui/icons'
import { cn } from '@/lib/utils'
import { clearTypingSource, setTypingSource } from '@/lib/live/typing-store'
import { scrollBoxTo } from '@/lib/scroll-box'

type LiveResource = 'conversations' | 'contacts' | 'contact' | 'orders' | 'payments' | 'appointments' | 'overview'

const ARRIVAL_VISIBLE_MS = 2800
const DEFAULT_POLL_MS = 5000
/** Further down than this, new items wait behind a pill instead of pushing the list. */
const DEFER_BELOW = 200
/** Back this close to the top, waiting items come in by themselves. */
const RELEASE_ABOVE = 120

type LiveArrivalsContextValue = {
  /** Rows that should play the arrival sheen: new rows and rows with fresh activity. */
  recentIds: ReadonlySet<string>
  /** Only the rows that were not in the list before (the «N new» status counts these). */
  newIds: ReadonlySet<string>
}

/** Probes polling right now, per resource (a page can mount the inbox pane beside a thread). */
const activeProbes = new Map<LiveResource, number>()
const POKE_EVENT = 'vigent:live-poke'

/** True while a mounted, enabled probe watches this resource. */
export function liveProbeActive(resource: LiveResource): boolean {
  return (activeProbes.get(resource) ?? 0) > 0
}

/**
 * Ask the probe for this resource to check now. Another poller that saw a
 * change (the open thread) uses it instead of its own refresh, so the page
 * refreshes once and the probe's version stays in step.
 */
export function pokeLiveProbe(resource: LiveResource): void {
  window.dispatchEvent(new CustomEvent(POKE_EVENT, { detail: resource }))
}

const LiveArrivalsContext = createContext<LiveArrivalsContextValue>({
  recentIds: new Set<string>(),
  newIds: new Set<string>(),
})

/**
 * Polls a tiny workspace-scoped version endpoint. A full RSC refresh only runs
 * after a genuinely new conversation/contact exists, so live pages stay cheap
 * while idle and all server-rendered totals remain authoritative.
 */
export function LiveRefreshProbe({
  resource,
  initialVersion,
  enabled = true,
  intervalMs = DEFAULT_POLL_MS,
  onChange,
  deferLabel,
  deferWithin,
  pane = false,
  query,
}: {
  resource: LiveResource
  initialVersion: string
  enabled?: boolean
  intervalMs?: number
  /** Client-fetched pages reload their own data instead of refreshing the server page. */
  onChange?: () => void
  /**
   * Lists: while the owner is down the list, new items don't shift it under
   * their thumb. A pill with this label waits at the bottom; tapping it (or
   * scrolling back to the top) brings them in.
   */
  deferLabel?: string
  /**
   * A list that scrolls inside its own box (the desktop inbox) names that box
   * here, so «down the list» is read from the box instead of the window and
   * the pill sits at the bottom of the box.
   */
  deferWithin?: string
  /**
   * The list is a side pane of another page (the inbox beside an open
   * conversation). While the pane is hidden (phones, tablets) the page is not
   * the list, so changes refresh it at once and the pill never shows.
   */
  pane?: boolean
  /** Extra query for the version endpoint, e.g. `id=…` for one contact. */
  query?: string
}) {
  const router = useRouter()
  const versionRef = useRef(initialVersion)
  const onChangeRef = useRef(onChange)
  onChangeRef.current = onChange
  const deferRef = useRef(deferLabel)
  deferRef.current = deferLabel
  const deferWithinRef = useRef(deferWithin)
  deferWithinRef.current = deferWithin
  const paneRef = useRef(pane)
  paneRef.current = pane
  const [, startTransition] = useTransition()
  const [pending, setPending] = useState(false)
  /** Where the owner scrolls the list while new items wait: the window or the list's own box. */
  const [scroller, setScroller] = useState<HTMLElement | null>(null)
  const [mounted, setMounted] = useState(false)
  useEffect(() => setMounted(true), [])

  const refreshRef = useRef(() => {})
  refreshRef.current = () => {
    if (onChangeRef.current) onChangeRef.current()
    else startTransition(() => router.refresh())
  }

  useEffect(() => {
    if (!pending) return
    const root = document.documentElement
    // The phone «back to top» pill only competes with a window-level pill.
    if (!scroller) root.setAttribute('data-live-pending', '')
    const target: HTMLElement | Window = scroller ?? window
    const onScroll = () => {
      if (scrollTopOf(target) > RELEASE_ABOVE) return
      setPending(false)
      refreshRef.current()
    }
    target.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      root.removeAttribute('data-live-pending')
      target.removeEventListener('scroll', onScroll)
    }
  }, [pending, scroller])

  useEffect(() => {
    versionRef.current = initialVersion
  }, [initialVersion])

  useEffect(() => {
    if (!enabled) return

    let cancelled = false
    let timer: ReturnType<typeof setTimeout> | undefined
    let controller: AbortController | undefined

    const schedule = (delay = intervalMs) => {
      if (cancelled) return
      if (timer) clearTimeout(timer)
      timer = setTimeout(poll, delay)
    }

    const poll = async () => {
      if (cancelled) return
      if (document.hidden) {
        schedule()
        return
      }

      controller?.abort()
      controller = new AbortController()

      try {
        const response = await fetch(`/api/crm/live?resource=${resource}${query ? `&${query}` : ''}`, {
          cache: 'no-store',
          headers: { Accept: 'application/json' },
          signal: controller.signal,
        })
        if (!response.ok || cancelled) return

        const data = (await response.json()) as { version?: unknown; typing?: unknown }
        // Web visitors typing right now: the rows show «در حال نوشتن…».
        if (Array.isArray(data.typing)) setTypingSource('inbox', data.typing.filter((id): id is string => typeof id === 'string'))
        if (
          typeof data.version !== 'string' ||
          data.version === versionRef.current
        )
          return

        versionRef.current = data.version
        const target = deferRef.current ? deferTarget(deferWithinRef.current, paneRef.current) : null
        if (target && scrollTopOf(target) > DEFER_BELOW) {
          setScroller(target === window ? null : (target as HTMLElement))
          setPending(true)
        } else refreshRef.current()
      } catch (error) {
        if (!(error instanceof DOMException && error.name === 'AbortError')) {
          // A transient network failure should never interrupt the live page.
        }
      } finally {
        schedule()
      }
    }

    const handleVisibility = () => {
      if (!document.hidden) schedule(250)
    }
    const handlePoke = (event: Event) => {
      if ((event as CustomEvent<LiveResource>).detail === resource) schedule(0)
    }

    activeProbes.set(resource, (activeProbes.get(resource) ?? 0) + 1)
    document.addEventListener('visibilitychange', handleVisibility)
    window.addEventListener(POKE_EVENT, handlePoke)
    schedule()

    return () => {
      cancelled = true
      if (timer) clearTimeout(timer)
      controller?.abort()
      activeProbes.set(resource, Math.max(0, (activeProbes.get(resource) ?? 1) - 1))
      document.removeEventListener('visibilitychange', handleVisibility)
      window.removeEventListener(POKE_EVENT, handlePoke)
      if (resource === 'conversations') clearTypingSource('inbox')
    }
  }, [enabled, intervalMs, resource, query])

  if (!deferLabel || !mounted) return null
  const inBox = scroller?.parentElement ?? null
  // Portaled: an animating ancestor would otherwise pin a fixed pill to itself.
  // A list with its own scroll box keeps the pill at the bottom of that box.
  return createPortal(
    <button
      type="button"
      onClick={() => {
        if (!scroller) return scrollToPageTop()
        const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
        scrollBoxTo(scroller, 0, reduce ? 'auto' : 'smooth')
      }}
      data-show={pending || undefined}
      data-in={inBox ? '' : undefined}
      aria-hidden={!pending}
      tabIndex={pending ? 0 : -1}
      className="sfx-pill sfx-live-pill"
    >
      <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
      {deferLabel}
    </button>,
    inBox ?? document.body,
  )
}

function scrollTopOf(target: HTMLElement | Window): number {
  return target === window ? window.scrollY : (target as HTMLElement).scrollTop
}

/**
 * What the owner scrolls while reading the list: the list's own box when it
 * scrolls itself, else the window. A hidden side pane is not being read, so
 * it never defers (null).
 */
function deferTarget(selector: string | undefined, pane: boolean): HTMLElement | Window | null {
  const box = selector ? document.querySelector<HTMLElement>(selector) : null
  const visible = box !== null && box.getClientRects().length > 0
  if (box && visible && /(auto|scroll)/.test(getComputedStyle(box).overflowY)) return box
  if (pane) return null
  return window
}

/**
 * Remembers IDs already shown in this mounted collection. IDs introduced by a
 * later server refresh are exposed to row/status components for a short,
 * one-time arrival treatment. The first page render is intentionally silent.
 */
export function LiveArrivalProvider({
  ids,
  stamps,
  children,
}: {
  ids: string[]
  /**
   * Optional activity stamp per id (same order as `ids`), e.g. the id of the
   * customer's latest message. A known row whose stamp changes plays the same
   * one-time sheen as a new row, without counting as new.
   */
  stamps?: string[]
  children: ReactNode
}) {
  const stampOf = (index: number) => stamps?.[index] ?? ''
  const knownRef = useRef(new Map(ids.map((id, index) => [id, stampOf(index)])))
  const mountedRef = useRef(false)
  const expiryTimersRef = useRef(
    new Map<string, ReturnType<typeof setTimeout>>(),
  )
  const [recentIds, setRecentIds] = useState<Set<string>>(() => new Set())
  const [newIds, setNewIds] = useState<Set<string>>(() => new Set())

  // On a refresh, this is calculated before the effect records the new IDs, so
  // newly mounted rows receive their entrance state on the very first frame.
  const incoming = mountedRef.current ? diffRows(knownRef.current, ids, stamps) : { added: [], bumped: [] }
  const incomingKey = `${incoming.added.join('\u001f')}\u001e${incoming.bumped.join('\u001f')}`

  const visible = useMemo(() => {
    if (incoming.added.length === 0 && incoming.bumped.length === 0) return { recentIds, newIds }
    return {
      recentIds: new Set([...recentIds, ...incoming.added, ...incoming.bumped]),
      newIds: new Set([...newIds, ...incoming.added]),
    }
    // incomingKey deliberately represents the value-level identity of the list.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [incomingKey, recentIds, newIds])

  // `stamps` is a fresh array each render; its joined value is what matters.
  const stampsKey = stamps?.join('\u001f') ?? ''
  useEffect(() => {
    if (!mountedRef.current) {
      mountedRef.current = true
      knownRef.current = new Map(ids.map((id, index) => [id, stampOf(index)]))
      return
    }

    const { added, bumped } = diffRows(knownRef.current, ids, stamps)
    ids.forEach((id, index) => knownRef.current.set(id, stampOf(index)))
    const changed = [...added, ...bumped]
    if (changed.length === 0) return

    setRecentIds((current) => new Set([...current, ...changed]))
    if (added.length) setNewIds((current) => new Set([...current, ...added]))
    for (const id of changed) {
      const existingTimer = expiryTimersRef.current.get(id)
      if (existingTimer) clearTimeout(existingTimer)
      const timer = setTimeout(() => {
        expiryTimersRef.current.delete(id)
        const drop = (current: Set<string>) => {
          if (!current.has(id)) return current
          const next = new Set(current)
          next.delete(id)
          return next
        }
        setRecentIds(drop)
        setNewIds(drop)
      }, ARRIVAL_VISIBLE_MS)
      expiryTimersRef.current.set(id, timer)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ids, stampsKey])

  useEffect(
    () => () => {
      expiryTimersRef.current.forEach((timer) => clearTimeout(timer))
      expiryTimersRef.current.clear()
    },
    [],
  )

  return (
    <LiveArrivalsContext.Provider value={visible}>
      {children}
    </LiveArrivalsContext.Provider>
  )
}

/** Rows not seen before, and known rows whose activity stamp moved. */
function diffRows(known: Map<string, string>, ids: string[], stamps: string[] | undefined) {
  const added: string[] = []
  const bumped: string[] = []
  ids.forEach((id, index) => {
    if (!known.has(id)) added.push(id)
    // An empty stamp means «unknown» (e.g. it fell out of a preview): never a bump.
    else if (stamps?.[index] && stamps[index] !== known.get(id)) bumped.push(id)
  })
  return { added, bumped }
}

export function LiveArrivalItem({
  itemId,
  className,
  children,
}: {
  itemId: string
  className?: string
  children: ReactNode
}) {
  const { recentIds } = useContext(LiveArrivalsContext)
  const reduceMotion = useReducedMotion()
  const isRecent = recentIds.has(itemId)

  return (
    <motion.div
      layout={reduceMotion ? false : 'position'}
      initial={
        isRecent
          ? reduceMotion
            ? { opacity: 0.55 }
            : { opacity: 0, transform: 'translate3d(0,-10px,0) scale(0.985)' }
          : false
      }
      animate={{ opacity: 1, transform: 'translate3d(0,0,0) scale(1)' }}
      transition={
        reduceMotion
          ? { opacity: { duration: 0.16 } }
          : {
              // SL-x4 / PY-x2 / CV-x2: one entrance for a new conversation,
              // order or payment (ط۱۸: 280ms on the arriving curve); the rows
              // under it make room on a settling spring.
              transform: { duration: 0.28, ease: [0.23, 1, 0.32, 1] },
              opacity: { duration: 0.2, ease: [0.23, 1, 0.32, 1] },
              layout: { type: 'spring', duration: 0.32, bounce: 0 },
            }
      }
      data-live-arrival={isRecent ? 'true' : undefined}
      className={cn('relative isolate overflow-hidden', className)}
    >
      <AnimatePresence>
        {isRecent && (
          <>
            <motion.span
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 z-10 bg-[linear-gradient(100deg,transparent_8%,rgba(138,99,0,0.11)_48%,rgba(16,185,129,0.08)_72%,transparent_96%)]"
              initial={{ opacity: 0 }}
              animate={{ opacity: reduceMotion ? [0, 0.42, 0] : [0, 1, 0] }}
              exit={{ opacity: 0 }}
              transition={{
                duration: reduceMotion ? 0.55 : 1.45,
                times: [0, 0.24, 1],
              }}
            />
            <motion.span
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-2 start-0 z-20 w-[3px] rounded-full bg-gradient-to-b from-amber-600 via-amber-400 to-emerald-400 shadow-[0_0_18px_rgba(138,99,0,0.55)]"
              initial={{
                opacity: 0,
                transform: reduceMotion ? 'scaleY(1)' : 'scaleY(0.35)',
              }}
              animate={{ opacity: [0, 1, 0], transform: 'scaleY(1)' }}
              exit={{ opacity: 0 }}
              transition={{
                duration: reduceMotion ? 0.55 : 1.75,
                ease: [0.23, 1, 0.32, 1],
              }}
            />
          </>
        )}
      </AnimatePresence>
      {children}
    </motion.div>
  )
}

export function LiveArrivalStatus({
  resource,
  locale,
}: {
  resource: LiveResource
  locale: 'fa' | 'en'
}) {
  const { newIds } = useContext(LiveArrivalsContext)
  const reduceMotion = useReducedMotion()
  const count = newIds.size
  const number = count.toLocaleString(locale === 'fa' ? 'fa-IR' : 'en-US')
  const label =
    count > 0
      ? locale === 'fa'
        ? resource === 'conversations'
          ? `${number} گفتگوی تازه`
          : `${number} مشتری تازه`
        : `${number} new ${resource === 'conversations' ? (count === 1 ? 'conversation' : 'conversations') : count === 1 ? 'customer' : 'customers'}`
      : locale === 'fa'
        ? 'به‌روزرسانی زنده'
        : 'Live updates'

  return (
    <span
      aria-live="polite"
      className={cn(
        'inline-flex min-h-7 shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-[12px] font-semibold transition-[color,background-color,border-color] duration-press',
        count > 0
          ? 'border-[color:color-mix(in_srgb,var(--signal)_20%,transparent)] bg-[var(--signal-soft)] text-[var(--signal-strong)]'
          : 'border-emerald-500/15 bg-emerald-500/[0.08] text-emerald-700',
      )}
    >
      {count > 0 ? (
        <Sparkles className="h-3 w-3" aria-hidden="true" />
      ) : (
        <span className="relative flex h-2 w-2" aria-hidden="true">
          <span className="absolute inset-0 rounded-full bg-emerald-400/35" />
          <span className="absolute inset-[2px] rounded-full bg-emerald-500" />
        </span>
      )}
      <AnimatePresence mode="wait" initial={false}>
        <motion.span
          key={`${count > 0 ? 'arrival' : 'live'}-${count}`}
          initial={
            reduceMotion
              ? { opacity: 0 }
              : { opacity: 0, transform: 'translateY(3px)' }
          }
          animate={{ opacity: 1, transform: 'translateY(0)' }}
          exit={
            reduceMotion
              ? { opacity: 0 }
              : { opacity: 0, transform: 'translateY(-3px)' }
          }
          transition={{
            duration: reduceMotion ? 0.12 : 0.18,
            ease: [0.23, 1, 0.32, 1],
          }}
        >
          {label}
        </motion.span>
      </AnimatePresence>
    </span>
  )
}
