import Link from 'next/link'
import { ArrowLeft, ArrowRight, CheckCircle2, type LucideIcon } from '@/components/ui/icons'
import { cn } from '@/lib/utils'
import { LiveArrivalItem, LiveArrivalProvider } from '@/components/crm/live-arrivals'
import { Chip, OvCard } from './parts'
import { NotifyRow } from './notify-row'
import { WaitingDeck } from './waiting-deck'

export type WaitingTone = 'warn' | 'bad' | 'neutral'

export interface WaitingRow {
  key: string
  title: string
  detail: string
  href: string
  action: string
  icon: LucideIcon
  tone: WaitingTone
  /** The one dark button: the most urgent row. */
  primary?: boolean
}

const ICON_TONE: Record<WaitingTone, string> = {
  warn: 'bg-[var(--warn-soft)] text-[var(--warn-ink)]',
  bad: 'bg-[var(--danger-soft)] text-[var(--danger-ink)]',
  neutral: 'bg-[var(--bg-base)] text-[var(--text-secondary)]',
}
const DOT_TONE: Record<WaitingTone, string> = { warn: 'bg-[#d97706]', bad: 'bg-[#dc2626]', neutral: 'bg-[#c9c5bf]' }

/**
 * «چه چیزی منتظر من است؟»: each thing that needs the owner counted once,
 * most urgent first. Quieter than the hero so the hero stays the focal point.
 */
export function OverviewWaiting({
  lang,
  rows,
  talkingNow,
  idle,
}: {
  lang: 'fa' | 'en'
  rows: WaitingRow[]
  /** Open chats the agent is in right now. */
  talkingNow: number
  idle: { href: string; label: string }
}) {
  const fa = lang === 'fa'
  const nf = new Intl.NumberFormat(fa ? 'fa-IR' : 'en-US')
  const Arrow = fa ? ArrowLeft : ArrowRight
  return (
    <OvCard id="waiting" label={fa ? 'منتظر شما' : 'Waiting for you'} className="flex flex-col overflow-hidden lg:p-4">
      <div className="flex items-center gap-2 px-3.5 pb-2.5 pt-3.5 lg:px-0 lg:pb-3.5 lg:pt-0">
        <h2 className="m-0 text-[15px] font-bold leading-6 text-[var(--text-primary)] lg:text-[15px]">
          <span className="lg:hidden">{fa ? 'منتظر شما' : 'Waiting for you'}</span>
          <span className="max-lg:hidden">{fa ? 'چه چیزی منتظر من است؟' : 'What is waiting for me?'}</span>
        </h2>
        {rows.length ? <Chip tone="warn">{nf.format(rows.length)}</Chip> : null}
      </div>

      {rows.length ? (
        <>
        {/* W5: two or more things waiting are a deck on phones. */}
        {rows.length > 1 && (
          <div className="lg:hidden">
            <WaitingDeck lang={lang} rows={rows.map(({ key, title, detail, href, action, tone, primary }) => ({ key, title, detail, href, action, tone, primary }))} />
          </div>
        )}
        {/* OV-x2: a new row comes in with the inbox's own entrance. */}
        <LiveArrivalProvider ids={rows.map((row) => row.key)}>
        <ul className={cn('m-0 list-none p-0', rows.length > 1 && 'max-lg:hidden')}>
          {rows.map((row) => {
            const Icon = row.icon
            return (
              <li key={row.key}>
                <LiveArrivalItem itemId={row.key}>
                <Link href={row.href} className="group flex min-h-14 items-center gap-2.5 border-t border-[var(--border-subtle)] px-3.5 py-1.5 text-[var(--text-primary)] lg:min-h-[66px] lg:px-0 lg:py-3">
                  <span aria-hidden className={cn('h-2 w-2 shrink-0 rounded-full lg:hidden', DOT_TONE[row.tone])} />
                  <span aria-hidden className={cn('grid h-8 w-8 shrink-0 place-items-center rounded-chip max-lg:hidden', ICON_TONE[row.tone])}>
                    <Icon className="h-4 w-4" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <b className="block truncate text-[13px] leading-[21px] lg:leading-[22px]">{row.title}</b>
                    <span className="block truncate text-[12px] leading-[19px] text-[var(--text-muted)]">{row.detail}</span>
                  </span>
                  {row.primary ? (
                    <span className="inline-flex min-h-[34px] shrink-0 items-center rounded-chip bg-black px-3 text-[13px] font-bold text-white group-hover:bg-black max-lg:hidden">{row.action}</span>
                  ) : (
                    <span className="shrink-0 whitespace-nowrap text-[13px] font-bold max-lg:hidden">{row.action} <Arrow aria-hidden className="inline h-3 w-3" /></span>
                  )}
                  {/* OV-B2: phones get the action's own word too («جواب»), not a bare arrow. */}
                  <span className={cn('inline-flex min-h-10 shrink-0 items-center rounded-chip px-3.5 text-[13px] font-bold lg:hidden', row.primary ? 'bg-black text-white' : 'bg-[var(--bg-hover)] text-[var(--text-primary)]')}>
                    {row.action}
                  </span>
                </Link>
                </LiveArrivalItem>
              </li>
            )
          })}
        </ul>
        </LiveArrivalProvider>
        </>
      ) : (
        // One inset per card: the empty state sits on the card itself, so the
        // notifications callout below is the only filled block.
        <div className="px-3.5 pb-3.5 pt-1 lg:px-0 lg:pb-1 lg:pt-0">
          <p className="m-0 flex items-center gap-2 text-[15px] font-bold text-[var(--text-primary)]">
            <CheckCircle2 aria-hidden className="h-5 w-5 shrink-0 text-[var(--ok)]" />
            {fa ? 'چیزی منتظر شما نیست.' : 'Nothing is waiting for you.'}
          </p>
          <p className="mb-0 mt-1 ps-7 text-[13px] leading-6 text-[var(--text-muted)]">
            {fa ? 'ایجنت به بقیهٔ گفتگوها جواب می‌دهد و هر چه به شما نیاز داشته باشد همین‌جا می‌آید.' : 'The agent is answering the rest; anything that needs you shows up here.'}
          </p>
          <Link href={idle.href} className="ui-link-go mt-2 ms-7 w-fit"><span>{idle.label}</span><Arrow aria-hidden className="h-3.5 w-3.5" /></Link>
        </div>
      )}

      {/* With nothing waiting the empty state already says the agent has the
          rest; the strip only returns when it adds a count. */}
      {rows.length || talkingNow > 0 ? (
      <p className="m-0 mt-auto flex min-h-10 items-center gap-2 border-t border-[var(--border-subtle)] text-[13px] leading-5 text-[var(--text-secondary)] max-lg:hidden">
        <span aria-hidden className="h-2 w-2 shrink-0 rounded-full bg-[#8a6300]" />
        {talkingNow > 0
          ? (fa ? `بقیه دست ایجنت است؛ الان با ${nf.format(talkingNow)} نفر حرف می‌زند` : `The rest is with the agent; it is talking to ${talkingNow} people now`)
          : (fa ? 'بقیه دست ایجنت است' : 'The rest is with the agent')}
      </p>
      ) : null}
      <NotifyRow lang={lang} />
    </OvCard>
  )
}
