'use client'

import { useLocale } from 'next-intl'
import { useState, useEffect, useRef, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import { AnimatePresence, motion, useReducedMotion, type Variants } from 'framer-motion'
import {
  Briefcase,
  CalendarDays,
  Camera,
  Check,
  CircleAlert,
  GraduationCap,
  Globe,
  Headphones,
  Copy,
  Loader2,
  Minus,
  Settings2,
  ShoppingBag,
  ArrowLeft,
  type LucideIcon,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { SIGNUP_ONBOARDING_ENTRY_ID } from '@/lib/auth/signup-onboarding'
import { SalesChannelEntry, type SalesChannel } from '@/components/onboarding/sales-channel-entry'
import { WooConnectWizard } from '@/components/onboarding/woo-connect-wizard'
import { StoreAccessPrompt } from '@/components/agents/store-access-prompt'
import { TestPlayground } from '@/components/agent-builder/test-playground'
import { ChannelMark, type ChannelKey } from '@/components/ui/channel-mark'
import {
  BUSINESS_TYPES,
  getVerticalPack,
  getDefaultCapabilities,
  type BusinessTypeValue,
} from '@/lib/verticals/registry'
import type { BusinessProfile } from '@/lib/verticals/profile'
import { IconSwap } from '@/components/ui/icon-swap'

/**
 * Setup in three steps (O-4):
 *   1. منبع و خواندن — name, business type and where to read from; the agent
 *      is made from the type's template (O-2) and the site or Instagram page is
 *      read while the owner watches (O-7, O-8, O-9, N-5). A WordPress shop is
 *      offered the plugin instead (O-10).
 *   2. گفتگوی آزمایشی — the owner talks to their agent, sees where each answer
 *      came from and picks the tone (O-5, O-2).
 *   3. کانال — where customers will message. Finishing goes straight to the
 *      dashboard, whose top card keeps the remaining tasks (O-6).
 */

const ICONS: Record<BusinessTypeValue, LucideIcon> = {
  COMMERCE: ShoppingBag,
  APPOINTMENTS: CalendarDays,
  SERVICES: Briefcase,
  EDUCATION: GraduationCap,
  SUPPORT: Headphones,
  SOCIAL: Camera,
  CUSTOM: Settings2,
}

const EASE = [0.16, 1, 0.3, 1] as const

const stepVariants: Variants = {
  enter: (dir: number) => ({ opacity: 0, x: dir * 32, scale: dir === 0 ? 1 : 0.98 }),
  center: { opacity: 1, x: 0, scale: 1 },
  exit: (dir: number) => ({ opacity: 0, x: -dir * 32, scale: dir === 0 ? 1 : 0.98 }),
}

const staggerParent: Variants = {
  hidden: {},
  show: { transition: { staggerChildren: 0.06, delayChildren: 0.1 } },
}

const staggerChild: Variants = {
  hidden: { opacity: 0, y: 16 },
  show: { opacity: 1, y: 0, transition: { duration: 0.5, ease: EASE } },
}

type Phase = 'source' | 'test' | 'channel'
const TEST_SEEN_KEY = 'vigent:setup-test-seen'

interface Props {
  fromSignup?: boolean
  hasProfile: boolean
  hasAgent: boolean
  hasKnowledge: boolean
  hasChannel: boolean
  /** An Instagram account is connected; its scenarios are built after setup. */
  instagramConnected: boolean
  agentId: string | null
  businessType: string | null
  businessProfile: BusinessProfile | null
  /** The greeting the agent opens the test chat with. */
  welcomeMessage?: string | null
  /** The tone the agent has now (O-2). */
  formality?: 'formal' | 'casual'
}

export function OnboardingFlow({
  fromSignup = false,
  hasProfile,
  hasAgent,
  hasKnowledge,
  hasChannel,
  instagramConnected,
  agentId,
  businessType,
  businessProfile,
  welcomeMessage,
  formality = 'casual',
}: Props) {
  const fa = useLocale() !== 'en'
  const reduceMotion = useReducedMotion()
  const router = useRouter()
  const phaseContentRef = useRef<HTMLDivElement>(null)
  const [direction, setDirection] = useState(1)
  const [resolvedAgentId, setResolvedAgentId] = useState(agentId)
  const [wooJustConnected, setWooJustConnected] = useState(false)
  const [finishing, setFinishing] = useState(false)
  // Picked once from the server state; after that only the owner moves it,
  // so knowledge read in step 1 does not skip the test chat.
  const [phase, setPhase] = useState<Phase>(() => (!hasProfile || !hasAgent ? 'source' : hasChannel ? 'channel' : 'test'))
  const motionDirection = reduceMotion ? 0 : direction

  useEffect(() => {
    if (phase !== 'test' || !hasAgent) return
    try {
      if (window.localStorage.getItem(TEST_SEEN_KEY) === '1' && hasKnowledge) setPhase('channel')
    } catch {
      /* storage blocked: stay on the test chat */
    }
    // Only on the first render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => setResolvedAgentId(agentId), [agentId])

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' })
    document.documentElement.scrollTop = 0
    document.body.scrollTop = 0
    const frame = window.requestAnimationFrame(() => phaseContentRef.current?.focus({ preventScroll: true }))
    return () => window.cancelAnimationFrame(frame)
  }, [phase])

  // The channel step sends people to connect apps in other tabs; pick up the result.
  useEffect(() => {
    if (phase !== 'channel') return
    const interval = setInterval(() => router.refresh(), 4000)
    return () => clearInterval(interval)
  }, [phase, router])

  function go(next: Phase, dir: 1 | -1 = 1) {
    setDirection(dir)
    setPhase(next)
  }

  // O-6: no separate finish screen — setup closes and the dashboard's top
  // card keeps whatever is still left to do.
  async function finish(skipChannel: boolean) {
    if (finishing) return
    setFinishing(true)
    try {
      if (skipChannel) await skipSetupStep('SKIP_CHANNEL', router)
      if (!hasKnowledge) await skipSetupStep('SKIP_KNOWLEDGE', router).catch(() => null)
      const response = await fetch('/api/onboarding', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'FINISH' }),
      })
      if (!response.ok) throw new Error('FINISH_FAILED')
      router.push(instagramConnected ? '/instagram' : '/overview')
      router.refresh()
    } catch {
      setFinishing(false)
    }
  }

  return (
    <div className="relative bg-[var(--bg-base)]">
      <div className="pointer-events-none fixed inset-0">
        <div className="absolute left-1/4 top-0 h-[40rem] w-[40rem] -translate-x-1/2 rounded-full bg-[var(--bg-surface)] opacity-60 blur-3xl" />
      </div>

      <div
        data-onboarding-enter={fromSignup ? undefined : ''}
        className="relative z-10 mx-auto flex min-h-[calc(100dvh-5rem)] max-w-6xl flex-col px-4 py-5 has-[[data-sales-channel-entry]]:justify-center sm:justify-center sm:px-8 lg:overflow-hidden"
      >
        <AnimatePresence mode="wait" custom={motionDirection} initial={false}>
          <motion.div
            ref={phaseContentRef}
            key={phase}
            id={fromSignup ? SIGNUP_ONBOARDING_ENTRY_ID : undefined}
            tabIndex={-1}
            className="outline-none"
            custom={motionDirection}
            variants={stepVariants}
            initial="enter"
            animate="center"
            exit="exit"
            transition={{ duration: 0.4, ease: EASE }}
          >
            {phase === 'source' && (
              <SourceStep
                fromSignup={fromSignup}
                initialType={(businessType as BusinessTypeValue | null) ?? null}
                initialProfile={businessProfile}
                instagramConnected={instagramConnected}
                onAgent={(id) => setResolvedAgentId(id)}
                onWooConnected={() => setWooJustConnected(true)}
                onContinue={() => {
                  router.refresh()
                  go('test')
                }}
              />
            )}

            {phase === 'test' && resolvedAgentId && (
              <TestStep
                agentId={resolvedAgentId}
                welcomeMessage={welcomeMessage}
                initialFormality={formality}
                onBack={() => go('source', -1)}
                onContinue={() => {
                  try {
                    window.localStorage.setItem(TEST_SEEN_KEY, '1')
                  } catch {
                    /* storage blocked */
                  }
                  go('channel')
                }}
              />
            )}

            {phase === 'channel' && (
              <ChannelStep
                agentId={resolvedAgentId}
                instagramFirst={businessType === 'SOCIAL'}
                instagramConnected={instagramConnected}
                done={hasChannel}
                successBanner={wooJustConnected ? (fa ? 'سایتتان به ویجنت وصل شد' : 'Your site is now connected to Vigent') : undefined}
                onLinkCreated={() => router.refresh()}
                onSkip={() => finish(true)}
                onBack={() => go('test', -1)}
                onContinue={() => void finish(false)}
              />
            )}
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  )
}

// ─── Step 1: source and reading ─────────────────────────────────

type SourceKind = 'site' | 'instagram' | 'none'
type ReadRow = { key: 'pages' | 'summary' | 'products' | 'knowledge' | 'instagram'; status: 'waiting' | 'running' | 'done' | 'skipped' | 'failed'; result?: string }
type ReadState = { rows: ReadRow[]; finishedAt?: number } | null

const ROW_LABEL: Record<ReadRow['key'], { fa: string; en: string }> = {
  pages: { fa: 'خواندن صفحه‌های سایت', en: 'Reading the site’s pages' },
  summary: { fa: 'معرفی، ارسال، تماس و پرسش‌ها', en: 'About, shipping, contact and FAQ' },
  products: { fa: 'محصولات و قیمت‌ها', en: 'Products and prices' },
  knowledge: { fa: 'ساخت دانش ایجنت', en: 'Building the agent’s knowledge' },
  instagram: { fa: 'بیو و پست‌های اینستاگرام', en: 'Instagram bio and posts' },
}

function SourceStep({
  fromSignup,
  initialType,
  initialProfile,
  instagramConnected,
  onAgent,
  onWooConnected,
  onContinue,
}: {
  fromSignup: boolean
  initialType: BusinessTypeValue | null
  initialProfile: BusinessProfile | null
  instagramConnected: boolean
  onAgent: (agentId: string) => void
  onWooConnected: () => void
  onContinue: () => void
}) {
  const fa = useLocale() !== 'en'
  const reduceMotion = useReducedMotion()
  const [businessName, setBusinessName] = useState(initialProfile?.businessName ?? '')
  const [type, setType] = useState<BusinessTypeValue>(initialType ?? 'COMMERCE')
  const [source, setSource] = useState<SourceKind>(initialProfile?.website ? 'site' : instagramConnected ? 'instagram' : 'site')
  const [website, setWebsite] = useState(initialProfile?.website ?? '')
  const [showSalesChannels, setShowSalesChannels] = useState(!initialProfile && !initialType)
  const [salesChannel, setSalesChannel] = useState<SalesChannel | null>(null)
  const [nameInvalid, setNameInvalid] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [reading, setReading] = useState<null | 'site' | 'instagram'>(null)
  const [state, setState] = useState<ReadState>(null)
  const [wordpress, setWordpress] = useState<null | 'offer' | 'wizard' | 'access'>(null)
  const businessNameRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (salesChannel && !showSalesChannels) businessNameRef.current?.focus({ preventScroll: true })
  }, [salesChannel, showSalesChannels])

  // O-9: poll the reading rows until they are all settled.
  useEffect(() => {
    if (!reading) return
    let alive = true
    const tick = async () => {
      const res = await fetch(`/api/onboarding/read?source=${reading}`, { cache: 'no-store' }).catch(() => null)
      const data = res?.ok ? ((await res.json()) as { state: ReadState }) : null
      if (alive && data?.state) setState(data.state)
    }
    void tick()
    const interval = window.setInterval(() => void tick(), 1500)
    return () => {
      alive = false
      window.clearInterval(interval)
    }
  }, [reading])
  const finished = Boolean(state?.finishedAt)

  async function start() {
    if (busy) return
    // Instagram that is not connected yet is read right after it connects (step 3).
    const effective: SourceKind = source === 'instagram' && !instagramConnected ? 'none' : source
    if (businessName.trim().length < 2) {
      setNameInvalid(true)
      setError('')
      requestAnimationFrame(() => {
        const field = businessNameRef.current
        field?.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'center' })
        field?.focus({ preventScroll: true })
      })
      return
    }
    if (source === 'site' && website.trim().length < 4) {
      setError(fa ? 'نشانی سایت را بنویسید، یا «سایت ندارم» را بزنید.' : 'Enter the site address, or pick “No website”.')
      return
    }
    setNameInvalid(false)
    setBusy(true)
    setError('')
    try {
      const profile = await fetch('/api/onboarding', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          businessType: type,
          businessName: businessName.trim(),
          capabilities: initialType === type && initialProfile?.capabilities?.length ? initialProfile.capabilities : getDefaultCapabilities(type),
          extras: initialProfile?.extras ?? [],
          website: effective === 'site' ? website.trim() : '',
          locale: fa ? 'fa' : 'en',
        }),
      })
      if (!profile.ok) throw new Error('PROFILE')
      // O-2: goal and name come from the type's template; tone is set in step 2.
      const agent = await fetch('/api/agents', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ setupMode: 'recommended', formality: 'casual' }),
      })
      const agentData = (await agent.json().catch(() => null)) as { agent?: { id?: string } } | null
      if (!agent.ok || !agentData?.agent?.id) throw new Error('AGENT')
      onAgent(agentData.agent.id)

      if (effective === 'none') {
        onContinue()
        return
      }
      const read = await fetch('/api/onboarding/read', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(effective === 'site' ? { source: 'site', url: website.trim() } : { source: 'instagram' }),
      })
      const readData = (await read.json().catch(() => null)) as { wordpress?: boolean; error?: string } | null
      if (readData?.wordpress) {
        setWordpress('offer')
        return
      }
      if (!read.ok) throw new Error(readData?.error ?? 'READ')
      setReading(effective === 'site' ? 'site' : 'instagram')
    } catch (cause) {
      const code = cause instanceof Error ? cause.message : ''
      setError(code === 'INVALID_URL'
        ? (fa ? 'نشانی سایت درست نیست.' : 'That address is not valid.')
        : code === 'RATE_LIMIT'
          ? (fa ? 'چند دقیقه بعد دوباره امتحان کنید.' : 'Try again in a few minutes.')
          : (fa ? 'انجام نشد؛ دوباره امتحان کنید.' : 'That did not work; try again.'))
    } finally {
      setBusy(false)
    }
  }

  // O-10: a WordPress shop goes to the plugin — exact, live prices and stock.
  if (wordpress) {
    return (
      <motion.div variants={staggerParent} initial="hidden" animate="show" className="mx-auto max-w-xl">
        <StepHeading
          title={fa ? 'سایت شما وردپرسی است' : 'Your site runs WordPress'}
          subtitle={fa ? 'با افزونهٔ ویجنت، محصولات، قیمت و موجودی همان لحظه به‌روز می‌شوند؛ دقیق‌تر از خواندن صفحه‌ها.' : 'With the Vigent plugin, products, prices and stock update the moment they change, more exact than reading pages.'}
        />
        <motion.div variants={staggerChild} className="mt-6">
          {wordpress === 'offer' && (
            <div className="flex flex-wrap items-center justify-center gap-2">
              <button type="button" onClick={() => setWordpress('wizard')} className={PRIMARY_BTN}>{fa ? 'نصب و اتصال افزونه' : 'Install and connect the plugin'}</button>
              <SkipLink label={fa ? 'بعداً؛ ادامه' : 'Later, continue'} busy={false} onClick={onContinue} />
            </div>
          )}
          {wordpress === 'wizard' && (
            <WooConnectWizard
              onConnected={() => {
                onWooConnected()
                setWordpress('access')
              }}
              onDismiss={() => setWordpress('offer')}
            />
          )}
          {wordpress === 'access' && <StoreAccessPrompt onDone={onContinue} onSkip={onContinue} />}
        </motion.div>
      </motion.div>
    )
  }

  if (reading) {
    const rows = state?.rows ?? []
    return (
      <motion.div variants={staggerParent} initial="hidden" animate="show" className="mx-auto max-w-lg">
        <StepHeading
          title={finished ? (fa ? 'این‌ها را خواندم' : 'Here is what I read') : (fa ? 'در حال خواندن…' : 'Reading…')}
          subtitle={reading === 'site'
            ? (fa ? 'محصولات و قیمت‌ها هر ۲۴ ساعت دوباره خوانده می‌شوند.' : 'Products and prices are read again every 24 hours.')
            : (fa ? 'بیو و ۳۰ پست آخر؛ هایلایت‌ها از طرف اینستاگرام قابل خواندن نیستند.' : 'The bio and the last 30 posts; Instagram does not let apps read highlights.')}
        />
        <motion.ul variants={staggerChild} className="spatial-surface mt-6 divide-y divide-[var(--border-subtle)] rounded-card" aria-live="polite">
          {(rows.length ? rows : [{ key: reading === 'site' ? 'pages' : 'instagram', status: 'running' } as ReadRow]).map((row) => (
            <li key={row.key} className="flex min-h-14 items-center gap-3 px-4 py-3">
              <ReadMark status={row.status} />
              <span className="min-w-0 flex-1">
                <span className={cn('block text-[14px] font-semibold', row.status === 'waiting' ? 'text-[var(--text-muted)]' : 'text-[var(--text-primary)]')}>{fa ? ROW_LABEL[row.key].fa : ROW_LABEL[row.key].en}</span>
                {row.result ? <span className="vg-read-result block text-[13px] text-[var(--text-muted)]">{row.result}</span> : null}
              </span>
            </li>
          ))}
        </motion.ul>
        <motion.div variants={staggerChild} className="mt-5 flex items-center justify-between gap-3">
          <p className="text-[12px] text-[var(--text-hint)]">{finished ? '' : (fa ? 'می‌توانید منتظر نمانید؛ خواندن پشت صحنه ادامه پیدا می‌کند.' : 'No need to wait; reading carries on in the background.')}</p>
          <button type="button" onClick={onContinue} className={PRIMARY_BTN}>
            {finished ? (fa ? 'گفتگوی آزمایشی' : 'Try a conversation') : (fa ? 'ادامه' : 'Continue')}
            <ArrowLeft className="h-4 w-4" />
          </button>
        </motion.div>
      </motion.div>
    )
  }

  if (showSalesChannels) {
    return <SalesChannelEntry fa={fa} fromSignup={fromSignup} onChoose={(channel) => {
      setSalesChannel(channel)
      setSource(channel === 'both' ? 'site' : channel)
      setShowSalesChannels(false)
    }} />
  }

  const sourceOption = (kind: SourceKind, label: string, Icon: LucideIcon) => (
    <button
      type="button"
      onClick={() => setSource(kind)}
      aria-pressed={source === kind}
      className={cn(
        'spatial-press flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl border px-3 text-[13px] font-semibold transition-colors',
        source === kind ? 'border-[var(--text-primary)] bg-[var(--text-primary)] text-white' : 'border-[var(--border-default)] bg-white text-[var(--text-secondary)] hover:border-[var(--border-hover)]',
      )}
    >
      <Icon className="h-4 w-4" aria-hidden />
      {label}
    </button>
  )

  return (
    <motion.div variants={staggerParent} initial={false} animate="show" className="mx-auto max-w-xl">
      <StepHeading
        title={fa ? 'از کجا یاد بگیرد؟' : 'Where should it learn from?'}
        subtitle={fa ? 'نام کسب‌وکار و سایت یا اینستاگرامتان را بدهید؛ بقیه را خودش می‌خواند.' : 'Give your business name and your site or Instagram; it reads the rest.'}
      />

      <motion.div
        variants={staggerChild}
        className="spatial-surface mt-6 space-y-5 rounded-card p-4 sm:p-5"
      >
        <div>
          <label htmlFor="setup-business-name" className="ui-field-label">{fa ? 'نام کسب‌وکار' : 'Business name'}</label>
          <input
            id="setup-business-name"
            ref={businessNameRef}
            value={businessName}
            onChange={(event) => {
              setBusinessName(event.target.value)
              if (nameInvalid) setNameInvalid(false)
            }}
            aria-invalid={nameInvalid}
            aria-describedby={nameInvalid ? 'business-name-error' : undefined}
            className={cn('input text-[16px] md:text-sm', nameInvalid && 'border-red-500 focus:border-red-500')}
            placeholder={fa ? 'مثلاً گلدان‌سرا' : 'e.g. Pot House'}
            maxLength={80}
          />
          {nameInvalid && <p id="business-name-error" role="alert" className="mt-1.5 text-[13px] font-medium text-red-600">نام کسب‌وکار را بنویسید.</p>}
        </div>

        <div>
          <p className="ui-field-label">{fa ? 'نوع کسب‌وکار' : 'Business type'}</p>
          <div className="flex flex-wrap gap-1.5">
            {BUSINESS_TYPES.map((value) => {
              const Icon = ICONS[value]
              const pack = getVerticalPack(value)
              const active = type === value
              return (
                <button
                  key={value}
                  type="button"
                  onClick={() => setType(value)}
                  aria-pressed={active}
                  className={cn(
                    'spatial-press inline-flex min-h-10 items-center gap-1.5 rounded-full border px-3 text-[13px] font-semibold transition-colors',
                    active ? 'border-[var(--signal)] bg-[var(--signal-soft)] text-[var(--signal-strong)]' : 'border-[var(--border-default)] bg-white text-[var(--text-secondary)] hover:border-[var(--border-hover)]',
                  )}
                >
                  <Icon className="h-4 w-4" aria-hidden />
                  {fa ? pack.titleFa : pack.titleEn ?? pack.titleFa}
                </button>
              )
            })}
          </div>
        </div>

        <div>
          <p className="ui-field-label">{fa ? 'از کجا بخواند؟' : 'Read from'}</p>
          <div className="flex flex-wrap gap-2">
            {sourceOption('site', fa ? 'سایت' : 'Website', Globe)}
            {sourceOption('instagram', fa ? 'اینستاگرام' : 'Instagram', Camera)}
            {sourceOption('none', fa ? 'هیچ‌کدام' : 'Neither', Minus)}
          </div>
          {source === 'site' && (
            <input
              type="text"
              inputMode="url"
              dir="ltr"
              value={website}
              onChange={(event) => setWebsite(event.target.value)}
              placeholder="shop.example.com"
              aria-label={fa ? 'نشانی سایت' : 'Website address'}
              className="input mt-2 text-[16px] md:text-sm"
            />
          )}
          {source === 'site' && salesChannel === 'both' && (
            <p className="mt-2 text-[13px] leading-6 text-[var(--text-muted)]">
              {fa ? 'اول سایت را می‌خوانیم. در قدم سوم می‌توانید اینستاگرام را هم وصل کنید.' : 'We’ll read your website first. You can connect Instagram in step three.'}
            </p>
          )}
          {source === 'instagram' && (
            <p className="mt-2 text-[13px] leading-6 text-[var(--text-muted)]">
              {instagramConnected
                ? (fa ? 'اینستاگرام وصل است؛ بیو و ۳۰ پست آخر خوانده می‌شود.' : 'Instagram is connected; the bio and the last 30 posts are read.')
                : (fa ? 'در قدم سوم اینستاگرام را وصل کنید؛ همان لحظه بیو و پست‌ها خوانده می‌شود.' : 'Connect Instagram in step 3; the bio and posts are read right then.')}
            </p>
          )}
          {source === 'none' && (
            <p className="mt-2 text-[13px] leading-6 text-[var(--text-muted)]">{fa ? 'اشکالی ندارد؛ در گفتگوی آزمایشی هر چیزی که کم باشد همان‌جا اضافه می‌کنید.' : 'That’s fine; in the test chat you add whatever is missing right there.'}</p>
          )}
        </div>

        {error && (
          <p role="alert" className="flex items-center gap-1.5 text-[13px] font-medium text-red-600"><CircleAlert className="h-4 w-4" />{error}</p>
        )}
        <button type="button" onClick={() => void start()} disabled={busy} aria-busy={busy} className={cn(PRIMARY_BTN, 'w-full')}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          {source === 'none' || (source === 'instagram' && !instagramConnected) ? (fa ? 'ساخت ایجنت و ادامه' : 'Create the agent and continue') : (fa ? 'ساخت ایجنت و شروع خواندن' : 'Create the agent and start reading')}
        </button>
      </motion.div>
    </motion.div>
  )
}

/** N-5: a spinner that turns into a tick (or a dash) in 200 ms. */
function ReadMark({ status }: { status: ReadRow['status'] }) {
  return (
    <span
      aria-hidden
      className={cn(
        'grid h-7 w-7 shrink-0 place-items-center rounded-full transition-[background-color,color] duration-200',
        status === 'done' ? 'bg-emerald-600 text-white' : status === 'failed' ? 'bg-amber-100 text-amber-800' : status === 'skipped' ? 'bg-[var(--bg-muted)] text-[var(--text-muted)]' : 'bg-[var(--bg-surface)] text-[var(--text-muted)]',
      )}
    >
      {status === 'running' ? <Loader2 className="h-4 w-4 animate-spin" /> : status === 'done' ? <Check className="vg-read-tick h-4 w-4" strokeWidth={3} /> : status === 'waiting' ? <span className="h-1.5 w-1.5 rounded-full bg-current" /> : <Minus className="h-4 w-4" />}
    </span>
  )
}

// ─── Step 2: test conversation and tone ─────────────────────────

function TestStep({
  agentId,
  welcomeMessage,
  initialFormality,
  onBack,
  onContinue,
}: {
  agentId: string
  welcomeMessage?: string | null
  initialFormality: 'formal' | 'casual'
  onBack: () => void
  onContinue: () => void
}) {
  const fa = useLocale() !== 'en'
  const [formality, setFormality] = useState(initialFormality)
  const [saving, setSaving] = useState(false)

  async function changeTone(next: 'formal' | 'casual') {
    if (next === formality || saving) return
    setFormality(next)
    setSaving(true)
    await fetch(`/api/agents/${agentId}/tone`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ formality: next }),
    }).catch(() => null)
    setSaving(false)
  }

  return (
    <motion.div variants={staggerParent} initial="hidden" animate="show" className="mx-auto w-full max-w-4xl">
      <StepHeading
        title={fa ? 'از ایجنتتان بپرسید' : 'Ask your agent'}
        subtitle={fa ? 'مثل یک مشتری سؤال کنید. زیر هر جواب می‌بینید از کجا آمده؛ اگر چیزی کم بود همان‌جا اضافه کنید.' : 'Ask like a customer. Under each answer you see where it came from; add anything missing right there.'}
      />
      <motion.div variants={staggerChild} className="mt-6 grid gap-4 lg:grid-cols-[minmax(0,1fr)_16rem]">
        <TestPlayground agentId={agentId} welcomeMessage={welcomeMessage} showSources heightClass="h-[min(34rem,68dvh)] min-h-[24rem]" />
        <aside className="space-y-3">
          <div className="spatial-surface rounded-card p-4">
            <p className="text-[13px] font-bold text-[var(--text-primary)]">{fa ? 'لحن جواب‌ها' : 'Tone'}</p>
            <div role="radiogroup" aria-label={fa ? 'لحن جواب‌ها' : 'Tone'} className="ui-seg mt-2 grid grid-cols-2 text-[13px]">
              {(['casual', 'formal'] as const).map((value) => (
                <button key={value} type="button" role="radio" aria-checked={formality === value} data-active={formality === value ? 'true' : undefined} onClick={() => void changeTone(value)} className="ui-seg-tab min-h-10">
                  {value === 'casual' ? (fa ? 'خودمانی' : 'Casual') : (fa ? 'رسمی' : 'Formal')}
                </button>
              ))}
            </div>
            <p className="mt-2 text-[12px] leading-5 text-[var(--text-muted)]">
              {formality === 'casual' ? (fa ? '«سلام! بله موجوده، کدوم رنگ رو می‌خواید؟»' : '“Hi! Yes, it’s in stock. Which colour?”') : (fa ? '«سلام، بله موجود است. کدام رنگ را می‌خواهید؟»' : '“Hello, yes, it is in stock. Which colour would you like?”')}
            </p>
          </div>
          <div className="rounded-card border border-dashed border-[var(--border-default)] p-4 text-[12px] leading-6 text-[var(--text-muted)]">
            {fa ? 'هدف و نام ایجنت از الگوی کسب‌وکارتان آمده و هر وقت خواستید در «ایجنت › تنظیمات» عوض می‌شود.' : 'The agent’s goal and name come from your business template; change them any time in Agent › Settings.'}
          </div>
        </aside>
      </motion.div>
      <motion.div variants={staggerChild} className="mt-4 flex items-center justify-between gap-3">
        <BackLink label={fa ? 'بازگشت' : 'Back'} onClick={onBack} />
        <button type="button" onClick={onContinue} className={PRIMARY_BTN}>
          {fa ? 'ادامه: کانال' : 'Continue: channel'}
          <ArrowLeft className="h-4 w-4" />
        </button>
      </motion.div>
    </motion.div>
  )
}

// ─── Shared step heading ────────────────────────────────────────
function StepHeading({ title, subtitle }: { title: string; subtitle?: ReactNode }) {
  return (
    <motion.div variants={staggerChild} className="text-center">
      <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)] text-balance sm:text-3xl">{title}</h1>
      {subtitle ? <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-[var(--text-muted)]">{subtitle}</p> : null}
    </motion.div>
  )
}

function BackLink({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="spatial-press inline-flex min-h-11 items-center gap-2 rounded-xl px-3 text-[13px] font-medium text-[var(--text-muted)] hover:bg-white hover:text-[var(--text-primary)]"
    >
      <ArrowLeft className="h-4 w-4 rotate-180" />
      {label}
    </button>
  )
}

function SkipLink({ label, busy, onClick }: { label: string; busy: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={busy}
      className="spatial-press inline-flex min-h-11 items-center gap-2 rounded-xl px-3 text-[13px] font-medium text-[var(--text-secondary)] hover:bg-white hover:text-[var(--text-primary)] disabled:cursor-wait disabled:opacity-60"
    >
      {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
      {label}
      {!busy && <ArrowLeft className="h-4 w-4" />}
    </button>
  )
}

const PRIMARY_BTN = 'spatial-press inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[var(--text-primary)] px-6 text-[13px] font-semibold text-white shadow-[var(--shadow-control)] hover:bg-black'
const ROW_BTN_DARK = 'spatial-press inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[var(--text-primary)] px-3.5 text-[12px] font-semibold text-white shadow-[var(--shadow-control)] hover:bg-black disabled:cursor-wait'
const ROW_BTN_LIGHT = 'spatial-press inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-[var(--border-default)] bg-white px-3.5 text-[12px] font-semibold text-[var(--text-primary)] hover:border-[var(--border-strong)] disabled:cursor-wait'

// ─── Step 3: channel ────────────────────────────────────────────

const CHANNEL_TILES: { key: ChannelKey; fa: string; en: string; hintFa: string; hintEn: string }[] = [
  { key: 'WEB_WIDGET', fa: 'ویجت سایت', en: 'Website widget', hintFa: 'یک خط کد در سایت شما', hintEn: 'One line of code on your site' },
  { key: 'INSTAGRAM', fa: 'اینستاگرام', en: 'Instagram', hintFa: 'دایرکت، کامنت و استوری', hintEn: 'DMs, comments and stories' },
  { key: 'TELEGRAM', fa: 'تلگرام', en: 'Telegram', hintFa: 'با توکن ربات', hintEn: 'With a bot token' },
  { key: 'BALE', fa: 'بله', en: 'Bale', hintFa: 'با توکن ربات', hintEn: 'With a bot token' },
  { key: 'RUBIKA', fa: 'روبیکا', en: 'Rubika', hintFa: 'با توکن ربات', hintEn: 'With a bot token' },
]

function randomSlug() {
  return `chat-${Math.random().toString(36).slice(2, 8)}`
}

function ChannelStep({
  agentId,
  instagramFirst,
  instagramConnected,
  done,
  successBanner,
  onLinkCreated,
  onSkip,
  onBack,
  onContinue,
}: {
  agentId: string | null
  /** Instagram-first businesses see Instagram as the highlighted tile. */
  instagramFirst: boolean
  instagramConnected: boolean
  done: boolean
  successBanner?: string
  onLinkCreated: () => void
  onSkip: () => Promise<void>
  onBack: () => void
  onContinue: () => void
}) {
  const fa = useLocale() !== 'en'
  const [skipping, setSkipping] = useState(false)
  const [creating, setCreating] = useState(false)
  const [linkUrl, setLinkUrl] = useState('')
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState('')
  const channelsHref = agentId ? `/agents/${agentId}/channels` : '/agents'

  async function skip() {
    if (skipping) return
    setSkipping(true)
    try {
      await onSkip()
    } finally {
      setSkipping(false)
    }
  }

  async function createLink() {
    if (!agentId || creating) return
    setCreating(true)
    setError('')
    try {
      // A random address can clash; a couple of retries is plenty.
      for (let attempt = 0; attempt < 3; attempt++) {
        const res = await fetch(`/api/agents/${agentId}/chat-link`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ slug: randomSlug(), enabled: true }),
        })
        if (res.status === 409) continue
        if (!res.ok) throw new Error()
        const data = await res.json().catch(() => null)
        if (typeof data?.link?.url !== 'string') throw new Error()
        setLinkUrl(data.link.url)
        onLinkCreated()
        return
      }
      throw new Error()
    } catch {
      setError(fa ? 'ساخت لینک انجام نشد؛ دوباره تلاش کنید.' : 'The link could not be created. Try again.')
    } finally {
      setCreating(false)
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(linkUrl)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1600)
    } catch {
      /* the address stays selectable on screen */
    }
  }

  const tileBase = 'spatial-surface flex flex-col gap-1 rounded-card p-3.5 text-start'

  return (
    <motion.div variants={staggerParent} initial="hidden" animate="show" className="mx-auto max-w-2xl text-center">
      {successBanner && (
        <motion.div
          variants={staggerChild}
          className="mx-auto mb-5 flex max-w-md items-center justify-center gap-2.5 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-emerald-800"
        >
          <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-emerald-600 text-white">
            <Check className="h-3.5 w-3.5" strokeWidth={3} />
          </span>
          <p className="text-[13px] font-semibold leading-5">{successBanner}</p>
        </motion.div>
      )}

      <StepHeading
        title={fa ? 'مشتری از کجا پیام بدهد؟' : 'Where will customers message you?'}
        subtitle={fa ? 'چت لینک همین حالا ساخته می‌شود. بقیه چند دقیقه کار دارند.' : 'The chat link is ready in one click. The others take a few minutes.'}
      />

      <motion.div variants={staggerChild} className="mt-6 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
        <div className={cn(tileBase, !instagramFirst && 'ring-[1.5px] ring-[var(--text-primary)]')}>
          <div className="flex items-center justify-between gap-2">
            <ChannelMark channel="CHAT_LINK" size="sm" className="!h-9 !w-9 !rounded-xl" />
            <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[12px] font-medium text-emerald-700">{fa ? 'یک کلیک' : 'One click'}</span>
          </div>
          <span className="mt-1 text-[13px] font-bold text-[var(--text-primary)]">{fa ? 'چت لینک' : 'Chat link'}</span>
          <span className="text-[12px] leading-5 text-[var(--text-muted)]">{fa ? 'صفحهٔ گفتگوی آماده، بدون سایت' : 'A ready chat page, no website needed'}</span>
          {linkUrl ? (
            <button type="button" onClick={() => void copy()} className={cn(ROW_BTN_LIGHT, 'mt-2 w-full')}>
              <IconSwap active={copied} idle={<Copy className="h-3.5 w-3.5" />} done={<Check className="h-3.5 w-3.5" />} />
              {copied ? (fa ? 'کپی شد' : 'Copied') : (fa ? 'کپی لینک' : 'Copy link')}
            </button>
          ) : (
            <button type="button" onClick={() => void createLink()} disabled={creating || !agentId} aria-busy={creating} className={cn(instagramFirst ? ROW_BTN_LIGHT : ROW_BTN_DARK, 'mt-2 w-full')}>
              {creating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
              {fa ? 'ساخت لینک' : 'Create link'}
            </button>
          )}
        </div>

        {CHANNEL_TILES.map((tile) => {
          const primary = instagramFirst && tile.key === 'INSTAGRAM'
          // Connected already: nothing left to do here, scenarios come after setup.
          const connected = tile.key === 'INSTAGRAM' && instagramConnected
          return (
            <div key={tile.key} className={cn(tileBase, primary && 'ring-[1.5px] ring-[var(--text-primary)]')}>
              <ChannelMark channel={tile.key} size="sm" className="!h-9 !w-9 !rounded-xl" />
              <span className="mt-1 text-[13px] font-bold text-[var(--text-primary)]">{fa ? tile.fa : tile.en}</span>
              <span className="text-[12px] leading-5 text-[var(--text-muted)]">
                {connected
                  ? (fa ? 'سناریوها بعد از راه‌اندازی، در تب اینستاگرام' : 'Scenarios come after setup, in the Instagram tab')
                  : (fa ? tile.hintFa : tile.hintEn)}
              </span>
              {connected ? (
                <span className="mt-2 inline-flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-50 px-3.5 text-[12px] font-semibold text-emerald-700">
                  <Check className="h-3.5 w-3.5" strokeWidth={3} />
                  {fa ? 'وصل شد' : 'Connected'}
                </span>
              ) : (
                <a href={tile.key === 'INSTAGRAM' ? '/instagram' : channelsHref} className={cn(primary ? ROW_BTN_DARK : ROW_BTN_LIGHT, 'mt-2 w-full')}>
                  {tile.key === 'WEB_WIDGET' ? (fa ? 'دریافت کد' : 'Get the code') : (fa ? 'اتصال' : 'Connect')}
                </a>
              )}
            </div>
          )
        })}
      </motion.div>

      {linkUrl && (
        <p role="status" className="mt-3 text-[13px] text-[var(--text-secondary)]">
          {fa ? 'چت لینک ساخته شد: ' : 'Chat link created: '}
          <span dir="ltr" className="select-all font-medium text-[var(--text-primary)]">{linkUrl}</span>
        </p>
      )}
      {error && <p role="alert" className="mt-3 text-xs font-medium text-red-600">{error}</p>}

      <motion.div variants={staggerChild} className="mt-4 flex items-center justify-between gap-3">
        <BackLink label={fa ? 'بازگشت' : 'Back'} onClick={onBack} />
        {done || linkUrl ? (
          <button type="button" onClick={onContinue} className={PRIMARY_BTN}>
            {fa ? 'ادامه' : 'Continue'}
            <ArrowLeft className="h-4 w-4" />
          </button>
        ) : (
          <SkipLink label={skipping ? (fa ? 'در حال ثبت…' : 'Saving…') : (fa ? 'فعلاً رد می‌کنم' : 'Skip for now')} busy={skipping} onClick={() => void skip()} />
        )}
      </motion.div>
    </motion.div>
  )
}

async function skipSetupStep(action: 'SKIP_KNOWLEDGE' | 'SKIP_CHANNEL', router: ReturnType<typeof useRouter>) {
  const response = await fetch('/api/onboarding', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action }),
  })
  if (!response.ok) throw new Error('SKIP_FAILED')
  router.refresh()
}
