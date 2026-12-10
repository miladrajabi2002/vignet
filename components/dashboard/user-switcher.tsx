'use client'

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useFormStatus } from 'react-dom'
import { Check, ChevronsUpDown, Eye, LoaderCircle, ShieldCheck, Undo2 } from '@/components/ui/icons'
import { SearchFieldIcon } from '@/components/ui/search-field-icon'
import { setUserView } from '@/app/actions/user-view'
import { Spinner } from '@/components/ui/spinner'
import {
  loadSwitchableUsers,
  openAdminPanel,
  startUserImpersonation,
  stopUserImpersonation,
} from '@/app/actions/impersonation'
import type { SwitchableUser } from '@/lib/admin/user-switcher'
import { planUrgency } from '@/lib/billing/plan-standing'
import { MobileBottomSheet } from '@/components/ui/mobile-bottom-sheet'
import { PLAN_SHORT_NAME, PlanRing } from '@/components/ui/plan-ring'
import { relativeTime } from '@/lib/format'
import { displayPhone, toEnglishDigits, formatPhone } from '@/lib/phone'
import { cn } from '@/lib/utils'
import { SegmentIndicator } from '@/components/ui/segment-indicator'

/** Sentinel for the "back to my own account" row's pending state. */
const OWN_ACCOUNT = '__own__'
const USER_VIEW = '__user_view__'

/** The list's tabs: everyone, or only accounts on a live paid plan. Both by recent activity. */
type PlanFilter = 'all' | 'subscribed'

function hasEnded(user: SwitchableUser) {
  return planUrgency(user.standing) === 'expired'
}

/** A paid plan (not the trial) whose period still runs. */
function isSubscribed(user: SwitchableUser) {
  return user.standing.plan !== 'TRIAL' && user.standing.active
}

function useIsMobile() {
  const [mobile, setMobile] = useState(false)
  useEffect(() => {
    const query = window.matchMedia('(max-width: 639px)')
    const update = () => setMobile(query.matches)
    update()
    query.addEventListener('change', update)
    return () => query.removeEventListener('change', update)
  }, [])
  return mobile
}

function Avatar({ label, active = false, className }: { label: string; active?: boolean; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'grid shrink-0 place-items-center rounded-full border text-[13px] font-bold',
        active
          ? 'border-amber-300 bg-amber-50 text-amber-800'
          : 'border-black/[0.07] bg-[var(--bg-surface)] text-[var(--text-primary)]',
        className,
      )}
    >
      {label.trim().charAt(0) || '؟'}
    </span>
  )
}

/**
 * Platform-owner account switcher. Takes the plan card's slot in the dashboard
 * header: a popover on desktop, a bottom sheet on phones. Accounts arrive from
 * the server already ordered by most recent activity.
 */
export function UserSwitcher({
  currentUserId,
  currentName,
  impersonating,
  fa,
  compact = false,
  badge,
  detail,
}: {
  currentUserId: string
  currentName: string
  impersonating: boolean
  fa: boolean
  compact?: boolean
  /** Shown in place of the initial avatar, e.g. the plan ring. */
  badge?: ReactNode
  /** Shown in place of the status line, e.g. the account's reply credit. */
  detail?: ReactNode
}) {
  const isMobile = useIsMobile()
  const rootRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)
  const [users, setUsers] = useState<SwitchableUser[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<PlanFilter>('all')
  const [pendingId, setPendingId] = useState<string | null>(null)

  // The switch actions hand back a URL instead of redirecting on the server:
  // a full page load keeps the new session cookie and leaves nothing of the
  // previous account mounted (see switchSession in app/actions/impersonation).
  async function switchTo(action: () => Promise<string>) {
    try {
      window.location.assign(await action())
    } catch {
      setPendingId(null)
      setFailed(true)
    }
  }

  useEffect(() => {
    if (!open) return
    let cancelled = false
    setFailed(false)
    loadSwitchableUsers()
      .then((rows) => { if (!cancelled) setUsers(rows) })
      .catch(() => { if (!cancelled) setFailed(true) })
    return () => { cancelled = true }
  }, [open])

  // Desktop popover: dismiss on outside press or Escape. The phone sheet
  // handles both itself.
  useEffect(() => {
    if (!open || isMobile) return
    function onPointerDown(event: PointerEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false)
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== 'Escape') return
      setOpen(false)
      triggerRef.current?.focus()
    }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open, isMobile])

  const counts = useMemo(() => ({
    all: users?.length ?? 0,
    subscribed: users?.filter(isSubscribed).length ?? 0,
  }), [users])

  const visible = useMemo(() => {
    if (!users) return []
    const needle = toEnglishDigits(query).trim().toLowerCase()
    const matched = needle
      ? users.filter((user) =>
        [user.name ?? '', user.workspaceName, user.phone, displayPhone(user.phone) ?? '']
          .some((value) => value.toLowerCase().includes(needle)),
      )
      : users
    return filter === 'subscribed' ? matched.filter(isSubscribed) : matched
  }, [users, query, filter])

  const tabs: { key: PlanFilter; label: string; count: number }[] = [
    { key: 'all', label: fa ? 'همه' : 'All', count: counts.all },
    { key: 'subscribed', label: fa ? 'دارای اشتراک' : 'Subscribed', count: counts.subscribed },
  ]
  const nf = new Intl.NumberFormat(fa ? 'fa-IR' : 'en-US')
  const emptyLabel = !query.trim() && filter === 'subscribed'
    ? (fa ? 'کاربری اشتراک فعال ندارد.' : 'No one has a live plan.')
    : (fa ? 'کاربری پیدا نشد.' : 'No users found.')

  const title = fa ? 'تعویض کاربر' : 'Switch user'
  const subtitle = impersonating
    ? (fa ? 'در حال مشاهده پنل این کاربر' : 'Viewing this user’s panel')
    : (fa ? 'حساب خودم · تعویض کاربر' : 'My account · switch user')

  const list = (
    <div className="flex min-h-0 flex-1 flex-col">
      <label className="relative block shrink-0">
        <span className="sr-only">{fa ? 'جستجوی کاربر' : 'Search users'}</span>
        <SearchFieldIcon />
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={fa ? 'نام، کسب‌وکار یا شماره…' : 'Name, business or phone…'}
          autoFocus={!isMobile}
          className="search-field h-11 w-full ps-9 pe-3 text-base outline-none sm:text-[13px]"
        />
      </label>

      {/* Hides this switcher and the admin shortcut until it is turned off
          again from Settings, so the panel reads exactly as a customer's. */}
      <form
        action={async () => { await setUserView(true); window.location.reload() }}
        onSubmit={() => setPendingId(USER_VIEW)}
        className="mt-2 shrink-0"
      >
        <button
          type="submit"
          disabled={pendingId !== null}
          className="spatial-press flex min-h-11 w-full items-center gap-2.5 rounded-full border border-[var(--border-default)] bg-[var(--bg-elevated)] px-3.5 text-start text-[13px] font-semibold text-[var(--text-primary)] outline-none transition-colors hover:bg-[var(--bg-hover)] focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] disabled:cursor-wait disabled:opacity-60"
        >
          {pendingId === USER_VIEW
            ? <LoaderCircle aria-hidden="true" className="h-4 w-4 shrink-0 animate-spin motion-reduce:animate-none" />
            : <Eye aria-hidden="true" className="h-4 w-4 shrink-0 text-[var(--text-secondary)]" />}
          <span className="min-w-0 flex-1">{fa ? 'نمای کاربر عادی' : 'View as a regular user'}</span>
          <span className="text-[12px] font-normal text-[var(--text-muted)]">{fa ? 'بازگشت از تنظیمات' : 'Undo in Settings'}</span>
        </button>
      </form>

      {impersonating && (
        <form action={() => switchTo(stopUserImpersonation)} onSubmit={() => setPendingId(OWN_ACCOUNT)} className="mt-2 shrink-0">
        <button
          type="submit"
          disabled={pendingId !== null}
          className="spatial-press flex min-h-11 w-full items-center gap-2.5 rounded-full border border-amber-300/70 bg-amber-50 px-3.5 text-start text-[13px] font-bold text-amber-950 outline-none focus-visible:ring-2 focus-visible:ring-amber-950 disabled:cursor-wait disabled:opacity-60"
        >
          {pendingId === OWN_ACCOUNT
            ? <LoaderCircle aria-hidden="true" className="h-4 w-4 shrink-0 animate-spin motion-reduce:animate-none" />
            : <Undo2 aria-hidden="true" className="h-4 w-4 shrink-0 rtl:-scale-x-100" />}
          {fa ? 'بازگشت به حساب خودم' : 'Back to my account'}
        </button>
        </form>
      )}

      {users !== null && !failed && (
        <div className="mt-2 shrink-0">
          <div role="group" aria-label={fa ? 'فیلتر وضعیت اشتراک' : 'Filter by plan status'} className="ui-seg grid-cols-2">
            {tabs.map((tab) => (
              <button
                key={tab.key}
                type="button"
                aria-pressed={filter === tab.key}
                data-active={filter === tab.key}
                onClick={() => setFilter(tab.key)}
                className="ui-seg-tab min-h-9 gap-1.5 px-1.5 text-[12px]"
              >
                {tab.label}
                {tab.count > 0 && <span className="ui-tab-count">{nf.format(tab.count)}</span>}
              </button>
            ))}
            <SegmentIndicator />
          </div>
        </div>
      )}

      {/* Its own compositor layer, so a long list scrolls without repainting the sheet. */}
      <div className="-mx-1 mt-2 min-h-0 flex-1 transform-gpu overflow-y-auto overscroll-contain px-1">
        {failed ? (
          <p role="alert" className="px-2 py-6 text-center text-[13px] text-red-600">
            {fa ? 'انجام نشد. دوباره تلاش کنید.' : 'Something went wrong. Try again.'}
          </p>
        ) : users === null ? (
          <div className="grid place-items-center py-8 text-[var(--text-muted)]" role="status">
            <Spinner size={20} />
            <span className="sr-only">{fa ? 'در حال بارگذاری' : 'Loading'}</span>
          </div>
        ) : visible.length === 0 ? (
          <p className="px-2 py-6 text-center text-[13px] text-[var(--text-muted)]">{emptyLabel}</p>
        ) : (
          <ul className="space-y-0.5">
            {visible.map((user) => {
              const isCurrent = user.id === currentUserId
              const phone = formatPhone(user.phone, fa ? 'fa' : 'en') ?? user.phone
              return (
                // Rows off screen skip layout and paint until scrolled near: the
                // admin list runs to hundreds of users, and painting them all
                // made a fling on phones stutter.
                <li key={user.id} className="[contain-intrinsic-size:auto_56px] [content-visibility:auto]">
                  <form action={(formData) => switchTo(() => startUserImpersonation(formData))} onSubmit={() => setPendingId(user.id)}>
                  <input type="hidden" name="userId" value={user.id} />
                  <button
                    type="submit"
                    disabled={isCurrent || pendingId !== null}
                    aria-current={isCurrent ? 'true' : undefined}
                    className={cn(
                      'flex min-h-14 w-full items-center gap-2.5 rounded-control px-2 py-1.5 text-start outline-none [-webkit-tap-highlight-color:transparent] focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] disabled:cursor-default',
                      // Hover only where there is a pointer: on phones every row a
                      // swipe crosses used to flash its hover tint.
                      isCurrent ? 'bg-[var(--nav-on)]' : 'transition-colors [@media(hover:hover)]:hover:bg-[var(--bg-hover)]',
                      pendingId !== null && pendingId !== user.id && 'opacity-50',
                    )}
                  >
                    <PlanRing
                      standing={user.standing}
                      fa={fa}
                      showDays
                      className="h-10 w-10"
                    />
                    <span className="min-w-0 flex-1">
                      {/* The number is a small chip beside the name, spaced 4-3-4. */}
                      <span className="flex min-w-0 items-center gap-1.5">
                        <span className="truncate text-[13px] font-bold leading-5 text-[var(--text-primary)]">
                          {user.name ?? user.workspaceName}
                        </span>
                        {phone && (
                          <bdi dir="ltr" className="shrink-0 rounded-full bg-[var(--bg-muted)] px-2 py-px text-[12px] leading-[18px] tabular-nums text-[var(--text-secondary)]">{phone}</bdi>
                        )}
                      </span>
                      {user.name && user.workspaceName !== user.name && (
                        <span className="block truncate text-[12px] leading-4 text-[var(--text-muted)]">{user.workspaceName}</span>
                      )}
                    </span>
                    <span className="grid shrink-0 justify-items-end gap-0.5 text-[12px] leading-4 text-[var(--text-muted)]">
                      <span className={cn('font-bold', hasEnded(user) ? 'text-red-700' : 'text-[var(--text-secondary)]')}>
                        {PLAN_SHORT_NAME[user.standing.plan][fa ? 'fa' : 'en']}
                      </span>
                      {pendingId === user.id
                        ? <LoaderCircle aria-hidden="true" className="h-4 w-4 animate-spin motion-reduce:animate-none" />
                        : isCurrent
                          ? <Check aria-hidden="true" className="h-4 w-4 text-[var(--text-primary)]" />
                          : relativeTime(user.lastActivityAt, fa ? 'fa' : 'en')}
                    </span>
                  </button>
                  </form>
                </li>
              )
            })}
          </ul>
        )}
      </div>
    </div>
  )

  return (
    <div ref={rootRef} className="relative min-w-0">
      <button
        ref={triggerRef}
        type="button"
        dir={fa ? 'rtl' : 'ltr'}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`${title}؛ ${currentName}؛ ${subtitle}`}
        onClick={() => setOpen((value) => !value)}
        className={cn(
          // The plan chip of the top bar (artifact «پنل طلایی» · planchip): one
          // pill the height of the bar's round buttons on desktop.
          'planchip spatial-press relative text-[var(--text-primary)] outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] focus-visible:ring-offset-2',
          compact ? 'w-fit max-w-full' : 'h-[2.375rem] max-w-[15rem] gap-2 py-0 ps-[0.3125rem] pe-2.5',
          impersonating && '!border-amber-300/80 !bg-amber-50/70',
        )}
      >
        {badge ?? (
          <Avatar
            label={currentName}
            active={impersonating}
            className={compact ? 'h-8 w-8' : 'h-7 w-7 text-[12px]'}
          />
        )}
        <span className="planchip-text flex-1">
          <b className={cn('truncate', !compact && '!text-[13px] !leading-4')}>{currentName}</b>
          {detail ?? (
            <small className={impersonating ? '!text-amber-700' : undefined}>{subtitle}</small>
          )}
        </span>
        <ChevronsUpDown aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
      </button>

      {isMobile ? (
        <MobileBottomSheet
          open={open}
          title={title}
          description={fa ? 'به ترتیب آخرین فعالیت' : 'Most recently active first'}
          closeLabel={fa ? 'بستن' : 'Close'}
          size="large"
          contentClassName="flex flex-col"
          triggerRef={triggerRef}
          onClose={() => setOpen(false)}
        >
          {list}
        </MobileBottomSheet>
      ) : open && (
        <div
          role="dialog"
          aria-label={title}
          dir={fa ? 'rtl' : 'ltr'}
          className="ui-pop absolute end-0 top-full z-50 mt-2 flex max-h-[min(32rem,calc(100dvh-7rem))] w-[22rem] origin-top-left flex-col rounded-card ltr:origin-top-right border border-[var(--border-default)] bg-[var(--bg-elevated)] p-2.5 shadow-[var(--elev-2)]"
        >
          {list}
        </div>
      )}
    </div>
  )
}

function AdminPanelSubmit({ fa, variant }: { fa: boolean; variant: 'bar' | 'phone' }) {
  const { pending } = useFormStatus()
  return (
    <button
      type="submit"
      disabled={pending}
      aria-label={fa ? 'ورود به پنل ادمین' : 'Open admin panel'}
      title={fa ? 'پنل ادمین' : 'Admin panel'}
      className={cn(variant === 'phone' ? 'shell-qbtn' : 'shell-ibtn', 'disabled:cursor-wait disabled:opacity-60')}
    >
      {pending
        ? <LoaderCircle aria-hidden="true" className="h-[17px] w-[17px] animate-spin motion-reduce:animate-none" />
        : <ShieldCheck aria-hidden="true" className="h-[17px] w-[17px]" />}
    </button>
  )
}

/**
 * Owner-only header shortcut into /admin, reusing the dashboard sign-in.
 * `phone`: the quiet round button of the phone header, where it takes
 * support's place (support stays in «بیشتر»).
 */
export function AdminPanelButton({ fa, variant = 'bar' }: { fa: boolean; variant?: 'bar' | 'phone' }) {
  return (
    <form action={openAdminPanel}>
      <AdminPanelSubmit fa={fa} variant={variant} />
    </form>
  )
}
