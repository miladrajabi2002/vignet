'use client'

import { useCallback, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { useLocale } from 'next-intl'
import { notify } from '@/lib/notify'
import {
  UNDO_QUEUE_EVENT,
  UNDO_RESTORED_EVENT,
  UNDO_RESTORE_ENDPOINTS,
  clearQueuedUndo,
  readQueuedUndo,
  type UndoRequest,
} from '@/lib/undo-queue'

const UNDO_TOAST_ID = 'vigent-undo'

/**
 * Mounted ONCE in the dashboard layout so the undo offer survives every
 * in-app navigation (list → detail → delete → back) and page reloads.
 * Delete sites never show their own toast — they call queueUndo(). This
 * turns the queued request into the shared «بازگردانی» toast and walks it
 * through restoring → restored (or failed → retry) in place.
 */
export function GlobalUndoToast() {
  const router = useRouter()
  const fa = useLocale() !== 'en'

  const offer = useCallback((request: UndoRequest) => {
    const nf = new Intl.NumberFormat(fa ? 'fa-IR' : 'en-US')
    const count = request.ids.length
    const label = request.entityLabel
    const title = count === 1
      ? fa ? `${label} حذف شد` : `${label.charAt(0).toUpperCase()}${label.slice(1)} deleted`
      : fa ? `${nf.format(count)} ${label} حذف شد` : `${nf.format(count)} ${label}s deleted`

    async function restore() {
      notify.loading(fa ? 'در حال بازگردانی…' : 'Restoring…', { id: UNDO_TOAST_ID })
      try {
        const res = await fetch(UNDO_RESTORE_ENDPOINTS[request.kind], {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ids: request.ids }),
        })
        if (!res.ok) throw new Error('RESTORE_FAILED')
        clearQueuedUndo()
        notify.success(fa ? 'بازگردانی شد' : 'Restored', { id: UNDO_TOAST_ID, duration: 1_800 })
        router.refresh()
        // Let list pages react (e.g. clear a stale row selection).
        window.dispatchEvent(new CustomEvent(UNDO_RESTORED_EVENT, { detail: { kind: request.kind } }))
      } catch {
        notify.error(fa ? 'برنگشت' : 'Restore failed', {
          id: UNDO_TOAST_ID,
          description: fa ? 'دوباره امتحان کنید' : 'Try again',
          action: { label: fa ? 'تلاش دوباره' : 'Retry', icon: 'retry', onClick: () => void restore() },
          onDismiss: clearQueuedUndo,
        })
      }
    }

    notify.undo({
      id: UNDO_TOAST_ID,
      title,
      description: fa ? (count === 1 ? 'پاک می‌شود' : 'پاک می‌شوند') : 'Will be removed',
      onUndo: () => void restore(),
      onDismiss: clearQueuedUndo,
    })
  }, [fa, router])

  // Pick up queued requests: on mount (reload case) and live via the event.
  useEffect(() => {
    const queued = readQueuedUndo()
    if (queued) offer(queued)
    function onQueued(event: Event) {
      const detail = (event as CustomEvent<UndoRequest>).detail
      if (detail) offer({ ...detail, queuedAt: detail.queuedAt ?? Date.now() })
    }
    window.addEventListener(UNDO_QUEUE_EVENT, onQueued)
    return () => window.removeEventListener(UNDO_QUEUE_EVENT, onQueued)
  }, [offer])

  return null
}
