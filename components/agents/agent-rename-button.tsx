'use client'

import { useState } from 'react'
import { AnimatePresence } from 'framer-motion'
import { useRouter } from 'next/navigation'
import { useLocale, useTranslations } from 'next-intl'
import { Loader2, Pencil } from '@/components/ui/icons'
import { DialogShell } from '@/components/ui/dialog-shell'

/** A pencil beside the agent's name in the header; it opens the rename dialog. */
export function AgentRenameButton({ agentId, name }: { agentId: string; name: string }) {
  const fa = useLocale() !== 'en'
  const tf = useTranslations('agents.settingsForm')
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [value, setValue] = useState(name)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  function openDialog() {
    setError(null)
    setValue(name)
    setOpen(true)
  }

  async function rename() {
    const next = value.trim()
    if (!next) { setError(fa ? 'ایجنت بدون نام ذخیره نمی‌شود.' : 'An agent needs a name.'); return }
    if (next === name.trim()) { setOpen(false); return }
    setBusy(true)
    try {
      const res = await fetch(`/api/agents/${agentId}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: next }) })
      if (!res.ok) throw new Error('RENAME_FAILED')
      setOpen(false)
      router.refresh()
    } catch {
      setError(fa ? 'نام ذخیره نشد. دوباره تلاش کنید.' : 'The name was not saved. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={openDialog}
        aria-label={fa ? 'تغییر نام ایجنت' : 'Rename the agent'}
        title={fa ? 'تغییر نام' : 'Rename'}
        className="grid h-9 w-9 shrink-0 place-items-center rounded-btn text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
      >
        <Pencil className="h-4 w-4" aria-hidden="true" />
      </button>

      <AnimatePresence>
        {open && (
          <DialogShell title={fa ? 'تغییر نام ایجنت' : 'Rename the agent'} onClose={() => !busy && setOpen(false)} compact>
            <form onSubmit={(e) => { e.preventDefault(); void rename() }} className="space-y-4">
              <label className="block">
                <span className="ui-field-label">{fa ? 'نام ایجنت' : 'Agent name'}</span>
                <input data-dialog-initial-focus value={value} onChange={(e) => setValue(e.target.value)} maxLength={80} aria-invalid={!value.trim()} className="input" />
              </label>
              {error && <p role="alert" className="text-sm text-danger">{error}</p>}
              <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <button type="button" onClick={() => setOpen(false)} disabled={busy} className="inline-flex min-h-11 items-center justify-center rounded-btn border border-[var(--border-default)] bg-white px-4 text-sm font-semibold text-[var(--text-secondary)]">{tf('cancel')}</button>
                <button type="submit" disabled={busy} className="inline-flex min-h-11 min-w-28 items-center justify-center gap-2 rounded-btn bg-[var(--text-primary)] px-4 text-sm font-semibold text-[var(--bg-base)] disabled:opacity-60">
                  {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                  {fa ? 'ذخیره' : 'Save'}
                </button>
              </div>
            </form>
          </DialogShell>
        )}
      </AnimatePresence>
    </>
  )
}
