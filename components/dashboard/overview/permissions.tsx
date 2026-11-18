import Link from 'next/link'
import { Check, ChevronDown } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Chip, OvCard } from './parts'
import styles from './overview.module.css'

export interface Permission {
  key: string
  label: string
  sub: string
  /** 'on' | 'off' are agent switches; 'always' cannot be turned off. */
  state: 'on' | 'off' | 'always'
  /** An opt-in extra (billed, or a choice of how to sell): off is not a warning. */
  optional?: boolean
  href: string
}

/**
 * «دسترسی‌هایی که ایجنت لازم دارد»: the agent's real switches for this kind
 * of business, the switched-off ones first; each opens its setting. Phones
 * show only what is off and fold the rest.
 */
export function Permissions({ lang, items }: { lang: 'fa' | 'en'; items: Permission[] }) {
  const fa = lang === 'fa'
  const nf = new Intl.NumberFormat(fa ? 'fa-IR' : 'en-US')
  const missing = (item: Permission) => item.state === 'off' && !item.optional
  const sorted = [...items].sort((a, b) => Number(missing(b)) - Number(missing(a)))
  const off = sorted.filter(missing)
  const on = sorted.filter((item) => !missing(item))
  const onCount = items.filter((item) => item.state !== 'off').length
  const chip = fa ? `${nf.format(onCount)} از ${nf.format(items.length)} روشن` : `${onCount} of ${items.length} on`
  return (
    <OvCard label={fa ? 'دسترسی‌های ایجنت' : 'Agent permissions'} className="overflow-hidden lg:px-5 lg:py-[18px]">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3.5 pb-2.5 pt-3.5 lg:p-0">
        <h2 className="m-0 text-[15.5px] font-bold leading-6 text-[var(--text-primary)]">
          <span className="lg:hidden">{fa ? 'دسترسی‌های ایجنت' : 'Agent permissions'}</span>
          <span className="max-lg:hidden">{fa ? 'دسترسی‌هایی که ایجنت لازم دارد' : 'What the agent is allowed to do'}</span>
        </h2>
        <Chip tone="neutral">{chip}</Chip>
      </div>

      <div className="mt-3.5 grid grid-cols-1 gap-2 max-lg:hidden">
        {sorted.map((item) => <PermissionRow key={item.key} item={item} lang={lang} boxed />)}
      </div>

      <div className="lg:hidden">
        {off.map((item) => <PermissionRow key={item.key} item={item} lang={lang} />)}
        {on.length ? (
          <details className="group border-t border-[rgba(17,17,17,.055)]">
            <summary className="flex min-h-12 cursor-pointer list-none items-center justify-center gap-1.5 bg-[#fafaf9] text-[12.5px] font-bold text-[var(--text-secondary)] [&::-webkit-details-marker]:hidden">
              {off.length
                ? (fa ? `${nf.format(on.length)} دسترسی دیگر` : `${on.length} more`)
                : (fa ? `دیدن ${nf.format(on.length)} دسترسی` : `See all ${on.length}`)}
              <ChevronDown aria-hidden className="h-3.5 w-3.5 transition-transform group-open:rotate-180" />
            </summary>
            {on.map((item) => <PermissionRow key={item.key} item={item} lang={lang} />)}
          </details>
        ) : null}
      </div>
    </OvCard>
  )
}

function PermissionRow({ item, lang, boxed }: { item: Permission; lang: 'fa' | 'en'; boxed?: boolean }) {
  const off = item.state === 'off'
  const warn = off && !item.optional
  return (
    <Link
      href={item.href}
      dir={lang === 'fa' ? 'rtl' : 'ltr'}
      className={cn(
        'group flex items-center gap-2.5 text-[var(--text-primary)]',
        boxed
          ? cn('min-h-[52px] rounded-[13px] border border-[var(--border-subtle)] bg-white px-3 py-2 hover:border-[rgba(17,17,17,.22)] hover:bg-[#fafaf9]', warn && 'border-dashed')
          : 'min-h-14 border-t border-[rgba(17,17,17,.055)] px-3.5 py-1.5',
      )}
    >
      {item.state === 'always' ? (
        <span aria-hidden className="grid h-[18px] w-[30px] shrink-0 place-items-center rounded-[9px] bg-[var(--ok-soft)] text-[var(--ok-ink)]"><Check className="h-3 w-3" strokeWidth={3} /></span>
      ) : (
        <span aria-hidden className={cn(styles.switch, off && styles.switchOff)} />
      )}
      <span className="min-w-0 flex-1">
        <b className="block text-[13px] leading-5">{item.label}</b>
        <span className={cn('block truncate text-[12px]', warn ? 'text-[var(--warn-ink)]' : 'text-[var(--text-muted)]')}>{item.sub}</span>
      </span>
      <span aria-hidden className="text-[var(--text-muted)] transition-transform group-hover:-translate-x-0.5 group-hover:text-[var(--text-primary)] ltr:group-hover:translate-x-0.5">{lang === 'fa' ? '‹' : '›'}</span>
      <span className="sr-only">{off ? (lang === 'fa' ? 'خاموش' : 'off') : (lang === 'fa' ? 'روشن' : 'on')}</span>
    </Link>
  )
}
