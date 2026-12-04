'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { ChevronDown } from '@/components/ui/icons'
import { Switch } from '@/components/ui/switch'
import { cn } from '@/lib/utils'
import { ArrowLink, Chip, OvCard } from './parts'

export interface Permission {
  key: 'productAccessEnabled' | 'orderTrackingEnabled' | 'orderCaptureEnabled' | 'restockAlertsEnabled'
    | 'payLinkEnabled' | 'cardPayEnabled' | 'remindersEnabled' | 'requireCustomerInfo' | 'requireHandoffContact'
    | 'voiceInputEnabled' | 'imageInputEnabled'
  label: string
  sub: string
  enabled: boolean
  /** An opt-in extra (billed, or a choice of how to sell): off is not a warning. */
  optional?: boolean
  enableBlockedReason?: string
}

export function Permissions({ lang, items, agentId, agentHref }: { lang: 'fa' | 'en'; items: Permission[]; agentId: string; agentHref: string }) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [savingKey, setSavingKey] = useState<Permission['key']>()
  const [failed, setFailed] = useState(false)
  const fa = lang === 'fa'
  const nf = new Intl.NumberFormat(fa ? 'fa-IR' : 'en-US')
  const missing = (item: Permission) => !item.enabled && !item.optional
  const off = items.filter(missing)
  const other = items.filter((item) => !missing(item))
  const onCount = items.filter((item) => item.enabled).length
  const chip = fa ? `${nf.format(onCount)} از ${nf.format(items.length)} روشن` : `${onCount} of ${items.length} on`

  function update(item: Permission, enabled: boolean) {
    if (pending || (enabled && item.enableBlockedReason)) return
    const { key } = item
    const agentUrl = `/api/agents/${agentId}`
    let url = agentUrl
    let body: object = { [key]: enabled }
    if (key === 'remindersEnabled') {
      url = '/api/appointments/settings'
    } else if (key === 'cardPayEnabled' || key === 'payLinkEnabled') {
      url = '/api/payments/settings'
      body = { agent: { id: agentId, [key]: enabled } }
    } else if (key === 'requireCustomerInfo') {
      url = `${agentUrl}/customer-form`
      body = { mode: enabled ? 'required' : 'optional' }
    } else if (key === 'requireHandoffContact') {
      url = `${agentUrl}/handoff-contact`
      body = { required: enabled }
    }

    setSavingKey(key)
    setFailed(false)
    startTransition(async () => {
      try {
        const response = await fetch(url, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        })
        if (!response.ok) throw new Error('Unable to save agent permission')
        startTransition(() => router.refresh())
      } catch {
        setFailed(true)
      }
    })
  }

  function renderRow(item: Permission, boxed = false) {
    return (
      <PermissionRow
        key={item.key}
        item={item}
        lang={lang}
        boxed={boxed}
        disabled={pending}
        pending={pending && savingKey === item.key}
        onChange={(enabled) => update(item, enabled)}
      />
    )
  }

  return (
    <OvCard label={fa ? 'دسترسی‌های ایجنت' : 'Agent permissions'} className="flex h-full flex-col overflow-hidden lg:px-[18px] lg:py-4">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3.5 pb-2.5 pt-3.5 lg:p-0">
        <h2 className="m-0 text-[15.5px] font-bold leading-6 text-[var(--text-primary)]">{fa ? 'دسترسی‌های ایجنت' : 'Agent permissions'}</h2>
        <Chip tone="neutral">{chip}</Chip>
        {off.length ? <Chip tone="warn" className="max-lg:hidden">{fa ? `${nf.format(off.length)} لازم و خاموش` : `${off.length} needed, off`}</Chip> : null}
        <ArrowLink href={agentHref} className="ms-auto max-lg:hidden">{fa ? 'تنظیم ایجنت' : 'Agent settings'}</ArrowLink>
      </div>
      {failed && <p role="alert" className="px-3.5 pb-2 text-xs text-danger lg:mt-2 lg:px-0 lg:pb-0">{fa ? 'ذخیره نشد. دوباره تلاش کنید.' : 'Could not save. Try again.'}</p>}

      {/* Beside the card: two columns up to four, else three; a short last
          row leaves its cells empty rather than stretching one tile. */}
      <div className={cn('mt-3 grid flex-1 auto-rows-[minmax(52px,1fr)] gap-2 max-lg:hidden', items.length <= 4 ? 'grid-cols-2' : 'grid-cols-3')}>
        {[...off, ...other].map((item) => renderRow(item, true))}
      </div>

      {/* Phone: the ones that need attention stay in view; the rest fold
          behind one hairline row, the same list continuing underneath. */}
      <div className="lg:hidden">
        {off.map((item) => renderRow(item))}
        {other.length ? (
          <details className="group border-t border-[rgba(17,17,17,.055)]">
            <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2 px-3.5 text-[12.5px] font-bold text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--focus-ring)] [&::-webkit-details-marker]:hidden">
              <span className="min-w-0 flex-1">
                <span className="group-open:hidden">
                  {off.length
                    ? (fa ? `${nf.format(other.length)} دسترسی دیگر` : `${other.length} more permissions`)
                    : (fa ? `دیدن ${nf.format(other.length)} دسترسی` : `See all ${other.length}`)}
                </span>
                <span className="hidden group-open:inline">{fa ? 'نمایش کمتر' : 'Show fewer'}</span>
              </span>
              <ChevronDown aria-hidden className="size-4 shrink-0 text-[var(--text-muted)] motion-safe:transition-transform group-open:rotate-180" />
            </summary>
            {other.map((item) => renderRow(item))}
          </details>
        ) : null}
      </div>
    </OvCard>
  )
}

function PermissionRow({ item, lang, boxed, disabled, pending, onChange }: {
  item: Permission
  lang: 'fa' | 'en'
  boxed: boolean
  disabled: boolean
  pending: boolean
  onChange: (enabled: boolean) => void
}) {
  const warn = !item.enabled && !item.optional
  const blockedReason = !item.enabled ? item.enableBlockedReason : undefined
  return (
    <div
      dir={lang === 'fa' ? 'rtl' : 'ltr'}
      className={cn(
        'flex items-center gap-3 text-[var(--text-primary)]',
        boxed
          ? cn(
            'min-w-0 rounded-[14px] border px-3 py-2',
            warn ? 'border-[#f2d79a] bg-[var(--signal-soft)]' : 'border-[var(--border-subtle)] bg-white',
          )
          : cn('min-h-14 border-t border-[rgba(17,17,17,.055)] px-3.5 py-2', warn && 'bg-[var(--signal-soft)]'),
      )}
    >
      <span className="min-w-0 flex-1">
        <b className={cn('block text-[13px] leading-5', boxed && 'truncate')}>{item.label}</b>
        <span className={cn('block text-[12px] leading-[18px]', boxed && !blockedReason && 'truncate', warn ? 'text-[var(--warn-ink)]' : 'text-[var(--text-muted)]')}>{blockedReason ?? item.sub}</span>
      </span>
      <Switch aria-label={item.label} checked={item.enabled} disabled={disabled || Boolean(blockedReason)} pending={pending} onChange={onChange} />
    </div>
  )
}
