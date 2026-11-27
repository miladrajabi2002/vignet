'use client'

import { useState } from 'react'
import Link from 'next/link'
import { BankCardFace } from '@/components/payments/bank-card'
import type { GatewayWeekCard } from '@/lib/payments/card/dashboard'
import { ArrowLink } from './parts'

function shortMoney(value: number, fa: boolean) {
  const nf = new Intl.NumberFormat(fa ? 'fa-IR' : 'en-US', { maximumFractionDigits: 2 })
  if (value >= 1_000_000) return `${nf.format(value / 1_000_000)}${fa ? ' میلیون' : 'M'}`
  if (value >= 1_000) return `${nf.format(Math.round(value / 1_000))}${fa ? ' هزار' : 'K'}`
  return nf.format(value)
}

/** How far each card behind the front one rises and shrinks. */
const PEEK_PX = 9
const PEEK_SCALE = 0.05
const MAX_STACK = 3

export type IdleCard = { bankKey: string; pan: string; holder: string | null }

/**
 * «کارت‌های شما» as nothing but the card itself: no panel around it. The
 * live gateway's active cards sit stacked, the ones behind peeking above the
 * front one; a click brings the next card forward. One plain line under the
 * card, as wide as it, says what the front card took today.
 *
 * With the gateway off (or no card switched on) the same spot shows a
 * greyed-out card that leads to the gateway's page.
 */
export function ReceivingCards({ lang, cards, idle }: { lang: 'fa' | 'en'; cards: GatewayWeekCard[]; idle?: IdleCard | null }) {
  const fa = lang === 'fa'
  const [front, setFront] = useState(0)
  const stack = cards.slice(0, MAX_STACK)

  if (!stack.length) return <InactiveCard lang={lang} card={idle ?? null} />

  const current = stack[front] ?? stack[0]
  const many = stack.length > 1

  return (
    <section aria-label={fa ? 'کارت‌های شما' : 'Your cards'} className="mx-auto w-[300px] max-w-full lg:mx-0">
      <div style={{ paddingTop: many ? (stack.length - 1) * PEEK_PX : 0 }}>
        <button
          type="button"
          onClick={() => setFront((index) => (index + 1) % stack.length)}
          disabled={!many}
          aria-label={fa ? 'کارت بعدی' : 'Next card'}
          title={many ? (fa ? 'کارت بعدی' : 'Next card') : undefined}
          className="group relative block aspect-[1.586] w-full rounded-[14px] border-0 bg-transparent p-0 outline-none focus-visible:ring-2 focus-visible:ring-[var(--text-primary)] focus-visible:ring-offset-2 disabled:cursor-default"
        >
          {stack.map((card, index) => {
            const depth = (index - front + stack.length) % stack.length
            return (
              <span
                key={card.id}
                aria-hidden={depth !== 0}
                className="absolute inset-0 origin-top transition-[transform,filter] duration-[450ms] ease-[cubic-bezier(.2,.8,.2,1)] motion-reduce:transition-none"
                style={{
                  transform: depth ? `translateY(-${depth * PEEK_PX}px) scale(${1 - depth * PEEK_SCALE})` : undefined,
                  filter: depth ? `brightness(${1 - depth * 0.08})` : undefined,
                  zIndex: MAX_STACK - depth,
                }}
              >
                <BankCardFace bankKey={card.bankKey} pan={card.pan} holder={card.holder} lang={lang} size="sm" />
              </span>
            )
          })}
        </button>
      </div>
      <div className="mt-2 flex items-center justify-between gap-3 px-1 text-[12px] leading-5">
        <span className="min-w-0 truncate text-[var(--text-muted)]">
          {fa ? 'دریافت امروز' : 'Today'}
          <b className="ms-1.5 font-bold tabular-nums text-[var(--text-primary)]">{shortMoney(current.today, fa)}</b>
          {current.today ? <span className="ms-1">{fa ? 'تومان' : 'IRT'}</span> : null}
        </span>
        <ArrowLink href="/payments/cards" className="min-h-0 text-[12px]">{fa ? 'مدیریت' : 'Manage'}</ArrowLink>
      </div>
    </section>
  )
}

/** The gateway is off or has no card switched on: a greyed card that opens the gateway's page. */
function InactiveCard({ lang, card }: { lang: 'fa' | 'en'; card: IdleCard | null }) {
  const fa = lang === 'fa'
  return (
    <section aria-label={fa ? 'کارت‌های شما' : 'Your cards'} className="mx-auto w-[300px] max-w-full lg:mx-0">
      <Link
        href="/payments"
        aria-label={fa ? 'فعال‌سازی درگاه پرداخت' : 'Turn on the payment gateway'}
        className="group relative block rounded-[14px] outline-none focus-visible:ring-2 focus-visible:ring-[var(--text-primary)] focus-visible:ring-offset-2"
      >
        <BankCardFace
          bankKey={card?.bankKey ?? 'unknown'}
          pan={card?.pan ?? '•••• •••• •••• ••••'}
          holder={card?.holder ?? null}
          lang={lang}
          size="sm"
          muted
          className="transition-[filter,opacity] duration-300 group-hover:opacity-75"
        />
        <span className="absolute inset-0 grid place-items-center">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/90 px-3.5 py-1.5 text-[12px] font-bold text-[var(--text-primary)] shadow-[0_1px_2px_rgba(17,17,17,.12),0_6px_16px_-8px_rgba(17,17,17,.4)] backdrop-blur transition-transform duration-200 group-hover:scale-[1.03] motion-reduce:transition-none">
            {fa ? 'فعال‌سازی درگاه' : 'Turn on gateway'}
            <span aria-hidden className="rtl:inline ltr:hidden">←</span>
            <span aria-hidden className="rtl:hidden ltr:inline">→</span>
          </span>
        </span>
      </Link>
      <p className="m-0 mt-2 px-1 text-[12px] leading-5 text-[var(--text-muted)]">
        {fa ? 'درگاه پرداخت غیرفعال است' : 'Payment gateway is off'}
      </p>
    </section>
  )
}
