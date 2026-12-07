'use client'

import Link from 'next/link'
import { useState } from 'react'
import type { FeedCategory, FeedKind } from '@/lib/dashboard/overview'
import { SegmentIndicator } from '@/components/ui/segment-indicator'
import { cn } from '@/lib/utils'
import type { FeedItem } from './activity-feed'
import { ArrowLink } from './parts'

/** The dot of each event on the rail. */
const NODE: Record<FeedKind, string> = {
  handoff: 'bg-[#d97706]',
  agent: 'bg-[#8a6300]',
  done: 'bg-[#15803d]',
  pay: 'bg-[#15803d]',
  order: 'bg-black',
  cal: 'bg-black',
  calOff: 'bg-[#dc2626]',
  course: 'bg-black',
  alert: 'bg-[#dc2626]',
}

type Filter = 'all' | FeedCategory

const LIMIT = 4

/**
 * «چه گذشت» inside the hero: under the business's own rows, the latest
 * events on the same rail, newest first, with a filter for chats and sales.
 * Capped so the hero stays as tall as «منتظر من» beside it.
 */
export function HeroRecent({ lang, items, saleLabel, saleLink }: {
  lang: 'fa' | 'en'
  items: FeedItem[]
  saleLabel: string
  /** Where the rest of the sales go (orders, calendar, courses); none hides the link on that filter. */
  saleLink?: { href: string; label: string }
}) {
  const fa = lang === 'fa'
  const [filter, setFilter] = useState<Filter>('all')
  // Only a switch fades the list in; the first paint shows it as is.
  const [switched, setSwitched] = useState(false)
  const pick = (next: Filter) => {
    setFilter(next)
    setSwitched(true)
  }
  const matching = items.filter((item) => filter === 'all' || item.cat === filter)
  const shown = matching.slice(0, LIMIT)
  // «See the rest» follows the filter: sales go to their own list, the rest to the inbox.
  const more = filter === 'sale' ? saleLink : { href: '/conversations', label: fa ? 'همهٔ گفتگوها' : 'All chats' }
  const filters: { key: Filter; label: string }[] = [
    { key: 'all', label: fa ? 'همه' : 'All' },
    { key: 'chat', label: fa ? 'گفتگو' : 'Chats' },
    { key: 'sale', label: saleLabel },
  ]
  const today = items[0]?.day
  return (
    <div className="mt-3">
      <div className="grid min-h-9 grid-cols-[42px_12px_minmax(0,1fr)] items-center gap-x-2 lg:grid-cols-[48px_12px_minmax(0,1fr)] lg:gap-x-2.5 lg:px-1">
        <span />
        <span aria-hidden className="mx-auto h-[9px] w-[9px] rounded-full bg-[#8a6300] shadow-[0_0_0_4px_var(--signal-soft)]" />
        <span className="flex min-w-0 items-center gap-2.5">
        <h3 className="m-0 whitespace-nowrap text-[12.5px] font-bold text-[var(--signal-strong)]">{fa ? 'چه گذشت' : 'What happened'}</h3>
        <span aria-hidden className="h-px flex-1 border-t border-dashed border-[rgba(138,99,0,.4)]" />
        <div role="group" aria-label={fa ? 'فیلتر رویدادها' : 'Filter events'} className="relative flex shrink-0 gap-0.5 rounded-[10px] bg-[var(--bg-hover)] p-[3px]">
          {filters.map((option) => (
            <button
              key={option.key}
              type="button"
              aria-pressed={filter === option.key}
              onClick={() => pick(option.key)}
              className="min-h-8 rounded-lg border-0 bg-transparent px-2.5 text-[12px] font-bold text-[var(--text-secondary)] aria-pressed:bg-white aria-pressed:text-[var(--text-primary)] aria-pressed:shadow-[0_1px_2px_rgba(0,0,0,.06)] lg:min-h-0 lg:py-[3px]"
            >
              {option.label}
            </button>
          ))}
          <SegmentIndicator items="button" className="!rounded-lg !bg-white !shadow-[0_1px_2px_rgba(0,0,0,.06)]" />
        </div>
        </span>
      </div>

      <div key={filter} className={switched ? 'agent-tab-fade' : undefined}>
      {shown.length ? (
        <div className="mt-1">
          {shown.map((item) => (
            <Link
              key={item.key}
              href={item.href}
              className="grid min-h-[52px] grid-cols-[42px_12px_minmax(0,1fr)] gap-x-2 rounded-xl text-[var(--text-primary)] hover:bg-[var(--bg-surface)] lg:grid-cols-[48px_12px_minmax(0,1fr)_auto] lg:gap-x-2.5 lg:px-1"
            >
              <span className="whitespace-nowrap pt-2.5 text-[12px] leading-4 tabular-nums text-[var(--text-muted)]">
                {item.time}
                {item.day !== today ? <span className="block text-[10.5px] leading-[14px]">{item.day}</span> : null}
              </span>
              <span className="relative flex justify-center">
                <span aria-hidden className="absolute inset-y-0 w-px bg-[rgba(17,17,17,.1)]" />
                <span aria-hidden className={cn('relative mt-[13px] h-[9px] w-[9px] rounded-full shadow-[0_0_0_3px_#fff]', NODE[item.kind])} />
              </span>
              <span className="min-w-0 border-b border-[rgba(17,17,17,.05)] py-2 text-[13px] leading-5">
                <span className="block truncate"><b>{item.who}</b> {item.text}</span>
                {item.meta ? <span className="block truncate text-[12px] leading-[18px] text-[var(--text-muted)]">{item.meta}</span> : null}
              </span>
              {item.action ? <span className="hidden items-center border-b border-[rgba(17,17,17,.05)] text-[12.5px] font-bold lg:flex">{item.action} {fa ? '←' : '→'}</span> : <span className="max-lg:hidden" />}
            </Link>
          ))}
        </div>
      ) : (
        <p className="m-0 mt-1 rounded-xl bg-[var(--bg-surface)] px-3.5 py-3 text-[12.5px] text-[var(--text-muted)]">
          {filter === 'all'
            ? (fa ? 'در سه روز اخیر اتفاقی نیفتاده.' : 'Nothing happened in the last three days.')
            : (fa ? 'در این دسته رویدادی نیست.' : 'Nothing in this category.')}
        </p>
      )}
      </div>

      {more && matching.length > LIMIT ? (
        <div className="mt-1 flex justify-end">
          <ArrowLink href={more.href} className="max-lg:min-h-11">{more.label}</ArrowLink>
        </div>
      ) : null}
    </div>
  )
}
