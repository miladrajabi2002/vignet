'use client'

import { type KeyboardEvent, type ReactNode, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useLocale } from 'next-intl'
import { ChevronLeft as BackChevron } from 'lucide-react'
import { BellRing, Building2, ChevronLeft, CreditCard, EyeOff, LogOut, SlidersHorizontal, UserRound, type LucideIcon } from '@/components/ui/icons'
import { setUserView } from '@/app/actions/user-view'
import { logout } from '@/app/actions/auth'
import { cn } from '@/lib/utils'
import { SegmentIndicator } from '@/components/ui/segment-indicator'
import { useTabReveal } from '@/components/ui/tab-panel'

type SettingsTab = 'business' | 'capabilities' | 'notifications' | 'account'

export function SettingsMobileTabs({
  business,
  notifications,
  account,
  labels,
  navigationLabel,
  userViewExit = false,
}: {
  business: ReactNode
  notifications: ReactNode
  account: ReactNode
  labels: Record<SettingsTab, string>
  navigationLabel: string
  /** Owner in «نمای کاربر عادی»: the only way back to the owner header. */
  userViewExit?: boolean
}) {
  const fa = useLocale() !== 'en'
  const [active, setActive] = useState<SettingsTab>('business')
  // BK-C2 — phones: the first screen is a list of the sections, like a
  // phone's own settings; a row opens its section, Back returns to the list.
  // From 1024px the side list and the open section sit side by side.
  const [phoneOpen, setPhoneOpen] = useState(false)
  const SUMMARY: Record<SettingsTab, string> = fa
    ? { business: 'نام، نوع کسب‌وکار و اطلاعاتی که ایجنت می‌داند', capabilities: 'بخش‌هایی که ایجنت و منو دارند', notifications: 'کجا و برای چه خبرتان کنیم', account: 'نام، شماره و ورود به حساب' }
    : { business: 'Name, business type and what the agent knows', capabilities: 'What the agent and the menu can do', notifications: 'Where and when we alert you', account: 'Name, phone and sign-in' }
  function openSection(key: SettingsTab) {
    setActive(key)
    setPhoneOpen(true)
    window.history.pushState({ ...window.history.state, settingsSection: key }, '')
    window.scrollTo({ top: 0 })
  }
  useEffect(() => {
    const onPop = (event: PopStateEvent) => {
      if (!event.state?.settingsSection) setPhoneOpen(false)
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([])
  const barRef = useRef<HTMLDivElement>(null)
  // "Business" and "Capabilities" are two views of one panel (they share its
  // unsaved state), so the panel list has three entries and the nav has four.
  const tabs: Array<{ key: SettingsTab; icon: LucideIcon }> = [
    { key: 'business', icon: Building2 },
    { key: 'capabilities', icon: SlidersHorizontal },
    { key: 'notifications', icon: BellRing },
    { key: 'account', icon: UserRound },
  ]
  const panels: Array<{ key: Exclude<SettingsTab, 'capabilities'>; content: ReactNode }> = [
    { key: 'business', content: business },
    { key: 'notifications', content: notifications },
    { key: 'account', content: account },
  ]
  const activePanel = active === 'capabilities' ? 'business' : active
  // The tabs are a list beside the panel here, so the new panel only fades in.
  useTabReveal(activePanel, [], () => document.getElementById(`settings-panel-${activePanel}`))

  // Deep links such as /settings#notifications point at an element inside
  // one panel. On mobile only the active panel is visible, so open the panel
  // that holds the target first, then scroll to it once it is laid out.
  useEffect(() => {
    function openHashTarget() {
      const id = decodeURIComponent(window.location.hash.slice(1))
      if (!id) return
      const target = document.getElementById(id)
      const panel = target?.closest<HTMLElement>('[id^="settings-panel-"]')
      const panelKey = panel?.id.replace('settings-panel-', '') as SettingsTab | undefined
      if (!target || !panelKey) return
      const key: SettingsTab = panelKey === 'business' && target.closest('.settings-capabilities') ? 'capabilities' : panelKey
      setActive(key)
      setPhoneOpen(true)
      window.requestAnimationFrame(() => {
        window.requestAnimationFrame(() => {
          // Land below the sticky tab bar (mobile) or the shell header.
          const bar = barRef.current
          const offset = bar && bar.offsetParent ? parseFloat(getComputedStyle(bar).top) + bar.offsetHeight + 12 : 96
          window.scrollTo({ top: Math.max(0, target.getBoundingClientRect().top + window.scrollY - offset) })
        })
      })
    }
    // Client navigations may commit the new URL a frame after mount.
    const frame = window.requestAnimationFrame(openHashTarget)
    window.addEventListener('hashchange', openHashTarget)
    return () => {
      window.cancelAnimationFrame(frame)
      window.removeEventListener('hashchange', openHashTarget)
    }
  }, [])

  function onTabKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    let next = index
    // In right-to-left pages the next tab sits to the left.
    const forward = document.documentElement.dir === 'rtl' ? 'ArrowLeft' : 'ArrowRight'
    const back = forward === 'ArrowLeft' ? 'ArrowRight' : 'ArrowLeft'
    if (event.key === forward || event.key === 'ArrowDown') next = (index + 1) % tabs.length
    else if (event.key === back || event.key === 'ArrowUp') next = (index - 1 + tabs.length) % tabs.length
    else if (event.key === 'Home') next = 0
    else if (event.key === 'End') next = tabs.length - 1
    else return
    event.preventDefault()
    const nextTab = tabs[next]
    setActive(nextTab.key)
    tabRefs.current[next]?.focus()
  }

  return (
    <div className="space-y-4 lg:grid lg:grid-cols-[13rem_minmax(0,1fr)] lg:items-start lg:gap-4 lg:space-y-0" data-view={active}>
      {/* Phones: the list of sections. */}
      {!phoneOpen && (
        <div className="space-y-4 lg:hidden">
          <ul className="spatial-surface divide-y divide-[var(--border-subtle)] overflow-hidden rounded-card">
            {tabs.map(({ key, icon: Icon }) => (
              <li key={key}>
                <button type="button" onClick={() => openSection(key)} className="flex min-h-[4.25rem] w-full items-center gap-3 px-4 py-2.5 text-start transition-colors active:bg-[var(--bg-hover)]">
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-[var(--bg-muted)] text-[var(--text-primary)]"><Icon className="h-[1.05rem] w-[1.05rem]" aria-hidden="true" /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[15px] font-semibold text-[var(--text-primary)]">{labels[key]}</span>
                    <span className="mt-0.5 block truncate text-[13px] text-[var(--text-muted)]">{SUMMARY[key]}</span>
                  </span>
                  <ChevronLeft className="h-4 w-4 shrink-0 text-[var(--text-hint)] ltr:rotate-180" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
          {userViewExit && <UserViewExit fa={fa} />}
          <ul className="spatial-surface divide-y divide-[var(--border-subtle)] overflow-hidden rounded-card">
            <li>
              <Link href="/billing" className="flex min-h-14 items-center gap-3 px-4 transition-colors active:bg-[var(--bg-hover)]">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-[var(--bg-muted)] text-[var(--text-primary)]"><CreditCard className="h-[1.05rem] w-[1.05rem]" aria-hidden="true" /></span>
                <span className="min-w-0 flex-1 text-[15px] font-semibold text-[var(--text-primary)]">{fa ? 'اشتراک و اعتبار' : 'Plan and credit'}</span>
                <ChevronLeft className="h-4 w-4 shrink-0 text-[var(--text-hint)] ltr:rotate-180" aria-hidden="true" />
              </Link>
            </li>
            <li>
              <form action={async () => window.location.assign(await logout())} data-vigent-logout="">
                <button type="submit" className="flex min-h-14 w-full items-center gap-3 px-4 text-start text-danger transition-colors active:bg-[var(--bg-hover)]">
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-red-50"><LogOut className="h-[1.05rem] w-[1.05rem] rtl:rotate-180" aria-hidden="true" /></span>
                  <span className="text-[15px] font-semibold">{fa ? 'خروج از حساب' : 'Sign out'}</span>
                </button>
              </form>
            </li>
          </ul>
        </div>
      )}
      {/* Phones, a section open: the way back to the list. */}
      {phoneOpen && (
        <div className="flex items-center gap-2 lg:hidden">
          <button
            type="button"
            onClick={() => (window.history.state?.settingsSection ? window.history.back() : setPhoneOpen(false))}
            aria-label={fa ? 'برگشت به تنظیمات' : 'Back to settings'}
            className="spatial-press grid h-10 w-10 shrink-0 place-items-center rounded-full border border-[var(--border-default)] bg-white text-[var(--text-primary)]"
          >
            <BackChevron className="h-4 w-4 rotate-180 ltr:rotate-0" aria-hidden="true" />
          </button>
          <h2 className="text-[15px] font-bold text-[var(--text-primary)]">{labels[active]}</h2>
        </div>
      )}

      <div ref={barRef} className="z-30 max-lg:hidden lg:sticky-aside">
        <div role="tablist" aria-label={navigationLabel} className="ui-seg ui-seg-solid improve-nav grid-cols-4">
          {tabs.map(({ key, icon: Icon }, index) => (
            <button
              key={key}
              ref={(node) => { tabRefs.current[index] = node }}
              type="button"
              role="tab"
              id={`settings-tab-${key}`}
              aria-selected={active === key}
              aria-controls={`settings-panel-${key === 'capabilities' ? 'business' : key}`}
              tabIndex={active === key ? 0 : -1}
              onClick={() => setActive(key)}
              onKeyDown={(event) => onTabKeyDown(event, index)}
              className="ui-seg-tab min-h-12 flex-col gap-1 px-1 text-[12px] lg:flex-row lg:text-[13px]"
            >
              <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="max-w-full truncate">{labels[key]}</span>
            </button>
          ))}
          <SegmentIndicator />
        </div>
        {userViewExit && <UserViewExit fa={fa} className="mt-3" />}
      </div>

      <div className={cn('min-w-0', !phoneOpen && 'max-lg:hidden')}>
        {panels.map(({ key, content }) => (
          <section
            key={key}
            id={`settings-panel-${key}`}
            role="tabpanel"
            aria-labelledby={`settings-tab-${active === 'capabilities' && key === 'business' ? 'capabilities' : key}`}
            hidden={activePanel !== key}
          >
            {content}
          </section>
        ))}
      </div>
    </div>
  )
}

function UserViewExit({ fa, className }: { fa: boolean; className?: string }) {
  return (
    <form action={async () => { await setUserView(false); window.location.reload() }} className={className}>
      <button type="submit" className="spatial-press flex min-h-14 w-full items-center gap-3 rounded-card border border-amber-300/70 bg-amber-50 px-4 text-start text-amber-950 transition-colors active:bg-amber-100">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-white/70"><EyeOff className="h-[1.05rem] w-[1.05rem]" aria-hidden="true" /></span>
        <span className="min-w-0 flex-1">
          <span className="block text-[15px] font-semibold">{fa ? 'بازگشت به نمای مدیر' : 'Back to owner view'}</span>
          <span className="mt-0.5 block truncate text-[12px] text-amber-800/80">{fa ? 'سوییچر و ادمین برمی‌گردند' : 'Brings back the switcher and admin'}</span>
        </span>
      </button>
    </form>
  )
}
