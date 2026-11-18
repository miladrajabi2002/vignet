'use client'

import { useState } from 'react'
import { BankCardFace } from '@/components/payments/bank-card'
import type { GatewayWeekCard } from '@/lib/payments/card/dashboard'
import { ArrowLink, Chip } from './parts'

function shortMoney(value: number, fa: boolean) {
  const nf = new Intl.NumberFormat(fa ? 'fa-IR' : 'en-US', { maximumFractionDigits: 2 })
  if (value >= 1_000_000) return `${nf.format(value / 1_000_000)}${fa ? ' میلیون' : 'M'}`
  if (value >= 1_000) return `${nf.format(Math.round(value / 1_000))}${fa ? ' هزار' : 'K'}`
  return nf.format(value)
}

/**
 * «کارت‌های شما»: the live gateway's active cards as a stack (tap to
 * bring the next one forward). The card sits at a real card's size
 * (300px wide ≈ a physical card held at reading distance), and right
 * under it — in a small box exactly as wide as the card — is what the
 * front card took today.
 */
export function ReceivingCards({ lang, cards }: { lang: 'fa' | 'en'; cards: GatewayWeekCard[] }) {
  const fa = lang === 'fa'
  const nf = new Intl.NumberFormat(fa ? 'fa-IR' : 'en-US')
  const [front, setFront] = useState(0)
  const stack = cards.slice(0, 3)
  const current = cards[front] ?? cards[0]

  return (
    <section aria-label={fa ? 'کارت‌های شما' : 'Your cards'} className="min-w-0 overflow-hidden rounded-[18px] border border-[var(--border-subtle)] bg-white lg:px-[18px] lg:py-4">
      <div className="flex items-center gap-2 px-3.5 pt-3.5 lg:p-0">
        <h2 className="m-0 text-[15.5px] font-bold leading-6 text-[var(--text-primary)]">{fa ? 'کارت‌های شما' : 'Your cards'}</h2>
        <Chip tone="ok">{fa ? `${nf.format(cards.length)} فعال` : `${cards.length} active`}</Chip>
        <ArrowLink href="/payments/cards" className="ms-auto max-lg:min-h-11">{fa ? 'مدیریت' : 'Manage'}</ArrowLink>
      </div>
      <div className="px-3.5 pb-3.5 lg:mt-[22px] lg:p-0">
        <div className="mx-auto mt-5 w-[300px] max-w-full lg:mt-0">
          <button
            type="button"
            onClick={() => setFront((index) => (index + 1) % stack.length)}
            disabled={stack.length < 2}
            aria-label={fa ? 'کارت بعدی' : 'Next card'}
            className="relative block aspect-[1.586] w-full border-0 bg-transparent p-0 disabled:cursor-default"
          >
            {stack.map((card, index) => {
              const isFront = index === front
              return (
                <span
                  key={card.id}
                  aria-hidden={!isFront}
                  className="absolute inset-0 transition-transform duration-[450ms] ease-[cubic-bezier(.2,.8,.2,1)] motion-reduce:transition-none"
                  style={{ transform: isFront ? 'none' : 'translateY(-10px) scale(0.94)', zIndex: isFront ? 2 : 1 }}
                >
                  <BankCardFace bankKey={card.bankKey} pan={card.pan} holder={card.holder} lang={lang} size="sm" />
                </span>
              )
            })}
          </button>
          {current ? (
            <div className="mt-2.5 flex items-center justify-between gap-2.5 rounded-[12px] border border-[rgba(17,17,17,.06)] bg-[#f7f7f5] px-3 py-2 text-[12px]">
              <span className="whitespace-nowrap text-[var(--text-muted)]">{fa ? 'دریافت امروز' : 'Today'}</span>
              <b className="whitespace-nowrap tabular-nums text-[12.5px]">{shortMoney(current.today, fa)}</b>
            </div>
          ) : null}
          {stack.length > 1 ? (
            <p className="m-0 mt-1.5 text-center text-[11px] leading-4 text-[var(--text-muted)]">
              {fa ? 'برای دیدن کارت بعدی، روی کارت کلیک کنید.' : 'Click the card to bring the next one forward.'}
            </p>
          ) : null}
        </div>
      </div>
    </section>
  )
}
