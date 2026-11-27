'use client'

import type { ReactNode } from 'react'
import { toast as sonner } from 'sonner'
import { VToast, type ToastAction, type ToastCancel, type ToastKind } from '@/components/ui/toast'

/**
 * The only way to show a toast in the app. Mounted once by <AppToaster />
 * in app/(app)/layout.tsx; see components/ui/toast.tsx for the look.
 *
 *   notify.success('تنظیمات ذخیره شد')
 *   notify.error('حذف نشد', { action: { label: 'تلاش دوباره', icon: 'retry', onClick } })
 *   notify.undo({ title: 'تراکنش حذف شد', onUndo })
 *   notify.promise(send(), { loading, success, error })
 *
 * Passing the same `id` again updates that toast in place (undo → restoring
 * → restored keeps one toast on screen) and restarts its timer.
 */

export type ToastId = string | number

export interface NotifyOptions {
  id?: ToastId
  description?: ReactNode
  /** Milliseconds. Defaults per kind; Infinity keeps it until dismissed. */
  duration?: number
  icon?: ReactNode
  action?: ToastAction
  cancel?: ToastCancel
  /** Runs once when the toast leaves: its timer ran out, a swipe, Esc, or notify.dismiss(). Not on updates. */
  onDismiss?: () => void
}

const DURATION: Record<ToastKind, number> = {
  success: 4_000,
  info: 4_000,
  message: 4_000,
  error: 6_000,
  undo: 5_000,
  loading: Infinity,
  prompt: Infinity,
}

let revision = 0

function isEnglish() {
  return typeof document !== 'undefined' && document.documentElement.lang === 'en'
}

function show(kind: ToastKind, title: ReactNode, options: NotifyOptions = {}): ToastId {
  const rev = ++revision
  const duration = options.duration ?? DURATION[kind]
  return sonner.custom(
    (id) => (
      <VToast
        id={id}
        rev={rev}
        kind={kind}
        title={title}
        description={options.description}
        icon={options.icon}
        action={options.action}
        cancel={options.cancel}
        duration={duration}
      />
    ),
    {
      id: options.id,
      // VToast runs the timer itself so its ring and the dismissal agree.
      duration: Infinity,
      unstyled: true,
      dismissible: kind !== 'loading',
      onDismiss: options.onDismiss ? () => options.onDismiss?.() : undefined,
    },
  )
}

interface UndoOptions extends Omit<NotifyOptions, 'action'> {
  title: ReactNode
  onUndo: () => unknown
  /** Defaults to «بازگردانی» / Undo. */
  label?: string
}

interface PromiseMessages<T> {
  loading: ReactNode
  success: ReactNode | ((value: T) => ReactNode)
  error: ReactNode | ((error: unknown) => ReactNode)
  id?: ToastId
}

export const notify = {
  success: (title: ReactNode, options?: NotifyOptions) => show('success', title, options),
  error: (title: ReactNode, options?: NotifyOptions) => show('error', title, options),
  info: (title: ReactNode, options?: NotifyOptions) => show('info', title, options),
  loading: (title: ReactNode, options?: NotifyOptions) => show('loading', title, options),
  message: (title: ReactNode, options?: NotifyOptions) => show('message', title, options),
  /** Stays until answered: install / enable-alerts style asks. */
  prompt: (title: ReactNode, options?: NotifyOptions) => show('prompt', title, options),
  undo: ({ title, onUndo, label, ...options }: UndoOptions) =>
    show('undo', title, {
      ...options,
      action: { label: label ?? (isEnglish() ? 'Undo' : 'بازگردانی'), icon: 'undo', onClick: onUndo },
    }),
  promise<T>(promise: Promise<T>, messages: PromiseMessages<T>): Promise<T> {
    const id = show('loading', messages.loading, { id: messages.id })
    promise.then(
      (value) => show('success', typeof messages.success === 'function' ? messages.success(value) : messages.success, { id }),
      (error: unknown) => show('error', typeof messages.error === 'function' ? messages.error(error) : messages.error, { id }),
    )
    return promise
  },
  dismiss: (id?: ToastId) => {
    sonner.dismiss(id)
  },
}
