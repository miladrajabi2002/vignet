import { ChevronDown } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Chip, OvCard } from './parts'

export interface Permission {
  key: string
  label: string
  sub: string
  enabled: boolean
  /** An opt-in extra (billed, or a choice of how to sell): off is not a warning. */
  optional?: boolean
}

/** Shows permission status, with disabled required permissions first. */
export function Permissions({ lang, items }: { lang: 'fa' | 'en'; items: Permission[] }) {
  const fa = lang === 'fa'
  const nf = new Intl.NumberFormat(fa ? 'fa-IR' : 'en-US')
  const missing = (item: Permission) => !item.enabled && !item.optional
  const off = items.filter(missing)
  const other = items.filter((item) => !missing(item))
  const onCount = items.filter((item) => item.enabled).length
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
        {[...off, ...other].map((item) => <PermissionRow key={item.key} item={item} lang={lang} boxed />)}
      </div>

      <div className="lg:hidden">
        {off.length ? (
          <div className="divide-y divide-border-subtle border-t border-border-subtle px-3.5">
            {off.map((item) => <PermissionRow key={item.key} item={item} lang={lang} />)}
          </div>
        ) : null}
        {other.length ? (
          <details className="group mx-3.5 mb-3.5 mt-2 rounded-xl border border-[var(--border-default)] bg-surface">
            <summary className="flex min-h-12 cursor-pointer list-none items-center justify-center gap-2 rounded-xl px-3 py-2 text-center text-base font-semibold leading-6 text-text-primary hover:bg-hover group-open:rounded-b-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--focus-ring)] [&::-webkit-details-marker]:hidden">
              <span className="group-open:hidden">
                {off.length
                  ? (fa ? `${nf.format(other.length)} دسترسی دیگر` : `${other.length} more permissions`)
                  : (fa ? `دیدن ${nf.format(other.length)} دسترسی` : `See all ${other.length}`)}
              </span>
              <span className="hidden group-open:inline">{fa ? 'نمایش کمتر' : 'Show fewer'}</span>
              <ChevronDown aria-hidden className="size-4 shrink-0 text-text-muted motion-safe:transition-transform group-open:rotate-180" />
            </summary>
            <div className="divide-y divide-border-subtle rounded-b-xl border-t border-[var(--border-default)] bg-white px-3">
              {other.map((item) => <PermissionRow key={item.key} item={item} lang={lang} />)}
            </div>
          </details>
        ) : null}
      </div>
    </OvCard>
  )
}

function PermissionRow({ item, lang, boxed }: { item: Permission; lang: 'fa' | 'en'; boxed?: boolean }) {
  const warn = !item.enabled && !item.optional
  const status = item.enabled ? (lang === 'fa' ? 'روشن' : 'On') : (lang === 'fa' ? 'خاموش' : 'Off')
  return (
    <div
      dir={lang === 'fa' ? 'rtl' : 'ltr'}
      className={cn(
        'flex items-center gap-2.5 py-2 text-text-primary',
        boxed
          ? cn('min-h-[52px] rounded-[13px] border border-border-subtle px-3', warn && 'border-dashed')
          : 'min-h-14',
      )}
    >
      <span
        aria-hidden="true"
        className={cn('flex h-[18px] w-[30px] shrink-0 items-center rounded-full px-0.5', item.enabled ? 'justify-end bg-success' : 'bg-[#d9d6d1]')}
      >
        <span className="size-3.5 rounded-full bg-white" />
      </span>
      <span className="min-w-0 flex-1">
        <b className="block text-[13px] leading-5">{item.label}<span className="sr-only"> ({status})</span></b>
        <span className={cn('block text-xs', warn ? 'text-[var(--warn-ink)]' : 'text-text-muted')}>{item.sub}</span>
      </span>
    </div>
  )
}
