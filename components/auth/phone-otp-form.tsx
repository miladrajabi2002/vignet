'use client'

import { forwardRef, useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { signIn } from 'next-auth/react'
import Link from 'next/link'
import { useLocale, useTranslations } from 'next-intl'
import { AnimatePresence, motion, useIsPresent, useReducedMotion, type Variants } from 'framer-motion'
import { ArrowLeft, CheckCircle2, Loader2 } from '@/components/ui/icons'
import { notify } from '@/lib/notify'
import { announceSignIn } from '@/components/auth/auth-feedback'
import { SIGNUP_ONBOARDING_PATH, SIGNUP_VIEW_TRANSITION } from '@/lib/auth/signup-onboarding'
import { toEnglishDigits } from '@/lib/phone'
import { SetupContentSkeleton, SetupHeader, SetupTopBar } from '@/components/onboarding/setup-frame'
import { setupResumePhase, setupStepsFor, type SetupResumeInput } from '@/lib/onboarding/setup-steps'

type Step = 'contact' | 'otp' | 'profile'
const STEP_ORDER: Record<Step, number> = { contact: 0, otp: 1, profile: 2 }
const OTP_LENGTH = 6
const EMPTY_CODE = Array<string>(OTP_LENGTH).fill('')
const RESEND_SECONDS = 240
const EASE = [0.23, 1, 0.32, 1] as const
const DEPARTURE_DURATION = 0.16
// The sign-in card becomes the setup card (layout.module.css, ~640ms). The
// next page is requested a little before the end: the browser keeps this one
// on screen (and animating) until the new one paints, so the wait overlaps.
const MORPH_MS = 560
// Reduced motion: the same hand-off as a short cross-fade, no travel.
const MORPH_MS_REDUCED = 280

/**
 * A returning owner whose setup is still open lands on it with the same
 * morph as a new sign-up, its top bar at the step the page resumes on.
 */
async function pendingSetupStep(): Promise<{ step: number; total: number } | null> {
  try {
    const res = await fetch('/api/onboarding/resume', { cache: 'no-store' })
    const data = (await res.json().catch(() => null)) as { pending?: boolean; resume?: SetupResumeInput } | null
    if (!res.ok || !data?.pending || !data.resume) return null
    const phase = setupResumePhase(data.resume)
    const steps = setupStepsFor(data.resume.setup?.salesChannel, data.resume.aboutStep)
    return { step: Math.max(0, steps.indexOf(phase)) + 1, total: steps.length }
  } catch {
    return null
  }
}

/**
 * Steps slide in from the reading direction's end with a short blur, their
 * blocks rising one after another; the card's height follows the content.
 * `turn` is the slide direction: −1/+1, 0 without motion.
 */
const stepVariants: Variants = {
  enter: (turn: number) => ({ opacity: 0, x: turn * 28, filter: turn ? 'blur(4px)' : 'blur(0px)' }),
  active: {
    opacity: 1,
    x: 0,
    filter: 'blur(0px)',
    transition: { duration: 0.42, ease: EASE, staggerChildren: 0.045, delayChildren: 0.04 },
  },
  exit: (turn: number) => ({ opacity: 0, x: turn * -28, filter: turn ? 'blur(4px)' : 'blur(0px)', transition: { duration: 0.2, ease: EASE } }),
  complete: { opacity: 0.75, transition: { duration: DEPARTURE_DURATION, ease: EASE } },
}

const itemVariants: Variants = {
  enter: { opacity: 0, y: 10 },
  active: { opacity: 1, y: 0, transition: { duration: 0.42, ease: EASE } },
}

const digitVariants: Variants = {
  enter: { opacity: 0, y: 8, scale: 0.92 },
  active: { opacity: 1, y: 0, scale: 1, transition: { type: 'spring', stiffness: 420, damping: 30 } },
}

function AuthItem({ children, className }: { children: ReactNode; className?: string }) {
  return <motion.div variants={itemVariants} className={className}>{children}</motion.div>
}

/** Height of an element, kept current with a ResizeObserver. */
function useMeasuredHeight<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  const [height, setHeight] = useState<number | null>(null)
  useLayoutEffect(() => {
    const element = ref.current
    if (!element) return
    const observer = new ResizeObserver(([entry]) => setHeight(entry.borderBoxSize?.[0]?.blockSize ?? entry.target.getBoundingClientRect().height))
    observer.observe(element)
    return () => observer.disconnect()
  }, [])
  return [ref, height] as const
}

const AuthPanel = forwardRef<HTMLDivElement, { turn: number; complete: boolean; children: ReactNode }>(
  function AuthPanel({ turn, complete, children }, ref) {
    const isPresent = useIsPresent()
    return (
      <motion.div
        ref={ref}
        inert={!isPresent}
        aria-hidden={isPresent ? undefined : true}
        custom={turn}
        variants={stepVariants}
        initial="enter"
        animate={complete ? 'complete' : 'active'}
        exit="exit"
        className={isPresent ? 'w-full' : 'pointer-events-none w-full'}
        style={{ willChange: 'transform, opacity, filter' }}
      >
        {children}
      </motion.div>
    )
  },
)

const fieldClass = 'w-full border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-primary)] outline-none transition-[border-color,background-color,box-shadow] duration-press placeholder:text-[var(--text-hint)] hover:border-[var(--border-hover)] focus:border-[var(--focus-field)] focus:bg-[var(--bg-elevated)] focus:shadow-[0_0_0_3px_var(--focus-field-halo)]'
const buttonClass = 'marketing-pressable flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-[var(--text-primary)] px-4 text-sm font-medium text-[var(--on-ink)] hover:bg-[var(--accent-strong)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] disabled:opacity-50 aria-busy:disabled:opacity-100'
const headingClass = 'text-start text-[1.625rem] font-bold leading-tight tracking-tight text-[var(--text-primary)] lg:text-2xl'
const labelClass = 'mb-2 block text-sm font-medium text-[var(--text-secondary)]'

export function PhoneOtpForm({
  preferredPlan,
  nextPath,
  channel = 'phone',
  verifiedContact = null,
}: {
  preferredPlan?: string
  nextPath?: string
  /** vigent.me sends the code by email (no SMS outside Iran). */
  channel?: 'phone' | 'email'
  verifiedContact?: string | null
}) {
  const t = useTranslations('auth')
  const locale = useLocale()
  const reduce = useReducedMotion()
  const byEmail = channel === 'email'
  const fieldId = useId()

  const [{ step, direction }, setStage] = useState<{ step: Step; direction: 1 | -1 }>({
    step: verifiedContact ? 'profile' : 'contact',
    direction: 1,
  })
  const [contact, setContact] = useState(verifiedContact ?? '')
  const [code, setCode] = useState(EMPTY_CODE)
  const [firstName, setFirstName] = useState('')
  const [lastName, setLastName] = useState('')
  const [isNewUser, setIsNewUser] = useState(false)
  const [loading, setLoading] = useState(false)
  const [changingContact, setChangingContact] = useState(false)
  const [destination, setDestination] = useState<string | null>(null)
  const [setupStep, setSetupStep] = useState({ step: 1, total: setupStepsFor(null).length })
  const [error, setError] = useState<string | null>(null)
  const [resendIn, setResendIn] = useState(0)
  const pending = useRef(false)
  const contactRef = useRef<HTMLInputElement>(null)
  const otpRefs = useRef<(HTMLInputElement | null)[]>([])
  const otpRowRef = useRef<HTMLDivElement>(null)
  const [otpFocused, setOtpFocused] = useState(false)
  const profileHeading = useRef<HTMLHeadingElement>(null)

  const busy = loading || changingContact || destination !== null
  const fullCode = code.join('')
  const nameComplete = Boolean(firstName.trim() && lastName.trim())
  const fromProfile = step === 'profile'
  const morphToSetup = destination === SIGNUP_ONBOARDING_PATH
  const payload = useCallback(() => byEmail ? { email: contact.trim() } : { phone: contact }, [byEmail, contact])

  const goToStep = useCallback((next: Step) => {
    setStage((current) => current.step === next ? current : {
      step: next,
      direction: STEP_ORDER[next] > STEP_ORDER[current.step] ? 1 : -1,
    })
  }, [])

  useEffect(() => {
    if (resendIn <= 0) return
    const id = window.setTimeout(() => setResendIn((seconds) => seconds - 1), 1000)
    return () => window.clearTimeout(id)
  }, [resendIn])

  useEffect(() => {
    if (step === 'contact' && (direction < 0 || window.matchMedia('(min-width: 1024px) and (pointer: fine)').matches)) {
      contactRef.current?.focus({ preventScroll: true })
    }
    if (step === 'otp') otpRefs.current[0]?.focus({ preventScroll: true })
    if (step === 'profile') profileHeading.current?.focus({ preventScroll: true })
  }, [direction, step])

  useEffect(() => {
    if (error !== 'INVALID_CODE' || reduce) return
    const shake = otpRowRef.current?.animate(
      [0, -5, 4, -2, 0].map((x) => ({ transform: `translate3d(${x}px, 0, 0)` })),
      { duration: 200 },
    )
    return () => shake?.cancel()
  }, [error, reduce])

  useEffect(() => {
    if (!destination) return
    // A document request lets middleware and server layouts read the new session cookie.
    const navigate = () => {
      if (fromProfile || morphToSetup) window.location.replace(destination)
      else window.location.assign(destination)
    }
    if (reduce && !morphToSetup) return navigate()
    const id = window.setTimeout(navigate, morphToSetup ? (reduce ? MORPH_MS_REDUCED : MORPH_MS) : DEPARTURE_DURATION * 1000)
    return () => window.clearTimeout(id)
  }, [destination, fromProfile, morphToSetup, reduce])

  // Hand-off into setup (a new account, or a returning owner whose setup is
  // still open): the page takes the onboarding card's shape (CSS on
  // html[data-setup-morph]); the setup header, the card's top bar and a
  // skeleton of its content fade in where the next page draws them.
  const [morphPane, setMorphPane] = useState<HTMLElement | null>(null)
  useEffect(() => {
    if (!morphToSetup) return
    const root = document.documentElement
    const pane = document.querySelector<HTMLElement>('[data-auth-pane]')
    notify.dismiss('contact-verified')
    // Phones: close the keyboard and bring the page to the top first, or the
    // shrinking photo happens above the fold and nobody sees it.
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
    window.scrollTo({ top: 0, behavior: 'auto' })
    root.setAttribute('data-setup-morph', '')
    pane?.setAttribute('data-setup-card', '')
    setMorphPane(pane)
    return () => {
      root.removeAttribute('data-setup-morph')
      pane?.removeAttribute('data-setup-card')
    }
  }, [morphToSetup])

  async function requestOtp() {
    if (pending.current || busy) return
    setError(null)
    if (byEmail ? !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact.trim()) : contact.replace(/\D/g, '').length < 10) {
      setError(byEmail ? 'INVALID_EMAIL' : 'INVALID_PHONE')
      return
    }
    pending.current = true
    setLoading(true)
    try {
      const res = await fetch('/api/auth/otp/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload()),
      })
      const data = await res.json()
      if (!res.ok) {
        setError(data.error ?? 'GENERIC')
        return
      }
      setIsNewUser(Boolean(data.isNewUser))
      setCode(EMPTY_CODE)
      setResendIn(RESEND_SECONDS)
      goToStep('otp')
      if (step === 'otp') otpRefs.current[0]?.focus({ preventScroll: true })
    } catch {
      setError('GENERIC')
    } finally {
      pending.current = false
      setLoading(false)
    }
  }

  const verify = useCallback(async (input: { code: string } | { name: string }) => {
    if (pending.current || ('code' in input && input.code.length !== OTP_LENGTH)) return
    const finishingProfile = 'name' in input
    pending.current = true
    setError(null)
    setLoading(true)
    try {
      if (isNewUser && !finishingProfile) {
        const res = await fetch('/api/auth/otp/check', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...payload(), code: input.code }),
        })
        const data = await res.json()
        if (!res.ok) {
          setError(data.error ?? 'GENERIC')
          if (data.error === 'INVALID_CODE') {
            setCode(EMPTY_CODE)
            otpRefs.current[0]?.focus({ preventScroll: true })
          }
          return
        }
        if (data.isNewUser) {
          setCode(EMPTY_CODE)
          notify.success(t(byEmail ? 'emailVerified' : 'phoneVerified'), { id: 'contact-verified' })
          goToStep('profile')
          return
        }
      }

      const res = await signIn('credentials', {
        ...(finishingProfile ? input : { ...payload(), ...input }),
        // A new email account starts in the device's language: Persian for an
        // Iranian time zone (a VPN moves the IP, not the clock), else English.
        ...deviceLocaleHints(),
        redirect: false,
      })
      if (res?.error === 'CredentialsSignin') {
        setCode(EMPTY_CODE)
        setError(finishingProfile ? 'CODE_EXPIRED' : 'INVALID_CODE')
        if (finishingProfile) {
          setResendIn(0)
          goToStep('otp')
        } else {
          otpRefs.current[0]?.focus({ preventScroll: true })
        }
        return
      }
      if (!res?.ok || res.error) {
        setError('GENERIC')
        return
      }

      const next = preferredPlan
        ? `/billing?plan=${encodeURIComponent(preferredPlan)}`
        : nextPath ?? (finishingProfile ? '/onboarding' : '/overview')
      if (finishingProfile) {
        setDestination(next === '/onboarding' ? SIGNUP_ONBOARDING_PATH : next)
        return
      }
      // Only a plain sign-in (no plan picked, no page asked for) can be sent to setup.
      const setup = preferredPlan || (nextPath && !/^\/(onboarding|overview)\/?$/.test(nextPath)) ? null : await pendingSetupStep()
      if (setup) {
        setSetupStep(setup)
        setDestination(SIGNUP_ONBOARDING_PATH)
        return
      }
      announceSignIn()
      setDestination(next)
    } catch {
      setError('GENERIC')
    } finally {
      pending.current = false
      setLoading(false)
    }
  }, [byEmail, goToStep, isNewUser, nextPath, payload, preferredPlan, t])

  // Typing, pasting, and system autofill share the same verification path.
  useEffect(() => {
    if (step === 'otp' && !destination && fullCode.length === OTP_LENGTH) void verify({ code: fullCode })
  }, [destination, fullCode, step, verify])

  useEffect(() => {
    if (step !== 'otp' || byEmail || !('OTPCredential' in window)) return
    const controller = new AbortController()
    navigator.credentials.get({
      // @ts-expect-error — the WebOTP option is not in lib.dom yet.
      otp: { transport: ['sms'] },
      signal: controller.signal,
    }).then((credential) => {
      const raw = (credential as { code?: string } | null)?.code
      if (!raw || controller.signal.aborted || pending.current) return
      const digits = toEnglishDigits(raw).replace(/\D/g, '')
      if (digits.length === OTP_LENGTH) setCode(digits.split(''))
    }).catch(() => {
      // If autofill is unavailable or dismissed, the code can be entered manually.
    })
    return () => controller.abort()
  }, [step, byEmail])

  function distributeDigits(digits: string) {
    setCode(EMPTY_CODE.map((_, index) => digits[index] ?? ''))
    otpRefs.current[0]?.focus()
  }

  // One real field under the six boxes: typing, deleting, paste and the
  // phone's SMS autofill all edit the same string (Persian digits too).
  function handleOtpChange(raw: string) {
    if (pending.current || busy) return
    setError(null)
    distributeDigits(toEnglishDigits(raw).replace(/\D/g, '').slice(0, OTP_LENGTH))
  }

  async function changeContact() {
    if (pending.current || busy) return
    if (fromProfile) {
      pending.current = true
      setChangingContact(true)
      setError(null)
      try {
        const res = await fetch('/api/auth/otp/check', { method: 'DELETE' })
        if (!res.ok) throw new Error('SIGNUP_CANCEL_FAILED')
      } catch {
        setError('GENERIC')
        return
      } finally {
        pending.current = false
        setChangingContact(false)
      }
    }
    notify.dismiss('contact-verified')
    goToStep('contact')
    setCode(EMPTY_CODE)
    setFirstName('')
    setLastName('')
    setError(null)
  }

  function submitProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!nameComplete || busy) return
    const focused = document.activeElement
    if (focused instanceof HTMLInputElement && event.currentTarget.contains(focused)) focused.blur()
    void verify({ name: `${firstName.trim()} ${lastName.trim()}` })
  }

  const status = destination ? t('success') : loading ? t('verifying') : null
  const errorText = error ? t(`errors.${error}` as 'errors.GENERIC') : null
  const turn = reduce ? 0 : (locale === 'fa' ? -1 : 1) * direction
  const [measureRef, contentHeight] = useMeasuredHeight<HTMLDivElement>()
  const localDigits = (value: string) => locale === 'fa' ? value.replace(/\d/g, (digit) => '۰۱۲۳۴۵۶۷۸۹'[Number(digit)]) : value
  // L-2: the number reads «۰۹۱۲ ۳۴۵ ۶۷۸۹» while it is typed; state keeps bare
  // English digits, so sending and validation see exactly what they did before.
  const groupPhone = (digits: string) => /^09\d*$/.test(digits) ? [digits.slice(0, 4), digits.slice(4, 7), digits.slice(7)].filter(Boolean).join(' ') : digits
  const changeContactButton = (
    <button
      type="button"
      disabled={busy}
      onClick={changeContact}
      className="spatial-press inline-flex min-h-9 items-center gap-1.5 rounded-full bg-[rgba(var(--ink-rgb),0.055)] px-3.5 text-[13px] text-[var(--text-secondary)] transition-colors hover:bg-[rgba(var(--ink-rgb),0.09)] hover:text-[var(--text-primary)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] disabled:opacity-50"
    >
      <ArrowLeft aria-hidden className="h-3.5 w-3.5 rtl:rotate-180" />
      {byEmail ? t('changeEmail') : t('changeNumber')}
    </button>
  )

  return (
    <motion.div
      initial={false}
      animate={contentHeight != null ? { height: contentHeight } : undefined}
      transition={{ duration: reduce ? 0 : 0.42, ease: EASE }}
      className="relative px-1"
    >
      {morphToSetup && <style>{SIGNUP_VIEW_TRANSITION}</style>}
      {morphPane && createPortal(
        <motion.div
          aria-hidden
          className="pointer-events-none absolute inset-0 z-10 flex flex-col"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: reduce ? 0 : 0.44, duration: reduce ? 0.2 : 0.3, ease: 'easeOut' }}
        >
          <SetupTopBar fa={locale !== 'en'} step={setupStep.step} total={setupStep.total} />
          <motion.div
            className="flex min-h-0 flex-1 flex-col"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: reduce ? 0.1 : 0.62, duration: 0.4, ease: 'easeOut' }}
          >
            <SetupContentSkeleton />
          </motion.div>
        </motion.div>,
        morphPane,
      )}
      {morphPane && createPortal(
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: reduce ? 0 : 0.34, duration: reduce ? 0.2 : 0.32, ease: 'easeOut' }}>
          <SetupHeader fa={locale !== 'en'} />
        </motion.div>,
        document.body,
      )}
      <div ref={measureRef} className="relative">
      <AnimatePresence mode="popLayout" initial={false} custom={turn}>
        <AuthPanel key={step} turn={turn} complete={Boolean(destination) && !morphToSetup}>
          {step === 'contact' ? (
            <form
              noValidate
              onSubmit={(event) => {
                event.preventDefault()
                void requestOtp()
              }}
            >
              <AuthItem>
                <h1 className={headingClass}>{t('title')}</h1>
                <p className="mt-2 text-start text-sm leading-6 text-[var(--text-muted)]">
                  {byEmail ? t('emailSubtitle') : t('subtitle')}
                </p>
              </AuthItem>

              <AuthItem className="mt-5 sm:mt-7">
                <label htmlFor={fieldId} className={labelClass}>{byEmail ? t('emailLabel') : t('phoneLabel')}</label>
                <input
                  ref={contactRef}
                  id={fieldId}
                  dir="ltr"
                  type={byEmail ? 'email' : 'tel'}
                  inputMode={byEmail ? 'email' : 'numeric'}
                  autoComplete={byEmail ? 'email' : 'tel'}
                  autoCapitalize="none"
                  spellCheck={false}
                  readOnly={busy}
                  value={byEmail ? contact : localDigits(groupPhone(contact))}
                  onChange={(event) => setContact(byEmail ? event.target.value : toEnglishDigits(event.target.value).replace(/[^\d+]/g, ''))}
                  placeholder={byEmail ? t('emailPlaceholder') : t('phonePlaceholder')}
                  className={`${fieldClass} rounded-full px-5 py-3 text-center text-lg ${byEmail ? 'font-mono tracking-normal' : 'tabular-nums tracking-wide'}`}
                />
              </AuthItem>
              {errorText && <motion.p initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} role="alert" className="mt-3 text-sm text-danger">{errorText}</motion.p>}

              <AuthItem>
                <button type="submit" disabled={busy} aria-busy={loading} className={`${buttonClass} mt-5 sm:mt-6`}>
                  {loading && <Loader2 aria-hidden className="h-4 w-4 motion-safe:animate-spin" />}
                  {loading ? t('sending') : t('sendCode')}
                </button>
              </AuthItem>
              <span role="status" className="sr-only">{loading ? t('sending') : ''}</span>

              <AuthItem>
              <p className="mt-4 text-center text-xs leading-6 text-[var(--text-muted)] sm:mt-6">
                {t.rich('agreement', {
                  terms: (label) => <Link href={channel === 'email' ? '/en/terms' : '/terms'} className="font-medium text-[var(--text-secondary)] underline underline-offset-4 hover:text-[var(--text-primary)]">{label}</Link>,
                })}
              </p>
              </AuthItem>
            </form>
          ) : (
            <>
              <AuthItem>
                <h1 ref={fromProfile ? profileHeading : undefined} tabIndex={-1} className={`${headingClass} outline-none`}>
                  {t(fromProfile ? 'profileTitle' : 'otpTitle')}
                </h1>
                <p className="mt-2 break-words text-start text-sm leading-6 text-[var(--text-muted)]">
                  {fromProfile ? t('profileSubtitle') : byEmail ? t('emailOtpSubtitle', { email: contact.trim() }) : t('otpSubtitle', { phone: `\u2066${localDigits(groupPhone(contact))}\u2069` })}
                </p>
              </AuthItem>
              {fromProfile && <AuthItem className="-ms-2 mt-1 text-start">{changeContactButton}</AuthItem>}
              <div className={fromProfile ? 'mt-3' : 'mt-5 sm:mt-6'}>
                {fromProfile ? (
                  <form onSubmit={submitProfile}>
                    <div className="grid grid-cols-1 gap-4">
                      <AuthItem className="min-w-0">
                        <label htmlFor={`${fieldId}-first`} className={labelClass}>{t('firstName')}</label>
                        <input
                          id={`${fieldId}-first`}
                          name="given-name"
                          autoComplete="given-name"
                          placeholder={t('firstNamePlaceholder')}
                          dir={firstName ? 'auto' : undefined}
                          required
                          readOnly={busy}
                          value={firstName}
                          onChange={(event) => setFirstName(event.target.value)}
                          className={`${fieldClass} min-h-12 rounded-full px-4 text-base`}
                        />
                      </AuthItem>
                      <AuthItem className="min-w-0">
                        <label htmlFor={`${fieldId}-last`} className={labelClass}>{t('lastName')}</label>
                        <input
                          id={`${fieldId}-last`}
                          name="family-name"
                          autoComplete="family-name"
                          placeholder={t('lastNamePlaceholder')}
                          dir={lastName ? 'auto' : undefined}
                          required
                          readOnly={busy}
                          value={lastName}
                          onChange={(event) => setLastName(event.target.value)}
                          className={`${fieldClass} min-h-12 rounded-full px-4 text-base`}
                        />
                      </AuthItem>
                    </div>
                    {errorText && <motion.p initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} role="alert" className="mt-3 text-sm text-danger">{errorText}</motion.p>}
                    <AuthItem>
                    <button type="submit" disabled={!nameComplete || busy} aria-busy={busy} className={`${buttonClass} mt-4`}>
                      {loading ? <Loader2 aria-hidden className="h-4 w-4 motion-safe:animate-spin" />
                        : destination ? <CheckCircle2 aria-hidden className="h-4 w-4" />
                          : null}
                      {destination ? t('success') : loading ? t('profileSaving') : t('profileContinue')}
                      {!busy && <ArrowLeft aria-hidden className="h-4 w-4 ltr:rotate-180" />}
                    </button>
                    </AuthItem>
                    <span role="status" className="sr-only">
                      {destination ? t('success') : loading ? t('profileSaving') : ''}
                    </span>
                  </form>
                ) : (
                  <form
                    onSubmit={(event) => {
                      event.preventDefault()
                      if (!busy) void verify({ code: fullCode })
                    }}
                    onPaste={(event) => {
                      const digits = toEnglishDigits(event.clipboardData.getData('text')).replace(/\D/g, '')
                      if (busy || digits.length < 2) return
                      event.preventDefault()
                      setError(null)
                      distributeDigits(digits)
                    }}
                  >
                    {/* Six calm boxes (طرح ۱), no divider: the next one wears the focus ring and a
                        blinking caret, a digit settles in with a small pop, the boxes
                        ripple while the code is checked, then turn green or shake red. */}
                    <div ref={otpRowRef} dir="ltr" className="relative">
                      <input
                        ref={(element) => { otpRefs.current[0] = element }}
                        type="text"
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        pattern="[0-9۰-۹]*"
                        maxLength={OTP_LENGTH * 2}
                        readOnly={busy}
                        value={fullCode}
                        onChange={(event) => handleOtpChange(event.target.value)}
                        onFocus={(event) => {
                          setOtpFocused(true)
                          const end = event.currentTarget.value.length
                          event.currentTarget.setSelectionRange(end, end)
                        }}
                        onBlur={() => setOtpFocused(false)}
                        aria-label={t('otpTitle')}
                        aria-invalid={error === 'INVALID_CODE' || undefined}
                        className="absolute inset-0 z-10 h-full w-full cursor-text appearance-none border-0 bg-transparent p-0 text-transparent caret-transparent opacity-0 outline-none [font-size:16px]"
                      />
                      <div aria-hidden className="flex items-center justify-center gap-1.5 sm:gap-2">
                        {code.map((digit, index) => {
                          const active = otpFocused && !busy && index === Math.min(fullCode.length, OTP_LENGTH - 1) && fullCode.length < OTP_LENGTH
                          const tone = error === 'INVALID_CODE'
                            ? 'border-danger text-danger bg-[var(--bg-elevated)]'
                            : destination
                              ? 'border-success text-success bg-[var(--bg-elevated)]'
                              : active
                                ? 'border-[var(--focus-field)] bg-[var(--bg-elevated)] shadow-[0_0_0_3px_var(--focus-field-halo)]'
                                : digit
                                  ? 'border-[var(--border-default)] bg-[var(--bg-elevated)]'
                                  : 'border-transparent bg-[var(--bg-muted)]'
                          return (
                              <motion.div key={index} variants={digitVariants} className="min-w-0 max-w-14 flex-1">
                                <motion.div
                                  animate={loading && !error && !reduce ? { y: [0, -4, 0] } : { y: 0 }}
                                  transition={loading && !error && !reduce
                                    ? { duration: 0.7, repeat: Infinity, ease: 'easeInOut', delay: index * 0.06 }
                                    : { duration: 0.16 }}
                                  className={`relative grid aspect-[5/6] w-full place-items-center rounded-control border-[1.5px] text-xl font-bold tabular-nums text-[var(--text-primary)] transition-[border-color,background-color,box-shadow,color] duration-press sm:text-2xl ${tone}`}
                                >
                                  {digit ? (
                                    <motion.span
                                      key={digit}
                                      initial={reduce ? false : { opacity: 0, y: 6, scale: 0.6 }}
                                      animate={{ opacity: 1, y: 0, scale: 1 }}
                                      transition={{ type: 'spring', stiffness: 520, damping: 28 }}
                                    >
                                      {localDigits(digit)}
                                    </motion.span>
                                  ) : active ? (
                                    <span className="h-[40%] w-0.5 rounded-full bg-[var(--text-primary)] motion-safe:animate-[blink_1s_step-end_infinite]" />
                                  ) : null}
                                </motion.div>
                              </motion.div>
                          )
                        })}
                      </div>
                    </div>

                    <AuthItem className="mt-2 text-center text-sm">
                      <div role="status" className={status ? 'flex min-h-7 items-center justify-center gap-1.5 text-[var(--text-secondary)]' : 'sr-only'}>
                        {destination ? <CheckCircle2 aria-hidden className="h-4 w-4" />
                          : loading ? <Loader2 aria-hidden className="h-4 w-4 motion-safe:animate-spin" /> : null}
                        {status}
                      </div>
                      {errorText && <p role="alert" className="mt-3 text-danger">{errorText}</p>}
                      {error && fullCode.length === OTP_LENGTH && (
                        <button type="submit" disabled={busy} className={`${buttonClass} mt-3`}>{t('verifyCode')}</button>
                      )}
                      {resendIn > 0 ? (
                        <p className="flex min-h-11 items-center justify-center text-[var(--text-muted)]">
                          {t('resendIn', { time: localDigits(`${Math.floor(resendIn / 60)}:${String(resendIn % 60).padStart(2, '0')}`) })}
                        </p>
                      ) : (
                        <button type="button" disabled={busy} onClick={() => void requestOtp()} className="min-h-11 rounded-lg px-3 text-[var(--text-secondary)] underline underline-offset-4 disabled:opacity-50">
                          {t('resend')}
                        </button>
                      )}
                    </AuthItem>
                  </form>
                )}
              </div>
              {!fromProfile && <AuthItem className="mt-2 text-center">{changeContactButton}</AuthItem>}
            </>
          )}
        </AuthPanel>
      </AnimatePresence>
      </div>
    </motion.div>
  )
}

function deviceLocaleHints(): { timeZone: string; languages: string } {
  let timeZone = ''
  try { timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone ?? '' } catch { /* old browser */ }
  const languages = (navigator.languages?.length ? navigator.languages : [navigator.language]).filter(Boolean).join(',')
  return { timeZone, languages }
}
