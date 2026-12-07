'use client'

import { useState } from 'react'
import { flushSync } from 'react-dom'
import { useRouter } from 'next/navigation'
import { useLocale, useTranslations } from 'next-intl'
import { Trash2 } from '@/components/ui/icons'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { queueUndo } from '@/lib/undo-queue'
import { buttonClass, DANGER_QUIET_TONE } from '@/components/ui/button-styles'

export function ContactDeleteAction({
  contactId,
  returnTo = '/contacts',
  compact = false,
  variant,
}: {
  contactId: string
  returnTo?: string
  /** Icon-only on phones, icon and label from `sm` up, for headers with a primary action. */
  compact?: boolean
  /** `tile`: icon over a short label, matching the phone detail sheet's footer tiles. */
  variant?: 'tile'
}) {
  const t = useTranslations('contacts.detail')
  const locale = useLocale()
  const router = useRouter()
  const [showDialog, setShowDialog] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function remove() {
    if (deleting) return
    setDeleting(true)
    setError(null)
    try {
      const response = await fetch(`/api/contacts/${contactId}`, {
        method: 'DELETE',
      })
      if (response.ok) {
        // Close the dialog in its own commit: it restores the body overflow it
        // found, so it must let go before a surrounding sheet restores its own.
        flushSync(() => setShowDialog(false))
        // Queue the global «بازگردانی» toast BEFORE navigating — it lives in
        // the dashboard layout, so it is already waiting on the list page.
        queueUndo('contact', [contactId], locale === 'en' ? 'customer' : 'مشتری')
        router.replace(returnTo)
        router.refresh()
        return
      }
      setError(t('deleteFailed'))
    } catch {
      setError(t('deleteFailed'))
    } finally {
      setDeleting(false)
    }
  }

  return (
    <>
      {variant === 'tile' ? (
        <button
          type="button"
          onClick={() => {
            setError(null)
            setShowDialog(true)
          }}
          aria-label={t('delete')}
          title={t('delete')}
          className={`spatial-press flex min-h-12 flex-col items-center justify-center gap-1 rounded-xl text-[12px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] ${DANGER_QUIET_TONE}`}
        >
          <Trash2 className="h-4 w-4" aria-hidden="true" />
          {locale === 'en' ? 'Delete' : 'حذف'}
        </button>
      ) : compact ? (
        <button
          type="button"
          onClick={() => {
            setError(null)
            setShowDialog(true)
          }}
          aria-label={t('delete')}
          title={t('delete')}
          className={buttonClass('danger-quiet', 'md', 'w-11 shrink-0 px-0 sm:w-auto sm:px-[18px]')}
        >
          <Trash2 className="h-4 w-4" aria-hidden="true" />
          <span className="hidden sm:inline">{t('delete')}</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={() => {
            setError(null)
            setShowDialog(true)
          }}
          className={buttonClass('danger-quiet', 'md')}
        >
          <Trash2 className="h-4 w-4" aria-hidden="true" />
          {t('delete')}
        </button>
      )}

      <ConfirmDialog
        open={showDialog}
        title={t('deleteTitle')}
        description={t('deleteDescription')}
        undoNote={t('deleteUndoNote')}
        confirmLabel={deleting ? t('deleting') : t('deleteConfirm')}
        cancelLabel={t('deleteCancel')}
        tone="danger"
        busy={deleting}
        error={error}
        onConfirm={() => void remove()}
        onClose={() => {
          if (!deleting) setShowDialog(false)
        }}
      />
    </>
  )
}
