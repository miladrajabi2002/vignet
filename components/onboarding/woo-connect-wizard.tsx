'use client'

import { useLocale } from 'next-intl'
import { useCallback, useEffect, useRef, useState } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { Check, RefreshCw } from '@/components/ui/icons'
import { Spinner } from '@/components/ui/spinner'
import { SETTLE } from '@/lib/motion'
import { cn } from '@/lib/utils'
import { WooPluginSetup, normalizeStoreUrlInput, wooCreateErrorMessage } from '@/components/integrations/woo-plugin-setup'
import { WOO_BTN_SECONDARY } from '@/components/integrations/woo-ui'

/**
 * The WooCommerce plugin inside the setup card (O-10). The site address was
 * given one step earlier, so the connection is made from it straight away and
 * only the install guide is shown: download, install, press «اتصال». The
 * plugin is required for a WooCommerce shop, so there is no way past this
 * screen except connecting (or going back to change the address).
 *
 * Polling: /api/integrations every 5 s until the plugin's first signed event
 * stamps the connection. The callback is stable (refs only) so the interval
 * is set once — an earlier version re-created it on every poll.
 */

const POLL_INTERVAL_MS = 5000
const POLL_TIMEOUT_MS = 10 * 60 * 1000

type Status = 'creating' | 'waiting' | 'idle' | 'connected' | 'error'

export function WooConnectWizard({ storeUrl, onConnected }: {
  /** The address typed in the site step. */
  storeUrl: string
  /** The plugin answered; called after a short tick. */
  onConnected: () => void
}) {
  const fa = useLocale() !== 'en'
  const reduce = useReducedMotion()
  const [status, setStatus] = useState<Status>('creating')
  const [error, setError] = useState('')
  const [connectedUrl, setConnectedUrl] = useState('')
  const startedRef = useRef(false)
  const pollStartRef = useRef(0)
  const onConnectedRef = useRef(onConnected)
  onConnectedRef.current = onConnected

  const create = useCallback(async () => {
    setStatus('creating')
    setError('')
    try {
      const res = await fetch('/api/integrations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        // Webhook-only: the plugin pushes signed events, no REST keys needed.
        body: JSON.stringify({ type: 'WOOCOMMERCE', storeUrl: normalizeStoreUrlInput(storeUrl), credentials: {} }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        setError(wooCreateErrorMessage(data.error, fa))
        setStatus('error')
        return
      }
      setConnectedUrl(data.integration?.storeUrl ?? normalizeStoreUrlInput(storeUrl))
      pollStartRef.current = Date.now()
      setStatus('waiting')
    } catch {
      setError(fa ? 'به سرور وصل نشدیم. اینترنت را بررسی کنید و دوباره امتحان کنید.' : 'Could not reach the server. Check your connection and try again.')
      setStatus('error')
    }
  }, [fa, storeUrl])

  // Once, even under Strict Mode's double effect.
  useEffect(() => {
    if (startedRef.current) return
    startedRef.current = true
    void create()
  }, [create])

  useEffect(() => {
    if (status !== 'waiting') return
    let alive = true
    const check = async () => {
      const res = await fetch('/api/integrations', { cache: 'no-store' }).catch(() => null)
      if (!alive || !res?.ok) return
      const data = await res.json().catch(() => null)
      const integrations: { type: string; connectedAt?: string | null; lastWebhookAt?: string | null; lastSyncAt?: string | null }[] = data?.integrations ?? []
      if (!alive) return
      // Any WooCommerce row stamped connected counts (older duplicates included).
      if (integrations.some((row) => row.type === 'WOOCOMMERCE' && Boolean(row.connectedAt || row.lastWebhookAt || row.lastSyncAt))) {
        setStatus('connected')
        window.setTimeout(() => onConnectedRef.current(), 1400)
        return
      }
      if (Date.now() - pollStartRef.current > POLL_TIMEOUT_MS) setStatus('idle')
    }
    void check()
    const interval = window.setInterval(() => void check(), POLL_INTERVAL_MS)
    return () => {
      alive = false
      window.clearInterval(interval)
    }
  }, [status])

  if (status === 'connected') {
    return (
      <motion.div
        initial={reduce ? false : { opacity: 0, scale: 0.96 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.28, ease: [0.32, 0.72, 0, 1] }}
        role="status"
        className="flex flex-col items-center gap-3 py-6 text-center"
      >
        <motion.span
          initial={reduce ? false : { opacity: 0, scale: 0.6 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={SETTLE}
          className="grid h-14 w-14 place-items-center rounded-full bg-[var(--text-primary)] text-[var(--on-ink)]"
        >
          <Check className="h-7 w-7" strokeWidth={3} />
        </motion.span>
        <p className="text-[16px] font-bold text-[var(--text-primary)]">{fa ? 'فروشگاه وصل شد' : 'Your store is connected'}</p>
        <p className="text-[13px] text-[var(--text-muted)]">{fa ? 'محصولات و سفارش‌ها از این به بعد خودکار همگام می‌شوند.' : 'Products and orders now sync automatically.'}</p>
      </motion.div>
    )
  }

  if (status === 'creating') {
    return (
      <div role="status" className="flex items-center justify-center gap-2 py-10 text-[13px] text-[var(--text-muted)]">
        <Spinner size={16} />
        {fa ? 'در حال آماده‌کردن اتصال…' : 'Preparing the connection…'}
      </div>
    )
  }

  if (status === 'error') {
    return (
      <div role="alert" className="flex flex-col items-center gap-3 py-8 text-center">
        <p className="max-w-sm text-[13px] font-medium text-[var(--danger-ink)]">{error}</p>
        <button type="button" onClick={() => void create()} className={cn(WOO_BTN_SECONDARY, 'min-h-10 px-4 text-[13px]')}>
          <RefreshCw className="h-3.5 w-3.5" />
          {fa ? 'دوباره امتحان کنید' : 'Try again'}
        </button>
      </div>
    )
  }

  return (
    <WooPluginSetup
      storeUrl={connectedUrl}
      hideHeading
      // While waiting, the card's footer button carries the spinner; a
      // second "waiting" row would only push the guide below the fold.
      status={status === 'waiting' ? <span className="hidden" /> : (
        <div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-[14px] bg-[var(--bg-base)] px-3.5 py-3">
          <span className="text-[13px] text-[var(--text-secondary)]">
            {fa ? 'هنوز خبری از افزونه نرسیده. بعد از زدن «اتصال» در وردپرس، دوباره بررسی کنید.' : 'No word from the plugin yet. After pressing “Connect” in WordPress, check again.'}
          </span>
          <button type="button" onClick={() => { pollStartRef.current = Date.now(); setStatus('waiting') }} className={cn(WOO_BTN_SECONDARY, 'min-h-9 px-3 text-[12.5px]')}>
            <RefreshCw className="h-3.5 w-3.5" />
            {fa ? 'دوباره بررسی کن' : 'Check again'}
          </button>
        </div>
      )}
    />
  )
}
