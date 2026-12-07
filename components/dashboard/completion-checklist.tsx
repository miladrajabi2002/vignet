'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'
import { MobileBottomSheet } from '@/components/ui/mobile-bottom-sheet'
import {
  ArrowLeft,
  ArrowRight,
  Bot,
  Check,
  ChevronDown,
  Database,
  LoaderCircle,
  MessageCircleMore,
  Share2,
  X,
  type LucideIcon,
} from '@/components/ui/icons'
import { progressStyle } from '@/lib/motion'
import { RollingNumber } from '@/components/ui/rolling-number'

/** The setup steps this device has already seen done, per agent (the owner
 *  console can switch accounts), so each is marked once. */
const SEEN_KEY = 'vg:setup-seen:'

export interface SetupGap {
  key: 'products' | 'services' | 'knowledge' | 'channel'
  href: string
}

const GAP_COPY: Record<SetupGap['key'], { fa: [string, string]; en: [string, string]; cta: [string, string] }> = {
  products: { fa: ['ایجنت هنوز هیچ محصولی نمی‌شناسد', 'بدون محصول قیمت و موجودی نمی‌داند و سفارش نمی‌گیرد.'], en: ['The agent knows no products yet', 'Without products it knows no prices and takes no orders.'], cta: ['افزودن محصول', 'Add a product'] },
  services: { fa: ['هیچ خدمت فعالی برای رزرو نیست', 'ایجنت فقط از روی خدمت و ساعت کاری، نوبت آزاد پیشنهاد می‌دهد.'], en: ['No active service to book', 'The agent offers times only from a service and its hours.'], cta: ['ساخت خدمت', 'Add a service'] },
  knowledge: { fa: ['ایجنت هیچ منبع دانشی ندارد', 'آدرس، ساعت کاری، شرایط ارسال و پرسش‌های پرتکرار را اضافه کنید.'], en: ['The agent has no knowledge source', 'Add your address, hours, shipping terms and common questions.'], cta: ['افزودن دانش', 'Add knowledge'] },
  channel: { fa: ['هیچ اتصالی روشن نیست', 'تا یک پیام‌رسان یا چت لینک وصل نشود، پیام مشتری نمی‌رسد.'], en: ['No connection is on', 'Until an app or chat link is connected, no customer message arrives.'], cta: ['افزودن اتصال', 'Connect an app'] },
}

/**
 * Shown after the first-run checklist is gone (finished or dismissed) when
 * something the agent cannot work without goes missing again. It cannot be
 * dismissed for good: it disappears when the gap is filled.
 */
export function SetupGapsCard({ locale, gaps }: { locale: 'fa' | 'en'; gaps: SetupGap[] }) {
  const fa = locale === 'fa'
  const Arrow = fa ? ArrowLeft : ArrowRight
  if (!gaps.length) return null
  return (
    <section aria-label={fa ? 'کارهای لازم راه‌اندازی' : 'Setup that needs you'} className="spatial-surface overflow-hidden rounded-sheet border border-amber-500/25">
      <ul className="divide-y divide-[var(--border-subtle)]">
        {gaps.map((gap) => {
          const copy = GAP_COPY[gap.key]
          return (
            <li key={gap.key}>
              <Link href={gap.href} className="group flex flex-wrap items-center gap-3 bg-amber-50/60 px-4 py-3.5 hover:bg-amber-50 sm:px-5">
                <span aria-hidden className="h-2 w-2 shrink-0 rounded-full bg-amber-500" />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-bold text-[var(--text-primary)]">{fa ? copy.fa[0] : copy.en[0]}</span>
                  <span className="block text-xs leading-5 text-[var(--text-secondary)]">{fa ? copy.fa[1] : copy.en[1]}</span>
                </span>
                <span className="inline-flex items-center gap-1 text-[12px] font-bold text-[var(--text-primary)]">
                  {fa ? copy.cta[0] : copy.cta[1]}
                  <Arrow className="h-3 w-3" />
                </span>
              </Link>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

export interface DashboardChecklistFacts {
  agentId: string | null
  hasConfiguredAgent: boolean
  hasKnowledge: boolean
  hasActiveChannel: boolean
  hasConversation: boolean
  knowledgePostponed: boolean
  channelPostponed: boolean
}

interface ChecklistItem {
  key: string
  title: string
  description: string
  cta: string
  href: string
  done: boolean
  optional?: boolean
  icon: LucideIcon
}

export function DashboardCompletionChecklist({
  locale,
  facts,
}: {
  locale: 'fa' | 'en'
  facts: DashboardChecklistFacts
}) {
  const router = useRouter()
  const [visible, setVisible] = useState(true)
  const [dismissing, setDismissing] = useState(false)
  const [sheetOpen, setSheetOpen] = useState(false)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const [error, setError] = useState(false)
  const fa = locale === 'fa'
  const Arrow = fa ? ArrowLeft : ArrowRight
  const agentBase = facts.agentId ? `/agents/${facts.agentId}` : '/agents/new'
  const items: ChecklistItem[] = [
    {
      key: 'agent',
      title: fa ? 'هویت و رفتار ایجنت' : 'Agent identity and behavior',
      description: fa ? 'نام، لحن و قواعد پاسخ‌گویی را بازبینی کنید.' : 'Review the name, tone and response rules.',
      cta: fa ? 'تنظیم ایجنت' : 'Configure agent',
      href: facts.agentId ? `${agentBase}/settings` : agentBase,
      done: facts.hasConfiguredAgent,
      icon: Bot,
    },
    {
      key: 'knowledge',
      title: fa ? 'دانش و جزئیات کسب‌وکار' : 'Business knowledge and details',
      description: fa
        ? (facts.knowledgePostponed ? 'این مرحله را در راه‌اندازی اولیه رد کردید؛ حالا اطلاعات، خدمات یا محصولات واقعی را اضافه کنید.' : 'اطلاعات، خدمات یا محصولات واقعی را در اختیار ایجنت بگذارید.')
        : (facts.knowledgePostponed ? 'You postponed this during onboarding; add real information, services or products now.' : 'Add real business information, services or products.'),
      cta: fa ? 'تکمیل دانش' : 'Complete knowledge',
      href: facts.agentId ? `${agentBase}/knowledge` : agentBase,
      done: facts.hasKnowledge,
      icon: Database,
    },
    {
      key: 'channel',
      title: fa ? 'افزودن یک اتصال' : 'Connect a customer app',
      description: fa
        ? (facts.channelPostponed ? 'این مرحله را در آنبوردینگ رد کردید؛ هر وقت آماده بودید یک اتصال اضافه کنید.' : 'یک اتصال اضافه کنید تا پیام واقعی مشتری برسد.')
        : (facts.channelPostponed ? 'You postponed this during onboarding; connect an app whenever you are ready.' : 'Activate an app to receive real customer messages.'),
      cta: fa ? 'مدیریت اتصال‌ها' : 'Manage connections',
      href: facts.agentId ? `${agentBase}/channels` : agentBase,
      done: facts.hasActiveChannel,
      icon: Share2,
    },
    {
      key: 'test',
      title: fa ? 'یک گفتگوی واقعی را امتحان کنید' : 'Test the real experience',
      description: fa ? 'یک گفتگوی کامل را بررسی کنید و کیفیت پاسخ را بسنجید.' : 'Review a full conversation and verify response quality.',
      cta: fa ? 'آزمایش پاسخ' : 'Test responses',
      href: facts.agentId ? agentBase : '/agents',
      done: facts.hasConversation,
      icon: MessageCircleMore,
    },
  ]
  const requiredItems = items.filter((item) => !item.optional)
  const completedCount = requiredItems.filter((item) => item.done).length
  const progress = Math.round((completedCount / requiredItems.length) * 100)
  const requiredComplete = completedCount === requiredItems.length
  const remainingCount = requiredItems.length - completedCount
  const orderedItems = [
    ...items.filter((item) => !item.done),
    ...items.filter((item) => item.done),
  ]

  // A step finished since this device last saw the overview: the ring fills
  // from where it was, the count rolls up and a check settles in its middle,
  // once. The first visit on a device only records what is already done.
  const doneSignature = requiredItems.filter((item) => item.done).map((item) => item.key).join(',')
  const [from, setFrom] = useState<number | null>(null)
  const [cheer, setCheer] = useState(false)
  // The count remounts at the old value, then rolls up to the new one.
  const [rollKey, setRollKey] = useState(0)
  const seenKey = SEEN_KEY + (facts.agentId ?? 'none')
  useEffect(() => {
    const done = doneSignature ? doneSignature.split(',') : []
    let seen: unknown = null
    try { seen = JSON.parse(window.localStorage.getItem(seenKey) ?? 'null') } catch {}
    try { window.localStorage.setItem(seenKey, JSON.stringify(done)) } catch {}
    if (!Array.isArray(seen)) return
    const fresh = done.filter((key) => !seen.includes(key))
    if (!fresh.length || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    setFrom(done.length - fresh.length)
    setRollKey((key) => key + 1)
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        setFrom(null)
        setCheer(true)
      })
    })
    const end = window.setTimeout(() => setCheer(false), 2400)
    return () => {
      cancelAnimationFrame(frame)
      window.clearTimeout(end)
    }
  }, [doneSignature, seenKey])
  const shownCount = from ?? completedCount
  const shownProgress = Math.round((shownCount / requiredItems.length) * 100)

  async function dismiss() {
    if (dismissing) return
    setDismissing(true)
    setError(false)

    try {
      const response = await fetch('/api/dashboard/checklist', { method: 'DELETE' })
      if (!response.ok) throw new Error('dismiss failed')
      setVisible(false)
      router.refresh()
    } catch {
      setError(true)
      setDismissing(false)
    }
  }

  // O-6: the card goes away by itself once the essential work is done.
  if (!visible || requiredComplete) return null
  const pending = orderedItems.filter((item) => !item.done)
  const finished = orderedItems.filter((item) => item.done)

  const next = pending[0]
  const ring = 2 * Math.PI * 15
  const card = (
    <section
      aria-labelledby="dashboard-checklist-title"
      className="spatial-surface relative overflow-hidden rounded-sheet"
    >
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-[var(--border-subtle)] px-4 py-3.5 sm:px-5">
        <h2 id="dashboard-checklist-title" className="text-[15px] font-bold text-[var(--text-primary)]">
          {fa
            ? `${remainingCount.toLocaleString('fa-IR')} کار تا راه‌اندازی کامل`
            : `${remainingCount} ${remainingCount === 1 ? 'task' : 'tasks'} to finish setup`}
        </h2>
        <div
          className="flex min-w-32 flex-1 items-center gap-2"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={progress}
          aria-label={fa ? 'پیشرفت راه‌اندازی' : 'Setup progress'}
        >
          <div className="h-1.5 max-w-48 flex-1 overflow-hidden rounded-full bg-[var(--bg-muted)]">
            <div className="progress-fill h-full rounded-full bg-[var(--text-primary)]" style={progressStyle(progress)} />
          </div>
          <span className="text-[12px] font-semibold tabular-nums text-[var(--text-muted)]">
            {fa ? `${completedCount.toLocaleString('fa-IR')} از ${requiredItems.length.toLocaleString('fa-IR')}` : `${completedCount} of ${requiredItems.length}`}
          </span>
        </div>
        <button
          type="button"
          onClick={dismiss}
          disabled={dismissing}
          className="spatial-press grid h-9 w-9 shrink-0 place-items-center rounded-btn text-[var(--text-muted)] hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)] disabled:cursor-wait disabled:opacity-60"
          aria-label={fa ? 'حذف این کارت و دیگر نشان ندادن آن' : 'Remove this card and do not show it again'}
          title={fa ? 'دیگر نشان نده' : 'Do not show again'}
        >
          {dismissing ? <LoaderCircle className="h-4 w-4 animate-spin motion-reduce:animate-none" /> : <X className="h-4 w-4" />}
        </button>
        {error && (
          <p role="alert" className="w-full text-xs font-medium text-red-600">
            {fa ? 'حذف انجام نشد؛ دوباره تلاش کنید.' : 'Could not remove it. Please try again.'}
          </p>
        )}
      </div>

      <ul className="divide-y divide-[var(--border-subtle)]">
        {pending.map((item) => {
          const Icon = item.icon
          return (
            <li key={item.key}>
              <Link
                href={item.href}
                className="group flex items-center gap-3 px-4 py-3 transition-colors hover:bg-[var(--bg-surface)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--focus-ring)] sm:px-5"
              >
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-[var(--border-default)] bg-white text-[var(--text-muted)] group-hover:text-[var(--text-primary)]">
                  <Icon className="h-4 w-4" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-1.5">
                    <span className="text-sm font-bold text-[var(--text-primary)]">{item.title}</span>
                    {item.optional && (
                      <span className="rounded-full bg-[var(--bg-muted)] px-1.5 py-0.5 text-[12px] font-bold text-[var(--text-muted)]">{fa ? 'پیشنهادی' : 'Optional'}</span>
                    )}
                  </span>
                  <span className="mt-0.5 block text-[13px] leading-5 text-[var(--text-secondary)]">{item.description}</span>
                </span>
                <span className="hidden shrink-0 items-center gap-1 text-[13px] font-bold text-[var(--text-primary)] sm:inline-flex">
                  {item.cta}
                  <Arrow className="h-3.5 w-3.5 transition-transform group-hover:rtl:-translate-x-0.5 group-hover:ltr:translate-x-0.5" />
                </span>
              </Link>
            </li>
          )
        })}
      </ul>

      {finished.length > 0 && (
        <details className="group/done border-t border-[var(--border-subtle)]">
          {/* One short line that never wraps: the explanation lives inside the
              panel, so on a phone the row does not break into three lines. */}
          <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 whitespace-nowrap px-4 text-[12.5px] font-semibold text-[var(--text-muted)] hover:text-[var(--text-primary)] sm:px-5 [&::-webkit-details-marker]:hidden">
            <span aria-hidden className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-emerald-50 text-emerald-600">
              <Check className="h-3 w-3" strokeWidth={2.8} />
            </span>
            <span>{fa ? `انجام‌شده (${finished.length.toLocaleString('fa-IR')})` : `Done (${finished.length})`}</span>
            <ChevronDown aria-hidden className="ms-auto h-4 w-4 shrink-0 transition-transform duration-200 group-open/done:rotate-180 motion-reduce:transition-none" />
          </summary>
          <p className="m-0 px-4 pb-2 text-[12px] leading-5 text-[var(--text-hint)] sm:px-5">
            {fa ? 'کارهایی که در راه‌اندازی اولیه انجام دادید تیک خورده‌اند' : 'what you did during setup is ticked'}
          </p>
          <ul className="flex flex-wrap gap-1.5 px-4 pb-3 sm:px-5">
            {finished.map((item) => (
              <li key={item.key} className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-[12px] font-semibold text-emerald-800">
                <Check className="h-3 w-3" strokeWidth={2.6} />
                {item.title}
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  )

  // OV-A2: on the overview the setup is one slim row under the title — a
  // ring of progress and the next thing to do. Tapping it opens the four
  // steps in a sheet; closing the card for good works as before.
  return (
    <>
      <div className="dashboard-arrival spatial-surface flex min-h-14 items-center gap-1 rounded-card pe-1.5">
        <button
          ref={triggerRef}
          type="button"
          onClick={() => setSheetOpen(true)}
          aria-haspopup="dialog"
          className="flex min-h-14 min-w-0 flex-1 items-center gap-3 rounded-card px-3.5 text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--focus-ring)]"
        >
          <span className="relative grid h-9 w-9 shrink-0 place-items-center">
            <svg viewBox="0 0 36 36" className="h-9 w-9 -rotate-90" aria-hidden="true">
              <circle cx="18" cy="18" r="15" fill="none" stroke="var(--bg-muted)" strokeWidth="3.5" />
              <circle className="setup-ring-fill" data-instant={from !== null ? '' : undefined} cx="18" cy="18" r="15" fill="none" stroke="var(--text-primary)" strokeWidth="3.5" strokeLinecap="round" strokeDasharray={ring} strokeDashoffset={ring * (1 - shownProgress / 100)} />
            </svg>
            <span aria-hidden className="setup-cheer" data-show={cheer ? '' : undefined}>
              <Check className="h-3 w-3" strokeWidth={3} />
            </span>
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[13.5px] font-bold text-[var(--text-primary)]">
              {next ? (fa ? `کار بعدی: ${next.title}` : `Next: ${next.title}`) : (fa ? 'راه‌اندازی' : 'Setup')}
            </span>
            <span className="block text-[12px] tabular-nums text-[var(--text-muted)]">
              <RollingNumber key={rollKey} value={shownCount} locale={fa ? 'fa-IR' : 'en-US'} />
              {fa
                ? ` از ${requiredItems.length.toLocaleString('fa-IR')} کار راه‌اندازی`
                : ` of ${requiredItems.length} setup tasks`}
            </span>
          </span>
          <ChevronDown aria-hidden className="h-4 w-4 shrink-0 text-[var(--text-muted)]" />
        </button>
      </div>
      <MobileBottomSheet
        mobileOnly={false}
        open={sheetOpen}
        title={fa ? 'راه‌اندازی ویجنت' : 'Set up Vigent'}
        closeLabel={fa ? 'بستن' : 'Close'}
        triggerRef={triggerRef}
        onClose={() => setSheetOpen(false)}
      >
        {card}
      </MobileBottomSheet>
    </>
  )
}
