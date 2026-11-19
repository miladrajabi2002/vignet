'use client'

import { forwardRef, useCallback, useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { signIn } from 'next-auth/react'
import Link from 'next/link'
import { useLocale, useTranslations } from 'next-intl'
import { AnimatePresence, motion, useIsPresent, useReducedMotion, type Variants } from 'framer-motion'
import { ArrowLeft, CheckCircle2, Loader2 } from 'lucide-react'
import { notify } from '@/lib/notify'
import { announceSignIn } from '@/components/auth/auth-feedback'
import { SIGNUP_ONBOARDING_PATH, SIGNUP_VIEW_TRANSITION } from '@/lib/auth/signup-onboarding'
import { toEnglishDigits } from '@/lib/phone'

type Step = 'contact' | 'otp' | 'profile'
const STEP_ORDER: Record<Step, number> = { contact: 0, otp: 1, profile: 2 }
const OTP_LENGTH = 6
const EMPTY_CODE = Array<string>(OTP_LENGTH).fill('')
const RESEND_SECONDS = 240
const EASE = [0.23, 1, 0.32, 1] as const
const DEPARTURE_DURATION = 0.16
const panelTransform = (angle: number, offset: number, scale = 1) =>
  `perspective(900px) rotateY(${angle}deg) translateY(${offset}px) scale(${scale})`

const stepVariants: Variants = {
  enter: (turn: number) => ({
    opacity: 0,
    transform: turn ? panelTransform(-turn, 6, 0.98) : 'none',
  }),
  active: (turn: number) => ({
    opacity: 1,
    transform: turn ? panelTransform(0, 0) : 'none',
    transition: {
      duration: turn ? 0.28 : 0.16,
      ease: EASE,
      opacity: { duration: 0.16, delay: turn ? 0.04 : 0, ease: 'linear' },
    },
  }),
  exit: (turn: number) => ({
    opacity: 0,
    transform: turn ? panelTransform(turn, -6, 0.98) : 'none',
    transition: { duration: 0.16, ease: EASE, opacity: { duration: 0.16, ease: 'linear' } },
  }),
  complete: (turn: number) => ({
    opacity: 0.75,
    transform: turn ? panelTransform(0, -4, 0.99) : 'none',
    transition: { duration: DEPARTURE_DURATION, ease: EASE },
  }),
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
      >
        {children}
      </motion.div>
    )
  },
)

const fieldClass = 'w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-primary)] outline-none transition-[border-color,background-color,box-shadow] duration-150 placeholder:text-[var(--text-hint)] focus:border-black/25 focus:bg-white focus:ring-[3px] focus:ring-black/[0.06]'
const buttonClass = 'marketing-pressable flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[var(--text-primary)] px-4 text-sm font-medium text-white hover:bg-black focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] disabled:opacity-50 aria-busy:disabled:opacity-100'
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
  const [error, setError] = useState<string | null>(null)
  const [resendIn, setResendIn] = useState(0)
  const pending = useRef(false)
  const contactRef = useRef<HTMLInputElement>(null)
  const otpRefs = useRef<(HTMLInputElement | null)[]>([])
  const otpRowRef = useRef<HTMLDivElement>(null)
  const profileHeading = useRef<HTMLHeadingElement>(null)

  const busy = loading || changingContact || destination !== null
  const fullCode = code.join('')
  const nameComplete = Boolean(firstName.trim() && lastName.trim())
  const fromProfile = step === 'profile'
  const morphToSetup = fromProfile && destination === SIGNUP_ONBOARDING_PATH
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
      if (fromProfile) window.location.replace(destination)
      else window.location.assign(destination)
    }
    if (reduce) return navigate()
    const id = window.setTimeout(navigate, DEPARTURE_DURATION * 1000)
    return () => window.clearTimeout(id)
  }, [destination, fromProfile, reduce])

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

      if (!finishingProfile) announceSignIn(t('signedIn'))
      const next = preferredPlan
        ? `/billing?plan=${encodeURIComponent(preferredPlan)}`
        : nextPath ?? (finishingProfile ? '/onboarding' : '/overview')
      setDestination(finishingProfile && next === '/onboarding' ? SIGNUP_ONBOARDING_PATH : next)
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
    const next = EMPTY_CODE.map((_, index) => digits[index] ?? '')
    setCode(next)
    otpRefs.current[Math.min(digits.length, OTP_LENGTH) - 1]?.focus()
  }

  function handleOtpChange(index: number, raw: string) {
    if (pending.current || busy) return
    setError(null)
    const digits = toEnglishDigits(raw).replace(/\D/g, '')
    if (digits.length > 1) {
      distributeDigits(digits)
      return
    }
    setCode((previous) => previous.map((digit, position) => position === index ? digits : digit))
    if (digits) otpRefs.current[index + 1]?.focus()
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
  const turn = reduce ? 0 : (locale === 'fa' ? 36 : -36) * direction
  const changeContactButton = (
    <button
      type="button"
      disabled={busy}
      onClick={changeContact}
      className="inline-flex min-h-11 items-center gap-1 rounded-lg px-2 text-sm text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)] disabled:opacity-50"
    >
      <ArrowLeft aria-hidden className="h-4 w-4 rtl:rotate-180" />
      {byEmail ? t('changeEmail') : t('changeNumber')}
    </button>
  )

  return (
    <motion.div
      layout={reduce ? false : 'position'}
      transition={{ layout: { duration: 0.28, ease: EASE } }}
      data-signup-departure={morphToSetup ? '' : undefined}
      className="relative px-1"
    >
      {morphToSetup && <style>{SIGNUP_VIEW_TRANSITION}</style>}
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
              <h1 className={headingClass}>{t('title')}</h1>
              <p className="mt-2 text-start text-sm leading-6 text-[var(--text-muted)]">
                {byEmail ? t('emailSubtitle') : t('subtitle')}
              </p>

              <div className="mt-5 sm:mt-7">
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
                  value={contact}
                  onChange={(event) => setContact(byEmail ? event.target.value : toEnglishDigits(event.target.value))}
                  placeholder={byEmail ? t('emailPlaceholder') : t('phonePlaceholder')}
                  className={`${fieldClass} px-4 py-3 text-center font-mono text-lg ${byEmail ? 'tracking-normal' : 'tracking-wider'}`}
                />
              </div>
              {errorText && <p role="alert" className="mt-3 text-sm text-danger">{errorText}</p>}

              <button type="submit" disabled={busy} aria-busy={loading} className={`${buttonClass} mt-5 sm:mt-6`}>
                {loading && <Loader2 aria-hidden className="h-4 w-4 motion-safe:animate-spin" />}
                {loading ? t('sending') : t('sendCode')}
              </button>
              <span role="status" className="sr-only">{loading ? t('sending') : ''}</span>

              <p className="mt-4 text-center text-xs leading-6 text-[var(--text-muted)] sm:mt-6">
                {t.rich('agreement', {
                  terms: (label) => <Link href="/terms" className="font-medium text-[var(--text-secondary)] underline underline-offset-4 hover:text-[var(--text-primary)]">{label}</Link>,
                })}
              </p>
            </form>
          ) : (
            <>
              <h1 ref={fromProfile ? profileHeading : undefined} tabIndex={-1} className={`${headingClass} outline-none`}>
                {t(fromProfile ? 'profileTitle' : 'otpTitle')}
              </h1>
              <p className="mt-2 break-words text-start text-sm leading-6 text-[var(--text-muted)]">
                {fromProfile ? t('profileSubtitle') : byEmail ? t('emailOtpSubtitle', { email: contact.trim() }) : t('otpSubtitle', { phone: contact })}
              </p>
              {fromProfile && <div className="-ms-2 mt-1 text-start">{changeContactButton}</div>}
              <div className={fromProfile ? 'mt-3' : 'mt-5 sm:mt-6'}>
                {fromProfile ? (
                  <form onSubmit={submitProfile}>
                    <div className="grid grid-cols-1 gap-4">
                      <div className="min-w-0">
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
                          className={`${fieldClass} min-h-12 px-3 text-base`}
                        />
                      </div>
                      <div className="min-w-0">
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
                          className={`${fieldClass} min-h-12 px-3 text-base`}
                        />
                      </div>
                    </div>
                    {errorText && <p role="alert" className="mt-3 text-sm text-danger">{errorText}</p>}
                    <button type="submit" disabled={!nameComplete || busy} aria-busy={busy} className={`${buttonClass} mt-4`}>
                      {loading ? <Loader2 aria-hidden className="h-4 w-4 motion-safe:animate-spin" />
                        : destination ? <CheckCircle2 aria-hidden className="h-4 w-4" />
                          : null}
                      {destination ? t('success') : loading ? t('profileSaving') : t('profileContinue')}
                      {!busy && <ArrowLeft aria-hidden className="h-4 w-4 ltr:rotate-180" />}
                    </button>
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
                    <div ref={otpRowRef} dir="ltr" className="grid grid-cols-6 gap-1.5 sm:gap-2">
                      {code.map((digit, index) => (
                        <input
                          key={index}
                          ref={(element) => { otpRefs.current[index] = element }}
                          type="text"
                          inputMode="numeric"
                          autoComplete={index === 0 ? 'one-time-code' : 'off'}
                          maxLength={OTP_LENGTH}
                          readOnly={busy}
                          value={digit}
                          onChange={(event) => handleOtpChange(index, event.target.value)}
                          onKeyDown={(event) => {
                            if (event.key === 'Backspace' && !digit) otpRefs.current[index - 1]?.focus()
                          }}
                          aria-label={t('digitLabel', { n: index + 1 })}
                          aria-invalid={error === 'INVALID_CODE' || undefined}
                          className={`${fieldClass} h-12 min-w-0 text-center font-mono text-xl sm:h-14 sm:text-2xl ${error === 'INVALID_CODE' ? '!border-danger' : ''}`}
                        />
                      ))}
                    </div>

                    <div className="mt-2 text-center text-sm">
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
                          {t('resendIn', { seconds: resendIn })}
                        </p>
                      ) : (
                        <button type="button" disabled={busy} onClick={() => void requestOtp()} className="min-h-11 rounded-lg px-3 text-[var(--text-secondary)] underline underline-offset-4 disabled:opacity-50">
                          {t('resend')}
                        </button>
                      )}
                    </div>
                  </form>
                )}
              </div>
              {!fromProfile && <div className="mt-2 text-center">{changeContactButton}</div>}
            </>
          )}
        </AuthPanel>
      </AnimatePresence>
    </motion.div>
  )
}
