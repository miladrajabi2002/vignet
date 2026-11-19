'use client'

import { createContext, useContext, useEffect, useRef, useState, useTransition, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import { motion, useReducedMotion } from 'framer-motion'
import { Loader2, RotateCcw } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { LiveArrivalItem } from '@/components/crm/live-arrivals'
import { UNDO_PICKUP_TTL_MS, UNDO_RESTORE_ENDPOINTS } from '@/lib/undo-queue'

type InboxRow = { id: string; content: ReactNode }
type DeletedRow = InboxRow & {
  who: string
  position: number
  expiresAt: number
  phase: 'undo' | 'expired' | 'restored'
}

const InlineUndoContext = createContext<(id: string, who: string) => void>(() => {})

export function useConversationInlineUndo() {
  return useContext(InlineUndoContext)
}

export function MobileConversationList({ rows, empty }: { rows: InboxRow[]; empty: ReactNode }) {
  const router = useRouter()
  const reduceMotion = useReducedMotion()
  const [deleted, setDeleted] = useState<DeletedRow[]>([])
  const [refreshingRestore, refreshRestore] = useTransition()
  const retained = new Map(deleted.map((item) => [item.id, item]))
  const visible = rows.filter((row) => !retained.has(row.id) || retained.get(row.id)?.phase === 'restored')

  for (const item of [...deleted].sort((a, b) => a.position - b.position)) {
    if (item.phase === 'expired' || visible.some((row) => row.id === item.id)) continue
    visible.splice(item.position, 0, item)
  }

  // The server may refresh during the undo window, including when the last
  // conversation disappears. Keep its placeholder at the original position.
  useEffect(() => {
    setDeleted((current) => {
      const next = current.filter((item) => item.phase === 'undo' || (
        item.phase === 'restored' ? refreshingRestore : rows.some((row) => row.id === item.id)
      ))
      return next.length === current.length ? current : next
    })
  }, [rows, refreshingRestore])

  function offerUndo(id: string, who: string) {
    const position = visible.findIndex((row) => row.id === id)
    const row = visible[position]
    if (row) {
      const item: DeletedRow = { ...row, who, position, expiresAt: Date.now() + UNDO_PICKUP_TTL_MS, phase: 'undo' }
      setDeleted((current) => [...current.filter((entry) => entry.id !== id), item])
    }
    router.refresh()
  }

  function finishUndo(id: string, phase: 'expired' | 'restored') {
    setDeleted((current) => current.flatMap((item) => {
      if (item.id !== id) return [item]
      if (phase === 'expired' && !rows.some((row) => row.id === id)) return []
      return [{ ...item, phase }]
    }))
    if (phase === 'restored') refreshRestore(() => router.refresh())
  }

  return (
    <InlineUndoContext.Provider value={offerUndo}>
      <div className="space-y-3 md:hidden md:[@media(hover:none)_and_(pointer:coarse)]:block">
        {visible.length === 0 ? empty : visible.map((row) => {
          const item = retained.get(row.id)
          return (
            <LiveArrivalItem key={row.id} itemId={row.id}>
              {item?.phase === 'undo' ? (
                <ConversationUndoRow
                  item={item}
                  onExpire={() => finishUndo(row.id, 'expired')}
                  onRestore={() => finishUndo(row.id, 'restored')}
                />
              ) : (
                <motion.div
                  key="conversation"
                  initial={item?.phase === 'restored' && !reduceMotion ? { opacity: 0, y: 8 } : false}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: reduceMotion ? 0 : 0.2, ease: [0.23, 1, 0.32, 1] }}
                >
                  {row.content}
                </motion.div>
              )}
            </LiveArrivalItem>
          )
        })}
      </div>
    </InlineUndoContext.Provider>
  )
}

function ConversationUndoRow({ item, onExpire, onRestore }: { item: DeletedRow; onExpire: () => void; onRestore: () => void }) {
  const t = useTranslations('conversations')
  const reduceMotion = useReducedMotion()
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const restoring = useRef(false)
  const expire = useRef(onExpire)
  expire.current = onExpire

  useEffect(() => {
    if (busy) return
    const timer = window.setTimeout(() => {
      if (!restoring.current) expire.current()
    }, Math.max(0, item.expiresAt - Date.now()))
    return () => window.clearTimeout(timer)
  }, [busy, item.expiresAt])

  async function restore() {
    if (restoring.current || Date.now() >= item.expiresAt) return
    restoring.current = true
    setBusy(true)
    setFailed(false)

    try {
      const response = await fetch(UNDO_RESTORE_ENDPOINTS.conversation, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids: [item.id] }),
      })
      if (!response.ok || (await response.json()).restored !== 1) {
        throw new Error('RESTORE_FAILED')
      }
      onRestore()
    } catch {
      setFailed(true)
    } finally {
      restoring.current = false
      setBusy(false)
    }
  }

  return (
    <motion.div
      initial={reduceMotion ? false : { opacity: 0, scale: 0.985 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: reduceMotion ? 0 : 0.18, ease: [0.23, 1, 0.32, 1] }}
      className="relative flex min-h-14 items-center gap-2 overflow-hidden rounded-card border border-[var(--border-subtle)] bg-white ps-3 pe-1.5"
    >
      <p role={failed ? 'alert' : 'status'} className="min-w-0 flex-1 truncate text-xs font-medium text-[var(--text-secondary)]" title={item.who}>
        {failed ? t('inlineUndoFailed') : t('inlineDeleted', { name: item.who })}
      </p>
      <button
        type="button"
        disabled={busy}
        onClick={() => void restore()}
        aria-label={t('inlineUndoFor', { name: item.who })}
        className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-control px-2.5 text-xs font-bold text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] disabled:opacity-60"
      >
        {busy ? <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <RotateCcw className="size-4 rtl:-scale-x-100" aria-hidden="true" />}
        {t('inlineUndo')}
      </button>
      {!reduceMotion && (
        <motion.span
          aria-hidden="true"
          initial={{ scaleX: 1 }}
          animate={{ scaleX: 0 }}
          transition={{ duration: Math.max(0, item.expiresAt - Date.now()) / 1000, ease: 'linear' }}
          className="pointer-events-none absolute inset-x-0 bottom-0 h-0.5 origin-left bg-[var(--border-strong)] rtl:origin-right"
        />
      )}
    </motion.div>
  )
}
