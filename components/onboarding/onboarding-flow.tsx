'use client'

import { useLocale } from 'next-intl'
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import { AnimatePresence, motion, useReducedMotion, type Variants } from 'framer-motion'
import {
  ArrowLeft,
  BookOpen,
  Briefcase,
  CalendarDays,
  Check,
  CircleAlert,
  CircleSlash,
  Copy,
  ExternalLink,
  Globe,
  GraduationCap,
  Headphones,
  Layers,
  LayoutGrid,
  Loader2,
  MessageCircle,
  MessagesSquare,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  type LucideIcon,
} from '@/components/ui/icons'
import { cn } from '@/lib/utils'
import { notify } from '@/lib/notify'
import { SIGNUP_ONBOARDING_ENTRY_ID } from '@/lib/auth/signup-onboarding'
import { WooConnectWizard } from '@/components/onboarding/woo-connect-wizard'
import { StoreAccessPrompt } from '@/components/agents/store-access-prompt'
import { TestPlayground } from '@/components/agent-builder/test-playground'
import { ChannelMark, type ChannelKey } from '@/components/ui/channel-mark'
import { InstagramGlyph } from '@/components/marketing/social-links'
import { IconSwap } from '@/components/ui/icon-swap'
import { AnalysisChecklist, type ChecklistRow } from '@/components/onboarding/analysis-checklist'
import { OnboardingIntroVideo } from '@/components/onboarding/onboarding-intro-video'
import { SETUP_EASE, SetupBody, SetupCard, SetupFooter, SetupScroll, SetupStage, SetupTopBar } from '@/components/onboarding/setup-frame'
import { getVerticalPack, normalizeCapabilities, type BusinessTypeValue, type CapabilityKey } from '@/lib/verticals/registry'
import type { BusinessProfile, SalesChannelValue, SetupState, SitePlatform } from '@/lib/verticals/profile'
import { PLATFORM_LABEL } from '@/lib/onboarding/platforms'
import { setupResumePhase, setupStepsFor, type SetupPhase } from '@/lib/onboarding/setup-steps'
import {
  INTAKE_LIMITS,
  firstMissingIntake,
  intakeQuestionsFor,
  isIntakeAnswered,
  isIntakeQuestionShown,
  type IntakeAnswers,
  type IntakeKind,
  type IntakeQuestion,
} from '@/lib/onboarding/business-intake'
import { requestInstagramOAuth } from '@/components/channels/instagram-connect-wizard'
import { InstagramTesterSteps, instagramAccessErrorText, useInstagramAccess } from '@/components/channels/instagram-access-gate'
import { INSTAGRAM_CORRECTION_COPY, INSTAGRAM_NOT_APPROVED, cleanInstagramHandle, type InstagramAccess } from '@/lib/instagram/access-shared'
import { normalizeSlug } from '@/lib/chat-link/config'
import { SETTLE } from '@/lib/motion'
import { SegmentIndicator } from '@/components/ui/segment-indicator'

/**
 * Setup shares one card and counts the steps that apply to this business:
 *   1. کسب‌وکار — name, type, and whether there is a site and/or an Instagram
 *      page. The agent is made here from the type's template (O-2).
 *   2. با ویجنت آشنا شوید — the introduction video, with a skip button.
 *   3. سایت — the address (its builder is found while typing), then the
 *      site is analysed row by row (O-7, O-9, N-5): the type is corrected if
 *      needed, sections switched on, knowledge written, products read.
 *      A WooCommerce shop must connect the plugin to finish (O-10).
 *   4. اینستاگرام — until Meta's review is through, the page's username goes
 *      to support (who add it to the app's testers); the owner connects it
 *      in the last step, without leaving setup. A connected page is read (O-8).
 *   5. معرفی کسب‌وکار — questions shaped by the business type, all required
 *      (no skip). Always asked without a site or page («هیچ‌کدام»); with
 *      one, only when reading it gave the agent nothing. The answers become
 *      the agent's knowledge before the test chat.
 *   6. گفتگوی آزمایشی — talk to the agent and pick the tone (O-5, O-2).
 *   7. کانال — where customers will message. Every channel is set up in its
 *      own panel inside this card (Instagram's login comes back to it); a
 *      trial takes one connection, and a full plan offers to replace the
 *      current one. Once a channel is live the step shows it, and finishing
 *      goes to the dashboard, whose top card keeps the remaining tasks (O-6).
 */

type Phase = SetupPhase
type SalesChannel = SalesChannelValue

const ICONS: Record<BusinessTypeValue, LucideIcon> = {
  COMMERCE: ShoppingBag,
  APPOINTMENTS: CalendarDays,
  SERVICES: Briefcase,
  EDUCATION: GraduationCap,
  SUPPORT: Headphones,
  SOCIAL: MessageCircle,
  CUSTOM: LayoutGrid,
}
const SHORT_TYPE: Record<BusinessTypeValue, { fa: string; en: string }> = {
  COMMERCE: { fa: 'فروشگاه', en: 'Store' },
  APPOINTMENTS: { fa: 'نوبت‌دهی', en: 'Bookings' },
  SERVICES: { fa: 'خدمات', en: 'Services' },
  EDUCATION: { fa: 'آموزش', en: 'Courses' },
  SUPPORT: { fa: 'پشتیبانی', en: 'Support' },
  SOCIAL: { fa: 'اینستاگرام', en: 'Instagram' },
  CUSTOM: { fa: 'سایر', en: 'Other' },
}
// «مدیریت و اتوماسیون اینستاگرام» is a channel, not a business: it is asked
// as «پیج اینستاگرام دارید؟» instead. Old workspaces keep it.
const PICKABLE_TYPES: BusinessTypeValue[] = ['COMMERCE', 'APPOINTMENTS', 'SERVICES', 'EDUCATION', 'SUPPORT', 'CUSTOM']

const stepsFor = setupStepsFor

// ─── Motion ─────────────────────────────────────────────────────

const stepVariants: Variants = {
  enter: (dir: number) => ({ opacity: 0, x: dir * 40, filter: dir ? 'blur(3px)' : 'blur(0px)' }),
  center: {
    opacity: 1,
    x: 0,
    filter: 'blur(0px)',
    transition: { duration: 0.5, ease: SETUP_EASE, staggerChildren: 0.05, delayChildren: 0.06 },
  },
  exit: (dir: number) => ({ opacity: 0, x: dir * -40, filter: dir ? 'blur(3px)' : 'blur(0px)', transition: { duration: 0.28, ease: SETUP_EASE } }),
}

/** Blocks inside a step rise in one after another. */
const itemVariants: Variants = {
  enter: { opacity: 0, y: 14 },
  center: { opacity: 1, y: 0, transition: { duration: 0.5, ease: SETUP_EASE } },
}

function Item({ children, className }: { children: ReactNode; className?: string }) {
  return <motion.div variants={itemVariants} className={className}>{children}</motion.div>
}

// ─── Flow ───────────────────────────────────────────────────────

const NO_INSTAGRAM_ACCESS: InstagramAccess = { status: 'none', username: null }

interface Props {
  fromSignup?: boolean
  hasProfile: boolean
  hasAgent: boolean
  hasKnowledge: boolean
  hasChannel: boolean
  /** An Instagram account is connected; its scenarios are built after setup. */
  instagramConnected: boolean
  /** The page sent for the app's testers and whether it is in (lib/instagram/access.ts). */
  instagramAccess?: InstagramAccess
  /** «معرفی کسب‌وکار» is one of the steps (aboutStepApplies, on the server). */
  aboutStep?: boolean
  /** …and answered for the current business type. */
  aboutDone?: boolean
  /** Back from Instagram's login (`?ig_connected=1`). */
  instagramReturn?: boolean
  /** Back from Instagram's login with a failure (`?ig_error=...`). */
  instagramError?: string | null
  /** The live way in for customers, if any (shown in the last step). */
  connection?: SetupConnection | null
  /** Connections the plan takes (`max` null: no ceiling) and those in use. */
  channelLimit?: { max: number | null; used: number }
  /** Origin the website widget's script loads from. */
  widgetBase?: string
  /** `https://…/c/` — chat-link addresses start with it. */
  chatLinkBase?: string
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
  instagramAccess = NO_INSTAGRAM_ACCESS,
  aboutStep: aboutStepProp = false,
  aboutDone = false,
  instagramReturn = false,
  instagramError = null,
  connection = null,
  channelLimit = { max: null, used: 0 },
  widgetBase = '',
  chatLinkBase = '',
  agentId,
  businessType,
  businessProfile,
  welcomeMessage,
  formality = 'casual',
}: Props) {
  const fa = useLocale() !== 'en'
  const reduceMotion = useReducedMotion()
  const router = useRouter()
  const setup = businessProfile?.setup
  const [salesChannel, setSalesChannel] = useState<SalesChannel | null>(setup?.salesChannel ?? null)
  const [direction, setDirection] = useState(0)
  const [resolvedAgentId, setResolvedAgentId] = useState(agentId)
  const [wooJustConnected, setWooJustConnected] = useState(false)
  const [finishing, setFinishing] = useState(false)
  const [aboutStep, setAboutStep] = useState(aboutStepProp)
  const [leavingIntro, setLeavingIntro] = useState(false)
  const [currentType, setCurrentType] = useState<BusinessTypeValue | null>((businessType as BusinessTypeValue | null) ?? null)
  const deciding = useRef(false)
  // Read again while the page waits for support, so the last step opens on its own.
  const instagram = useInstagramAccess(instagramAccess)
  useEffect(() => {
    if (aboutStepProp) setAboutStep(true)
  }, [aboutStepProp])
  useEffect(() => {
    if (businessType) setCurrentType(businessType as BusinessTypeValue)
  }, [businessType])
  // Picked once from the server state; after that only the owner moves it,
  // so knowledge read from a source does not skip the test chat.
  const [phase, setPhase] = useState<Phase>(() => setupResumePhase({ hasProfile, hasAgent, hasKnowledge, hasChannel, instagramConnected, setup, instagramReturn, instagramError: Boolean(instagramError), aboutStep: aboutStepProp, aboutDone }))
  const steps = useMemo(() => stepsFor(salesChannel, aboutStep), [salesChannel, aboutStep])
  const index = Math.max(0, steps.indexOf(phase))
  const motionDirection = reduceMotion ? 0 : direction * (fa ? -1 : 1)

  useEffect(() => setResolvedAgentId(agentId), [agentId])

  // Back from Instagram's login: the result is read once; a reload should
  // not show it again.
  useEffect(() => {
    if (!instagramReturn && !instagramError) return
    window.history.replaceState(null, '', '/onboarding')
    // A chat link paused to make room for Instagram: back on if the login failed.
    let pausedFor: string | null = null
    try {
      pausedFor = window.sessionStorage.getItem(RESTORE_CHAT_LINK_KEY)
      window.sessionStorage.removeItem(RESTORE_CHAT_LINK_KEY)
    } catch {
      /* storage blocked: nothing to restore */
    }
    if (!pausedFor || instagramReturn) return
    void fetch(`/api/agents/${encodeURIComponent(pausedFor)}/chat-link`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled: true }),
    }).then(() => router.refresh()).catch(() => null)
  }, [instagramReturn, instagramError, router])

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' })
    document.documentElement.scrollTop = 0
    document.body.scrollTop = 0
    if (direction === 0) return
    const frame = window.requestAnimationFrame(() => {
      document.querySelector<HTMLElement>(`[data-setup-phase="${phase}"] [data-step-focus]`)?.focus({ preventScroll: true })
    })
    return () => window.cancelAnimationFrame(frame)
  }, [phase, direction])

  const go = useCallback((next: Phase, dir: 1 | -1 = 1) => {
    setDirection(dir)
    setPhase(next)
  }, [])
  const nextOf = (from: Phase, list = steps) => list[list.indexOf(from) + 1] ?? 'channel'
  const previous = index > 0 ? steps[index - 1] : null

  async function leaveIntro() {
    if (leavingIntro) return
    setLeavingIntro(true)
    const saved = await patchSetup({ intro: 'seen' })
    setLeavingIntro(false)
    if (!saved) {
      notify.error(fa ? 'پیشرفت ذخیره نشد. دوباره تلاش کنید.' : 'Progress could not be saved. Try again.')
      return
    }
    go(nextOf('intro'))
  }

  // Leaving the site/Instagram steps: if they gave the agent nothing,
  // «معرفی کسب‌وکار» joins the steps (asked on the server, which knows
  // whether a read is still running and what it saved).
  async function leaveSource(from: 'site' | 'instagram') {
    router.refresh()
    const next = nextOf(from)
    if (next !== 'test' || salesChannel === 'none') return go(next)
    if (deciding.current) return
    deciding.current = true
    const res = await fetch('/api/onboarding/about', { cache: 'no-store' }).catch(() => null)
    const data = res?.ok ? ((await res.json().catch(() => null)) as { aboutStep?: boolean; businessType?: string | null } | null) : null
    deciding.current = false
    if (data?.businessType) setCurrentType(data.businessType as BusinessTypeValue)
    if (data?.aboutStep) {
      setAboutStep(true)
      go('about')
    } else {
      go('test')
    }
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
    <SetupStage>
        <SetupCard id={fromSignup ? SIGNUP_ONBOARDING_ENTRY_ID : undefined} animateEnter={!fromSignup}>
          <SetupTopBar
            fa={fa}
            step={index + 1}
            total={steps.length}
            onBack={previous ? () => go(previous, -1) : undefined}
            backDisabled={leavingIntro}
          />
          <SetupBody>
            {/* The first step is drawn visible in the server HTML: after the
                sign-in morph the card is already in place with a skeleton,
                and content waiting for scripts to fade in would leave it
                empty on a slow phone. Later steps slide in. */}
            <AnimatePresence mode="popLayout" initial={false} custom={motionDirection}>
              <motion.div
                key={phase}
                data-setup-phase={phase}
                custom={motionDirection}
                variants={stepVariants}
                initial="enter"
                animate="center"
                exit="exit"
                className="absolute inset-0 flex flex-col"
              >
                {phase === 'business' && (
                  <BusinessStep
                    fa={fa}
                    // A new workspace is CUSTOM by default; nothing is picked until the owner picks.
                    initialType={hasProfile ? (businessType as BusinessTypeValue | null) ?? null : null}
                    initialProfile={businessProfile}
                    initialChannel={salesChannel}
                    instagramConnected={instagramConnected}
                    onDone={({ agentId: id, channel, type }) => {
                      setResolvedAgentId(id)
                      setSalesChannel(channel)
                      setCurrentType(type)
                      // With a site or page it is decided again after reading them.
                      const about = channel === 'none'
                      setAboutStep(about)
                      router.refresh()
                      go(nextOf('business', stepsFor(channel, about)))
                    }}
                  />
                )}
                {phase === 'intro' && <OnboardingIntroVideo fa={fa} busy={leavingIntro} onContinue={leaveIntro} />}
                {phase === 'site' && (
                  <SiteStep
                    fa={fa}
                    initialUrl={businessProfile?.website ?? ''}
                    siteChangeUsed={setup?.siteChange === 'used'}
                    onWooConnected={() => setWooJustConnected(true)}
                    onDone={() => void leaveSource('site')}
                  />
                )}
                {phase === 'instagram' && (
                  <InstagramStep
                    fa={fa}
                    connected={instagramConnected}
                    access={instagram.access}
                    initialHandle={instagram.access.username ?? setup?.instagramHandle ?? ''}
                    onSubmit={instagram.submit}
                    onDone={() => void leaveSource('instagram')}
                  />
                )}
                {phase === 'about' && (
                  <AboutStep
                    fa={fa}
                    type={currentType ?? 'CUSTOM'}
                    businessName={businessProfile?.businessName ?? ''}
                    fromSource={salesChannel !== 'none'}
                    initialAnswers={businessProfile?.intake && businessProfile.intake.type === currentType ? businessProfile.intake.answers : null}
                    onDone={() => {
                      router.refresh()
                      go('test')
                    }}
                  />
                )}
                {phase === 'test' && resolvedAgentId && (
                  <TestStep
                    fa={fa}
                    agentId={resolvedAgentId}
                    welcomeMessage={welcomeMessage}
                    initialFormality={formality}
                    onContinue={() => {
                      void patchSetup({ test: 'seen' })
                      go('channel')
                    }}
                  />
                )}
                {phase === 'channel' && (
                  <ChannelStep
                    fa={fa}
                    agentId={resolvedAgentId}
                    instagramFirst={salesChannel === 'instagram' || businessType === 'SOCIAL'}
                    instagramConnected={instagramConnected}
                    instagramError={instagramError}
                    instagramAccess={instagram.access}
                    onInstagramSubmit={instagram.submit}
                    connection={connection}
                    channelLimit={channelLimit}
                    widgetBase={widgetBase}
                    chatLinkBase={chatLinkBase}
                    slugHints={[setup?.instagramHandle, businessProfile?.website]}
                    done={hasChannel}
                    finishing={finishing}
                    successBanner={wooJustConnected ? (fa ? 'سایتتان به ویجنت وصل شد' : 'Your site is now connected to Vigent') : undefined}
                    onChanged={() => router.refresh()}
                    onSkip={() => finish(true)}
                    onContinue={() => void finish(false)}
                  />
                )}
              </motion.div>
            </AnimatePresence>
          </SetupBody>
        </SetupCard>
    </SetupStage>
  )
}

// ─── Shared bits ────────────────────────────────────────────────

function StepHeading({ title, subtitle, subtitleClassName, lead }: {
  title: string
  subtitle?: ReactNode
  subtitleClassName?: string
  /** Drawn above the title on phones and beside it on desktop (a channel's mark). */
  lead?: ReactNode
}) {
  const heading = <h1 data-step-focus tabIndex={-1} className="text-balance text-[1.25rem] font-bold leading-[1.45] tracking-tight text-[var(--text-primary)] outline-none lg:text-[1.5rem]">{title}</h1>
  return (
    <Item className="text-center">
      {lead ? (
        <div className="flex flex-col items-center lg:flex-row lg:justify-center lg:gap-3.5">
          {lead}
          {heading}
        </div>
      ) : heading}
      {subtitle ? <p className={cn('mx-auto mt-1.5 max-w-md text-pretty text-[13px] leading-6 text-[var(--text-muted)] [@media(max-height:700px)]:mt-1 [@media(max-height:700px)]:leading-5 lg:mt-2.5 lg:text-sm lg:leading-7 lg:[@media(max-height:820px)]:mt-1 lg:[@media(max-height:820px)]:leading-6', subtitleClassName)}>{subtitle}</p> : null}
    </Item>
  )
}

function FieldLabel({ children, htmlFor, aside }: { children: ReactNode; htmlFor?: string; aside?: ReactNode }) {
  const Tag = htmlFor ? 'label' : 'p'
  return (
    <div className="mb-2 flex min-h-6 items-center justify-between gap-2">
      <Tag {...(htmlFor ? { htmlFor } : {})} className="text-[13px] font-bold text-[var(--text-primary)] lg:text-sm">{children}</Tag>
      {aside}
    </div>
  )
}

/**
 * One rule for every choice in setup: no checkbox or radio mark. The option
 * itself lights up (accent border and fill) and its icon takes the accent ink.
 * The real input stays for keyboard and screen readers; focus rings the card.
 */
function ChoiceCard({ selected, onSelect, children, icon, className, name }: {
  selected: boolean
  onSelect: () => void
  children: ReactNode
  icon?: ReactNode
  className?: string
  name: string
}) {
  return (
    <label
      className={cn(
        'spatial-press spatial-press--flat group relative flex min-h-11 cursor-pointer items-center gap-2 rounded-full border px-3 text-[13px] font-semibold transition-[background-color,border-color,box-shadow,transform] duration-press has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-[var(--focus-ring)] has-[:focus-visible]:ring-offset-2 [&_svg]:transition-[color,opacity] [&_svg]:duration-press [@media(max-height:700px)]:min-h-10 lg:min-h-[3.25rem] lg:px-4 lg:text-sm lg:[@media(max-height:820px)]:min-h-11',
        selected
          ? 'border-[var(--setup-accent-border)] bg-[var(--setup-accent)] text-[var(--text-primary)] shadow-[inset_0_0_0_1px_var(--setup-accent-border)] [&_svg]:text-[var(--setup-accent-ink)] [&_svg]:!opacity-100'
          : 'border-[var(--border-default)] bg-[var(--bg-elevated)] text-[var(--text-primary)] hover:border-[var(--border-hover)] hover:bg-[var(--bg-surface)]',
        className,
      )}
    >
      <input type="radio" name={name} checked={selected} onChange={onSelect} className="sr-only" />
      {icon}
      <span className="min-w-0 flex-1 truncate">{children}</span>
    </label>
  )
}

function ErrorLine({ children }: { children: ReactNode }) {
  return (
    <motion.p
      role="alert"
      initial={{ opacity: 0, y: -4 }}
      animate={{ opacity: 1, y: 0 }}
      className="mt-3 flex items-center gap-1.5 text-[13px] font-medium text-[var(--danger-ink)]"
    >
      <CircleAlert className="h-4 w-4 shrink-0" />
      {children}
    </motion.p>
  )
}

// The panel's primary pill at its large size (components/ui/button-styles.ts): a busy
// button is disabled but not faded, an unavailable one drops to 40%.
const PRIMARY_BTN = 'spatial-press inline-flex min-h-[52px] items-center justify-center gap-2 rounded-full bg-[var(--text-primary)] px-6 text-[15px] font-semibold text-[var(--on-ink)] shadow-[var(--shadow-control)] transition-[background-color,opacity] hover:bg-[rgba(var(--ink-rgb),0.85)] disabled:cursor-not-allowed disabled:shadow-none [&:disabled:not([aria-busy=true])]:opacity-40 aria-busy:cursor-wait flex-1 lg:flex-none lg:min-w-[9rem]'
const GHOST_BTN = 'spatial-press inline-flex min-h-11 items-center justify-center gap-2 rounded-full px-4 text-[13px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] disabled:opacity-50'

function PrimaryButton({ busy, disabled, onClick, children, type = 'button', className }: { busy?: boolean; disabled?: boolean; onClick?: () => void; children: ReactNode; type?: 'button' | 'submit'; className?: string }) {
  return (
    <button type={type} onClick={onClick} disabled={disabled || busy} aria-busy={busy} className={cn(PRIMARY_BTN, className)}>
      {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
      {children}
      {!busy && <ArrowLeft className="h-4 w-4 ltr:rotate-180" />}
    </button>
  )
}

async function readError(res: Response): Promise<string> {
  const data = (await res.json().catch(() => null)) as { error?: string } | null
  return data?.error ?? `HTTP_${res.status}`
}

function errorText(code: string, fa: boolean): string {
  const messages: Record<string, [string, string]> = {
    INVALID: ['اطلاعات کامل نیست؛ نام و نوع کسب‌وکار را بررسی کنید.', 'Something is missing; check the name and type.'],
    INVALID_URL: ['نشانی سایت درست نیست؛ مثل mystore.ir بنویسید.', 'That address is not valid; write it like mystore.com.'],
    SITE_NOT_FOUND: ['این نشانی پیدا نشد؛ املای آن را بررسی کنید.', 'This address was not found; check the spelling.'],
    SITE_CHANGE_LIMIT: ['آدرس سایت فقط یک بار قابل تغییر است. برای تغییر دوباره با پشتیبانی تماس بگیرید.', 'The site address can be changed only once. Contact support to change it again.'],
    RATE_LIMIT: ['چند بار پشت سر هم امتحان شد؛ چند دقیقه بعد دوباره بزنید.', 'Too many tries; try again in a few minutes.'],
    NO_AGENT: ['ایجنت هنوز ساخته نشده؛ یک قدم برگردید و «ادامه» را بزنید.', 'The agent is not ready; go back one step and continue.'],
    NO_PROFILE: ['اطلاعات کسب‌وکار ذخیره نشده؛ یک قدم برگردید.', 'Your business details are missing; go back one step.'],
    TRIAL_EXPIRED: ['دورهٔ آزمایشی تمام شده؛ برای ادامه اشتراک بخرید.', 'Your trial has ended; buy a plan to continue.'],
    SUBSCRIPTION_EXPIRED: ['اشتراک تمام شده؛ برای ادامه تمدید کنید.', 'Your plan has expired; renew to continue.'],
    CHANNEL_LIMIT: ['تعداد اتصال‌های پلن شما پر شده.', 'Your plan’s connection limit is reached.'],
    OFFLINE: ['اتصال اینترنت برقرار نیست؛ دوباره امتحان کنید.', 'You are offline; try again.'],
    INVALID_HANDLE: ['نام کاربری درست نیست؛ فقط حروف انگلیسی، عدد، نقطه و _ ، مثل my.shop', 'That username is not valid; letters, digits, dots and underscores only.'],
  }
  const known = messages[code]
  if (known) return fa ? known[0] : known[1]
  return fa ? `انجام نشد (${code})؛ دوباره امتحان کنید.` : `That did not work (${code}); try again.`
}

async function patchSetup(setup: Partial<SetupState>) {
  const response = await fetch('/api/onboarding', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'SETUP', setup }),
  }).catch(() => null)
  return response?.ok ?? false
}

// ─── Step 1: the business ───────────────────────────────────────

function BusinessStep({ fa, initialType, initialProfile, initialChannel, instagramConnected, onDone }: {
  fa: boolean
  initialType: BusinessTypeValue | null
  initialProfile: BusinessProfile | null
  initialChannel: SalesChannel | null
  instagramConnected: boolean
  onDone: (result: { agentId: string; channel: SalesChannel; type: BusinessTypeValue }) => void
}) {
  const [businessName, setBusinessName] = useState(initialProfile?.businessName ?? '')
  const [type, setType] = useState<BusinessTypeValue | null>(initialType && initialType !== 'SOCIAL' ? initialType : initialType === 'SOCIAL' ? 'SOCIAL' : null)
  const [channel, setChannel] = useState<SalesChannel | null>(initialChannel ?? (initialType === 'SOCIAL' || instagramConnected ? 'instagram' : null))
  const [nameInvalid, setNameInvalid] = useState(false)
  const [missing, setMissing] = useState<null | 'type' | 'channel'>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const businessNameRef = useRef<HTMLInputElement>(null)
  const types = initialType === 'SOCIAL' ? [...PICKABLE_TYPES.slice(0, 5), 'SOCIAL' as const, 'CUSTOM' as const] : PICKABLE_TYPES

  async function submit() {
    if (busy) return
    if (businessName.trim().length < 2) {
      setNameInvalid(true)
      setError('')
      requestAnimationFrame(() => {
        const field = businessNameRef.current
        field?.scrollIntoView({ behavior: 'smooth', block: 'center' })
        field?.focus({ preventScroll: true })
      })
      return
    }
    if (!type) return setMissing('type')
    if (!channel) return setMissing('channel')
    setNameInvalid(false)
    setMissing(null)
    setBusy(true)
    setError('')
    try {
      const keep = initialType === type ? initialProfile?.capabilities ?? [] : []
      const withInstagram: CapabilityKey[] = channel === 'instagram' || channel === 'both' ? ['instagram'] : []
      const defaults = [...getVerticalPack(type).defaultCapabilities]
      const capabilities = normalizeCapabilities([...defaults, ...keep, ...withInstagram])
      const profile = await fetch('/api/onboarding', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          businessType: type,
          businessName: businessName.trim(),
          // A business with no default section still needs one in its panel.
          capabilities: capabilities.length ? capabilities : ['support'],
          extras: initialProfile?.extras ?? [],
          locale: fa ? 'fa' : 'en',
          setup: { salesChannel: channel },
        }),
      })
      if (!profile.ok) throw new Error(await readError(profile))
      // O-2: goal and name come from the type's template; tone is set in the test chat.
      const agent = await fetch('/api/agents', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ setupMode: 'recommended', formality: 'casual' }),
      })
      const agentData = (await agent.json().catch(() => null)) as { agent?: { id?: string }; reused?: boolean; error?: string } | null
      if (!agent.ok || !agentData?.agent?.id) throw new Error(agentData?.error ?? `HTTP_${agent.status}`)
      // The agent was made with another type earlier: give it this type's template.
      if (agentData.reused && initialType && initialType !== type) {
        await fetch('/api/onboarding/type', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ businessType: type, capabilities: capabilities.length ? capabilities : ['support'] }),
        }).catch(() => null)
      }
      onDone({ agentId: agentData.agent.id, channel, type })
    } catch (cause) {
      setError(errorText(typeof navigator !== 'undefined' && !navigator.onLine ? 'OFFLINE' : cause instanceof Error ? cause.message : 'GENERIC', fa))
      setBusy(false)
    }
  }

  const channels: { value: SalesChannel; fa: string; en: string; icon: ReactNode }[] = [
    { value: 'site', fa: 'سایت', en: 'Website', icon: <Globe className="h-4 w-4 shrink-0 opacity-70" aria-hidden /> },
    { value: 'instagram', fa: 'پیج اینستاگرام', en: 'Instagram', icon: <InstagramGlyph className="h-4 w-4 shrink-0 opacity-70" /> },
    { value: 'both', fa: 'هر دو', en: 'Both', icon: <Layers className="h-4 w-4 shrink-0 opacity-70" aria-hidden /> },
    { value: 'none', fa: 'هیچ‌کدام', en: 'Neither', icon: <CircleSlash className="h-4 w-4 shrink-0 opacity-70" aria-hidden /> },
  ]

  return (
    <form
      noValidate
      className="flex min-h-0 flex-1 flex-col"
      onSubmit={(event) => {
        event.preventDefault()
        void submit()
      }}
    >
      <SetupScroll>
        <StepHeading
          title={fa ? 'کسب‌وکارتان را معرفی کنید' : 'Tell us about your business'}
          subtitle={fa ? 'سه سؤال کوتاه تا ایجنت را برای همین کسب‌وکار آماده کنیم.' : 'Three quick questions to shape the agent for your business.'}
        />
        <Item className="mt-4 [@media(max-height:700px)]:mt-3 lg:mt-7 lg:[@media(max-height:820px)]:mt-4">
          <FieldLabel htmlFor="setup-business-name">{fa ? 'نام کسب‌وکار' : 'Business name'}</FieldLabel>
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
            className={cn('input min-h-12 rounded-full text-[15px] lg:min-h-[3.25rem] lg:text-[15px]', nameInvalid && 'border-[var(--danger-ink)] focus:border-[var(--danger-ink)]')}
            placeholder={fa ? 'مثلاً گلدان‌سرا' : 'e.g. Pot House'}
            autoComplete="organization"
            maxLength={80}
          />
          {nameInvalid && <p id="business-name-error" role="alert" className="mt-1.5 text-[13px] font-medium text-[var(--danger-ink)]">{fa ? 'نام کسب‌وکار را بنویسید.' : 'Enter the business name.'}</p>}
        </Item>
        <Item className="mt-4 [@media(max-height:700px)]:mt-2.5 lg:mt-6 lg:[@media(max-height:820px)]:mt-3">
          <FieldLabel>{fa ? 'چه کاری می‌کنید؟' : 'What do you do?'}</FieldLabel>
          <div role="radiogroup" aria-label={fa ? 'نوع کسب‌وکار' : 'Business type'} className="grid grid-cols-3 gap-2 lg:gap-2.5">
            {types.map((value) => {
              const Icon = ICONS[value]
              const pack = getVerticalPack(value)
              return (
                <ChoiceCard
                  key={value}
                  name="business-type"
                  selected={type === value}
                  onSelect={() => {
                    setType(value)
                    if (missing === 'type') setMissing(null)
                  }}
                  icon={<Icon className="h-4 w-4 shrink-0 opacity-70" aria-hidden />}
                  className="px-2.5"
                >
                  <span className="lg:hidden">{fa ? SHORT_TYPE[value].fa : SHORT_TYPE[value].en}</span>
                  <span className="hidden lg:inline">{fa ? pack.titleFa : pack.titleEn ?? pack.titleFa}</span>
                </ChoiceCard>
              )
            })}
          </div>
          {missing === 'type' && <ErrorLine>{fa ? 'یکی را انتخاب کنید.' : 'Pick one.'}</ErrorLine>}
        </Item>
        <Item className="mt-4 [@media(max-height:700px)]:mt-2.5 lg:mt-6 lg:[@media(max-height:820px)]:mt-3">
          <FieldLabel>{fa ? 'سایت یا پیج اینستاگرام دارید؟' : 'Do you have a website or Instagram page?'}</FieldLabel>
          <div role="radiogroup" aria-label={fa ? 'سایت یا اینستاگرام' : 'Website or Instagram'} className="grid grid-cols-2 gap-2 lg:grid-cols-4 lg:gap-2.5">
            {channels.map((option) => (
              <ChoiceCard
                key={option.value}
                name="sales-channel"
                selected={channel === option.value}
                onSelect={() => {
                  setChannel(option.value)
                  if (missing === 'channel') setMissing(null)
                }}
                icon={option.icon}
              >
                {fa ? option.fa : option.en}
              </ChoiceCard>
            ))}
          </div>
          {missing === 'channel' && <ErrorLine>{fa ? 'یکی را انتخاب کنید؛ «هیچ‌کدام» هم درست است.' : 'Pick one; “Neither” is fine too.'}</ErrorLine>}
        </Item>
        {error && <ErrorLine>{error}</ErrorLine>}
      </SetupScroll>
      <SetupFooter>
        <p className="hidden text-[12px] leading-5 text-[var(--text-hint)] sm:block">{fa ? 'همهٔ این‌ها بعداً در تنظیمات عوض می‌شوند.' : 'You can change all of this later in Settings.'}</p>
        <span className="sm:hidden" />
        <PrimaryButton type="submit" busy={busy}>{fa ? 'ادامه' : 'Continue'}</PrimaryButton>
      </SetupFooter>
    </form>
  )
}

// ─── Site ───────────────────────────────────────────────────────

type ReadRowKey = 'site' | 'platform' | 'business' | 'capabilities' | 'pages' | 'summary' | 'products' | 'knowledge' | 'instagram'
type ReadRow = { key: ReadRowKey; status: 'waiting' | 'running' | 'done' | 'skipped' | 'failed'; result?: string }
type ReadState = {
  rows: ReadRow[]
  finishedAt?: number
  failure?: 'UNREACHABLE' | 'BLOCKED' | 'NOT_FOUND' | 'EMPTY'
  platform?: SitePlatform
  typeChange?: { from: BusinessTypeValue; to: BusinessTypeValue; fromCapabilities: CapabilityKey[] }
  wordpress?: boolean
  products?: { saved: number; found: number; limit?: number; plan?: string }
} | null

const ROW_LABEL: Record<ReadRowKey, { fa: string; en: string }> = {
  site: { fa: 'خواندن صفحه‌های سایت', en: 'Reading the site’s pages' },
  platform: { fa: 'تشخیص پلتفرم سایت', en: 'Finding the site’s platform' },
  business: { fa: 'شناخت کسب‌وکار', en: 'Understanding the business' },
  capabilities: { fa: 'فعال‌کردن بخش‌های لازم', en: 'Switching on what it needs' },
  knowledge: { fa: 'ساخت دانش ایجنت', en: 'Building the agent’s knowledge' },
  products: { fa: 'دریافت محصولات و قیمت‌ها', en: 'Products and prices' },
  pages: { fa: 'خواندن صفحه‌های سایت', en: 'Reading the site’s pages' },
  summary: { fa: 'معرفی، ارسال، تماس و پرسش‌ها', en: 'About, shipping, contact and FAQ' },
  instagram: { fa: 'بیو و پست‌های اینستاگرام', en: 'Instagram bio and posts' },
}

const platformName = (value: SitePlatform | null | undefined, fa: boolean) => (value ? (fa ? PLATFORM_LABEL[value].fa : PLATFORM_LABEL[value].en) : '')

// Any script's letters after the last dot (.ir, .com, .ایران).
const looksLikeDomain = (value: string) => /^(https?:\/\/)?[^\s/]+\.\p{L}{2,}(\/.*)?$/iu.test(value.trim())
const n = (value: number, fa: boolean) => (fa ? value.toLocaleString('fa-IR') : value.toLocaleString('en-US'))
const hostOf = (value: string) => {
  try {
    return new URL(/^https?:\/\//i.test(value) ? value : `https://${value}`).hostname.replace(/^www\./, '')
  } catch {
    return value
  }
}

function SiteStep({ fa, initialUrl, siteChangeUsed, onWooConnected, onDone }: {
  fa: boolean
  initialUrl: string
  /** The one allowed change of address has been spent (enforced by /api/onboarding/read). */
  siteChangeUsed: boolean
  onWooConnected: () => void
  onDone: () => void
}) {
  const reduce = useReducedMotion()
  const [url, setUrl] = useState(initialUrl.replace(/^https?:\/\//i, ''))
  // The prop lags behind a router.refresh(); the read's answer updates it sooner.
  const [changeUsed, setChangeUsed] = useState(siteChangeUsed)
  useEffect(() => {
    if (siteChangeUsed) setChangeUsed(true)
  }, [siteChangeUsed])
  // Found while the address is typed; no one is asked what their site runs on.
  const [detected, setDetected] = useState<SitePlatform | null>(null)
  const [reachable, setReachable] = useState(false)
  const [wooShop, setWooShop] = useState(false)
  const [detecting, setDetecting] = useState(false)
  const [mode, setMode] = useState<'form' | 'reading' | 'wizard' | 'access'>('form')
  const [state, setState] = useState<ReadState>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  // A review whose state has not moved for a long time (the server restarted
  // mid-read): the only way out is to continue without the site.
  const [stalled, setStalled] = useState(false)
  const [undo, setUndo] = useState<'idle' | 'busy' | 'done'>('idle')
  const finished = Boolean(state?.finishedAt)
  const host = hostOf(url)
  const woo = Boolean(state?.wordpress) || (!state && wooShop)

  // Back on this step (a reload, or the plugin left half-done): show the
  // last review of this same address instead of asking again.
  // `initialUrl` can arrive only after mount (back to step 1, then «ادامه»
  // refreshes the server props while this step is already drawn), so the
  // address is taken from the review too — otherwise the plugin wizard
  // starts with an empty address and fails with «آدرس سایت درست نیست».
  useEffect(() => {
    if (!initialUrl) return
    let alive = true
    void fetch('/api/onboarding/read?source=site', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { state: ReadState & { url?: string } } | null) => {
        if (!alive || !data?.state?.url || hostOf(data.state.url) !== hostOf(initialUrl)) return
        setUrl(data.state.url.replace(/^https?:\/\//i, ''))
        setState(data.state)
        setMode('reading')
      })
      .catch(() => null)
    return () => {
      alive = false
    }
  }, [initialUrl])

  // Find the builder while the address is typed.
  useEffect(() => {
    if (mode !== 'form' || !looksLikeDomain(url)) {
      setDetected(null)
      setReachable(false)
      setWooShop(false)
      return
    }
    const controller = new AbortController()
    const timer = window.setTimeout(async () => {
      setDetecting(true)
      try {
        const res = await fetch(`/api/onboarding/detect?url=${encodeURIComponent(url.trim())}`, { signal: controller.signal, cache: 'no-store' })
        const data = (await res.json().catch(() => null)) as { platform?: SitePlatform | null; reachable?: boolean | null; wooShop?: boolean } | null
        if (controller.signal.aborted) return
        setDetected(data?.platform ?? null)
        setReachable(Boolean(data?.reachable))
        setWooShop(Boolean(data?.wooShop))
      } catch {
        /* the reader finds it on the server */
      } finally {
        if (!controller.signal.aborted) setDetecting(false)
      }
    }, 650)
    return () => {
      controller.abort()
      window.clearTimeout(timer)
    }
  }, [url, mode])

  // O-9: poll the rows until they are all settled.
  useEffect(() => {
    if (mode !== 'reading' || finished) return
    let alive = true
    const tick = async () => {
      const res = await fetch('/api/onboarding/read?source=site', { cache: 'no-store' }).catch(() => null)
      const data = res?.ok ? ((await res.json()) as { state: ReadState }) : null
      if (alive && data?.state) setState(data.state)
    }
    void tick()
    const interval = window.setInterval(() => void tick(), 1200)
    return () => {
      alive = false
      window.clearInterval(interval)
    }
  }, [mode, finished])

  // The step is required, so there is no «منتظر نمی‌مانم»; only a review that
  // made no progress for 4 minutes (a row ticks well before that) gets a way out.
  const progress = state ? JSON.stringify(state.rows) : ''
  useEffect(() => {
    setStalled(false)
    if (mode !== 'reading' || finished) return
    const timer = window.setTimeout(() => setStalled(true), 4 * 60_000)
    return () => window.clearTimeout(timer)
  }, [mode, finished, progress])

  async function start() {
    if (busy) return
    if (!looksLikeDomain(url)) {
      setError(errorText('INVALID_URL', fa))
      return
    }
    setBusy(true)
    setError('')
    try {
      const res = await fetch('/api/onboarding/read', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ source: 'site', url: url.trim(), ...(detected ? { platform: detected } : {}) }),
      })
      if (!res.ok) throw new Error(await readError(res))
      const started = (await res.json().catch(() => null)) as { siteChangeUsed?: boolean } | null
      if (started?.siteChangeUsed) setChangeUsed(true)
      setState(null)
      setUndo('idle')
      setMode('reading')
    } catch (cause) {
      setError(errorText(cause instanceof Error ? cause.message : 'GENERIC', fa))
    } finally {
      setBusy(false)
    }
  }

  async function undoType() {
    const change = state?.typeChange
    if (!change || undo !== 'idle') return
    setUndo('busy')
    const res = await fetch('/api/onboarding/type', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ businessType: change.from, capabilities: change.fromCapabilities }),
    }).catch(() => null)
    setUndo(res?.ok ? 'done' : 'idle')
  }

  async function skipSite() {
    setBusy(true)
    await patchSetup({ site: 'skipped' })
    onDone()
  }

  // The WooCommerce plugin is connected (and its access answered): the step is done.
  async function finishSite() {
    await patchSetup({ site: 'done' })
    onDone()
  }

  const failed = Boolean(state?.failure)
  const placeholder: ReadRow[] = [
    detected ? { key: 'platform', status: 'done', result: platformName(detected, fa) } : { key: 'platform', status: 'running' },
    { key: 'site', status: 'running' },
  ]
  const rows: ChecklistRow[] = (state?.rows ?? placeholder).map((row) => {
    const label = fa ? ROW_LABEL[row.key].fa : ROW_LABEL[row.key].en
    let extra: ReactNode = null
    if (row.key === 'business' && state?.typeChange) {
      const to = getVerticalPack(state.typeChange.to)
      const from = getVerticalPack(state.typeChange.from)
      extra = (
        <motion.span initial={reduce ? false : { opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-control border border-[var(--signal-border)] bg-[var(--signal-soft)] px-2.5 py-1.5 text-[12px] leading-5 text-[var(--signal-strong)]">
          <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden />
          {undo === 'done'
            ? (fa ? `نوع «${from.titleFa}» ماند.` : `Kept “${from.titleEn ?? from.titleFa}”.`)
            : (fa ? `نوع کسب‌وکار را «${to.titleFa}» گذاشتم.` : `Set the type to “${to.titleEn ?? to.titleFa}”.`)}
          {undo !== 'done' && (
            <button type="button" onClick={() => void undoType()} disabled={undo === 'busy'} className="font-bold underline underline-offset-2 disabled:opacity-50">
              {fa ? `برگرداندن به «${from.titleFa}»` : `Undo`}
            </button>
          )}
        </motion.span>
      )
    }
    if (row.key === 'products' && state?.products?.limit) {
      extra = (
        <span className="mt-1 hidden text-[12px] leading-5 text-[var(--text-hint)] lg:block">
          {fa
            ? `اشتراک فعلی تا ${n(state.products.limit, fa)} محصول جا دارد؛ با خرید اشتراک، بقیه به همین روش خودکار اضافه می‌شوند.`
            : `Your plan holds ${n(state.products.limit, fa)} products; buy a plan and the rest are added the same way automatically.`}
        </span>
      )
    }
    return { key: row.key, label, status: row.status, result: row.result, extra }
  })

  const failureText = state?.failure === 'NOT_FOUND'
    ? (fa ? 'این نشانی پیدا نشد. املای آن را بررسی کنید.' : 'This address was not found. Check the spelling.')
    : state?.failure === 'BLOCKED'
      ? (fa ? 'سایت اجازهٔ خواندن به ما نداد (فایروال یا محدودیت کشوری).' : 'The site refused to be read (firewall or region block).')
      : state?.failure === 'EMPTY'
        ? (fa ? 'سایت باز شد ولی متنی برای خواندن نداشت.' : 'The site opened but had no text to read.')
        : (fa ? 'سایت جواب نداد؛ شاید موقتاً در دسترس نیست.' : 'The site did not answer; it may be down for now.')

  if (mode === 'wizard' || mode === 'access') {
    return (
      <div className="flex min-h-0 flex-1 flex-col">
        <SetupScroll>
          <StepHeading
            title={mode === 'access' ? (fa ? 'ایجنت با فروشگاه چه کند؟' : 'What may the agent do with the store?') : (fa ? 'افزونهٔ ویجنت را نصب کنید' : 'Install the Vigent plugin')}
            // Short phones: the guide needs the room; the shop's address was on the review.
            subtitleClassName={mode === 'wizard' ? 'max-lg:[@media(max-height:760px)]:hidden' : undefined}
            subtitle={mode === 'access'
              ? (fa ? 'فروشگاه وصل شد؛ این‌ها را هر وقت خواستید عوض کنید.' : 'The store is connected; change these whenever you like.')
              : (
                <>
                  <bdi dir="ltr" className="font-semibold text-[var(--text-secondary)]">{host}</bdi>
                  {fa ? ' با افزونه وصل می‌شود؛ قیمت و موجودی همیشه به‌روز.' : ' connects through the plugin; prices and stock stay current.'}
                </>
              )}
          />
          <Item className="mx-auto mt-3 max-w-md [@media(max-height:700px)]:mt-2 lg:mt-5">
            {mode === 'wizard'
              ? <WooConnectWizard storeUrl={url} onConnected={() => { onWooConnected(); setMode('access') }} />
              : <StoreAccessPrompt onDone={() => void finishSite()} />}
          </Item>
        </SetupScroll>
        {mode === 'wizard' && (
          <SetupFooter>
            {/* One change only (the server refuses a second); after it the button stays disabled. */}
            <button
              type="button"
              onClick={() => setMode('form')}
              disabled={changeUsed}
              title={changeUsed ? (fa ? 'آدرس سایت یک بار عوض شده و دیگر قابل تغییر نیست.' : 'The address was already changed once.') : undefined}
              className={GHOST_BTN}
            >
              {fa ? 'تغییر آدرس سایت' : 'Change the address'}
            </button>
            {/* The plugin is required: no button to press here. The step moves on by
                itself once the plugin connects, so the wait shows as a live state. */}
            <span role="status" className="ms-auto inline-flex min-h-11 items-center gap-2.5 whitespace-nowrap rounded-full border border-[var(--signal-border)] bg-[var(--signal-soft)] px-4 text-[13px] font-bold text-[var(--signal-strong)]">
              <span aria-hidden className="relative flex h-2 w-2 text-[var(--signal)]">
                <span className="ui-live-ring" />
                <span className="relative h-2 w-2 rounded-full bg-[var(--signal)]" />
              </span>
              {fa ? 'منتظر اتصال افزونه' : 'Waiting for the plugin'}
            </span>
          </SetupFooter>
        )}
      </div>
    )
  }

  if (mode === 'reading') {
    return (
      <div className="flex min-h-0 flex-1 flex-col">
        <SetupScroll>
          <StepHeading
            title={failed ? (fa ? 'سایت خوانده نشد' : 'We couldn’t read the site') : finished ? (fa ? 'سایتتان را شناختیم' : 'We know your site now') : (fa ? 'در حال بررسی سایت…' : 'Reviewing your site…')}
            subtitle={failed ? failureText : <bdi dir="ltr" className="font-medium text-[var(--text-secondary)]">{host}</bdi>}
          />
          <Item className="mx-auto mt-3 max-w-md [@media(max-height:700px)]:mt-1.5 lg:mt-6 lg:[@media(max-height:820px)]:mt-2">
            <AnalysisChecklist rows={rows} />
          </Item>
        </SetupScroll>
        <SetupFooter>
          {failed ? (
            <>
              <button type="button" onClick={() => void skipSite()} disabled={busy} className={GHOST_BTN}>{fa ? 'ادامه بدون سایت' : 'Continue without the site'}</button>
              <PrimaryButton onClick={() => setMode('form')}>{fa ? 'دوباره امتحان کنید' : 'Try again'}</PrimaryButton>
            </>
          ) : (
            <>
              {!finished && stalled ? (
                <button type="button" onClick={() => void skipSite()} disabled={busy} className={GHOST_BTN}>{fa ? 'ادامه بدون سایت' : 'Continue without the site'}</button>
              ) : null}
              {/* One button in one place: «در حال بررسی» turns into «ادامه», or for a
                  WooCommerce shop into «نصب افزونه» (O-10: the plugin cannot be skipped).
                  ms-auto keeps it at the end even when it is the footer's only child. */}
              <PrimaryButton className="ms-auto" busy={!finished} onClick={finished && woo ? () => setMode(looksLikeDomain(url) ? 'wizard' : 'form') : onDone}>
                {!finished
                  ? (fa ? 'در حال بررسی' : 'Reviewing')
                  : woo
                    ? (fa ? 'نصب افزونهٔ ویجنت' : 'Install the Vigent plugin')
                    : (fa ? 'ادامه' : 'Continue')}
              </PrimaryButton>
            </>
          )}
        </SetupFooter>
      </div>
    )
  }

  return (
    <form
      noValidate
      className="flex min-h-0 flex-1 flex-col"
      onSubmit={(event) => {
        event.preventDefault()
        void start()
      }}
    >
      <SetupScroll>
        <StepHeading
          title={fa ? 'سایتتان کجاست؟' : 'Where is your site?'}
          subtitle={fa ? 'آدرس را بنویسید؛ پلتفرم، محصولات و اطلاعات کسب‌وکار را خودمان پیدا می‌کنیم.' : 'Type the address; we find the platform, the products and the business details ourselves.'}
        />
        <Item className="mt-5 [@media(max-height:700px)]:mt-3 lg:mt-8 lg:[@media(max-height:820px)]:mt-5">
          <FieldLabel htmlFor="setup-site-url">{fa ? 'آدرس سایت' : 'Site address'}</FieldLabel>
          <div dir="ltr" className="flex min-h-12 items-stretch overflow-hidden rounded-full border border-[var(--border-default)] bg-[var(--bg-elevated)] transition-[border-color,box-shadow] focus-within:border-[var(--focus-field)] focus-within:shadow-[0_0_0_3px_var(--focus-field-halo)] lg:min-h-[3.5rem]">
            <span className="flex items-center border-e border-[var(--border-default)] bg-[var(--bg-surface)] pe-3 ps-4 text-[13px] font-medium text-[var(--text-muted)]">https://</span>
            <input
              id="setup-site-url"
              type="text"
              inputMode="url"
              autoComplete="url"
              autoCapitalize="none"
              spellCheck={false}
              value={url}
              onChange={(event) => {
                setUrl(event.target.value.replace(/^https?:\/\//i, ''))
                if (error) setError('')
              }}
              placeholder="mystore.ir"
              className="min-w-0 flex-1 bg-transparent px-3 text-[15px] text-[var(--text-primary)] outline-none placeholder:text-[var(--text-hint)] lg:text-[18px]"
            />
            <span className="flex w-10 items-center justify-center text-[var(--text-hint)]">
              <AnimatePresence mode="popLayout" initial={false}>
                {detecting ? (
                  <motion.span key="spin" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}><Loader2 className="h-4 w-4 animate-spin text-[var(--signal)] motion-reduce:animate-none" aria-hidden /></motion.span>
                ) : detected || reachable ? (
                  <motion.span key="ok" initial={reduce ? false : { scale: 0.4, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ opacity: 0 }} transition={SETTLE} className="grid h-5 w-5 place-items-center rounded-full bg-[var(--text-primary)] text-[var(--on-ink)]">
                    <Check className="h-3 w-3" strokeWidth={3} aria-hidden />
                  </motion.span>
                ) : null}
              </AnimatePresence>
            </span>
          </div>
          <div className="mt-2 min-h-5 text-[12px] leading-5">
            <AnimatePresence mode="wait" initial={false}>
              {detected || reachable ? (
                <motion.p key={detected ?? 'site'} role="status" initial={{ opacity: 0, y: -3 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="font-semibold text-[var(--text-primary)]">
                  {!detected || detected === 'custom' || detected === 'builder' || detected === 'unknown'
                    ? (fa ? 'سایت پیدا شد.' : 'Site found.')
                    : detected === 'woocommerce' && !wooShop
                      ? (fa ? 'ساخته‌شده با وردپرس' : 'Built with WordPress')
                      : (fa ? `ساخته‌شده با ${platformName(detected, fa)}` : `Built with ${platformName(detected, fa)}`)}
                  {wooShop && <span className="font-normal text-[var(--text-muted)]">{fa ? ' — بعد از بررسی، افزونهٔ ویجنت را نصب می‌کنید.' : ' — you install the Vigent plugin after the review.'}</span>}
                </motion.p>
              ) : (
                <motion.p key="hint" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="text-[var(--text-hint)]">
                  {fa ? 'همان آدرسی که مشتری‌ها باز می‌کنند؛ لازم نیست https را بنویسید.' : 'The address your customers open; no need to type https.'}
                </motion.p>
              )}
            </AnimatePresence>
          </div>
        </Item>
        {error && <ErrorLine>{error}</ErrorLine>}
      </SetupScroll>
      <SetupFooter>
        <PrimaryButton type="submit" className="ms-auto" busy={busy} disabled={!url.trim()}>{fa ? 'دریافت اطلاعات' : 'Read my site'}</PrimaryButton>
      </SetupFooter>
    </form>
  )
}

// ─── Instagram ──────────────────────────────────────────────────

/** Progress of reading a connected page's bio and posts (O-8). */
function useInstagramRead(enabled: boolean): ReadState {
  const [state, setState] = useState<ReadState>(null)
  useEffect(() => {
    if (!enabled) return
    let alive = true
    let timer = 0
    const tick = async () => {
      const res = await fetch('/api/onboarding/read?source=instagram', { cache: 'no-store' }).catch(() => null)
      const data = res?.ok ? ((await res.json().catch(() => null)) as { state: ReadState } | null) : null
      if (!alive) return
      setState(data?.state ?? null)
      if (data?.state && !data.state.finishedAt) timer = window.setTimeout(() => void tick(), 1200)
    }
    void tick()
    return () => {
      alive = false
      window.clearTimeout(timer)
    }
  }, [enabled])
  return state
}

function InstagramStep({ fa, connected, access, initialHandle, onSubmit, onDone }: {
  fa: boolean
  connected: boolean
  /** The page sent for the app's testers, kept fresh by OnboardingFlow. */
  access: InstagramAccess
  /** Sent earlier: the field starts with it. */
  initialHandle: string
  /** Sends the username; resolves to an error code or null. */
  onSubmit: (username: string) => Promise<string | null>
  onDone: () => void
}) {
  const reduce = useReducedMotion()
  const needsCorrection = access.status === 'needs_correction'
  const correction = INSTAGRAM_CORRECTION_COPY[fa ? 'fa' : 'en']
  const [handle, setHandle] = useState(needsCorrection ? '' : initialHandle)
  // Coming back to this step asks again (with the name filled in), so a
  // wrong page can be fixed; sending the same name again changes nothing.
  const [sent, setSent] = useState('')
  const [busy, setBusy] = useState<null | 'send' | 'skip'>(null)
  const [error, setError] = useState('')
  const state = useInstagramRead(connected)
  const finished = !state || Boolean(state.finishedAt)
  const clean = cleanInstagramHandle(handle)
  const valid = /^[A-Za-z0-9._]{1,30}$/.test(clean)
  /** A page was sent before: leaving keeps it instead of marking the step skipped. */
  const hasRequest = Boolean(access.username)

  useEffect(() => {
    if (needsCorrection) {
      setHandle('')
      setSent('')
    }
  }, [needsCorrection])

  async function send() {
    if (busy) return
    if (!valid) {
      setError(errorText('INVALID_HANDLE', fa))
      return
    }
    setBusy('send')
    setError('')
    const code = await onSubmit(clean)
    setBusy(null)
    if (code) setError(code === 'INVALID_HANDLE' || code === 'OFFLINE' ? errorText(code, fa) : instagramAccessErrorText(code, fa))
    else setSent(clean.toLowerCase())
  }

  async function later() {
    if (hasRequest) return onDone()
    setBusy('skip')
    await patchSetup({ instagram: 'skipped' })
    onDone()
  }

  if (connected) {
    const rows: ChecklistRow[] = state?.rows?.length
      ? state.rows.map((row) => ({ key: row.key, label: fa ? ROW_LABEL[row.key].fa : ROW_LABEL[row.key].en, status: row.status, result: row.result }))
      : [{ key: 'connected', label: fa ? 'اینستاگرام وصل است' : 'Instagram is connected', status: 'done' }]
    return (
      <div className="flex min-h-0 flex-1 flex-col">
        <SetupScroll>
          <StepHeading
            title={finished ? (fa ? 'اینستاگرام وصل شد' : 'Instagram is connected') : (fa ? 'در حال خواندن پیج…' : 'Reading your page…')}
            subtitle={fa ? 'هایلایت‌ها از طرف اینستاگرام قابل خواندن نیستند؛ بقیه را ایجنت یاد می‌گیرد.' : 'Instagram does not let apps read highlights; the agent learns the rest.'}
          />
          <Item className="mx-auto mt-4 max-w-md lg:mt-6"><AnalysisChecklist rows={rows} /></Item>
        </SetupScroll>
        <SetupFooter>
          <PrimaryButton className="ms-auto" onClick={onDone}>{fa ? 'ادامه' : 'Continue'}</PrimaryButton>
        </SetupFooter>
      </div>
    )
  }

  if (sent && !needsCorrection) {
    const approved = access.status === 'approved' && access.username === sent
    const rows: ChecklistRow[] = [
      { key: 'sent', label: fa ? 'نام کاربری ثبت شد' : 'Username received', status: 'done', result: `\u2066@${sent}\u2069` }, // LTR isolate: «@» stays in front in RTL
      approved
        ? { key: 'support', label: fa ? 'پیج به اپ ویجنت اضافه شد' : 'The page was added to the Vigent app', status: 'done' }
        : { key: 'support', label: fa ? 'پشتیبانی پیج را به اپ ویجنت اضافه می‌کند' : 'Support adds the page to the Vigent app', status: 'running', result: fa ? 'معمولاً در چند ساعت کاری؛ وقتی ثبت شد خبرتان می‌کنیم' : 'Usually within a few working hours; we’ll let you know when it’s in' },
      { key: 'connect', label: fa ? 'دعوت را در اینستاگرام بپذیرید و «اتصال» را بزنید' : 'Accept the invite on Instagram and press “Connect”', status: 'waiting', result: fa ? 'راهنمایش در قدم آخر، کنار دکمهٔ اتصال است' : 'The how-to is next to the connect button in the last step' },
    ]
    return (
      <div className="flex min-h-0 flex-1 flex-col">
        <SetupScroll>
          <StepHeading
            title={approved ? (fa ? 'پیج شما به اپ ویجنت اضافه شد' : 'Your page is in the Vigent app') : (fa ? 'پیج شما ثبت شد' : 'Your page is in')}
            subtitle={approved
              ? (fa ? 'در قدم آخر، بعد از پذیرفتن دعوت در اینستاگرام، وصلش می‌کنید.' : 'In the last step you connect it, after accepting the invite on Instagram.')
              : (fa ? 'تا وقتی تأیید متا کامل شود، هر پیج یک بار دستی به اپ ویجنت اضافه می‌شود. بقیهٔ راه‌اندازی را ادامه دهید.' : 'Until Meta’s review is through, each page is added to the Vigent app by hand once. Carry on with the setup.')}
          />
          <Item className="mx-auto mt-4 max-w-md lg:mt-7"><AnalysisChecklist rows={rows} /></Item>
        </SetupScroll>
        <SetupFooter>
          <button type="button" onClick={() => { setHandle(sent); setSent('') }} className={GHOST_BTN}>{fa ? 'ویرایش نام کاربری' : 'Edit username'}</button>
          <PrimaryButton onClick={onDone}>{fa ? 'ادامه' : 'Continue'}</PrimaryButton>
        </SetupFooter>
      </div>
    )
  }

  const benefits = [
    { icon: MessageCircle, fa: 'جواب دایرکت‌ها، شبانه‌روزی', en: 'Answers DMs, day and night' },
    { icon: MessagesSquare, fa: 'جواب کامنت‌ها و ری‌اکشن به استوری', en: 'Replies to comments and story reactions' },
    { icon: BookOpen, fa: 'یاد گرفتن از بیو و پست‌های پیج', en: 'Learns from the bio and posts' },
  ]

  return (
    <form
      noValidate
      className="flex min-h-0 flex-1 flex-col"
      onSubmit={(event) => {
        event.preventDefault()
        void send()
      }}
    >
      <SetupScroll>
        <Item className="flex justify-center">
          <motion.span
            initial={reduce ? false : { rotate: -8, scale: 0.9 }}
            animate={{ rotate: 0, scale: 1 }}
            transition={{ ...SETTLE, delay: 0.1 }}
            className="mb-3 grid h-10 w-10 place-items-center rounded-control bg-[var(--text-primary)] text-[var(--on-ink)] [@media(max-height:700px)]:mb-2 lg:mb-4 lg:h-11 lg:w-11 lg:rounded-control"
          >
            <InstagramGlyph className="h-5 w-5" />
          </motion.span>
        </Item>
        <StepHeading
          title={needsCorrection ? correction.title : fa ? 'آیدی پیج اینستاگرام' : 'Your Instagram username'}
          subtitle={needsCorrection ? correction.description : fa ? 'تا تأیید متا کامل شود، پشتیبانی پیج شما را یک بار به اپ ویجنت اضافه می‌کند؛ بعد در قدم آخر همین‌جا وصلش می‌کنید.' : 'Until Meta’s review is through, support adds your page to the Vigent app once; then you connect it right here in the last step.'}
        />
        <Item className="mx-auto mt-4 max-w-sm [@media(max-height:700px)]:mt-3 lg:mt-6">
          <label htmlFor="setup-instagram" className="sr-only">{fa ? 'نام کاربری پیج' : 'Page username'}</label>
          <div dir="ltr" className={cn('flex min-h-12 items-stretch overflow-hidden rounded-full border bg-[var(--bg-elevated)] transition-[border-color,box-shadow] focus-within:border-[var(--focus-field)] focus-within:shadow-[0_0_0_3px_var(--focus-field-halo)] lg:min-h-[3.25rem]', error ? 'border-[var(--danger-ink)]' : 'border-[var(--border-default)]')}>
            <span className="flex items-center ps-4 text-[15px] font-semibold text-[var(--text-muted)]">@</span>
            <input
              id="setup-instagram"
              value={handle}
              onChange={(event) => {
                setHandle(event.target.value)
                if (error) setError('')
              }}
              autoCapitalize="none"
              autoComplete="off"
              spellCheck={false}
              inputMode="url"
              maxLength={80}
              placeholder="mypage"
              aria-invalid={Boolean(error)}
              className="min-w-0 flex-1 bg-transparent px-1.5 text-[15px] text-[var(--text-primary)] outline-none placeholder:text-[var(--text-hint)]"
            />
          </div>
          {error && <ErrorLine>{error}</ErrorLine>}
        </Item>
        <Item className="mx-auto mt-4 max-w-sm space-y-1.5 [@media(max-height:700px)]:hidden lg:mt-6">
          {benefits.map(({ icon: Icon, ...copy }) => (
            <div key={copy.en} className="flex items-center gap-3 rounded-control bg-[var(--bg-surface)] px-3.5 py-2.5 text-[13px] font-semibold text-[var(--text-primary)]">
              <Icon className="h-4 w-4 shrink-0 text-[var(--text-muted)]" aria-hidden />
              {fa ? copy.fa : copy.en}
            </div>
          ))}
          <p className="flex items-center justify-center gap-1.5 pt-1 text-[12px] text-[var(--text-hint)]">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden />
            {fa ? 'فقط حساب‌های Business یا Creator؛ رمز عبور لازم نیست' : 'Business or Creator accounts only; no password needed'}
          </p>
        </Item>
      </SetupScroll>
      <SetupFooter>
        <button type="button" onClick={() => void later()} disabled={Boolean(busy)} className={GHOST_BTN}>
          {busy === 'skip' ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          {hasRequest ? (fa ? 'بدون تغییر، ادامه' : 'Keep it, continue') : (fa ? 'بعداً' : 'Later')}
        </button>
        <PrimaryButton type="submit" busy={busy === 'send'} disabled={!clean}>{fa ? 'ارسال' : 'Send'}</PrimaryButton>
      </SetupFooter>
    </form>
  )
}

// ─── «معرفی کسب‌وکار» ───────────────────────────────────────────

const INTAKE_ERROR: Record<IntakeKind, { fa: string; en: string }> = {
  long: { fa: 'کمی بیشتر بنویسید؛ دست‌کم یک جملهٔ کامل.', en: 'Write a little more; at least one full sentence.' },
  text: { fa: 'این را بنویسید؛ چند کلمه کافی است.', en: 'Fill this in; a few words are enough.' },
  chips: { fa: 'دست‌کم یکی را انتخاب کنید.', en: 'Pick at least one.' },
  choice: { fa: 'یکی را انتخاب کنید.', en: 'Pick one.' },
}

/** A pill that toggles (chips) or picks (choice); same rule as ChoiceCard: no mark, the pill lights up. It wraps instead of truncating. */
function OptionPill({ selected, onToggle, children, role }: { selected: boolean; onToggle: () => void; children: ReactNode; role: 'checkbox' | 'radio' }) {
  return (
    <button
      type="button"
      role={role}
      aria-checked={selected}
      onClick={onToggle}
      className={cn(
        'spatial-press spatial-press--flat inline-flex min-h-10 max-w-full items-center rounded-full border px-3.5 py-1.5 text-start text-[13px] font-semibold leading-5 transition-[background-color,border-color,box-shadow,transform] duration-press focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] focus-visible:ring-offset-2 lg:min-h-11 lg:px-4 lg:text-sm',
        selected
          ? 'border-[var(--setup-accent-border)] bg-[var(--setup-accent)] text-[var(--text-primary)] shadow-[inset_0_0_0_1px_var(--setup-accent-border)]'
          : 'border-[var(--border-default)] bg-[var(--bg-elevated)] text-[var(--text-primary)] hover:border-[var(--border-hover)] hover:bg-[var(--bg-surface)]',
      )}
    >
      <span className="min-w-0">{children}</span>
    </button>
  )
}

function AboutStep({ fa, type, businessName, fromSource, initialAnswers, onDone }: {
  fa: boolean
  type: BusinessTypeValue
  businessName: string
  /** The owner has a site or page that gave nothing (not «هیچ‌کدام»). */
  fromSource: boolean
  initialAnswers: IntakeAnswers | null
  onDone: () => void
}) {
  const reduce = useReducedMotion()
  const questions = intakeQuestionsFor(type)
  const [answers, setAnswers] = useState<IntakeAnswers>(() => initialAnswers ?? {})
  const [tried, setTried] = useState(false)
  const [mode, setMode] = useState<'form' | 'saving' | 'saved'>('form')
  const [result, setResult] = useState<{ tidied: boolean; indexed: boolean } | null>(null)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState(false)
  // The type may change between steps (back to step 1, or the site's review):
  // answers given for another type do not carry over.
  const typeRef = useRef(type)
  useEffect(() => {
    if (typeRef.current === type) return
    typeRef.current = type
    setAnswers(initialAnswers ?? {})
    setTried(false)
  }, [type, initialAnswers])

  const shown = questions.filter((question) => isIntakeQuestionShown(question, answers))
  const answered = shown.filter((question) => isIntakeAnswered(question, answers[question.key])).length
  const fieldId = (key: string) => `setup-about-${key}`

  function set(key: string, value: string | string[]) {
    setAnswers((current) => ({ ...current, [key]: value }))
    if (error) setError('')
  }

  function toggle(question: IntakeQuestion, key: string) {
    if (question.kind === 'choice') return set(question.key, key)
    const current = Array.isArray(answers[question.key]) ? (answers[question.key] as string[]) : []
    set(question.key, current.includes(key) ? current.filter((item) => item !== key) : [...current, key])
  }

  async function submit() {
    if (mode !== 'form') return
    const missing = firstMissingIntake(type, answers)
    if (missing) {
      setTried(true)
      requestAnimationFrame(() => {
        const block = document.getElementById(`${fieldId(missing.key)}-block`)
        block?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'center' })
        const field = document.getElementById(fieldId(missing.key)) ?? block?.querySelector<HTMLElement>('button')
        field?.focus({ preventScroll: true })
      })
      return
    }
    setMode('saving')
    setSaved(false)
    setError('')
    const firstRow = window.setTimeout(() => setSaved(true), 700)
    try {
      const res = await fetch('/api/onboarding/about', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ answers }),
      })
      const data = (await res.json().catch(() => null)) as { ok?: boolean; tidied?: boolean; indexed?: boolean; error?: string } | null
      if (!res.ok || !data?.ok) throw new Error(data?.error ?? `HTTP_${res.status}`)
      setResult({ tidied: Boolean(data.tidied), indexed: data.indexed !== false })
      setSaved(true)
      setMode('saved')
    } catch (cause) {
      const code = typeof navigator !== 'undefined' && !navigator.onLine ? 'OFFLINE' : cause instanceof Error ? cause.message : 'GENERIC'
      setError(code === 'INVALID'
        ? (fa ? 'چند جواب کامل نیست؛ دوباره نگاهشان کنید.' : 'Some answers are incomplete; have another look.')
        : code === 'PLAN_BLOCKED'
          ? errorText('TRIAL_EXPIRED', fa)
          : errorText(code, fa))
      setTried(true)
      setMode('form')
    } finally {
      window.clearTimeout(firstRow)
    }
  }

  if (mode !== 'form') {
    const done = mode === 'saved'
    const rows: ChecklistRow[] = [
      { key: 'answers', label: fa ? 'ذخیرهٔ جواب‌ها' : 'Saving the answers', status: saved ? 'done' : 'running', result: saved ? (fa ? `${n(shown.length, fa)} جواب` : `${n(shown.length, fa)} answers`) : undefined },
      {
        key: 'knowledge',
        label: fa ? 'ساخت دانش ایجنت' : 'Building the agent’s knowledge',
        status: !saved ? 'waiting' : !done ? 'running' : result?.indexed === false ? 'failed' : 'done',
        result: done
          ? result?.indexed === false
            ? (fa ? 'ذخیره شد؛ از بخش دانش دوباره امتحان کنید' : 'Saved; retry it from Knowledge')
            : result?.tidied
              ? (fa ? 'مرتب و به پرسش‌وپاسخ تبدیل شد' : 'Tidied into questions and answers')
              : (fa ? 'همان‌طور که نوشتید ذخیره شد' : 'Saved as you wrote it')
          : undefined,
      },
    ]
    return (
      <div className="flex min-h-0 flex-1 flex-col">
        <SetupScroll>
          <StepHeading
            title={done ? (fa ? 'ایجنت کسب‌وکارتان را شناخت' : 'Your agent knows the business now') : (fa ? 'در حال یاد دادن به ایجنت…' : 'Teaching your agent…')}
            subtitle={done
              ? (fa ? 'در قدم بعد مثل یک مشتری از او بپرسید؛ هر وقت خواستید جواب‌ها را از بخش دانش عوض کنید.' : 'Next, ask it like a customer would; change the answers any time under Knowledge.')
              : (fa ? 'جواب‌هایتان به دانش ایجنت تبدیل می‌شوند؛ چند ثانیه طول می‌کشد.' : 'Your answers are becoming the agent’s knowledge; it takes a few seconds.')}
          />
          <Item className="mx-auto mt-4 max-w-md [@media(max-height:700px)]:mt-2 lg:mt-7">
            <AnalysisChecklist rows={rows} />
          </Item>
        </SetupScroll>
        <SetupFooter>
          {done ? (
            <>
              <button type="button" onClick={() => setMode('form')} className={GHOST_BTN}>{fa ? 'ویرایش جواب‌ها' : 'Edit answers'}</button>
              <PrimaryButton onClick={onDone}>{fa ? 'ادامه' : 'Continue'}</PrimaryButton>
            </>
          ) : (
            <PrimaryButton className="ms-auto" busy>{fa ? 'در حال ساخت' : 'Building'}</PrimaryButton>
          )}
        </SetupFooter>
      </div>
    )
  }

  return (
    <form
      noValidate
      className="flex min-h-0 flex-1 flex-col"
      onSubmit={(event) => {
        event.preventDefault()
        void submit()
      }}
    >
      <SetupScroll>
          <StepHeading
            title={fa ? `${businessName || 'کسب‌وکارتان'} را به ایجنت معرفی کنید` : `Introduce ${businessName || 'your business'} to the agent`}
            subtitle={fromSource
              ? (fa ? 'از سایت یا پیج چیزی برای یاد گرفتن پیدا نشد. ایجنت از همین جواب‌ها به مشتری پاسخ می‌دهد.' : 'We found nothing to learn from the site or page. The agent answers customers from these answers.')
              : (fa ? 'ایجنت از همین جواب‌ها به مشتری پاسخ می‌دهد؛ هرچه دقیق‌تر، جواب‌هایش بهتر.' : 'The agent answers customers from these; the more exact, the better its replies.')}
          />
          <AnimatePresence initial={false}>
            {shown.map((question, index) => {
              const value = answers[question.key]
              const invalid = tried && !isIntakeAnswered(question, value)
              const errorId = `${fieldId(question.key)}-error`
              const pills = question.kind === 'chips' || question.kind === 'choice'
              const spacing = index === 0 ? 'mt-4 [@media(max-height:700px)]:mt-3 lg:mt-7' : 'mt-4 [@media(max-height:700px)]:mt-3 lg:mt-5'
              const block = (
                <div id={`${fieldId(question.key)}-block`} className="scroll-mt-4">
                  <FieldLabel
                    htmlFor={pills ? undefined : fieldId(question.key)}
                    aside={question.kind === 'chips' ? <span className="text-[12px] font-medium text-[var(--text-hint)]">{fa ? 'چند مورد' : 'Pick any'}</span> : undefined}
                  >
                    {fa ? question.fa : question.en}
                  </FieldLabel>
                  {pills ? (
                    <div
                      role={question.kind === 'choice' ? 'radiogroup' : 'group'}
                      aria-label={fa ? question.fa : question.en}
                      aria-invalid={invalid || undefined}
                      aria-describedby={invalid ? errorId : undefined}
                      className="flex flex-wrap gap-2"
                    >
                      {question.options!.map((option) => {
                        const selected = Array.isArray(value) ? value.includes(option.key) : value === option.key
                        return (
                          <OptionPill key={option.key} role={question.kind === 'choice' ? 'radio' : 'checkbox'} selected={selected} onToggle={() => toggle(question, option.key)}>
                            {fa ? option.fa : option.en}
                          </OptionPill>
                        )
                      })}
                    </div>
                  ) : question.kind === 'long' ? (
                    <textarea
                      id={fieldId(question.key)}
                      value={typeof value === 'string' ? value : ''}
                      onChange={(event) => set(question.key, event.target.value)}
                      rows={3}
                      maxLength={INTAKE_LIMITS.long.max}
                      placeholder={fa ? question.placeholderFa : question.placeholderEn}
                      aria-invalid={invalid}
                      aria-describedby={invalid ? errorId : undefined}
                      className={cn('input block min-h-[5.5rem] resize-none rounded-card py-3 text-[15px] leading-7 [@media(max-height:700px)]:min-h-[4.75rem] lg:text-[15px]', invalid && 'border-[var(--danger-ink)] focus:border-[var(--danger-ink)]')}
                    />
                  ) : (
                    <input
                      id={fieldId(question.key)}
                      value={typeof value === 'string' ? value : ''}
                      onChange={(event) => set(question.key, event.target.value)}
                      maxLength={INTAKE_LIMITS.text.max}
                      placeholder={fa ? question.placeholderFa : question.placeholderEn}
                      aria-invalid={invalid}
                      aria-describedby={invalid ? errorId : undefined}
                      enterKeyHint="next"
                      className={cn('input min-h-12 rounded-full text-[15px] lg:min-h-[3.25rem] lg:text-[15px]', invalid && 'border-[var(--danger-ink)] focus:border-[var(--danger-ink)]')}
                    />
                  )}
                  {invalid && <p id={errorId} role="alert" className="mt-1.5 text-[13px] font-medium text-[var(--danger-ink)]">{fa ? INTAKE_ERROR[question.kind].fa : INTAKE_ERROR[question.kind].en}</p>}
                </div>
              )
              // A follow-up question (shown by an earlier answer) unfolds in place;
              // the others rise in with the step.
              return question.showIf ? (
                <motion.div
                  key={question.key}
                  initial={reduce ? false : { opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={reduce ? { opacity: 0 } : { opacity: 0, height: 0, transition: { duration: 0.18, ease: SETUP_EASE } }}
                  transition={{ duration: 0.28, ease: SETUP_EASE }}
                  className="overflow-hidden"
                >
                  <div className={spacing}>{block}</div>
                </motion.div>
              ) : (
                <Item key={question.key} className={spacing}>{block}</Item>
              )
            })}
          </AnimatePresence>
          {error && <ErrorLine>{error}</ErrorLine>}
      </SetupScroll>
      <SetupFooter>
        <p className="text-[12px] font-medium tabular-nums text-[var(--text-hint)]" aria-live="polite">
          {fa ? `${n(answered, fa)} از ${n(shown.length, fa)} جواب` : `${n(answered, fa)} of ${n(shown.length, fa)} answered`}
        </p>
        <PrimaryButton type="submit">{fa ? 'یاد دادن به ایجنت' : 'Teach the agent'}</PrimaryButton>
      </SetupFooter>
    </form>
  )
}

// ─── Test conversation and tone ─────────────────────────────────

function TestStep({ fa, agentId, welcomeMessage, initialFormality, onContinue }: {
  fa: boolean
  agentId: string
  welcomeMessage?: string | null
  initialFormality: 'formal' | 'casual'
  onContinue: () => void
}) {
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
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="mx-auto flex min-h-0 w-full max-w-3xl flex-1 flex-col px-4 pb-3 pt-1 lg:px-8 lg:pb-4 lg:pt-2">
        <StepHeading
          title={fa ? 'از ایجنتتان بپرسید' : 'Ask your agent'}
          subtitle={fa ? 'مثل یک مشتری سؤال کنید؛ زیر هر جواب می‌بینید از کجا آمده.' : 'Ask like a customer; under each answer you see where it came from.'}
        />
        <Item className="mt-3 flex min-h-0 flex-1 flex-col lg:mt-5">
          <TestPlayground agentId={agentId} welcomeMessage={welcomeMessage} showSources heightClass="min-h-0 flex-1" />
        </Item>
      </div>
      <SetupFooter>
        <div className="flex items-center gap-2">
          <span className="hidden text-[12px] font-semibold text-[var(--text-muted)] sm:inline">{fa ? 'لحن جواب‌ها' : 'Tone'}</span>
          <div role="radiogroup" aria-label={fa ? 'لحن جواب‌ها' : 'Tone'} className="ui-seg grid grid-cols-2 text-[12px] lg:text-[13px]">
            {(['casual', 'formal'] as const).map((value) => (
              <button key={value} type="button" role="radio" aria-checked={formality === value} data-active={formality === value ? 'true' : undefined} onClick={() => void changeTone(value)} className="ui-seg-tab min-h-10 px-3">
                {value === 'casual' ? (fa ? 'خودمانی' : 'Casual') : (fa ? 'رسمی' : 'Formal')}
              </button>
            ))}
            <SegmentIndicator />
          </div>
        </div>
        <PrimaryButton onClick={onContinue}>{fa ? 'ادامه' : 'Continue'}</PrimaryButton>
      </SetupFooter>
    </div>
  )
}

// ─── Channel ────────────────────────────────────────────────────

/** What the last step shows of a live connection. Display fields only. */
export type SetupConnection = {
  id: string
  agentId: string
  type: string
  /** @username of the page or bot. */
  handle: string | null
  avatarUrl: string | null
  followers: number | null
  /** The chat link's public address. */
  url: string | null
  /** Connected, but something still needs the owner (shown under it). */
  warning?: string | null
}

/** A chat link paused to make room for Instagram, re-enabled if its login fails. */
const RESTORE_CHAT_LINK_KEY = 'vigent:setup:restore-chat-link'

type BotKind = 'TELEGRAM' | 'BALE' | 'RUBIKA'
type PanelKey = 'CHAT_LINK' | 'WEB_WIDGET' | 'INSTAGRAM' | BotKind

const CHANNEL_TILES: { key: PanelKey; fa: string; en: string; hintFa: string; hintEn: string }[] = [
  { key: 'CHAT_LINK', fa: 'چت لینک', en: 'Chat link', hintFa: 'صفحهٔ گفتگوی آماده، بدون سایت', hintEn: 'A ready chat page, no website needed' },
  { key: 'WEB_WIDGET', fa: 'ویجت سایت', en: 'Website widget', hintFa: 'یک خط کد در سایت شما', hintEn: 'One line of code on your site' },
  { key: 'INSTAGRAM', fa: 'اینستاگرام', en: 'Instagram', hintFa: 'بدون یوزرنیم و پسورد', hintEn: 'No username or password' },
  { key: 'TELEGRAM', fa: 'تلگرام', en: 'Telegram', hintFa: 'با توکن ربات', hintEn: 'With a bot token' },
  { key: 'BALE', fa: 'بله', en: 'Bale', hintFa: 'با توکن ربات', hintEn: 'With a bot token' },
  { key: 'RUBIKA', fa: 'روبیکا', en: 'Rubika', hintFa: 'با توکن ربات', hintEn: 'With a bot token' },
]

const CHANNEL_NAME: Record<string, { fa: string; en: string }> = Object.fromEntries(
  CHANNEL_TILES.map((tile) => [tile.key, { fa: tile.fa, en: tile.en }]),
)
const channelName = (type: string, fa: boolean) => {
  const name = CHANNEL_NAME[type] ?? { fa: 'کانال', en: 'Channel' }
  return fa ? name.fa : name.en
}
const channelKeyOf = (type: string): ChannelKey => (type in CHANNEL_NAME ? (type as ChannelKey) : 'API')

const BOTS: Record<BotKind, { maker: string; makerLabel: string; profile: string; stepsFa: string[]; stepsEn: string[] }> = {
  TELEGRAM: {
    maker: 'https://t.me/BotFather',
    makerLabel: '@BotFather',
    profile: 'https://t.me/',
    stepsFa: ['در تلگرام ربات BotFather را باز کنید و ‎/newbot را بفرستید.', 'یک نام و یک نام کاربری (که به bot ختم شود) برای ربات بنویسید.', 'توکنی را که BotFather می‌دهد کپی کنید و این‌جا بگذارید.'],
    stepsEn: ['Open BotFather in Telegram and send /newbot.', 'Give the bot a name and a username ending in “bot”.', 'Copy the token BotFather sends and paste it here.'],
  },
  BALE: {
    maker: 'https://ble.ir/botfather',
    makerLabel: '@botfather',
    profile: 'https://ble.ir/',
    stepsFa: ['در بله ربات botfather را باز کنید و یک ربات جدید بسازید.', 'نام و نام کاربری ربات را انتخاب کنید.', 'توکن ربات را کپی کنید و این‌جا بگذارید.'],
    stepsEn: ['Open botfather in Bale and make a new bot.', 'Pick the bot’s name and username.', 'Copy the bot token and paste it here.'],
  },
  RUBIKA: {
    maker: 'https://rubika.ir/BotFather',
    makerLabel: 'BotFather',
    profile: 'https://rubika.ir/',
    stepsFa: ['در روبیکا ربات BotFather را باز کنید و یک ربات جدید بسازید.', 'نام و نام کاربری را تعیین کنید و توکن API را کپی کنید.', 'توکن را این‌جا بگذارید؛ بقیه خودکار انجام می‌شود.'],
    stepsEn: ['Open BotFather in Rubika and make a new bot.', 'Pick a name and username, then copy the API token.', 'Paste the token here; the rest is automatic.'],
  },
}
const isBot = (type: string): type is BotKind => type === 'TELEGRAM' || type === 'BALE' || type === 'RUBIKA'

const widgetSnippet = (base: string, agentId: string) => `<script src="${base}/widget/loader.js" data-agent-id="${agentId}"></script>`

/** Why Instagram's login came back without an account (`?ig_error=`). */
function instagramErrorText(code: string, fa: boolean): string {
  const messages: Record<string, [string, string]> = {
    denied: ['اتصال در صفحهٔ اینستاگرام لغو شد؛ هر وقت آماده بودید دوباره بزنید.', 'The connection was cancelled on Instagram; try again when ready.'],
    exchange: ['اینستاگرام اتصال را تأیید نکرد. مطمئن شوید پیج در App Roles ثبت شده و دعوت را پذیرفته‌اید، بعد دوباره امتحان کنید.', 'Instagram did not confirm the connection. Make sure the page is in App Roles and the invite is accepted, then try again.'],
    state: ['مهلت اتصال تمام شد؛ دوباره «ورود به اینستاگرام» را بزنید.', 'The connection timed out; press “Log in to Instagram” again.'],
    channel_limit: ['ظرفیت اتصال پلن شما پر است.', 'Your plan has no connections left.'],
    audience_limit: ['دنبال‌کننده‌های این پیج از سقف پلن شما بیشتر است.', 'This page has more followers than your plan allows.'],
    trial_expired: ['دورهٔ آزمایشی تمام شده؛ برای اتصال، پلن را فعال کنید.', 'The trial is over; activate a plan to connect.'],
    subscription_expired: ['اشتراک فعال نیست؛ برای اتصال، پلن را تمدید کنید.', 'There is no active plan; renew to connect.'],
  }
  const [faText, enText] = messages[code] ?? ['اتصال اینستاگرام انجام نشد؛ دوباره امتحان کنید.', 'Instagram could not be connected; try again.']
  return fa ? faText : enText
}

/** API error codes shared by every connect call in this step. */
function connectErrorText(code: string, fa: boolean): string {
  const messages: Record<string, [string, string]> = {
    CHANNEL_LIMIT: ['ظرفیت اتصال پلن شما پر است.', 'Your plan has no connections left.'],
    TRIAL_EXPIRED: ['دورهٔ آزمایشی تمام شده؛ برای اتصال، پلن را فعال کنید.', 'The trial is over; activate a plan to connect.'],
    SUBSCRIPTION_EXPIRED: ['اشتراک فعال نیست؛ برای اتصال، پلن را تمدید کنید.', 'There is no active plan; renew to connect.'],
    INVALID_TOKEN: ['این توکن پذیرفته نشد؛ دوباره از BotFather کپی کنید و کامل بگذارید.', 'That token was not accepted; copy it again from BotFather in full.'],
    INVALID_SLUG: ['فقط حروف کوچک انگلیسی، عدد و خط تیره؛ بین ۳ تا ۳۲ حرف.', 'Lowercase English letters, digits and hyphens only; 3 to 32 characters.'],
    SLUG_TAKEN: ['این آدرس قبلاً گرفته شده؛ یکی دیگر بنویسید.', 'That address is taken; try another.'],
    FREE_FAILED: ['قطع اتصال قبلی انجام نشد؛ دوباره امتحان کنید.', 'The current connection could not be removed; try again.'],
    OFFLINE: ['اینترنت قطع است؛ دوباره امتحان کنید.', 'You are offline; try again.'],
    [INSTAGRAM_NOT_APPROVED]: ['پیج شما هنوز به اپ ویجنت اضافه نشده؛ بعد از تأیید پشتیبانی خبرتان می‌کنیم.', 'Your page is not in the Vigent app yet; we’ll let you know once support approves it.'],
  }
  const [faText, enText] = messages[code] ?? ['اتصال انجام نشد؛ دوباره امتحان کنید.', 'The connection did not go through; try again.']
  return fa ? faText : enText
}

const failureCode = (cause: unknown) =>
  typeof navigator !== 'undefined' && !navigator.onLine ? 'OFFLINE' : cause instanceof Error ? cause.message : 'GENERIC'

/** A latin chat-link address from what the owner already gave (page, site). */
function suggestSlug(candidates: (string | null | undefined)[]): string {
  for (const raw of candidates) {
    const slug = (raw ?? '')
      .toLowerCase()
      .replace(/^(https?:\/\/)?(www\.)?/, '')
      .replace(/[./].*$/, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 32)
      .replace(/-+$/, '')
    if (normalizeSlug(slug)) return slug
  }
  return `chat-${Math.random().toString(36).slice(2, 8)}`
}

function ChannelStep({ fa, agentId, instagramFirst, instagramConnected, instagramError, instagramAccess, onInstagramSubmit, connection, channelLimit, widgetBase, chatLinkBase, slugHints, done, finishing, successBanner, onChanged, onSkip, onContinue }: {
  fa: boolean
  agentId: string | null
  /** Instagram-first businesses see Instagram as the highlighted tile. */
  instagramFirst: boolean
  instagramConnected: boolean
  /** Back from Instagram's login with this failure. */
  instagramError: string | null
  /** The page sent for the app's testers and whether it is in. */
  instagramAccess: InstagramAccess
  onInstagramSubmit: (username: string) => Promise<string | null>
  connection: SetupConnection | null
  channelLimit: { max: number | null; used: number }
  /** Origin the widget script loads from. */
  widgetBase: string
  /** `https://…/c/` — chat-link addresses start with it. */
  chatLinkBase: string
  /** The page and the site, for a suggested chat-link address. */
  slugHints: (string | null | undefined)[]
  done: boolean
  finishing: boolean
  successBanner?: string
  onChanged: () => void
  onSkip: () => Promise<void>
  onContinue: () => void
}) {
  // Every channel is set up in its own panel inside this card; nothing here
  // sends the owner to another page (Instagram's login comes straight back).
  const [panel, setPanel] = useState<PanelKey | null>(instagramError ? 'INSTAGRAM' : null)
  const [choosing, setChoosing] = useState(false)
  const [skipping, setSkipping] = useState(false)
  // Shown at once after a connect, until the refreshed server props catch up.
  const [justConnected, setJustConnected] = useState<SetupConnection | null>(null)
  const shown = justConnected && connection?.type !== justConnected.type ? justConnected : connection ?? justConnected
  const used = Math.max(channelLimit.used, shown ? 1 : 0)
  const limitReached = channelLimit.max !== null && used >= channelLimit.max
  // A trial takes a single connection: the first one made is the one kept.
  const singleSlot = channelLimit.max === 1
  // With the plan full, a new channel takes the current one's place.
  const replaces = limitReached && shown?.id ? shown : null

  async function skip() {
    if (skipping) return
    setSkipping(true)
    try {
      await onSkip()
    } finally {
      setSkipping(false)
    }
  }

  /**
   * Switch the current connection off so the new one fits the plan. Returns
   * how to bring it back if the new one then fails: a chat link is only
   * paused; other channels are removed for good (the note says so).
   */
  async function freeSlot(): Promise<() => Promise<void>> {
    const noop = async () => {}
    if (!replaces) return noop
    const current = replaces
    const setChatLink = (enabled: boolean) => fetch(`/api/agents/${current.agentId}/chat-link`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled }),
    }).catch(() => null)
    const res = current.type === 'CHAT_LINK'
      ? await setChatLink(false)
      : await fetch(`/api/agents/${current.agentId}/channels/${current.id}`, { method: 'DELETE' }).catch(() => null)
    // Already gone (a retry before the refresh landed) counts as freed.
    if (!res || (!res.ok && res.status !== 404)) throw new Error('FREE_FAILED')
    setJustConnected(null)
    if (current.type !== 'CHAT_LINK') {
      onChanged()
      return noop
    }
    return async () => {
      await setChatLink(true)
      onChanged()
    }
  }

  function connected(next: SetupConnection) {
    setJustConnected(next)
    setPanel(null)
    setChoosing(false)
    onChanged()
  }

  if (panel && agentId) {
    const common = { fa, agentId, singleSlot, replaces, freeSlot, onBack: () => setPanel(null) }
    if (panel === 'INSTAGRAM') return <InstagramConnectPanel {...common} initialError={instagramError} access={instagramAccess} onSubmit={onInstagramSubmit} />
    if (panel === 'CHAT_LINK') return <ChatLinkPanel {...common} base={chatLinkBase} hints={slugHints} onConnected={connected} />
    if (panel === 'WEB_WIDGET') return <WidgetPanel {...common} onConnected={connected} />
    return <BotPanel {...common} kind={panel} onConnected={connected} />
  }

  if (shown && !choosing) {
    return (
      <ConnectedView
        fa={fa}
        connection={shown}
        widgetBase={widgetBase}
        limitReached={limitReached}
        finishing={finishing}
        successBanner={successBanner}
        onChange={() => setChoosing(true)}
        onContinue={onContinue}
      />
    )
  }

  const tile = 'flex items-center gap-3 rounded-card border border-[var(--border-default)] bg-[var(--bg-elevated)] px-2.5 py-1.5 text-start lg:flex-col lg:items-stretch lg:gap-1 lg:p-3.5 lg:[@media(max-height:700px)]:p-3'
  const rowBtn = 'spatial-press inline-flex min-h-9 shrink-0 lg:min-h-10 items-center justify-center gap-1.5 rounded-full px-3 text-[12px] font-semibold disabled:cursor-wait lg:mt-2 lg:w-full lg:[@media(max-height:700px)]:mt-1.5 lg:[@media(max-height:700px)]:min-h-9'
  const dark = 'bg-[var(--text-primary)] text-[var(--on-ink)] hover:bg-[rgba(var(--ink-rgb),0.85)]'
  const light = 'border border-[var(--border-default)] bg-[var(--bg-elevated)] text-[var(--text-primary)] hover:border-[var(--border-strong)]'
  const recommendedBadge = (
    <span className="rounded-full bg-[rgba(var(--ink-rgb),0.06)] px-1.5 text-[12px] font-semibold leading-4 text-[var(--text-secondary)]">
      {fa ? 'پیشنهادی' : 'Recommended'}
    </span>
  )
  const actionLabel = (key: PanelKey) =>
    replaces ? (fa ? 'جایگزینی' : 'Replace')
      : key === 'CHAT_LINK' ? (fa ? 'ساخت لینک' : 'Create link')
        : key === 'WEB_WIDGET' ? (fa ? 'دریافت کد' : 'Get the code')
          : (fa ? 'اتصال' : 'Connect')

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <SetupScroll>
        {successBanner && (
          <Item className="mx-auto mb-3 flex max-w-md items-center justify-center gap-2.5 rounded-card bg-[var(--ok-soft)] px-4 py-2.5 text-[var(--ok-ink)]">
            <Check className="h-4 w-4" strokeWidth={3} />
            <p className="text-[13px] font-semibold">{successBanner}</p>
          </Item>
        )}
        <StepHeading
          title={replaces ? (fa ? 'کانال را عوض کنید' : 'Switch the channel') : (fa ? 'مشتری از کجا پیام بدهد؟' : 'Where will customers message you?')}
          subtitleClassName="lg:max-w-xl"
          subtitle={replaces
            ? (fa ? `ظرفیت پلن با ${channelName(replaces.type, true)} پر است؛ کانال تازه جای آن را می‌گیرد.` : `${channelName(replaces.type, false)} fills your plan; a new channel takes its place.`)
            : singleSlot
              ? (fa ? 'در پلن آزمایشی یک کانال وصل می‌شود؛ همان را انتخاب کنید که مشتری‌ها بیشتر از آن پیام می‌دهند.' : 'The trial takes one channel; pick the one your customers message you on most.')
              : (fa ? 'یکی را انتخاب کنید؛ راه‌اندازی هر کدام همین‌جا انجام می‌شود.' : 'Pick one; each is set up right here.')}
        />
        <Item className="mt-3 grid gap-1.5 [@media(max-height:700px)]:mt-2 [@media(max-height:700px)]:gap-1 lg:mt-6 lg:grid-cols-3 lg:gap-2.5 lg:[@media(max-height:820px)]:mt-3">
          {CHANNEL_TILES.map((item) => {
            const primary = item.key === (instagramFirst ? 'INSTAGRAM' : 'CHAT_LINK')
            const isConnected = shown?.type === item.key || (item.key === 'INSTAGRAM' && instagramConnected)
            return (
              <div key={item.key} className={tile}>
                {/* The mark sits beside the name on every width; on desktop the button drops below. */}
                <span className="flex min-w-0 flex-1 items-center gap-3 lg:gap-2.5">
                  <ChannelMark channel={item.key} size="sm" className="!h-9 !w-9 shrink-0 !rounded-xl" />
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-x-1.5 text-[13px] font-bold text-[var(--text-primary)]">
                      {fa ? item.fa : item.en}
                      {primary && !replaces && recommendedBadge}
                    </span>
                    <span className="block truncate text-[12px] leading-5 text-[var(--text-muted)]">{fa ? item.hintFa : item.hintEn}</span>
                  </span>
                </span>
                {isConnected ? (
                  <span className={cn(rowBtn, 'bg-[var(--ok-soft)] text-[var(--ok-ink)]')}>
                    <Check className="h-3.5 w-3.5" strokeWidth={3} />
                    {fa ? 'وصل است' : 'Connected'}
                  </span>
                ) : (
                  <button type="button" onClick={() => setPanel(item.key)} disabled={!agentId} className={cn(rowBtn, primary && !replaces ? dark : light)}>
                    {actionLabel(item.key)}
                  </button>
                )}
              </div>
            )
          })}
        </Item>
      </SetupScroll>
      <SetupFooter>
        {shown ? (
          <button type="button" onClick={() => setChoosing(false)} className={GHOST_BTN}>{fa ? 'بازگشت' : 'Back'}</button>
        ) : done ? <span /> : (
          <button type="button" onClick={() => void skip()} disabled={skipping || finishing} className={GHOST_BTN}>
            {skipping ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
            {skipping ? (fa ? 'در حال ثبت…' : 'Saving…') : (fa ? 'فعلاً رد می‌کنم' : 'Skip for now')}
          </button>
        )}
        <PrimaryButton busy={finishing && !skipping} disabled={!(done || shown)} onClick={onContinue}>{fa ? 'ورود به پنل' : 'Open the dashboard'}</PrimaryButton>
      </SetupFooter>
    </div>
  )
}

type PanelProps = {
  fa: boolean
  agentId: string
  singleSlot: boolean
  /** The connection this one replaces (the plan is full). */
  replaces: SetupConnection | null
  /** Frees the plan's slot; the returned call undoes it where it can. */
  freeSlot: () => Promise<() => Promise<void>>
  onBack: () => void
}

/** The trial's one-connection rule, said before the button that spends it. */
function SlotNote({ fa, type, singleSlot, replaces }: { fa: boolean; type: PanelKey; singleSlot: boolean; replaces: SetupConnection | null }) {
  const name = channelName(type, fa)
  if (replaces) {
    const current = channelName(replaces.type, fa)
    return (
      <div role="note" className="mt-3 flex items-start gap-2.5 rounded-control border border-[rgba(245,158,11,0.22)] bg-[var(--warn-soft)] px-3.5 py-2.5 text-[12px] leading-6 text-[var(--warn-ink)] lg:[@media(max-height:820px)]:py-2 lg:[@media(max-height:820px)]:leading-5">
        <CircleAlert className="mt-1 h-4 w-4 shrink-0 lg:[@media(max-height:820px)]:mt-0.5" aria-hidden />
        <span>{replaces.type === 'CHAT_LINK'
          ? (fa
            ? `ظرفیت پلن با ${current} پر است. با «جایگزینی»، ${current} خاموش می‌شود و ${name} جایش وصل می‌شود؛ اگر اتصال انجام نشد، ${current} دوباره روشن می‌شود.`
            : `${current} fills your plan. “Replace” turns ${current} off and connects ${name} instead; if that fails, ${current} comes back on.`)
          : (fa
            ? `ظرفیت پلن با ${current} پر است. با «جایگزینی»، ${current} حذف می‌شود و ${name} جایش وصل می‌شود؛ اگر اتصال تازه انجام نشود، ${current} را باید دوباره وصل کنید.`
            : `${current} fills your plan. “Replace” removes ${current} and connects ${name} instead; if that fails, ${current} has to be connected again.`)}</span>
      </div>
    )
  }
  if (!singleSlot) return null
  return (
    <div role="note" className="mt-3 flex items-start gap-2.5 rounded-control bg-[var(--bg-surface)] px-3.5 py-2.5 text-[12px] leading-6 text-[var(--text-secondary)] lg:[@media(max-height:820px)]:py-2 lg:[@media(max-height:820px)]:leading-5">
      <CircleAlert className="mt-1 h-4 w-4 shrink-0 lg:[@media(max-height:820px)]:mt-0.5 text-[var(--text-muted)]" aria-hidden />
      <span>{fa
        ? `در پلن آزمایشی فقط یک اتصال دارید؛ با وصل کردن ${name} ظرفیت پر می‌شود.`
        : `The trial has one connection; connecting ${name} uses it.`}</span>
    </div>
  )
}

/** One channel's own setup screen: mark, heading, body, back + action. */
function PanelFrame({ fa, mark, title, subtitle, children, onBack, busy, action, actionDisabled, onAction, asForm, wide }: {
  fa: boolean
  mark: ReactNode
  title: string
  subtitle: string
  children: ReactNode
  onBack: () => void
  busy: boolean
  action: string
  actionDisabled?: boolean
  onAction: () => void
  /** The body has a field: Enter submits. */
  asForm?: boolean
  /** The body lays out in two columns on desktop (the bot panels). */
  wide?: boolean
}) {
  const reduce = useReducedMotion()
  const body = (
    <>
      <SetupScroll>
        {/* Desktop keeps the mark beside the title, so every panel fits the card without scrolling. */}
        <StepHeading
          title={title}
          subtitle={subtitle}
          subtitleClassName="lg:max-w-xl"
          lead={(
            <motion.span
              initial={reduce ? false : { rotate: -8, scale: 0.9 }}
              animate={{ rotate: 0, scale: 1 }}
              transition={{ ...SETTLE, delay: 0.1 }}
              className="mb-3 [@media(max-height:700px)]:mb-2 lg:mb-0 lg:shrink-0"
            >
              {mark}
            </motion.span>
          )}
        />
        <Item className={cn('mx-auto mt-4 w-full max-w-md [@media(max-height:700px)]:mt-3 lg:mt-5 lg:max-w-xl lg:[@media(max-height:820px)]:mt-4', wide && 'lg:max-w-none')}>{children}</Item>
      </SetupScroll>
      <SetupFooter>
        <button type="button" onClick={onBack} disabled={busy} className={GHOST_BTN}>{fa ? 'بازگشت' : 'Back'}</button>
        <PrimaryButton type={asForm ? 'submit' : 'button'} busy={busy} disabled={actionDisabled} onClick={asForm ? undefined : onAction}>{action}</PrimaryButton>
      </SetupFooter>
    </>
  )
  if (!asForm) return <div className="flex min-h-0 flex-1 flex-col">{body}</div>
  return (
    <form
      noValidate
      className="flex min-h-0 flex-1 flex-col"
      onSubmit={(event) => {
        event.preventDefault()
        onAction()
      }}
    >
      {body}
    </form>
  )
}

function StepRows({ fa, rows }: { fa: boolean; rows: ReactNode[] }) {
  return (
    <ol className="space-y-1.5">
      {rows.map((row, index) => (
        <li key={index} className="flex items-start gap-3 rounded-control bg-[var(--bg-surface)] px-3.5 py-2.5 text-[13px] leading-6 text-[var(--text-secondary)] lg:[@media(max-height:820px)]:py-2">
          <span className="num-center mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-[var(--text-primary)] text-[12px] font-bold text-[var(--on-ink)]">{n(index + 1, fa)}</span>
          <span className="min-w-0 flex-1">{row}</span>
        </li>
      ))}
    </ol>
  )
}

const markClass = '!h-10 !w-10 !rounded-control lg:!h-11 lg:!w-11 lg:!rounded-control'

/** Chat link: pick the address, then the page is live. */
function ChatLinkPanel({ fa, agentId, singleSlot, replaces, freeSlot, onBack, base, hints, onConnected }: PanelProps & {
  base: string
  hints: (string | null | undefined)[]
  onConnected: (connection: SetupConnection) => void
}) {
  const [slug, setSlug] = useState(() => suggestSlug(hints))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const host = base.replace(/^https?:\/\//, '')

  async function create() {
    if (busy) return
    const clean = normalizeSlug(slug)
    if (!clean) {
      setError(connectErrorText('INVALID_SLUG', fa))
      return
    }
    setBusy(true)
    setError('')
    let undo: (() => Promise<void>) | null = null
    try {
      undo = await freeSlot()
      const res = await fetch(`/api/agents/${agentId}/chat-link`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ slug: clean, enabled: true }),
      })
      if (!res.ok) throw new Error(await readError(res))
      const data = await res.json().catch(() => null)
      if (typeof data?.link?.url !== 'string') throw new Error('GENERIC')
      onConnected({ id: '', agentId, type: 'CHAT_LINK', handle: null, avatarUrl: null, followers: null, url: data.link.url })
    } catch (cause) {
      await undo?.()
      setError(connectErrorText(failureCode(cause), fa))
      setBusy(false)
    }
  }

  return (
    <PanelFrame
      fa={fa}
      asForm
      mark={<ChannelMark channel="CHAT_LINK" size="lg" className={markClass} />}
      title={fa ? 'ساخت چت لینک' : 'Create your chat link'}
      subtitle={fa ? 'یک صفحهٔ گفتگوی آماده که در بیو، استوری یا پیامک می‌گذارید؛ مشتری با یک لمس با ایجنت حرف می‌زند.' : 'A ready chat page for your bio, stories or texts; customers reach the agent in one tap.'}
      onBack={onBack}
      busy={busy}
      action={replaces ? (fa ? 'جایگزینی و ساخت لینک' : 'Replace and create') : (fa ? 'ساخت لینک' : 'Create link')}
      actionDisabled={!slug.trim()}
      onAction={() => void create()}
    >
      <label htmlFor="setup-chat-slug" className="mb-2 block text-[12px] font-semibold text-[var(--text-muted)]">{fa ? 'آدرس لینک' : 'Link address'}</label>
      <div dir="ltr" className={cn('flex min-h-12 items-stretch overflow-hidden rounded-full border bg-[var(--bg-elevated)] transition-[border-color,box-shadow] focus-within:border-[var(--focus-field)] focus-within:shadow-[0_0_0_3px_var(--focus-field-halo)]', error ? 'border-[var(--danger-ink)]' : 'border-[var(--border-default)]')}>
        <span className="flex max-w-[55%] items-center truncate ps-3.5 text-[15px] text-[var(--text-muted)]">{host}</span>
        <input
          id="setup-chat-slug"
          value={slug}
          onChange={(event) => {
            setSlug(event.target.value.toLowerCase().replace(/\s+/g, '-'))
            if (error) setError('')
          }}
          autoCapitalize="none"
          autoComplete="off"
          spellCheck={false}
          maxLength={32}
          aria-invalid={Boolean(error)}
          className="min-w-0 flex-1 bg-transparent px-0.5 text-[15px] font-semibold text-[var(--text-primary)] outline-none"
        />
      </div>
      <p className="mt-1.5 text-[12px] leading-5 text-[var(--text-hint)]">{fa ? 'حروف کوچک انگلیسی، عدد و خط تیره. بعداً هم قابل تغییر است.' : 'Lowercase letters, digits and hyphens. You can change it later.'}</p>
      {error && <ErrorLine>{error}</ErrorLine>}
      <SlotNote fa={fa} type="CHAT_LINK" singleSlot={singleSlot} replaces={replaces} />
    </PanelFrame>
  )
}

/** Website widget: switch it on; the install code comes next. */
function WidgetPanel({ fa, agentId, singleSlot, replaces, freeSlot, onBack, onConnected }: PanelProps & {
  onConnected: (connection: SetupConnection) => void
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function activate() {
    if (busy) return
    setBusy(true)
    setError('')
    let undo: (() => Promise<void>) | null = null
    try {
      undo = await freeSlot()
      const res = await fetch(`/api/agents/${agentId}/channels`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'WEB_WIDGET' }),
      })
      if (!res.ok) throw new Error(await readError(res))
      onConnected({ id: '', agentId, type: 'WEB_WIDGET', handle: null, avatarUrl: null, followers: null, url: null })
    } catch (cause) {
      await undo?.()
      setError(connectErrorText(failureCode(cause), fa))
      setBusy(false)
    }
  }

  return (
    <PanelFrame
      fa={fa}
      mark={<ChannelMark channel="WEB_WIDGET" size="lg" className={markClass} />}
      title={fa ? 'ویجت سایت' : 'Website widget'}
      subtitle={fa ? 'یک حباب گفتگو گوشهٔ سایت شما؛ مشتری همان‌جا با ایجنت حرف می‌زند.' : 'A chat bubble in the corner of your site; customers talk to the agent right there.'}
      onBack={onBack}
      busy={busy}
      action={replaces ? (fa ? 'جایگزینی و فعال‌سازی' : 'Replace and turn on') : (fa ? 'فعال‌سازی ویجت' : 'Turn on the widget')}
      onAction={() => void activate()}
    >
      <StepRows fa={fa} rows={fa
        ? ['ویجت را فعال کنید.', 'یک خط کدی را که در قدم بعد می‌بینید کپی کنید.', <>کد را قبل از <bdi dir="ltr">&lt;/body&gt;</bdi> سایت بگذارید؛ در وردپرس با افزونه‌ای مثل WPCode یا در فوتر قالب.</>]
        : ['Turn the widget on.', 'Copy the one line of code shown next.', <>Put it before <bdi dir="ltr">&lt;/body&gt;</bdi>; on WordPress, with a plugin such as WPCode or in the theme footer.</>]}
      />
      {error && <ErrorLine>{error}</ErrorLine>}
      <SlotNote fa={fa} type="WEB_WIDGET" singleSlot={singleSlot} replaces={replaces} />
    </PanelFrame>
  )
}

/** Telegram, Bale or Rubika: make a bot, paste its token. */
function BotPanel({ fa, agentId, kind, singleSlot, replaces, freeSlot, onBack, onConnected }: PanelProps & {
  kind: BotKind
  onConnected: (connection: SetupConnection) => void
}) {
  const bot = BOTS[kind]
  const name = channelName(kind, fa)
  const [token, setToken] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function connect() {
    if (busy || !token.trim()) return
    setBusy(true)
    setError('')
    let undo: (() => Promise<void>) | null = null
    try {
      undo = await freeSlot()
      const res = await fetch(`/api/agents/${agentId}/channels/messenger`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: kind, botToken: token.trim() }),
      })
      if (!res.ok) throw new Error(await readError(res))
      const data = (await res.json().catch(() => null)) as { botUsername?: string; webhookSet?: boolean } | null
      onConnected({
        id: '', agentId, type: kind, handle: data?.botUsername ?? null, avatarUrl: null, followers: null, url: null,
        // The bot is saved but the platform did not take the delivery address yet.
        warning: data?.webhookSet === false
          ? (fa ? `${name} آدرس دریافت پیام را هنوز نپذیرفته؛ اگر پیام‌ها نرسید، از بخش «اتصال‌ها» دوباره وصل کنید.` : `${name} has not accepted the delivery address yet; if messages do not arrive, reconnect from Connections.`)
          : null,
      })
    } catch (cause) {
      await undo?.()
      setError(connectErrorText(failureCode(cause), fa))
      setBusy(false)
    }
  }

  return (
    <PanelFrame
      fa={fa}
      asForm
      mark={<ChannelMark channel={kind} size="lg" className={markClass} />}
      title={fa ? `اتصال ربات ${name}` : `Connect a ${name} bot`}
      subtitle={fa ? `یک ربات ${name} می‌سازید و توکنش را این‌جا می‌گذارید؛ از آن به بعد ایجنت جواب پیام‌های ربات را می‌دهد.` : `Make a ${name} bot and paste its token here; the agent then answers the bot’s messages.`}
      onBack={onBack}
      busy={busy}
      action={replaces ? (fa ? 'جایگزینی و اتصال' : 'Replace and connect') : (fa ? 'اتصال ربات' : 'Connect the bot')}
      actionDisabled={!token.trim()}
      onAction={() => void connect()}
      wide
    >
      {/* Desktop: the steps on one side, the token on the other. */}
      <div className="lg:grid lg:grid-cols-2 lg:items-start lg:gap-5">
      <div>
      <StepRows fa={fa} rows={fa ? bot.stepsFa : bot.stepsEn} />
      <a href={bot.maker} target="_blank" rel="noopener noreferrer" className="spatial-press mt-2 inline-flex min-h-10 items-center gap-1.5 rounded-full border border-[var(--border-default)] bg-[var(--bg-elevated)] px-3.5 text-[12px] font-semibold text-[var(--text-primary)] shadow-[var(--shadow-xs)] hover:border-[var(--border-strong)]">
        <ExternalLink className="h-3.5 w-3.5" aria-hidden />
        {fa ? 'باز کردن ' : 'Open '}<bdi dir="ltr">{bot.makerLabel}</bdi>
      </a>
      </div>
      <div>
      <label htmlFor="setup-bot-token" className="mb-2 mt-4 block lg:mt-0 text-[12px] font-semibold text-[var(--text-muted)]">{fa ? 'توکن ربات' : 'Bot token'}</label>
      <input
        id="setup-bot-token"
        dir="ltr"
        value={token}
        onChange={(event) => {
          setToken(event.target.value)
          if (error) setError('')
        }}
        autoCapitalize="none"
        autoComplete="off"
        spellCheck={false}
        placeholder="123456789:AA…"
        aria-invalid={Boolean(error)}
        className={cn('min-h-12 w-full rounded-full border bg-[var(--bg-elevated)] px-4 font-mono text-[15px] text-[var(--text-primary)] outline-none transition-[border-color,box-shadow] placeholder:text-[var(--text-hint)] focus:border-[var(--focus-field)] focus:shadow-[0_0_0_3px_var(--focus-field-halo)]', error ? 'border-[var(--danger-ink)]' : 'border-[var(--border-default)]')}
      />
      {error && <ErrorLine>{error}</ErrorLine>}
      <SlotNote fa={fa} type={kind} singleSlot={singleSlot} replaces={replaces} />
      </div>
      </div>
    </PanelFrame>
  )
}

/** Connecting Instagram without leaving setup: Instagram's login returns here. */
function InstagramConnectPanel({ fa, agentId, singleSlot, replaces, freeSlot, onBack, initialError, access, onSubmit }: PanelProps & {
  initialError: string | null
  access: InstagramAccess
  onSubmit: (username: string) => Promise<string | null>
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(initialError ? instagramErrorText(initialError, fa) : '')
  const [editing, setEditing] = useState(false)
  const needsCorrection = access.status === 'needs_correction'

  // Until support adds the page to the app's testers Instagram refuses it,
  // so the page is asked for (or waited on) before the login opens.
  if (access.status !== 'approved' || editing) {
    return (
      <InstagramAccessPanel
        key={needsCorrection ? 'correction' : 'request'}
        fa={fa}
        access={access}
        editing={editing || access.status === 'none' || needsCorrection}
        onEdit={() => setEditing(true)}
        onBack={editing && !needsCorrection ? () => setEditing(false) : onBack}
        onSubmit={async (value) => {
          const code = await onSubmit(value)
          if (!code) setEditing(false)
          return code
        }}
      />
    )
  }

  async function connect() {
    if (busy) return
    setBusy(true)
    setError('')
    let undo: () => Promise<void>
    try {
      undo = await freeSlot()
    } catch {
      setError(connectErrorText('FREE_FAILED', fa))
      setBusy(false)
      return
    }
    const result = await requestInstagramOAuth(agentId, '/onboarding')
    if ('url' in result) {
      // A paused chat link comes back if Instagram's login fails (see OnboardingFlow).
      if (replaces?.type === 'CHAT_LINK') {
        try {
          window.sessionStorage.setItem(RESTORE_CHAT_LINK_KEY, replaces.agentId)
        } catch {
          /* storage blocked: the link stays paused and can be turned on again */
        }
      }
      // The browser leaves for Instagram; the button stays busy until it does.
      window.location.href = result.url
      return
    }
    await undo()
    setError(fa ? result.error : connectErrorText(result.code ?? 'GENERIC', false))
    setBusy(false)
  }

  const handle = access.username ? `\u2066@${access.username}\u2069` : ''
  // The page was approved from a request: the invite is accepted first, so
  // its steps lead. With them, an error or the replace note (all long),
  // desktop lays the panel out in two columns.
  const invite = Boolean(access.username)
  const aside = invite || Boolean(error) || Boolean(replaces)
  const before: { icon: LucideIcon; fa: ReactNode; en: ReactNode }[] = [
    { icon: Check, fa: 'اکانت Business یا Creator باشد، نه شخصی.', en: 'A Business or Creator account, not a personal one.' },
    { icon: ShieldCheck, fa: 'VPN روشن باشد. رمز را فقط در صفحهٔ خود اینستاگرام وارد می‌کنید.', en: 'Turn the VPN on. You type the password on Instagram’s own page only.' },
  ]
  const beforeList = (
    <ul className="space-y-1.5">
      {before.map(({ icon: Icon, ...copy }, index) => (
        <li key={index} className="flex items-start gap-3 rounded-control bg-[var(--bg-surface)] px-3.5 py-2.5 text-[13px] leading-6 text-[var(--text-secondary)] lg:[@media(max-height:820px)]:py-2">
          <Icon className="mt-1 h-4 w-4 shrink-0 text-[#dd2a7b]" aria-hidden />
          <span className="min-w-0 flex-1">{fa ? copy.fa : copy.en}</span>
        </li>
      ))}
    </ul>
  )

  return (
    <PanelFrame
      fa={fa}
      mark={(
        <span className="grid h-10 w-10 place-items-center rounded-control bg-gradient-to-br from-[#f58529] via-[#dd2a7b] to-[#8134af] text-[#fff] lg:h-11 lg:w-11 lg:rounded-control">
          <InstagramGlyph className="h-5 w-5" />
        </span>
      )}
      title={invite ? (fa ? `پیج ${handle} به ویجنت اضافه شد` : `${handle} was added to Vigent`) : (fa ? 'اتصال اینستاگرام' : 'Connect Instagram')}
      subtitle={invite
        ? (fa ? 'اول دعوت ویجنت را در اینستاگرام بپذیرید، بعد «ورود به اینستاگرام» را بزنید و همین‌جا برمی‌گردید.' : 'Accept Vigent’s invite on Instagram first, then press “Log in to Instagram” and you come straight back here.')
        : (fa ? 'وارد صفحهٔ رسمی اینستاگرام می‌شوید، دسترسی را تأیید می‌کنید و همین‌جا برمی‌گردید.' : 'You log in on Instagram’s own page, approve access and come straight back here.')}
      onBack={onBack}
      busy={busy}
      action={replaces ? (fa ? 'جایگزینی و ورود به اینستاگرام' : 'Replace and log in') : (fa ? 'ورود به اینستاگرام' : 'Log in to Instagram')}
      onAction={() => void connect()}
      wide={aside}
    >
      {invite ? (
        <div className="lg:grid lg:grid-cols-2 lg:items-start lg:gap-5">
          <div className="mb-3 lg:mb-0">
            <p className="mb-2 text-[12px] font-semibold text-[var(--text-muted)]">{fa ? 'پذیرفتن دعوت (با کامپیوتر)' : 'Accept the invite (on a computer)'}</p>
            <InstagramTesterSteps fa={fa} compact />
          </div>
          <div>
            <p className="mb-2 text-[12px] font-semibold text-[var(--text-muted)]">{fa ? 'قبل از اتصال' : 'Before you connect'}</p>
            {beforeList}
            {error && <ErrorLine>{error}</ErrorLine>}
            <SlotNote fa={fa} type="INSTAGRAM" singleSlot={singleSlot} replaces={replaces} />
          </div>
        </div>
      ) : (
        <>
          <p className="mb-2 text-[12px] font-semibold text-[var(--text-muted)]">{fa ? 'قبل از اتصال' : 'Before you connect'}</p>
          <div className={cn(aside && 'lg:grid lg:grid-cols-2 lg:items-start lg:gap-5')}>
            {beforeList}
            <div className="lg:[&>*:first-child]:mt-0">
              {error && <ErrorLine>{error}</ErrorLine>}
              <SlotNote fa={fa} type="INSTAGRAM" singleSlot={singleSlot} replaces={replaces} />
            </div>
          </div>
        </>
      )}
    </PanelFrame>
  )
}

/**
 * The last step's Instagram panel before the page is in the app's testers:
 * the username form (nothing sent yet, or editing) or the wait for support.
 * OnboardingFlow reads the status again meanwhile, so it opens on its own.
 */
function InstagramAccessPanel({ fa, access, editing, onEdit, onBack, onSubmit }: {
  fa: boolean
  access: InstagramAccess
  editing: boolean
  onEdit: () => void
  onBack: () => void
  onSubmit: (username: string) => Promise<string | null>
}) {
  const needsCorrection = access.status === 'needs_correction'
  const correction = INSTAGRAM_CORRECTION_COPY[fa ? 'fa' : 'en']
  const [handle, setHandle] = useState(needsCorrection ? '' : access.username ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const clean = cleanInstagramHandle(handle)
  const mark = (
    <span className="grid h-10 w-10 place-items-center rounded-control bg-gradient-to-br from-[#f58529] via-[#dd2a7b] to-[#8134af] text-[#fff] lg:h-11 lg:w-11 lg:rounded-control">
      <InstagramGlyph className="h-5 w-5" />
    </span>
  )

  if (!editing && access.username) {
    const rows: ChecklistRow[] = [
      { key: 'sent', label: fa ? 'نام کاربری ثبت شد' : 'Username received', status: 'done', result: `\u2066@${access.username}\u2069` },
      { key: 'support', label: fa ? 'پشتیبانی پیج را به اپ ویجنت اضافه می‌کند' : 'Support adds the page to the Vigent app', status: 'running', result: fa ? 'وقتی ثبت شد خبرتان می‌کنیم و اتصال همین‌جا باز می‌شود' : 'We’ll let you know, and connecting opens right here' },
      { key: 'connect', label: fa ? 'دعوت را در اینستاگرام بپذیرید و وصل کنید' : 'Accept the invite on Instagram and connect', status: 'waiting' },
    ]
    return (
      <PanelFrame
        fa={fa}
        mark={mark}
        title={fa ? 'در حال بررسی پیج' : 'Your page is under review'}
        subtitle={fa ? 'تا تأیید متا کامل شود، هر پیج یک بار دستی به اپ ویجنت اضافه می‌شود. منتظر بمانید تا تأیید شود؛ می‌توانید فعلاً راه دیگری وصل کنید یا وارد پنل شوید.' : 'Until Meta’s review is through, each page is added to the Vigent app by hand once. Wait for it to be approved; meanwhile you can connect another way or open the dashboard.'}
        onBack={onBack}
        busy={false}
        action={fa ? 'ویرایش نام کاربری' : 'Edit username'}
        onAction={onEdit}
      >
        <div aria-live="polite"><AnalysisChecklist rows={rows} /></div>
      </PanelFrame>
    )
  }

  return (
    <PanelFrame
      fa={fa}
      mark={mark}
      title={needsCorrection ? correction.title : fa ? 'آیدی پیج اینستاگرام' : 'Your Instagram username'}
      subtitle={needsCorrection ? correction.description : fa ? 'تا تأیید متا کامل شود، پشتیبانی پیج شما را یک بار به اپ ویجنت اضافه می‌کند؛ بعد از ثبت، اتصال همین‌جا باز می‌شود.' : 'Until Meta’s review is through, support adds your page to the Vigent app once; then connecting opens right here.'}
      onBack={onBack}
      busy={busy}
      action={fa ? 'ارسال برای بررسی' : 'Send for review'}
      actionDisabled={!clean}
      asForm
      onAction={async () => {
        if (busy) return
        setBusy(true)
        setError('')
        const code = await onSubmit(handle)
        setBusy(false)
        if (code) setError(instagramAccessErrorText(code, fa))
      }}
    >
      <label htmlFor="setup-instagram-access" className="sr-only">{fa ? 'نام کاربری پیج' : 'Page username'}</label>
      <div dir="ltr" className={cn('flex min-h-12 items-stretch overflow-hidden rounded-full border bg-[var(--bg-elevated)] transition-[border-color,box-shadow] focus-within:border-[var(--focus-field)] focus-within:shadow-[0_0_0_3px_var(--focus-field-halo)] lg:min-h-[3.25rem]', error ? 'border-[var(--danger-ink)]' : 'border-[var(--border-default)]')}>
        <span className="flex items-center ps-4 text-[15px] font-semibold text-[var(--text-muted)]">@</span>
        <input
          id="setup-instagram-access"
          data-step-focus
          value={handle}
          onChange={(event) => {
            setHandle(event.target.value)
            if (error) setError('')
          }}
          autoCapitalize="none"
          autoComplete="off"
          spellCheck={false}
          inputMode="url"
          maxLength={80}
          placeholder="mypage"
          aria-invalid={Boolean(error)}
          className="min-w-0 flex-1 bg-transparent px-1.5 text-[15px] text-[var(--text-primary)] outline-none placeholder:text-[var(--text-hint)]"
        />
      </div>
      {error && <ErrorLine>{error}</ErrorLine>}
      <p className="mt-3 flex items-center justify-center gap-1.5 text-[12px] text-[var(--text-hint)]">
        <ShieldCheck className="h-3.5 w-3.5" aria-hidden />
        {fa ? 'فقط حساب‌های Business یا Creator؛ رمز عبور لازم نیست' : 'Business or Creator accounts only; no password needed'}
      </p>
    </PanelFrame>
  )
}

function CopyButton({ fa, value, label }: { fa: boolean; value: string; label?: string }) {
  const [copied, setCopied] = useState(false)
  async function copy() {
    try {
      await navigator.clipboard.writeText(value)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1600)
    } catch {
      /* the text stays selectable on screen */
    }
  }
  return (
    <button type="button" onClick={() => void copy()} className="spatial-press inline-flex min-h-10 shrink-0 items-center justify-center gap-1.5 rounded-full border border-[var(--border-default)] bg-[var(--bg-elevated)] px-3.5 text-[12px] font-semibold text-[var(--text-primary)] shadow-[var(--shadow-xs)] hover:border-[var(--border-strong)]">
      <IconSwap active={copied} idle={<Copy className="h-3.5 w-3.5" />} done={<Check className="h-3.5 w-3.5" />} />
      {copied ? (fa ? 'کپی شد' : 'Copied') : label ?? (fa ? 'کپی' : 'Copy')}
    </button>
  )
}

/** The live connection, with what it is: setup is done once one exists. */
function ConnectedView({ fa, connection, widgetBase, limitReached, finishing, successBanner, onChange, onContinue }: {
  fa: boolean
  connection: SetupConnection
  widgetBase: string
  limitReached: boolean
  finishing: boolean
  successBanner?: string
  onChange: () => void
  onContinue: () => void
}) {
  const reduce = useReducedMotion()
  const [avatarFailed, setAvatarFailed] = useState(false)
  const { type } = connection
  const isInstagram = type === 'INSTAGRAM'
  const reading = useInstagramRead(isInstagram)
  const name = channelName(type, fa)
  const handle = connection.handle?.replace(/^@+/, '') ?? ''
  const profileUrl = handle && isBot(type) ? `${BOTS[type].profile}${encodeURIComponent(handle)}` : handle && isInstagram ? `https://instagram.com/${encodeURIComponent(handle)}` : null
  const snippet = type === 'WEB_WIDGET' ? widgetSnippet(widgetBase, connection.agentId) : ''

  const title = isInstagram
    ? (fa ? 'اینستاگرام وصل شد' : 'Instagram is connected')
    : type === 'CHAT_LINK'
      ? (fa ? 'چت لینک آماده است' : 'Your chat link is ready')
      : type === 'WEB_WIDGET'
        ? (fa ? 'ویجت فعال شد' : 'The widget is on')
        : (fa ? `ربات ${name} وصل شد` : `Your ${name} bot is connected`)
  const subtitle = isInstagram
    ? (fa ? 'از الان ایجنت جواب دایرکت‌ها و کامنت‌های این پیج را می‌دهد. سناریوها را بعد از ورود به پنل می‌سازید.' : 'From now on the agent answers this page’s DMs and comments. You build scenarios once in the dashboard.')
    : type === 'CHAT_LINK'
      ? (fa ? 'این لینک را در بیو، استوری یا پیامک بگذارید؛ مشتری با یک لمس با ایجنت حرف می‌زند.' : 'Put this link in your bio, stories or texts; customers reach the agent in one tap.')
      : type === 'WEB_WIDGET'
        ? (fa ? 'این یک خط کد را قبل از ‎</body>‎ سایت بگذارید؛ حباب گفتگو همان لحظه ظاهر می‌شود.' : 'Put this line before </body> on your site; the chat bubble shows up right away.')
        : (fa ? 'از الان ایجنت جواب پیام‌هایی را که به این ربات می‌رسد می‌دهد.' : 'From now on the agent answers every message this bot receives.')

  const rows: ChecklistRow[] = reading?.rows?.length
    ? reading.rows.map((row) => ({ key: row.key, label: fa ? ROW_LABEL[row.key].fa : ROW_LABEL[row.key].en, status: row.status, result: row.result }))
    : []

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <SetupScroll>
        {successBanner && (
          <Item className="mx-auto mb-3 flex max-w-md items-center justify-center gap-2.5 rounded-card bg-[var(--ok-soft)] px-4 py-2.5 text-[var(--ok-ink)]">
            <Check className="h-4 w-4" strokeWidth={3} />
            <p className="text-[13px] font-semibold">{successBanner}</p>
          </Item>
        )}
        <StepHeading
          title={title}
          subtitle={subtitle}
          subtitleClassName="lg:max-w-xl"
          lead={(
            <motion.span
              initial={reduce ? false : { scale: 0.6, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ ...SETTLE, delay: 0.1 }}
              className="mb-3 grid h-12 w-12 shrink-0 place-items-center rounded-full bg-[var(--ok-soft)] text-[var(--ok-ink)] [@media(max-height:700px)]:mb-2 [@media(max-height:700px)]:h-10 [@media(max-height:700px)]:w-10 lg:mb-0 lg:h-11 lg:w-11"
            >
              <Check className="h-6 w-6" strokeWidth={3} />
            </motion.span>
          )}
        />
        <Item className="mx-auto mt-4 max-w-md lg:mt-5 lg:max-w-xl lg:[@media(max-height:820px)]:mt-4">
          <div className="flex items-center gap-3 rounded-card border border-[var(--border-default)] bg-[var(--bg-elevated)] p-3 lg:p-3.5">
            {isInstagram && connection.avatarUrl && !avatarFailed ? (
              // eslint-disable-next-line @next/next/no-img-element -- Instagram's CDN, short-lived signed URL
              <img
                src={connection.avatarUrl}
                alt=""
                referrerPolicy="no-referrer"
                onError={() => setAvatarFailed(true)}
                className="h-12 w-12 shrink-0 rounded-full object-cover ring-2 ring-[#dd2a7b]/20"
              />
            ) : (
              <ChannelMark channel={channelKeyOf(type)} size="lg" className="shrink-0" />
            )}
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[15px] font-bold text-[var(--text-primary)]">
                {handle ? <bdi dir="ltr">@{handle}</bdi> : name}
              </span>
              <span className="mt-0.5 block truncate text-[12px] leading-5 text-[var(--text-muted)]">
                {connection.url ? (
                  <bdi dir="ltr" className="select-all">{connection.url.replace(/^https?:\/\//, '')}</bdi>
                ) : (
                  <>
                    {name}
                    {connection.followers !== null ? (fa ? ` · ${n(connection.followers, fa)} دنبال‌کننده` : ` · ${n(connection.followers, fa)} followers`) : null}
                  </>
                )}
              </span>
            </span>
            {connection.url ? (
              <CopyButton fa={fa} value={connection.url} />
            ) : profileUrl ? (
              <a href={profileUrl} target="_blank" rel="noopener noreferrer" className="spatial-press inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-full border border-[var(--border-default)] bg-[var(--bg-elevated)] px-3.5 text-[12px] font-semibold text-[var(--text-primary)] shadow-[var(--shadow-xs)] hover:border-[var(--border-strong)]">
                <ExternalLink className="h-3.5 w-3.5" aria-hidden />
                {fa ? 'باز کردن' : 'Open'}
              </a>
            ) : (
              <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-[var(--ok-soft)] px-2.5 py-1 text-[12px] font-semibold text-[var(--ok-ink)]">
                <span className="h-1.5 w-1.5 rounded-full bg-[var(--ok)]" aria-hidden />
                {fa ? 'فعال' : 'Live'}
              </span>
            )}
          </div>
          {snippet && (
            <div className="mt-2 rounded-card border border-[var(--border-default)] bg-[var(--bg-surface)] p-3">
              <code dir="ltr" className="block select-all break-all text-start font-mono text-[12px] leading-5 text-[var(--text-primary)]">{snippet}</code>
              <div className="mt-2 flex items-center justify-between gap-2">
                <p className="text-[12px] leading-5 text-[var(--text-hint)]">{fa ? 'وردپرس: با افزونه‌ای مثل WPCode در فوتر بگذارید.' : 'WordPress: add it to the footer with a plugin such as WPCode.'}</p>
                <CopyButton fa={fa} value={snippet} label={fa ? 'کپی کد' : 'Copy code'} />
              </div>
            </div>
          )}
        </Item>
        {connection.warning && (
          <Item className="mx-auto mt-3 max-w-md lg:max-w-xl">
            <div role="note" className="flex items-start gap-2.5 rounded-control border border-[rgba(245,158,11,0.22)] bg-[var(--warn-soft)] px-3.5 py-2.5 text-[12px] leading-6 text-[var(--warn-ink)]">
              <CircleAlert className="mt-1 h-4 w-4 shrink-0" aria-hidden />
              <span>{connection.warning}</span>
            </div>
          </Item>
        )}
        {rows.length > 0 && <Item className="mx-auto mt-3 max-w-md lg:max-w-xl"><AnalysisChecklist rows={rows} /></Item>}
        {limitReached && (
          <Item className="mx-auto mt-3 max-w-md lg:max-w-xl">
            <p className="text-center text-[12px] leading-5 text-[var(--text-hint)]">
              {fa ? 'ظرفیت اتصال پلن فعلی با همین کانال پر شد. برای کانال دیگر یا «تغییر کانال» را بزنید یا بعداً پلن را ارتقا دهید.' : 'This channel fills your current plan. Use “Switch channel”, or upgrade later for more.'}
            </p>
          </Item>
        )}
      </SetupScroll>
      <SetupFooter>
        <button type="button" onClick={onChange} disabled={finishing} className={GHOST_BTN}>
          {limitReached ? (fa ? 'تغییر کانال' : 'Switch channel') : (fa ? 'اتصال کانال دیگر' : 'Connect another')}
        </button>
        <PrimaryButton busy={finishing} onClick={onContinue}>{fa ? 'ورود به پنل' : 'Open the dashboard'}</PrimaryButton>
      </SetupFooter>
    </div>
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
