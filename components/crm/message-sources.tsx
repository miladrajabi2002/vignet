'use client'

import { useState } from 'react'
import Link from 'next/link'
import { BookOpen, ChevronDown, Package } from '@/components/ui/icons'
import { Spinner } from '@/components/ui/spinner'
import { cn } from '@/lib/utils'
import { panelName } from '@/lib/agent/parsers/digits'

type Sources = {
  agentId?: string
  products: { id: string; name: string; price: number | null; stock: number | null; active: boolean }[]
  passages: { id: string; kbId: string; kbName: string; kbType: string; excerpt: string }[]
}

/**
 * C-5 «چرا این جواب را داد؟» under an agent reply: the products and the
 * knowledge passages it was built from, each one tap away from where it can
 * be corrected.
 */
export function MessageSources({
  conversationId,
  messageId,
  fa,
  side = 'left',
}: {
  conversationId: string
  messageId: string
  fa: boolean
  /** The physical side the agent bubble sits on; the toggle hugs that edge. */
  side?: 'left' | 'right'
}) {
  const [open, setOpen] = useState(false)
  const [data, setData] = useState<Sources | null>(null)
  const [failed, setFailed] = useState(false)

  async function toggle() {
    const next = !open
    setOpen(next)
    if (!next || data) return
    setFailed(false)
    try {
      const res = await fetch(`/api/conversations/${conversationId}/messages/${messageId}/sources`)
      if (!res.ok) throw new Error(String(res.status))
      setData((await res.json()) as Sources)
    } catch {
      setFailed(true)
    }
  }

  const nf = (n: number) => n.toLocaleString(fa ? 'fa-IR' : 'en-US')
  return (
    // dir="ltr" on the wrapper makes items-start/end physical (left/right), so
    // the toggle and panel line up with the bubble whatever the locale; the
    // button and panel then carry the reading direction themselves.
    <div dir="ltr" className={cn('flex w-full max-w-xl flex-col', side === 'right' ? 'items-end' : 'items-start')}>
      <button
        type="button"
        dir={fa ? 'rtl' : 'ltr'}
        onClick={() => void toggle()}
        aria-expanded={open}
        className="inline-flex min-h-7 items-center gap-1 rounded-full px-2 text-[12px] font-semibold text-[var(--text-muted)] hover:bg-black/[0.04] hover:text-[var(--text-primary)]"
      >
        {fa ? 'چرا این جواب را داد؟' : 'Why this answer?'}
        <ChevronDown className={cn('size-3.5 transition-transform', open && 'rotate-180')} aria-hidden />
      </button>
      {open ? (
        <div dir={fa ? 'rtl' : 'ltr'} className="mt-1 w-full rounded-2xl border border-[var(--border-subtle)] bg-white p-3 text-start text-[13px] shadow-[var(--elev-1)]">
          {!data && !failed ? (
            <p className="flex items-center gap-2 text-[var(--text-muted)]"><Spinner size={16} />{fa ? 'در حال خواندن…' : 'Loading…'}</p>
          ) : failed ? (
            <p className="text-amber-800">{fa ? 'منبع‌ها خوانده نشد.' : 'Could not load the sources.'}</p>
          ) : data && !data.products.length && !data.passages.length ? (
            <p className="text-[var(--text-muted)]">{fa ? 'این جواب از محصول یا دانش خاصی نیامده؛ از دستورهای ایجنت و خود گفتگو ساخته شد.' : 'This reply did not use a product or knowledge passage; it came from the agent’s instructions and the conversation.'}</p>
          ) : data ? (
            <ul className="space-y-2">
              {data.products.map((product) => (
                <li key={product.id}>
                  <Link href={`/products/${product.id}/edit`} className="flex items-start gap-2 rounded-xl p-1.5 hover:bg-[var(--bg-surface)]">
                    <Package className="mt-0.5 size-4 shrink-0 text-[var(--text-muted)]" aria-hidden />
                    <span className="min-w-0 flex-1">
                      <span className="block font-semibold text-[var(--text-primary)]">{fa ? product.name : panelName(product.name, 'en')}</span>
                      <span className="block text-[12px] text-[var(--text-muted)]">
                        {fa ? 'محصول' : 'Product'}
                        {product.price != null ? ` · ${nf(product.price)} ${fa ? 'تومان' : 'Toman'}` : ''}
                        {product.stock != null ? ` · ${fa ? 'موجودی' : 'stock'} ${nf(product.stock)}` : ''}
                        {!product.active ? ` · ${fa ? 'غیرفعال' : 'inactive'}` : ''}
                      </span>
                    </span>
                  </Link>
                </li>
              ))}
              {data.passages.map((passage) => (
                <li key={passage.id}>
                  <Link href={data.agentId ? `/agents/${data.agentId}/knowledge` : '#'} className="flex items-start gap-2 rounded-xl p-1.5 hover:bg-[var(--bg-surface)]">
                    <BookOpen className="mt-0.5 size-4 shrink-0 text-[var(--text-muted)]" aria-hidden />
                    <span className="min-w-0 flex-1">
                      <span dir="auto" className="block text-start font-semibold text-[var(--text-primary)]">{passage.kbName}</span>
                      <span dir="auto" className="line-clamp-2 text-start block text-[12px] leading-5 text-[var(--text-muted)]">{passage.excerpt}</span>
                    </span>
                  </Link>
                </li>
              ))}
              <li className="px-1.5 text-[12px] text-[var(--text-hint)]">{fa ? 'اگر جواب غلط بود، همین‌جا محصول یا دانش را اصلاح کنید.' : 'If the reply was wrong, correct the product or the knowledge here.'}</li>
            </ul>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
