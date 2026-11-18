import Link from 'next/link'
import type { ReactNode } from 'react'
import { AlarmClock, ShoppingBag, Smartphone } from 'lucide-react'
import { CHANNEL_TONES } from '@/components/ui/channel-mark'
import { channelLabel } from '@/components/crm/channel-badge'
import { ago, numberFormat, type OverviewChannel } from '@/lib/dashboard/overview'
import type { StageStore } from '@/lib/dashboard/stage-modules'
import { cn } from '@/lib/utils'
import { ArrowLink, Chip, OvCard } from './parts'
import styles from './overview.module.css'

type State = 'ok' | 'warn' | 'bad'

interface Tile {
  key: string
  name: string
  state: State
  detail: string
  href: string
  /** Shown when something needs doing: «اتصال دوباره». */
  fix?: string
  mark: ReactNode
  /** Drawn as a full-width row under the grid (the bank-SMS phones). */
  wide?: boolean
}

const DOT: Record<State, string> = { ok: 'bg-[#16a34a]', warn: 'bg-[#d97706]', bad: 'bg-[#dc2626]' }
const TILE: Record<State, string> = { ok: '', warn: 'border-[#f2d79a] bg-[#fffcf3]', bad: 'border-[#f3b4ae] bg-[#fffafa]' }
const DETAIL: Record<State, string> = { ok: 'text-[var(--text-muted)]', warn: 'text-[var(--warn-ink)]', bad: 'text-[var(--danger-ink)]' }

/**
 * «اتصالات»: every connected app with its health check, the store sync,
 * booking reminders and the bank-SMS phones. On desktop the apps sit two by
 * two when the card has room (an odd last one takes the whole row; see
 * overview.module.css) and each phone is a full-width row at the bottom. Phones list only what needs doing and name the healthy
 * ones in one line.
 */
export function Connections({
  lang,
  now,
  channels,
  store,
  reminders,
  devices,
}: {
  lang: 'fa' | 'en'
  now: Date
  channels: OverviewChannel[]
  store: StageStore | null
  /** Booking reminders on/off; null when the business takes no bookings. */
  reminders: boolean | null
  /** Bank-SMS phones of the live gateway; null when the gateway is not live. */
  devices: { id: string; name: string; lastSmsAt: string | null }[] | null
}) {
  const fa = lang === 'fa'
  const nf = numberFormat(lang)
  const tiles: Tile[] = []
  // Two connections of one app (two Telegram bots) get a number each.
  const sameType = new Map<string, number>()
  const typeTotal = new Map<string, number>()
  for (const channel of channels) typeTotal.set(channel.type, (typeTotal.get(channel.type) ?? 0) + 1)
  for (const channel of channels) {
    const nth = (sameType.get(channel.type) ?? 0) + 1
    sameType.set(channel.type, nth)
    const tone = CHANNEL_TONES[channel.type] ?? CHANNEL_TONES.API
    const Icon = tone.icon
    const state: State = channel.health === 'down' ? 'bad' : channel.health === 'degraded' ? 'warn' : 'ok'
    tiles.push({
      key: channel.id,
      name: (typeTotal.get(channel.type) ?? 0) > 1 ? `${channelLabel(channel.type, lang)} ${nf.format(nth)}` : channelLabel(channel.type, lang),
      state,
      detail: state === 'bad'
        ? (fa ? 'قطع است؛ پیامی نمی‌رسد' : 'Down; no messages arrive')
        : state === 'warn'
          ? (fa ? 'بررسی آخر با خطا بود' : 'The last check had errors')
          : channel.lastInboundAt
            ? (fa ? `آخرین پیام ${ago(channel.lastInboundAt, now, lang)}` : `Last message ${ago(channel.lastInboundAt, now, lang)}`)
            : (fa ? 'هنوز پیامی نیامده' : 'No message yet'),
      href: `/agents/${channel.agentId}/channels`,
      fix: state === 'ok' ? undefined : (fa ? 'اتصال دوباره' : 'Reconnect'),
      mark: (
        <span className="grid h-6 w-6 place-items-center rounded-full" style={{ background: tone.tint, color: tone.color }}>
          <Icon className="h-3 w-3" />
        </span>
      ),
    })
  }
  if (store && store.source === 'woo') {
    const state: State = store.sync && !store.sync.ok ? 'bad' : store.resync ? 'warn' : 'ok'
    tiles.push({
      key: 'store',
      name: fa ? 'ووکامرس' : 'WooCommerce',
      state,
      detail: state === 'bad'
        ? (fa ? 'همگام‌سازی خطا داد' : 'Sync failed')
        : state === 'warn'
          ? (fa ? 'سقف محصولات پلن پر شد' : 'Plan product limit reached')
          : store.sync?.at
            ? (fa ? `${nf.format(store.products)} محصول · همگام ${ago(store.sync.at, now, lang)}` : `${store.products} products · synced ${ago(store.sync.at, now, lang)}`)
            : (fa ? `${nf.format(store.products)} محصول` : `${store.products} products`),
      href: '/integrations',
      fix: state === 'bad' ? (fa ? 'بررسی' : 'Check') : state === 'warn' ? (fa ? 'ارتقا' : 'Upgrade') : undefined,
      mark: <span className="grid h-6 w-6 place-items-center rounded-[7px] bg-[var(--signal-soft)] text-[#5b3de8]"><ShoppingBag className="h-3.5 w-3.5" /></span>,
    })
  }
  if (reminders !== null) {
    tiles.push({
      key: 'reminders',
      name: fa ? 'یادآور نوبت' : 'Booking reminders',
      state: reminders ? 'ok' : 'warn',
      detail: reminders ? (fa ? 'پیش از نوبت پیام می‌دهد' : 'Messages before each booking') : (fa ? 'خاموش' : 'Off'),
      href: '/appointments',
      fix: reminders ? undefined : (fa ? 'روشن کردن' : 'Turn on'),
      mark: <span className={cn('grid h-6 w-6 place-items-center rounded-[7px]', reminders ? 'bg-[var(--ok-soft)] text-[var(--ok-ink)]' : 'bg-[#f0f0ee] text-[var(--text-secondary)]')}><AlarmClock className="h-3.5 w-3.5" /></span>,
    })
  }
  for (const device of devices ?? []) {
    const silent = !device.lastSmsAt || now.getTime() - new Date(device.lastSmsAt).getTime() > 3 * 86_400_000
    const base = fa ? 'گوشی پیامک بانک' : 'Bank SMS phone'
    tiles.push({
      key: `device-${device.id}`,
      wide: true,
      // Two phones are told apart by their own names.
      name: devices && devices.length > 1 && device.name.trim() ? `${fa ? 'پیامک بانک' : 'Bank SMS'} · ${device.name.trim()}` : base,
      state: silent ? 'warn' : 'ok',
      detail: device.lastSmsAt
        ? (fa ? `آخرین پیامک ${ago(device.lastSmsAt, now, lang)}` : `Last SMS ${ago(device.lastSmsAt, now, lang)}`)
        : (fa ? 'هنوز پیامکی نرسیده' : 'No SMS yet'),
      href: '/payments/devices',
      fix: silent ? (fa ? 'بررسی' : 'Check') : undefined,
      mark: <span className="grid h-6 w-6 place-items-center rounded-[7px] bg-[var(--ok-soft)] text-[var(--ok-ink)]"><Smartphone className="h-3.5 w-3.5" /></span>,
    })
  }

  // Problems first.
  const order: Record<State, number> = { bad: 0, warn: 1, ok: 2 }
  tiles.sort((a, b) => order[a.state] - order[b.state])
  const needs = tiles.filter((tile) => tile.state !== 'ok')
  const healthy = tiles.filter((tile) => tile.state === 'ok')
  const grid = tiles.filter((tile) => !tile.wide)
  const rows = tiles.filter((tile) => tile.wide)

  return (
    <OvCard label={fa ? 'اتصالات' : 'Connections'} className="overflow-hidden lg:p-4">
      <div className="flex items-center gap-2 px-3.5 pb-2 pt-3.5 lg:p-0">
        <h2 className="m-0 text-[15.5px] font-bold leading-6 text-[var(--text-primary)]">{fa ? 'اتصالات' : 'Connections'}</h2>
        {needs.length ? <Chip tone="warn" className="max-lg:hidden">{fa ? `${nf.format(needs.length)} نیاز به اقدام` : `${needs.length} need action`}</Chip> : null}
        <ArrowLink href="/integrations" className="ms-auto max-lg:min-h-11">{fa ? 'همه' : 'All'}</ArrowLink>
      </div>

      {tiles.length ? (
        <>
          <div className={cn('mt-3 max-lg:hidden', styles.tiles)}>
            <div className={styles.tileGrid}>
              {grid.map((tile, index) => (
                <Link
                  key={tile.key}
                  href={tile.href}
                  className={cn(
                    'flex min-w-0 flex-col gap-[5px] rounded-[14px] border border-[var(--border-subtle)] bg-white px-3 py-[11px] text-[var(--text-primary)] hover:border-[rgba(17,17,17,.22)]',
                    TILE[tile.state],
                    grid.length % 2 === 1 && index === grid.length - 1 && styles.tileOddLast,
                  )}
                >
                  <span className="flex items-center gap-[7px]">
                    {tile.mark}
                    <b className="min-w-0 flex-1 truncate text-[13px]">{tile.name}</b>
                    <span aria-hidden className={cn('h-2 w-2 shrink-0 rounded-full', DOT[tile.state])} />
                  </span>
                  <span className={cn('truncate text-[12px] leading-[18px]', DETAIL[tile.state])}>{tile.detail}</span>
                  {tile.fix ? <b className="text-[12px]">{tile.fix} {fa ? '←' : '→'}</b> : null}
                </Link>
              ))}
              {rows.map((tile) => <WideTile key={tile.key} tile={tile} fa={fa} />)}
            </div>
          </div>

          <div className="lg:hidden">
            <div className="flex gap-1.5 px-3.5 pb-3">
              <Chip tone="ok">{fa ? `${nf.format(healthy.length)} سالم` : `${healthy.length} healthy`}</Chip>
              {needs.length ? <Chip tone="warn">{fa ? `${nf.format(needs.length)} نیاز به اقدام` : `${needs.length} need action`}</Chip> : null}
            </div>
            {needs.map((tile) => (
              <Link key={tile.key} href={tile.href} className={cn('flex min-h-14 items-center gap-2.5 border-t border-[rgba(17,17,17,.055)] px-3.5 py-1.5 text-[var(--text-primary)]', tile.state === 'bad' && 'bg-[#fffafa]')}>
                <span aria-hidden className={cn('h-2 w-2 shrink-0 rounded-full', DOT[tile.state])} />
                <span className="min-w-0 flex-1 text-[13px] leading-5"><b>{tile.name}</b> <span className={DETAIL[tile.state]}>· {tile.detail}</span></span>
                {tile.fix ? <b className="text-[12.5px]">{tile.fix}</b> : null}
              </Link>
            ))}
            {healthy.length ? (
              <p className="m-0 border-t border-[rgba(17,17,17,.055)] px-3.5 pb-3 pt-2.5 text-[12px] leading-5 text-[var(--text-muted)]">
                {fa ? 'سالم: ' : 'Healthy: '}{healthy.map((tile) => tile.name).join(fa ? '، ' : ', ')}
              </p>
            ) : null}
          </div>
        </>
      ) : (
        <Link href="/agents" className="mx-3.5 mb-3.5 mt-1 flex min-h-14 items-center justify-center rounded-xl border border-dashed border-[var(--border-default)] text-[13px] font-semibold text-[var(--text-secondary)] lg:mx-0 lg:mb-0 lg:mt-3">
          {fa ? 'هنوز اتصالی نیست؛ یک کانال وصل کنید' : 'Nothing connected yet — connect a channel'}
        </Link>
      )}
    </OvCard>
  )
}

/** A bank-SMS phone: a whole row, name and state on one line. */
function WideTile({ tile, fa }: { tile: Tile; fa: boolean }) {
  return (
    <Link href={tile.href} className={cn(styles.tileFull, 'flex min-h-[46px] min-w-0 items-center gap-2.5 rounded-[14px] border border-[var(--border-subtle)] bg-white px-3 py-2 text-[var(--text-primary)] hover:border-[rgba(17,17,17,.22)]', TILE[tile.state])}>
      <span className="shrink-0">{tile.mark}</span>
      {/* Name and state on one line when there is room; the state drops under the name when not. */}
      <span className="min-w-0 flex-1 text-[12px] leading-5">
        <b className="whitespace-nowrap text-[13px]">{tile.name}</b>{' '}
        <span className={cn('whitespace-nowrap', DETAIL[tile.state])}>· {tile.detail}</span>
      </span>
      {tile.fix ? <b className="shrink-0 whitespace-nowrap text-[12px]">{tile.fix} {fa ? '←' : '→'}</b> : null}
      <span aria-hidden className={cn('h-2 w-2 shrink-0 rounded-full', DOT[tile.state])} />
    </Link>
  )
}
