import { Clock } from '@/components/ui/icons'
import { SUPPORT_HOURS_FA } from '@/lib/marketing/contact'

/** «پاسخگو» while support answers, «از ۱۲ ظهر» outside the hours. */
export function SupportStatusBadge({ online }: { online: boolean }) {
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-medium ${online
        ? 'bg-[rgba(21,128,61,0.08)] text-[var(--success)]'
        : 'bg-[var(--bg-muted)] text-[var(--text-secondary)]'}`}
    >
      <span aria-hidden="true" className={`size-1.5 rounded-full ${online ? 'bg-[var(--green,#22c55e)]' : 'bg-[var(--text-hint)]'}`} />
      {online ? 'پاسخگو' : 'از ۱۲ ظهر'}
    </span>
  )
}

export function SupportHoursLine() {
  return (
    <p className="flex items-center gap-1.5 text-[11.5px] text-[var(--text-muted)]">
      <Clock aria-hidden="true" className="size-3.5 shrink-0" />
      {SUPPORT_HOURS_FA}
    </p>
  )
}
