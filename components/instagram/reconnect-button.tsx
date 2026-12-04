'use client'

import { useState } from 'react'
import { useLocale } from 'next-intl'
import { Loader2, RefreshCw } from '@/components/ui/icons'
import { requestInstagramOAuth } from '@/components/channels/instagram-connect-wizard'

export function InstagramReconnectButton({ agentId, channelId, returnTo, unifiedLogin = false }: {
  agentId: string
  channelId: string
  returnTo: string
  unifiedLogin?: boolean
}) {
  const fa = useLocale() !== 'en'
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()
  const openingLabel = unifiedLogin
    ? (fa ? 'در حال باز کردن ورود متا…' : 'Opening Meta login…')
    : (fa ? 'در حال انتقال به اینستاگرام…' : 'Opening Instagram…')

  async function reconnect() {
    if (busy) return
    setBusy(true)
    setError(undefined)
    const result = await requestInstagramOAuth(agentId, returnTo, { mode: 'reconnect', channelId })
    if ('url' in result) {
      window.location.assign(result.url)
      return
    }
    setError(result.error)
    setBusy(false)
  }

  return (
    <div className="min-w-0 space-y-2">
      <button
        type="button"
        onClick={() => void reconnect()}
        disabled={busy}
        className="inline-flex min-h-11 items-center justify-center gap-2 rounded-btn bg-[var(--text-primary)] px-4 text-sm font-semibold text-white transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] focus-visible:ring-offset-2 disabled:opacity-60"
      >
        {busy ? <Loader2 aria-hidden className="size-4 animate-spin" /> : <RefreshCw aria-hidden className="size-4" />}
        {busy ? openingLabel : (fa ? 'اتصال مجدد' : 'Reconnect')}
      </button>
      {error && <p role="alert" className="max-w-xs text-xs leading-6 text-danger">{error}</p>}
    </div>
  )
}
