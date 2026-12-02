'use client'

import Link from 'next/link'
import { useState } from 'react'
import { AlertTriangle, BookOpen, CalendarDays, CalendarX2, Check, CreditCard, MessageCircle, Package, type LucideIcon } from 'lucide-react'
import type { FeedCategory, FeedKind } from '@/lib/dashboard/overview'
import { ArrowLink, OvCard } from './parts'

/** A feed event with its day group and clock already formatted on the server. */
export interface FeedItem {
  key: string
  cat: FeedCategory
  kind: FeedKind
  day: string
  time: string
  who: string
  text: string
  meta: string
  href: string
  action: string | null
}

const KIND: Record<FeedKind, { icon: LucideIcon; className: string }> = {
  handoff: { icon: MessageCircle, className: 'bg-[var(--warn-soft)] text-[var(--warn-ink)]' },
  agent: { icon: MessageCircle, className: 'bg-[var(--signal-soft)] text-[var(--signal-strong)]' },
  done: { icon: Check, className: 'bg-[var(--ok-soft)] text-[var(--ok-ink)]' },
  pay: { icon: CreditCard, className: 'bg-[var(--ok-soft)] text-[var(--ok-ink)]' },
  order: { icon: Package, className: 'bg-black text-white' },
  cal: { icon: CalendarDays, className: 'bg-black text-white' },
  calOff: { icon: CalendarX2, className: 'bg-[var(--bg-hover)] text-[var(--text-secondary)]' },
  course: { icon: BookOpen, className: 'bg-black text-white' },
  alert: { icon: AlertTriangle, className: 'bg-[var(--danger-soft)] text-[var(--danger-ink)]' },
}

type Filter = 'all' | FeedCategory

/**
 * «چه گذشت»: the last three days, newest first, grouped by day, with a
 * filter for chats and sales (payments, bookings, orders, sign-ups).
 */
export function ActivityFeed({ lang, items, saleLabel }: { lang: 'fa' | 'en'; items: FeedItem[]; saleLabel: string }) {
  const fa = lang === 'fa'
  const [filter, setFilter] = useState<Filter>('all')
  const shown = items.filter((item) => filter === 'all' || item.cat === filter)
  const groups: { day: string; items: FeedItem[] }[] = []
  for (const item of shown) {
    const last = groups[groups.length - 1]
    if (last && last.day === item.day) last.items.push(item)
    else groups.push({ day: item.day, items: [item] })
  }
  const filters: { key: Filter; label: string }[] = [
    { key: 'all', label: fa ? 'همه' : 'All' },
    { key: 'chat', label: fa ? 'گفتگو' : 'Chats' },
    { key: 'sale', label: saleLabel },
  ]

  return (
    <OvCard label={fa ? 'چه گذشت' : 'What happened'} className="overflow-hidden lg:px-5 lg:pb-2.5 lg:pt-[18px]">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3.5 pb-2 pt-3.5 lg:p-0">
        <h2 className="m-0 text-[15.5px] font-bold leading-6 text-[var(--text-primary)]">{fa ? 'چه گذشت' : 'What happened'}</h2>
        <div className="max-lg:order-last max-lg:w-full max-lg:overflow-x-auto">
          <div role="group" aria-label={fa ? 'فیلتر رویدادها' : 'Filter events'} className="flex w-max gap-0.5 rounded-[10px] bg-[var(--bg-hover)] p-[3px]">
            {filters.map((option) => (
              <button
                key={option.key}
                type="button"
                aria-pressed={filter === option.key}
                onClick={() => setFilter(option.key)}
                className="min-h-9 rounded-lg border-0 bg-transparent px-3 text-[12.5px] font-bold text-[var(--text-secondary)] aria-pressed:bg-white aria-pressed:text-[var(--text-primary)] aria-pressed:shadow-[0_1px_2px_rgba(0,0,0,.06)] lg:min-h-0 lg:px-2.5 lg:py-[3px] lg:text-[12px]"
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>
        <ArrowLink href="/conversations" className="ms-auto max-lg:hidden">{fa ? 'همهٔ گفتگوها' : 'All chats'}</ArrowLink>
      </div>

      {groups.length ? groups.map((group) => (
        <div key={group.day}>
          <p className="mx-3.5 mb-0.5 mt-2.5 text-[12px] font-bold text-[var(--text-muted)] lg:mx-0 lg:mt-3.5">{group.day}</p>
          {group.items.map((item) => {
            const kind = KIND[item.kind]
            const Icon = kind.icon
            return (
              <Link key={item.key} href={item.href} className="flex min-h-14 items-start gap-2.5 border-t border-[rgba(17,17,17,.055)] px-3.5 py-2.5 text-[var(--text-primary)] hover:bg-[var(--bg-surface)] lg:min-h-[50px] lg:items-center lg:gap-3 lg:px-0 lg:py-[7px]">
                <span className="w-11 shrink-0 text-[12px] text-[var(--text-muted)] max-lg:hidden">{item.time}</span>
                <span aria-hidden className={`grid h-[26px] w-[26px] shrink-0 place-items-center rounded-lg lg:h-7 lg:w-7 lg:rounded-[9px] ${kind.className}`}>
                  <Icon className="h-3.5 w-3.5" />
                </span>
                <span className="min-w-0 flex-1 text-[13px] leading-5 lg:text-[13.5px] lg:leading-[21px]">
                  <b>{item.who}</b> {item.text}
                  {item.meta ? <span className="block truncate text-[12px] leading-[18px] text-[var(--text-muted)] lg:leading-[19px]">{item.meta}</span> : null}
                </span>
                <span className="shrink-0 text-[11.5px] leading-5 text-[var(--text-muted)] lg:hidden">{item.time}</span>
                {item.action ? <span className="inline-flex min-h-[34px] shrink-0 items-center rounded-[10px] border border-[rgba(17,17,17,.1)] bg-white px-3 text-[12.5px] font-bold max-lg:hidden">{item.action}</span> : null}
              </Link>
            )
          })}
        </div>
      )) : (
        <p className="mx-3.5 mb-3.5 mt-2 rounded-xl bg-[var(--bg-base)] px-4 py-5 text-[13px] text-[var(--text-muted)] lg:mx-0 lg:mb-2 lg:mt-3.5">
          {filter === 'all'
            ? (fa ? 'در سه روز اخیر اتفاقی نیفتاده.' : 'Nothing happened in the last three days.')
            : (fa ? 'در این دسته رویدادی نیست.' : 'Nothing in this category.')}
        </p>
      )}
    </OvCard>
  )
}
