'use client'

import { createContext, useContext, useEffect, useRef, useState, useTransition, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import { motion, useReducedMotion } from 'framer-motion'
import { Loader2, RotateCcw } from '@/components/ui/icons'
import { useTranslations } from 'next-intl'
import { LiveArrivalItem } from '@/components/crm/live-arrivals'
import { cn } from '@/lib/utils'
import { useStaggerOnce } from '@/components/ui/stagger-once'
import { SWIPE_RESTORED, SwipeUndoStrip, swipeRestoreMotion } from '@/components/ui/swipe-row'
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
  const stagger = useStaggerOnce('inbox-m')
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
      <div className={cn('cv-mlist divide-y divide-[var(--border-subtle)] overflow-hidden rounded-b-card md:hidden md:[@media(hover:none)_and_(pointer:coarse)]:block', stagger)}>
        {visible.length === 0 ? <div className="p-3">{empty}</div> : visible.map((row) => {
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
                // Clipped sideways only, so a restored row can slide back in
                // from the edge it was swiped to without widening the page.
                <div className="overflow-x-clip">
                  <motion.div
                    key="conversation"
                    {...(item?.phase === 'restored' ? swipeRestoreMotion(reduceMotion) : { initial: false })}
                    animate={SWIPE_RESTORED}
                  >
                    {row.content}
                  </motion.div>
                </div>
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
    <SwipeUndoStrip
      message={failed ? t('inlineUndoFailed') : t('inlineDeleted', { name: item.who })}
      undoLabel={t('inlineUndo')}
      undoAriaLabel={t('inlineUndoFor', { name: item.who })}
      expiresAt={item.expiresAt}
      busy={busy}
      failed={failed}
      icon={RotateCcw}
      busyIcon={Loader2}
      onUndo={() => void restore()}
    />
  )
}
