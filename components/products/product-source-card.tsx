'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ChevronLeft, Globe, Loader2, RefreshCw, Store } from '@/components/ui/icons'
import { WOO_LINK_CARD, WOO_TINT } from '@/components/integrations/woo-styles'
import { cn } from '@/lib/utils'

export type ProductSource =
  | { kind: 'woo'; storeUrl: string; active: boolean; lastSyncAt: string | null; error: string | null; pollMinutes: number }
  | { kind: 'site'; storeUrl: string; lastSyncAt: string | null; error: string | null; products: number; intervalMinutes: number }
  | { kind: 'none' }

function host(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return url
  }
}

function when(iso: string | null, fa: boolean): string {
  if (!iso) return fa ? 'هنوز نه' : 'not yet'
  const minutes = Math.max(1, Math.round((Date.now() - new Date(iso).getTime()) / 60_000))
  const rtf = new Intl.RelativeTimeFormat(fa ? 'fa-IR' : 'en-US', { numeric: 'auto' })
  if (minutes < 60) return rtf.format(-minutes, 'minute')
  if (minutes < 60 * 24) return rtf.format(-Math.round(minutes / 60), 'hour')
  return rtf.format(-Math.round(minutes / 1440), 'day')
}

function every(minutes: number, fa: boolean): string {
  const nf = (n: number) => n.toLocaleString(fa ? 'fa-IR' : 'en-US')
  if (minutes % 1440 === 0) return fa ? `هر ${nf(minutes / 60)} ساعت` : `every ${nf(minutes / 60)} hours`
  if (minutes >= 60 && minutes % 60 === 0) return fa ? `هر ${nf(minutes / 60)} ساعت` : `every ${nf(minutes / 60)} hours`
  return fa ? `هر ${nf(minutes)} دقیقه` : `every ${nf(minutes)} minutes`
}

const ERRORS: Record<string, { fa: string; en: string }> = {
  NO_PRODUCT_PAGES: { fa: 'صفحهٔ محصولی در سایت پیدا نشد (sitemap یا لینک محصول).', en: 'No product pages were found (sitemap or product links).' },
  NO_PRODUCT_DATA: { fa: 'صفحه‌ها پیدا شدند ولی اطلاعات محصول (قیمت، نام) را برای موتورهای جست‌وجو منتشر نمی‌کنند.', en: 'Pages were found but they do not publish product data (price, name) for search engines.' },
}

/**
 * O-11 «منبع محصولات» on Products: where the catalog comes from and how often
 * it is refreshed. WooCommerce comes through the plugin (live); any other
 * site is read from its own product pages every 24 hours; WordPress sites
 * are sent to the plugin because it is exact and live (O-10).
 */
export function ProductSourceCard({ source, fa }: { source: ProductSource; fa: boolean }) {
  const router = useRouter()
  const [url, setUrl] = useState('')
  const [busy, setBusy] = useState<null | 'connect' | 'refresh' | 'stop'>(null)
  const [notice, setNotice] = useState<null | { tone: 'ok' | 'warn'; text: string; wordpress?: boolean }>(null)

  async function call(method: 'POST' | 'DELETE', body?: unknown) {
    const res = await fetch('/api/integrations/site-catalog', {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    })
    const data = (await res.json().catch(() => ({}))) as { error?: string; wordpress?: boolean }
    if (!res.ok) throw new Error(data.error ?? String(res.status))
    return data
  }

  async function connect(event: React.FormEvent) {
    event.preventDefault()
    if (!url.trim() || busy) return
    setBusy('connect')
    setNotice(null)
    try {
      const data = await call('POST', { url })
      if (data.wordpress) {
        setNotice({ tone: 'warn', wordpress: true, text: fa ? 'این سایت وردپرسی است. با افزونهٔ ویجنت وصلش کنید تا قیمت و موجودی همان لحظه به‌روز شوند.' : 'This is a WordPress site. Connect it with the Vigent plugin so prices and stock update the moment they change.' })
      } else {
        setNotice({ tone: 'ok', text: fa ? 'در حال خواندن محصولات سایت… چند دقیقه طول می‌کشد.' : 'Reading the site’s products… this takes a few minutes.' })
        router.refresh()
      }
    } catch (error) {
      const code = error instanceof Error ? error.message : ''
      setNotice({ tone: 'warn', text: code === 'INVALID_URL' ? (fa ? 'نشانی سایت درست نیست.' : 'That address is not valid.') : code === 'RATE_LIMIT' ? (fa ? 'کمی بعد دوباره امتحان کنید.' : 'Try again in a few minutes.') : (fa ? 'وصل نشد؛ دوباره امتحان کنید.' : 'Could not connect; try again.') })
    } finally {
      setBusy(null)
    }
  }

  async function act(kind: 'refresh' | 'stop') {
    if (busy) return
    setBusy(kind)
    try {
      if (kind === 'refresh') await call('POST', { action: 'refresh' })
      else await call('DELETE')
      setNotice(kind === 'refresh' ? { tone: 'ok', text: fa ? 'دوباره خوانده می‌شود؛ چند دقیقه بعد صفحه را تازه کنید.' : 'Reading again; refresh in a few minutes.' } : null)
      router.refresh()
    } catch {
      setNotice({ tone: 'warn', text: fa ? 'انجام نشد؛ کمی بعد دوباره امتحان کنید.' : 'That did not work; try again shortly.' })
    } finally {
      setBusy(null)
    }
  }

  const noticeLine = notice ? (
    <p role="status" className={cn('mt-2 text-[13px] leading-6', notice.tone === 'ok' ? 'text-[var(--ok-ink,#047857)]' : 'text-amber-800')}>
      {notice.text}
      {notice.wordpress ? (
        <Link href="/store" className="ui-link ms-1 inline-flex text-[13px]">{fa ? 'نصب افزونه' : 'Install the plugin'}</Link>
      ) : null}
    </p>
  ) : null

  if (source.kind === 'woo') {
    return (
      <Link href="/store" className={cn(WOO_LINK_CARD, 'group flex flex-wrap items-center gap-3 p-4')}>
        <span className={cn('grid h-10 w-10 shrink-0 place-items-center rounded-xl', WOO_TINT)}><Store className="h-5 w-5" /></span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-bold text-[var(--text-primary)]">
            {fa ? 'محصولات از ووکامرس' : 'Products from WooCommerce'} · <bdi dir="ltr">{host(source.storeUrl)}</bdi>
          </span>
          <span className="mt-0.5 block text-[13px] leading-6 text-[var(--text-muted)]">
            {!source.active
              ? (fa ? 'همگام‌سازی خاموش است.' : 'Sync is off.')
              : fa
                ? `تغییر قیمت و موجودی همان لحظه از افزونه می‌رسد؛ کل فهرست ${every(source.pollMinutes || 30, true)} بررسی می‌شود. آخرین بار: ${when(source.lastSyncAt, true)}.`
                : `Price and stock changes arrive from the plugin instantly; the whole list is checked ${every(source.pollMinutes || 30, false)}. Last: ${when(source.lastSyncAt, false)}.`}
            {source.error ? <span className="block text-amber-800">{fa ? 'آخرین همگام‌سازی خطا داشت.' : 'The last sync had an error.'}</span> : null}
          </span>
        </span>
        <span className="inline-flex items-center gap-1 text-[13px] font-bold text-[var(--text-primary)]">
          {fa ? 'مدیریت' : 'Manage'}
          <ChevronLeft aria-hidden className="h-4 w-4 text-[var(--text-hint)] transition-transform group-hover:-translate-x-0.5 ltr:rotate-180" />
        </span>
      </Link>
    )
  }

  if (source.kind === 'site') {
    const reading = !source.lastSyncAt
    const error = source.error ? ERRORS[source.error]?.[fa ? 'fa' : 'en'] ?? (fa ? 'آخرین خواندن کامل نشد.' : 'The last read did not finish.') : null
    return (
      <div className={cn(WOO_LINK_CARD, 'p-4')}>
        <div className="flex flex-wrap items-center gap-3">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[var(--bg-surface)] text-[var(--text-secondary)]"><Globe className="h-5 w-5" /></span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold text-[var(--text-primary)]">
              {fa ? 'محصولات از سایت' : 'Products from your site'} · <bdi dir="ltr">{host(source.storeUrl)}</bdi>
            </p>
            <p className="mt-0.5 text-[13px] leading-6 text-[var(--text-muted)]">
              {reading
                ? (fa ? 'در حال خواندن صفحه‌های محصول…' : 'Reading the product pages…')
                : fa
                  ? `${source.products.toLocaleString('fa-IR')} محصول · آخرین خواندن ${when(source.lastSyncAt, true)} · ${every(source.intervalMinutes, true)} دوباره خوانده می‌شود`
                  : `${source.products.toLocaleString('en-US')} products · last read ${when(source.lastSyncAt, false)} · read again ${every(source.intervalMinutes, false)}`}
            </p>
            {error ? <p className="text-[13px] leading-6 text-amber-800">{error}</p> : null}
          </div>
          <div className="flex items-center gap-1.5">
            <button type="button" onClick={() => void act('refresh')} disabled={busy !== null || reading} className="inline-flex min-h-10 items-center gap-1.5 rounded-btn border border-[var(--border-default)] bg-white px-3 text-[13px] font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-surface)] disabled:opacity-50">
              {busy === 'refresh' || reading ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />}
              {fa ? 'الان بخوان' : 'Read now'}
            </button>
            <button type="button" onClick={() => void act('stop')} disabled={busy !== null} className="inline-flex min-h-10 items-center rounded-btn px-3 text-[13px] font-semibold text-[var(--text-muted)] hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)] disabled:opacity-50">
              {fa ? 'قطع' : 'Stop'}
            </button>
          </div>
        </div>
        <p className="mt-2 text-[12px] leading-5 text-[var(--text-hint)]">
          {fa ? 'نام، قیمت، موجودی و عکس از اطلاعاتی خوانده می‌شود که سایت برای گوگل منتشر می‌کند. محصولی که از سایت حذف شود اینجا غیرفعال می‌شود؛ محصولاتی که خودتان ساخته‌اید دست نمی‌خورند.' : 'Name, price, stock and image come from the data your site publishes for Google. A product removed from the site is turned off here; products you added yourself are never touched.'}
        </p>
        {noticeLine}
      </div>
    )
  }

  return (
    <div className={cn(WOO_LINK_CARD, 'p-4')}>
      <div className="flex flex-wrap items-start gap-3">
        <span className={cn('grid h-10 w-10 shrink-0 place-items-center rounded-xl', WOO_TINT)}><Store className="h-5 w-5" /></span>
        <div className="min-w-0 flex-1 basis-[16rem]">
          <p className="text-sm font-bold text-[var(--text-primary)]">{fa ? 'محصولات را از فروشگاه‌تان بیاورید' : 'Bring products in from your shop'}</p>
          <p className="mt-0.5 text-[13px] leading-6 text-[var(--text-muted)]">
            {fa ? 'ووکامرس: با افزونه، قیمت و موجودی همان لحظه به‌روز می‌شود. سایت دیگر: نشانی‌اش را بدهید تا هر ۲۴ ساعت خوانده شود.' : 'WooCommerce: with the plugin, price and stock update instantly. Any other site: give its address and it is read every 24 hours.'}
          </p>
        </div>
        <Link href="/store" className="inline-flex min-h-10 items-center gap-1 rounded-btn border border-[var(--border-default)] bg-white px-3 text-[13px] font-bold text-[var(--text-primary)] hover:bg-[var(--bg-surface)]">
          {fa ? 'افزونهٔ ووکامرس' : 'WooCommerce plugin'}
          <ChevronLeft aria-hidden className="h-4 w-4 ltr:rotate-180" />
        </Link>
      </div>
      <form onSubmit={connect} className="mt-3 flex gap-2">
        <input
          type="text"
          inputMode="url"
          dir="ltr"
          value={url}
          onChange={(event) => setUrl(event.target.value)}
          placeholder="shop.example.com"
          aria-label={fa ? 'نشانی سایت فروشگاه' : 'Shop address'}
          className="input min-w-0 flex-1 text-[16px] md:text-sm"
        />
        <button type="submit" disabled={!url.trim() || busy !== null} className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-btn bg-[var(--text-primary)] px-4 text-[13px] font-bold text-white disabled:opacity-40">
          {busy === 'connect' ? <Loader2 className="size-4 animate-spin" /> : <Globe className="size-4" />}
          {fa ? 'خواندن محصولات' : 'Read products'}
        </button>
      </form>
      {noticeLine}
    </div>
  )
}
