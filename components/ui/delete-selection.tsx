'use client'

/**
 * A selection scope whose only bulk action is delete: wraps a server-rendered
 * list, gives its rows long-press / checkbox selection, and shows the shared
 * SelectionBar. Confirming sends DELETE `endpoint` { ids } and queues the
 * usual «بازگردانی» undo. Used by the orders list.
 */
import { createContext, useContext, useMemo, useState, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import { Trash2 } from '@/components/ui/icons'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { SelectCheckbox, SelectableRow, SelectionBar } from '@/components/ui/selection-bar'
import { useSelection, type Selection } from '@/lib/hooks/use-selection'
import { notify } from '@/lib/notify'
import { queueUndo, type UndoKind } from '@/lib/undo-queue'

const ScopeContext = createContext<Selection | null>(null)

export function DeleteSelectionProvider({
  ids,
  endpoint,
  undoKind,
  noun,
  description,
  isFa,
  children,
}: {
  ids: string[]
  endpoint: string
  undoKind: UndoKind
  /** «سفارش» / "orders" */
  noun: string
  description?: string
  isFa: boolean
  children: ReactNode
}) {
  const router = useRouter()
  const selection = useSelection(ids)
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const nf = useMemo(() => new Intl.NumberFormat(isFa ? 'fa-IR' : 'en-US'), [isFa])
  async function remove() {
    setBusy(true)
    try {
      const response = await fetch(endpoint, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids: selection.ids }),
      })
      if (!response.ok) throw new Error('DELETE_FAILED')
      const body = (await response.json().catch(() => ({}))) as { ids?: string[] }
      setOpen(false)
      selection.clear()
      router.refresh()
      if (body.ids?.length) queueUndo(undoKind, body.ids, noun)
    } catch {
      notify.error(isFa ? 'حذف نشد؛ اینترنت را چک کنید و دوباره امتحان کنید.' : 'Delete failed. Check your connection and try again.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <ScopeContext.Provider value={selection}>
      {children}
      <SelectionBar
        selection={selection}
        fa={isFa}
        noun={noun}
        actions={[
          {
            key: 'delete',
            label: isFa ? 'حذف' : 'Delete',
            icon: <Trash2 aria-hidden />,
            tone: 'danger',
            disabled: busy,
            onSelect: () => setOpen(true),
          },
        ]}
      />
      <ConfirmDialog
        open={open}
        title={isFa ? `حذف ${nf.format(selection.size)} ${noun}؟` : `Delete ${selection.size} ${noun}?`}
        description={description}
        undoNote={isFa ? 'تا چند ثانیه بعد از حذف، «بازگردانی» همه را برمی‌گرداند.' : 'For a few seconds after deleting, Undo brings them all back.'}
        confirmLabel={busy ? (isFa ? 'در حال حذف…' : 'Deleting…') : isFa ? `حذف ${nf.format(selection.size)} ${noun}` : `Delete ${selection.size}`}
        cancelLabel={isFa ? 'انصراف' : 'Cancel'}
        busy={busy}
        onConfirm={() => void remove()}
        onClose={() => {
          if (!busy) setOpen(false)
        }}
      />
    </ScopeContext.Provider>
  )
}

export function DeleteSelectRow({ id, className, children }: { id: string; className?: string; children: ReactNode }) {
  const selection = useContext(ScopeContext)
  if (!selection) return <div className={className}>{children}</div>
  return (
    <SelectableRow selection={selection} id={id} className={className}>
      {children}
    </SelectableRow>
  )
}

export function DeleteSelectCheckbox({ id, label, className }: { id: string; label: string; className?: string }) {
  const selection = useContext(ScopeContext)
  if (!selection) return null
  return <SelectCheckbox selection={selection} id={id} label={label} className={className} />
}
