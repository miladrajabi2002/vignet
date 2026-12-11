import Link from 'next/link'
import type { ReactNode } from 'react'
import { ShoppingBag, Smartphone } from '@/components/ui/icons'
import { InstagramGlyph, RubikaIcon } from '@/components/marketing/social-links'
import { CHANNEL_TONES, type ChannelKey } from '@/components/ui/channel-mark'
import { channelLabel } from '@/components/crm/channel-badge'
import { ago, numberFormat, type OverviewChannel } from '@/lib/dashboard/overview'
import type { StageStore } from '@/lib/dashboard/stage-modules'
import { cn } from '@/lib/utils'
import { ArrowLink, Chip, OvCard } from './parts'

type State = 'on' | 'warn' | 'down' | 'off'

interface Tile {
  key: string
  name: string
  state: State
  detail: string
  href: string
  mark: ReactNode
  /** Takes the whole row instead of half of it. */
  wide?: boolean
}

/**
 * Every app, always in the same place, so the card never grows or shrinks.
 * WhatsApp is not offered yet and the API channel is not something a business
 * connects from the panel, so neither gets a tile.
 */
const CHANNEL_ORDER: ChannelKey[] = ['INSTAGRAM', 'TELEGRAM', 'BALE', 'RUBIKA', 'WEB_WIDGET', 'CHAT_LINK']

const TILE: Record<State, string> = {
  on: 'border-[var(--border-subtle)] bg-white',
  warn: 'border-[#f2d79a] bg-[var(--signal-soft)]',
  down: 'border-[#f3b4ae] bg-[#fffafa]',
  off: 'border-[var(--border-subtle)] bg-white',
}
/* A tile that was never connected has no detail line and no dot: it is grey
   with a «+», and red stays for a connection that worked and broke (D7). */
const DETAIL: Record<Exclude<State, 'off'>, string> = {
  on: 'text-[var(--text-muted)]',
  warn: 'font-semibold text-[var(--warn-ink)]',
  down: 'font-semibold text-[var(--danger-ink)]',
}
const DOT: Record<Exclude<State, 'off'>, string> = {
  on: 'bg-[#16a34a]',
  warn: 'bg-[#d97706]',
  down: 'bg-[#dc2626]',
}

/**
 * Instagram's and Rubika's logos keep their own colours and ignore
 * currentColor; greyed and faded they read as a smudge beside the grey
 * Telegram and Bale marks. A tile that is not connected draws them in one
 * colour instead: Instagram's line glyph, and Rubika's hexagon with its white
 * cut kept.
 */
function OffMark({ type, Icon }: { type: ChannelKey; Icon: (typeof CHANNEL_TONES)[ChannelKey]['icon'] }) {
  if (type === 'INSTAGRAM') return <InstagramGlyph className="h-3.5 w-3.5" strokeWidth={2.2} />
  if (type === 'RUBIKA') return <RubikaIcon className="h-3.5 w-3.5 [&_path:not([fill='#fff'])]:fill-current" />
  return <Icon className="h-3.5 w-3.5" />
}

/**
 * «اتصالات»: the six apps in pairs, then the WooCommerce store and the
 * bank-SMS phones on a row each, always in a fixed order. Connected ones show a green dot
 * and their last message; a broken one turns red. One never connected is grey
 * with «+ وصل کنید» (a round «+» on the phone, where the label would cut the
 * name short) and opens the page where it is connected.
 */
/* The share bar: the leading app in chart gold, the rest in fading ink. */
const SHARE_FILL = ['var(--chart)', 'rgba(var(--ink-rgb), 0.62)', 'rgba(var(--ink-rgb), 0.4)', 'rgba(var(--ink-rgb), 0.24)', 'rgba(var(--ink-rgb), 0.13)']

export function Connections({
  lang,
  now,
  channels,
  lastWidgetMessageAt,
  chatLinks,
  store,
  devices,
  connectHref,
  share = [],
}: {
  lang: 'fa' | 'en'
  now: Date
  channels: OverviewChannel[]
  lastWidgetMessageAt: string | null
  /** Enabled public chat links; they count as the «لینک گفتگو» connection. */
  chatLinks: number
  store: StageStore | null
  /** Bank-SMS phones of the live gateway; null when the gateway is not live. */
  devices: { id: string; name: string; lastSmsAt: string | null }[] | null
  /** Where an app that is not connected yet is connected. */
  connectHref: string
  /** Today's conversations per app, for the share bar (artifact note 5). */
  share?: Array<{ type: OverviewChannel['type']; count: number }>
}) {
  const fa = lang === 'fa'
  const nf = numberFormat(lang)
  const offText = fa ? 'وصل نیست' : 'Not connected'
  const tiles: Tile[] = []

  for (const type of CHANNEL_ORDER) {
    const tone = CHANNEL_TONES[type]
    const Icon = tone.icon
    const rows = channels.filter((channel) => channel.type === type)
    const linkCount = type === 'CHAT_LINK' ? chatLinks : 0
    const count = rows.length + linkCount
    const state: State = count === 0
      ? 'off'
      : rows.some((row) => row.health === 'down') ? 'down'
        : rows.some((row) => row.health === 'degraded') ? 'warn' : 'on'
    const last = type === 'WEB_WIDGET'
      ? lastWidgetMessageAt
      : rows.map((row) => row.lastInboundAt).filter((at): at is string => Boolean(at)).sort().at(-1)
    const emptyText = type === 'WEB_WIDGET' ? (fa ? 'وصل است' : 'Connected') : (fa ? 'هنوز پیامی نیامده' : 'No message yet')
    const lastText = last ? (fa ? `آخرین پیام ${ago(last, now, lang)}` : `Last message ${ago(last, now, lang)}`) : emptyText
    const detail = state === 'off'
      ? offText
      : state === 'down'
        ? (fa ? 'قطع است' : 'Down')
        : state === 'warn'
          ? (fa ? 'بررسی آخر با خطا بود' : 'Last check failed')
          : count > 1 ? `${nf.format(count)} ${fa ? 'اتصال' : 'connections'} · ${lastText}` : lastText
    const broken = rows.find((row) => row.health === 'down' || row.health === 'degraded') ?? rows[0]
    tiles.push({
      key: type,
      name: channelLabel(type, lang),
      state,
      detail,
      href: broken ? `/agents/${broken.agentId}/channels` : connectHref,
      mark: (
        <span
          className="grid h-7 w-7 shrink-0 place-items-center rounded-chip"
          style={state === 'off' ? { background: '#f0f0ee', color: '#8f8a84' } : { background: tone.tint, color: tone.color }}
        >
          {state === 'off' ? <OffMark type={type} Icon={Icon} /> : <Icon className="h-3.5 w-3.5" />}
        </span>
      ),
    })
  }

  {
    const woo = store && store.source === 'woo' ? store : null
    const state: State = !woo ? 'off' : woo.sync && !woo.sync.ok ? 'down' : woo.resync ? 'warn' : 'on'
    tiles.push({
      key: 'store',
      name: fa ? 'ووکامرس' : 'WooCommerce',
      state,
      detail: !woo
        ? offText
        : state === 'down'
          ? (fa ? 'همگام‌سازی خطا داد' : 'Sync failed')
          : state === 'warn'
            ? (fa ? 'سقف محصولات پلن پر شد' : 'Plan product limit reached')
            : woo.sync?.at
              ? (fa ? `${nf.format(woo.products)} محصول · همگام ${ago(woo.sync.at, now, lang)}` : `${woo.products} products · synced ${ago(woo.sync.at, now, lang)}`)
              : (fa ? `${nf.format(woo.products)} محصول` : `${woo.products} products`),
      href: '/store',
      wide: true,
      mark: <span className={cn('grid h-7 w-7 shrink-0 place-items-center rounded-chip', woo ? 'bg-[var(--signal-soft)] text-[var(--signal)]' : 'bg-[var(--bg-hover)] text-[#8f8a84]')}><ShoppingBag className="h-3.5 w-3.5" /></span>,
    })
  }

  {
    const phones = devices ?? []
    const lastSms = phones.map((device) => device.lastSmsAt).filter((at): at is string => Boolean(at)).sort().at(-1)
    const silent = phones.some((device) => !device.lastSmsAt || now.getTime() - new Date(device.lastSmsAt).getTime() > 3 * 86_400_000)
    const state: State = !phones.length ? 'off' : silent ? 'warn' : 'on'
    const countText = phones.length > 1 ? `${nf.format(phones.length)} ${fa ? 'گوشی' : 'phones'} · ` : ''
    tiles.push({
      key: 'sms',
      name: fa ? 'پیامک بانک' : 'Bank SMS',
      state,
      detail: !phones.length
        ? offText
        : state === 'warn'
          ? `${countText}${fa ? 'پیامکی نمی‌رسد' : 'No SMS arriving'}`
          : `${countText}${lastSms ? (fa ? `آخرین پیامک ${ago(lastSms, now, lang)}` : `Last SMS ${ago(lastSms, now, lang)}`) : ''}`,
      href: phones.length ? '/payments/devices' : '/payments',
      wide: true,
      mark: <span className={cn('grid h-7 w-7 shrink-0 place-items-center rounded-chip', phones.length ? 'bg-[var(--ok-soft)] text-[var(--ok-ink)]' : 'bg-[var(--bg-hover)] text-[#8f8a84]')}><Smartphone className="h-3.5 w-3.5" /></span>,
    })
  }

  const shareRows = share.filter((row) => row.count > 0).sort((a, b) => b.count - a.count)
  const shareTotal = shareRows.reduce((sum, row) => sum + row.count, 0)
  const connected = tiles.filter((tile) => tile.state !== 'off').length
  const broken = tiles.filter((tile) => tile.state === 'down' || tile.state === 'warn').length

  return (
    <OvCard label={fa ? 'اتصالات' : 'Connections'} className="flex h-full flex-col p-3.5 lg:p-4">
      <div className="flex items-center gap-2">
        <h2 className="m-0 text-[15px] font-bold leading-6 text-[var(--text-primary)]">{fa ? 'اتصالات' : 'Connections'}</h2>
        <Chip tone="ok">{fa ? `${nf.format(connected)} از ${nf.format(tiles.length)} وصل` : `${connected} of ${tiles.length} on`}</Chip>
        {broken ? <Chip tone="bad">{fa ? `${nf.format(broken)} نیاز به اقدام` : `${broken} need action`}</Chip> : null}
        <ArrowLink href="/integrations" className="ms-auto max-lg:min-h-11">{fa ? 'همه' : 'All'}</ArrowLink>
      </div>

      {shareTotal > 0 && (
        <div className="mt-2.5">
          <div className="flex items-baseline gap-2">
            <b className="text-[22px] font-bold leading-tight text-[var(--text-primary)]">{nf.format(shareTotal)}</b>
            <span className="text-[12px] text-[var(--text-muted)]">{fa ? `گفتگوی امروز از ${nf.format(shareRows.length)} اتصال` : `chats today from ${shareRows.length} apps`}</span>
          </div>
          <div className="mt-2 flex h-2 gap-[3px]" role="img" aria-label={shareRows.map((row) => `${channelLabel(row.type, lang)} ${nf.format(row.count)}`).join('، ')}>
            {shareRows.map((row, index) => (
              <i
                key={row.type}
                title={`${channelLabel(row.type, lang)} · ${nf.format(row.count)} ${fa ? 'گفتگو' : 'chats'} · ${nf.format(Math.round((row.count * 100) / shareTotal))}${fa ? '٪' : '%'}`}
                className="block min-w-[6px] first:rounded-s-[5px] last:rounded-e-[5px] rounded-[2px]"
                style={{ flex: row.count, background: SHARE_FILL[Math.min(index, SHARE_FILL.length - 1)] }}
              />
            ))}
          </div>
          <div className="mt-2 flex flex-wrap gap-x-3.5 gap-y-1 text-[12px] text-[var(--text-secondary)]">
            {shareRows.slice(0, 3).map((row, index) => (
              <span key={row.type} className="inline-flex items-center gap-1.5">
                <i className="h-2 w-2 rounded-[2.5px]" style={{ background: SHARE_FILL[index] }} />
                {channelLabel(row.type, lang)}
                <b className="font-medium text-[var(--text-muted)]">{nf.format(Math.round((row.count * 100) / shareTotal))}{fa ? '٪' : '%'}</b>
              </span>
            ))}
          </div>
        </div>
      )}

      <div className="mt-3 grid grid-cols-2 gap-2">
        {tiles.map((tile) => (
          <Link
            key={tile.key}
            href={tile.href}
            className={cn(
              'flex min-h-[54px] min-w-0 items-center gap-2 rounded-control border px-2 py-2 text-[var(--text-primary)] hover:border-[rgba(17,17,17,.22)] lg:min-h-[52px] lg:gap-2.5 lg:px-2.5',
              tile.wide && 'col-span-2',
              TILE[tile.state],
            )}
          >
            {tile.mark}
            <span className="min-w-0 flex-1">
              <b className={cn('block truncate text-[13px] leading-[18px] lg:text-[13px] lg:leading-[19px]', tile.state === 'off' && 'font-medium text-[var(--text-secondary)]')}>{tile.name}</b>
              {tile.state !== 'off' && <span className={cn('block truncate text-[12px] leading-4 lg:text-[12px] lg:leading-[17px]', DETAIL[tile.state])}>{tile.detail}</span>}
            </span>
            {tile.state === 'off' ? (
              <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center whitespace-nowrap rounded-full border border-[var(--border-default)] bg-white text-[15px] font-medium leading-none text-[var(--text-primary)] lg:h-6 lg:w-auto lg:gap-0.5 lg:px-2 lg:text-[12px]">
                <span aria-hidden>+</span>
                <span className="max-lg:sr-only">{fa ? 'وصل کنید' : 'Connect'}</span>
              </span>
            ) : (
              <span aria-hidden className={cn('box-border h-2 w-2 shrink-0 rounded-full', DOT[tile.state])} />
            )}
          </Link>
        ))}
      </div>
    </OvCard>
  )
}
