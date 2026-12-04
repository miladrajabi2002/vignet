'use client'

/**
 * Multi-select for the conversations inbox (desktop rows and phone cards).
 * The server page wraps both lists in <ConversationSelectionProvider>; rows
 * use <ConversationSelectRow> / <ConversationSelectCheckbox>.
 *
 * Actions:
 *   حل‌شده      PATCH /api/conversations/:id { status: 'RESOLVED' } per row
 *   برگشت به AI  PATCH /api/conversations/:id { resumeAi: true } per row
 *   حذف         DELETE /api/conversations/bulk { ids } after a confirm
 * Resolve and resume offer an undo that puts each row's previous status back;
 * delete feeds the shared undo queue.
 */
import { createContext, useContext, useMemo, useState, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import type { ConvStatus } from '@prisma/client'
import { Bot, CheckCheck, Trash2 } from '@/components/ui/icons'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { SelectCheckbox, SelectableRow, SelectionBar, type SelectionAction } from '@/components/ui/selection-bar'
import { runEach, sendJson } from '@/lib/bulk-each'
import { useSelection, type Selection } from '@/lib/hooks/use-selection'
import { notify } from '@/lib/notify'
import { queueUndo } from '@/lib/undo-queue'

const SelectionContext = createContext<Selection | null>(null)

export function ConversationSelectionProvider({
  ids,
  statuses,
  isFa,
  children,
}: {
  ids: string[]
  statuses: Record<string, ConvStatus>
  isFa: boolean
  children: ReactNode
}) {
  const router = useRouter()
  const selection = useSelection(ids)
  const [busy, setBusy] = useState<'resolve' | 'resume' | 'delete' | null>(null)
  const [confirming, setConfirming] = useState(false)
  const nf = useMemo(() => new Intl.NumberFormat(isFa ? 'fa-IR' : 'en-US'), [isFa])
  const n = (value: number) => nf.format(value)

  // Resolve only touches rows that are not resolved yet (each resolve also
  // queues a fresh summary); «برگشت به AI» only touches rows handed to a
  // person, since resuming reopens a conversation.
  const eligible = (kind: 'resolve' | 'resume') =>
    selection.ids.filter((id) => (kind === 'resolve' ? statuses[id] !== 'RESOLVED' : statuses[id] === 'HANDED_OFF'))

  async function setStatus(kind: 'resolve' | 'resume') {
    const targets = eligible(kind)
    if (!targets.length) return
    const before = targets.map((id) => [id, statuses[id] ?? 'OPEN'] as const)
    setBusy(kind)
    const { ok, failed } = await runEach(targets, (id) =>
      sendJson(`/api/conversations/${id}`, 'PATCH', kind === 'resolve' ? { status: 'RESOLVED' } : { resumeAi: true }),
    )
    setBusy(null)
    selection.clear()
    router.refresh()
    if (failed.length) {
      notify.error(isFa ? `${n(failed.length)} گفتگو تغییر نکرد؛ دوباره امتحان کنید.` : `${failed.length} conversations did not change. Try again.`)
    }
    if (!ok.length) return
    const changed = before.filter(([id]) => ok.includes(id))
    notify.undo({
      title: isFa
        ? `${n(ok.length)} گفتگو ${kind === 'resolve' ? 'حل‌شده شد' : 'به AI برگشت'}`
        : `${ok.length} conversations ${kind === 'resolve' ? 'resolved' : 'back with the AI'}`,
      onUndo: async () => {
        await runEach(changed, ([id, status]) =>
          // Both actions clear the handoff flag, so a row that was handed off
          // goes back through the handoff route (a status PATCH alone would
          // leave `handedOff` false).
          status === 'HANDED_OFF'
            ? sendJson(`/api/conversations/${id}/handoff`, 'POST', {})
            : sendJson(`/api/conversations/${id}`, 'PATCH', { status }),
        )
        router.refresh()
      },
    })
  }

  async function remove() {
    const targets = selection.ids
    setBusy('delete')
    try {
      const response = await fetch('/api/conversations/bulk', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids: targets }),
      })
      if (!response.ok) throw new Error('DELETE_FAILED')
      const body = (await response.json().catch(() => ({}))) as { ids?: string[] }
      setConfirming(false)
      selection.clear()
      router.refresh()
      if (body.ids?.length) queueUndo('conversation', body.ids, isFa ? 'گفتگو' : 'conversations')
    } catch {
      notify.error(isFa ? 'حذف نشد؛ اینترنت را چک کنید و دوباره امتحان کنید.' : 'Delete failed. Check your connection and try again.')
    } finally {
      setBusy(null)
    }
  }

  const actions: SelectionAction[] = [
    {
      key: 'resolve',
      label: isFa ? 'حل‌شده' : 'Resolve',
      icon: <CheckCheck aria-hidden />,
      busy: busy === 'resolve',
      disabled: busy !== null || eligible('resolve').length === 0,
      onSelect: () => void setStatus('resolve'),
    },
    {
      key: 'resume',
      label: isFa ? 'برگشت به AI' : 'Back to AI',
      icon: <Bot aria-hidden />,
      busy: busy === 'resume',
      disabled: busy !== null || eligible('resume').length === 0,
      onSelect: () => void setStatus('resume'),
    },
    {
      key: 'delete',
      label: isFa ? 'حذف' : 'Delete',
      icon: <Trash2 aria-hidden />,
      tone: 'danger',
      disabled: busy !== null,
      onSelect: () => setConfirming(true),
    },
  ]

  return (
    <SelectionContext.Provider value={selection}>
      {children}
      <SelectionBar selection={selection} actions={actions} fa={isFa} noun={isFa ? 'گفتگو' : 'selected'} />
      <ConfirmDialog
        open={confirming}
        title={isFa ? `حذف ${n(selection.size)} گفتگو؟` : `Delete ${selection.size} conversations?`}
        description={isFa ? 'تاریخچهٔ پیام‌ها هم حذف می‌شود؛ اطلاعات مشتریان حفظ می‌شود.' : 'Their message history goes too; customer info is preserved.'}
        undoNote={isFa ? 'تا چند ثانیه بعد از حذف، «بازگردانی» همه را برمی‌گرداند.' : 'For a few seconds after deleting, Undo brings them all back.'}
        confirmLabel={busy === 'delete' ? (isFa ? 'در حال حذف…' : 'Deleting…') : isFa ? `حذف ${n(selection.size)} گفتگو` : `Delete ${selection.size}`}
        cancelLabel={isFa ? 'انصراف' : 'Cancel'}
        busy={busy === 'delete'}
        onConfirm={() => void remove()}
        onClose={() => {
          if (busy !== 'delete') setConfirming(false)
        }}
      />
    </SelectionContext.Provider>
  )
}

/** The inbox's selection, if the row sits inside one (CV-A2's sheet starts it). */
export function useConversationSelection() {
  return useContext(SelectionContext)
}

export function ConversationSelectRow({
  id,
  className,
  children,
}: {
  id: string
  className?: string
  children: ReactNode
}) {
  const selection = useConversationSelection()
  if (!selection) return <div className={className}>{children}</div>
  return (
    <SelectableRow selection={selection} id={id} className={className}>
      {children}
    </SelectableRow>
  )
}

export function ConversationSelectCheckbox({ id, label, className }: { id: string; label: string; className?: string }) {
  const selection = useConversationSelection()
  if (!selection) return null
  return <SelectCheckbox selection={selection} id={id} label={label} className={className} />
}
