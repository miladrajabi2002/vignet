'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Check, Loader2, PencilLine } from '@/components/ui/icons'
import type { InstagramAccessReviewAction } from '@/lib/instagram/access-shared'

export function InstagramRequestActions({ requestId, username, requestedAt }: {
  requestId: string
  username: string
  requestedAt: string
}) {
  const router = useRouter()
  const [busy, setBusy] = useState<InstagramAccessReviewAction | null>(null)
  const [error, setError] = useState('')

  async function review(action: InstagramAccessReviewAction) {
    if (busy) return
    setBusy(action)
    setError('')
    try {
      const res = await fetch(`/api/admin/instagram-access/${encodeURIComponent(requestId)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, requestedAt, action }),
      })
      if (res.status === 409 || res.status === 404) {
        setError('درخواست تغییر کرده است. فهرست به‌روز می‌شود.')
        setBusy(null)
        router.refresh()
        return
      }
      if (!res.ok) throw new Error(String(res.status))
      router.refresh()
    } catch {
      setError('تغییر ثبت نشد. دوباره امتحان کنید.')
      setBusy(null)
    }
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => void review('approve')}
          disabled={Boolean(busy)}
          aria-label={`ثبت شد: @${username}`}
          className="inline-flex min-h-10 items-center gap-1.5 rounded-control bg-[#111] px-3.5 text-xs font-bold text-white transition-opacity hover:opacity-90 disabled:opacity-50"
        >
          {busy === 'approve' ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <Check className="h-3.5 w-3.5" aria-hidden />}
          ثبت شد
        </button>
        <button
          type="button"
          onClick={() => void review('request_correction')}
          disabled={Boolean(busy)}
          aria-label={`پیج اشتباه است: @${username}`}
          className="inline-flex min-h-10 items-center gap-1.5 rounded-control border border-[var(--border-default)] bg-white px-3.5 text-xs font-bold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)] disabled:opacity-50"
        >
          {busy === 'request_correction' ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <PencilLine className="h-3.5 w-3.5" aria-hidden />}
          پیج اشتباه است
        </button>
      </div>
      {error && <span role="alert" className="text-[12px] text-red-700">{error}</span>}
    </div>
  )
}
