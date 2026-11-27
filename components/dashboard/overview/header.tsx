import Link from 'next/link'
import { Fragment, type ReactNode } from 'react'
import { cn } from '@/lib/utils'
import { LiveDot } from '@/components/dashboard/page-header'

/** One clause of the header sentence; `strong` parts are bold, `tone` colours them. */
export type SentencePart = { text: string; strong?: boolean; tone?: 'warn' | 'bad'; href?: string }

const TONE = { warn: 'text-[var(--warn-ink)]', bad: 'text-[var(--danger-ink)]' }

/**
 * «نمای کلی» with the day and one sentence about today built from real
 * counts (a clause with a zero is left out).
 */
export function OverviewHeader({
  lang,
  date,
  sentence,
}: {
  lang: 'fa' | 'en'
  date: string
  sentence: SentencePart[][]
}) {
  const fa = lang === 'fa'
  return (
    <header className="min-w-0 px-0.5 pb-1.5 pt-1">
      <div className="flex items-baseline gap-2.5">
        <h1 className="m-0 text-[20px] font-bold leading-[30px] text-[var(--text-primary)] lg:text-[22px] lg:leading-[34px]">{fa ? 'نمای کلی' : 'Overview'}<LiveDot label={fa ? 'به‌روزرسانی زنده' : 'Live updates'} className="ms-2" /></h1>
        <span className="text-[12.5px] text-[var(--text-muted)]">{date}</span>
      </div>
      {sentence.length ? (
        <p className="mb-0 mt-1 text-[13.5px] leading-6 text-[var(--text-secondary)] lg:mt-0.5 lg:text-[14.5px] lg:leading-[26px]">
          {sentence.map((clause, index) => (
            <Fragment key={index}>
              {index ? ' ' : null}
              {clause.map((part, partIndex) => <Part key={partIndex} part={part} />)}
            </Fragment>
          ))}
        </p>
      ) : null}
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
