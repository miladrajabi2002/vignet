import Link from 'next/link'
import { Fragment, type ReactNode } from 'react'
import { Download, LayoutDashboard, MessagesSquare } from 'lucide-react'
import { cn } from '@/lib/utils'
import { LiveDot } from '@/components/dashboard/page-header'

/** One clause of the header sentence; `strong` parts are bold, `tone` colours them. */
export type SentencePart = { text: string; strong?: boolean; tone?: 'warn' | 'bad'; href?: string }

const TONE = { warn: 'text-[var(--warn-ink)]', bad: 'text-[var(--danger-ink)]' }

export type OverviewRange = 'd' | 'w' | 'm'

/**
 * The overview's head (artifact «پنل طلایی» · note 6): the ink tile, a
 * greeting for the hour and one sentence built from real counts (a clause
 * with a zero is left out), the day after it. On the end: the period the
 * numbers below cover, an export of that period and «تست ایجنت».
 */
export function OverviewHeader({
  lang,
  date,
  sentence,
  greeting,
  range,
  agentHref,
}: {
  lang: 'fa' | 'en'
  date: string
  sentence: SentencePart[][]
  greeting: string
  range: OverviewRange
  agentHref?: string
}) {
  const fa = lang === 'fa'
  const ranges: Array<[OverviewRange, string]> = [['d', fa ? 'امروز' : 'Today'], ['w', fa ? 'هفته' : 'Week'], ['m', fa ? 'ماه' : 'Month']]
  return (
    <header className="pageh mb-0">
      <span className="pageh-tile"><LayoutDashboard aria-hidden="true" /></span>
      <div className="pageh-main">
        <div className="pageh-ttl">
          <h1>{greeting}</h1>
          <LiveDot label={fa ? 'به‌روزرسانی زنده' : 'Live updates'} />
        </div>
        <p className="pageh-sub">
          {sentence.map((clause, index) => (
            <Fragment key={index}>
              {index ? <span aria-hidden="true"> · </span> : null}
              {clause.map((part, partIndex) => <Part key={partIndex} part={part} />)}
            </Fragment>
          ))}
          {sentence.length ? <span aria-hidden="true"> · </span> : null}
          <span>{date}</span>
        </p>
      </div>
      <div className="pageh-acts">
        <nav aria-label={fa ? 'بازهٔ اعداد' : 'Period'} className="ui-seg grid-flow-col max-sm:hidden">
          {ranges.map(([key, label]) => (
            <Link key={key} href={key === 'd' ? '/overview' : `/overview?range=${key}`} scroll={false} aria-current={range === key ? 'page' : undefined} className="ui-seg-tab min-h-8 px-3.5 text-[12.5px]">
              {label}
            </Link>
          ))}
        </nav>
        <a href={`/api/dashboard/overview-export?range=${range}`} className="inline-flex h-[2.375rem] items-center gap-1.5 rounded-full border border-[var(--border-default)] bg-[var(--bg-elevated)] px-3.5 text-[13px] font-medium text-[var(--text-primary)] shadow-[var(--shadow-xs)] hover:bg-[var(--bg-hover)] max-sm:hidden" download>
          <Download className="h-4 w-4" aria-hidden="true" />{fa ? 'خروجی' : 'Export'}
        </a>
        {agentHref && (
          <Link href={`${agentHref}#test`} className="inline-flex min-h-[2.375rem] items-center gap-1.5 rounded-full bg-black px-4 text-[13px] font-bold text-white shadow-[var(--shadow-control)] transition-opacity hover:opacity-90 max-sm:hidden">
            <MessagesSquare className="h-4 w-4" aria-hidden="true" />{fa ? 'تست ایجنت' : 'Test the agent'}
          </Link>
        )}
      </div>
    </header>
  )
}

function Part({ part }: { part: SentencePart }): ReactNode {
  const className = cn(part.strong && 'font-bold', part.strong && !part.tone && 'text-[var(--text-primary)]', part.tone && TONE[part.tone])
  if (part.href) {
    return <Link href={part.href} className={cn(className, 'underline decoration-1 underline-offset-[3px]')}>{part.text}</Link>
  }
  return part.strong || part.tone ? <b className={className}>{part.text}</b> : <>{part.text}</>
}
