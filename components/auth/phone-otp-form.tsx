'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { signIn } from 'next-auth/react'
import Link from 'next/link'
import { useLocale, useTranslations } from 'next-intl'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { ArrowLeft, CheckCircle2, Loader2, Sparkles } from 'lucide-react'
import { toEnglishDigits } from '@/lib/phone'

type Step = 'phone' | 'otp'
const OTP_LENGTH = 6
const RESEND_SECONDS = 240

const EASE = [0.16, 1, 0.3, 1] as const

// Minimal typing for the WebOTP API (not yet in lib.dom for our TS target).
type OTPCredentialLike = { code?: string }

export function PhoneOtpForm({
  preferredPlan,
  nextPath,
  channel = 'phone',
}: {
  preferredPlan?: string
  nextPath?: string
  /** vigent.me sends the code by email (no SMS outside Iran). */
  channel?: 'phone' | 'email'
}) {
  const byEmail = channel === 'email'
  const t = useTranslations('auth')
  const locale = useLocale()
  const reduce = useReducedMotion()

  const [step, setStep] = useState<Step>('phone')
  const [phone, setPhone] = useState('')
  const [code, setCode] = useState<string[]>(Array(OTP_LENGTH).fill(''))
  const [name, setName] = useState('')
  const [isNewUser, setIsNewUser] = useState(false)
  const [loading, setLoading] = useState(false)
  const [success, setSuccess] = useState(false)
  const [codeVerified, setCodeVerified] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // Bumped on every failed verify so the shake animation replays.
  const [shakeKey, setShakeKey] = useState(0)
  const [resendIn, setResendIn] = useState(0)

  const otpRefs = useRef<(HTMLInputElement | null)[]>([])
  const nameInputRef = useRef<HTMLInputElement | null>(null)
  // Guards the auto-verify effect from double-submitting the same code.
  const submittingRef = useRef(false)

  // Resend countdown
  useEffect(() => {
    if (resendIn <= 0) return
    const id = setInterval(() => setResendIn((s) => Math.max(0, s - 1)), 1000)
    return () => clearInterval(id)
  }, [resendIn])

  const errorText = (key: string | null) =>
    key ? t(`errors.${key}` as 'errors.GENERIC') : null

  async function requestOtp() {
    setError(null)
    if (byEmail) {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(phone.trim())) {
        setError('INVALID_EMAIL')
        return
      }
    } else if (toEnglishDigits(phone).replace(/\D/g, '').length < 10) {
      setError('INVALID_PHONE')
      return
    }
    setLoading(true)
    try {
      const res = await fetch('/api/auth/otp/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(byEmail ? { email: phone.trim() } : { phone }),
      })
      const data = await res.json()
      if (!res.ok) {
        setError(data.error ?? 'GENERIC')
        return
      }
      setIsNewUser(!!data.isNewUser)
      setStep('otp')
      setResendIn(RESEND_SECONDS)
      setCode(Array(OTP_LENGTH).fill(''))
      setCodeVerified(false)
      submittingRef.current = false
      setTimeout(() => otpRefs.current[0]?.focus(), 350)
    } catch {
      setError('GENERIC')
    } finally {
      setLoading(false)
    }
  }

  // Keep a ref to the latest name so `verify` doesn't need `name` in its deps.
  // This prevents the auto-verify effect from re-firing (and submitting a
  // partial name) every time the user types a character into the name field.
  const nameRef = useRef(name)
  useEffect(() => {
    nameRef.current = name
  }, [name])

  const verify = useCallback(
    async (fullCode: string) => {
      if (submittingRef.current) return
      const currentName = nameRef.current
      // Name is required for new users — block the verify call before it
      // reaches the backend so the user gets an inline error instead of a
      // generic "INVALID_CODE" from a null authorize(). Require at least 3
      // characters so a half-typed name is never saved.
      if (isNewUser && currentName.trim().length < 3) {
        setError('NAME_REQUIRED')
        return
      }
      submittingRef.current = true
      setError(null)
      setLoading(true)
      try {
        const res = await signIn('credentials', {
          ...(byEmail ? { email: phone.trim() } : { phone }),
          code: fullCode,
          name: isNewUser ? currentName.trim() : undefined,
          redirect: false,
        })
        if (res?.error) {
          setError('INVALID_CODE')
          setShakeKey((k) => k + 1)
          setCode(Array(OTP_LENGTH).fill(''))
          setCodeVerified(false)
          submittingRef.current = false
          otpRefs.current[0]?.focus()
          return
        }
        setSuccess(true)
        // Full-page navigation (not router.push) so middleware + server layouts
        // see the freshly-set session cookie and can run the onboarding redirect.
        // A soft navigation here lands on a blank page until manual refresh.
        const destination = preferredPlan
          ? `/billing?plan=${encodeURIComponent(preferredPlan)}`
          : nextPath ?? (isNewUser ? '/onboarding' : '/overview')
        setTimeout(() => window.location.assign(destination), 700)
      } catch {
        setError('GENERIC')
        submittingRef.current = false
      } finally {
        setLoading(false)
      }
    },
    [phone, byEmail, isNewUser, nextPath, preferredPlan],
  )

  const checkRegistrationCode = useCallback(
    async (fullCode: string) => {
      if (submittingRef.current) return
      submittingRef.current = true
      setError(null)
      setLoading(true)
      try {
        const res = await fetch('/api/auth/otp/check', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(byEmail ? { email: phone.trim(), code: fullCode } : { phone, code: fullCode }),
        })
        const data = await res.json()
        if (!res.ok) {
          setError(data.error ?? 'INVALID_CODE')
          setShakeKey((k) => k + 1)
          // Only wipe the typed digits when the code itself is wrong. On
          // generic/network failures keep what the user typed so a retry
          // never forces them to re-enter the same code (never start over).
          if ((data.error ?? 'INVALID_CODE') === 'INVALID_CODE') {
            setCode(Array(OTP_LENGTH).fill(''))
            setCodeVerified(false)
            setTimeout(() => otpRefs.current[0]?.focus(), 0)
          }
          return
        }

        setCodeVerified(true)
        const needsName = nameRef.current.trim().length < 3
        setError(needsName ? 'NAME_REQUIRED' : null)
        if (needsName) {
          setTimeout(() => nameInputRef.current?.focus(), 0)
        }
      } catch {
        setError('GENERIC')
      } finally {
        submittingRef.current = false
        setLoading(false)
      }
    },
    [phone, byEmail],
  )

  // Auto-verify the moment the last digit lands (typed, pasted or autofilled).
  // Only fires when code reaches 6 digits — does NOT re-fire on name changes
  // (verify is stable across name edits because it reads from nameRef).
  useEffect(() => {
    const fullCode = code.join('')
    if (step === 'otp' && fullCode.length === OTP_LENGTH && !success) {
      if (isNewUser) void checkRegistrationCode(fullCode)
      else void verify(fullCode)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code, step, success, isNewUser, checkRegistrationCode, verify])

  // WebOTP: on Android Chrome the browser reads the incoming SMS (its last
  // line carries "@domain #code") and offers the code with one tap.
  useEffect(() => {
    if (step !== 'otp' || typeof window === 'undefined' || byEmail) return
    if (!('OTPCredential' in window)) return
    const ac = new AbortController()
    navigator.credentials
      .get({
        // @ts-expect-error — `otp` is a WebOTP extension not in lib.dom yet
        otp: { transport: ['sms'] },
        signal: ac.signal,
      })
      .then((cred) => {
        const otp = (cred as OTPCredentialLike | null)?.code
        if (!otp) return
        const digits = toEnglishDigits(otp).replace(/\D/g, '').slice(0, OTP_LENGTH)
        if (digits.length === OTP_LENGTH) setCode(digits.split(''))
      })
      .catch(() => {
        // Aborted or dismissed — user types manually.
      })
    return () => ac.abort()
  }, [step, byEmail])

  function distributeDigits(digits: string) {
    const chars = digits.slice(0, OTP_LENGTH).split('')
    const next = Array(OTP_LENGTH).fill('')
    chars.forEach((c, i) => (next[i] = c))
    setCode(next)
    const last = Math.min(chars.length, OTP_LENGTH) - 1
    otpRefs.current[last]?.focus()
  }

  function handleOtpChange(index: number, raw: string) {
    setCodeVerified(false)
    if (error) setError(null)
    const digits = toEnglishDigits(raw).replace(/\D/g, '')
    if (!digits) {
      setCode((prev) => {
        const next = [...prev]
        next[index] = ''
        return next
      })
      return
    }
    // Full-code paste or keyboard OTP suggestion (iOS one-time-code)
    if (digits.length > 1) {
      distributeDigits(digits)
      return
    }
    setCode((prev) => {
      const next = [...prev]
      next[index] = digits
      return next
    })
    if (index < OTP_LENGTH - 1) otpRefs.current[index + 1]?.focus()
  }

  function handleOtpKeyDown(index: number, e: React.KeyboardEvent) {
    if (e.key === 'Backspace' && !code[index] && index > 0) {
      otpRefs.current[index - 1]?.focus()
    }
  }

  const stepMotion = {
    initial: reduce ? { opacity: 0 } : { opacity: 0, x: 24 },
    animate: { opacity: 1, x: 0 },
    exit: reduce ? { opacity: 0 } : { opacity: 0, x: -24 },
    transition: { duration: 0.3, ease: EASE },
  }

  return (
    <div className="rounded-card border border-black/[0.08] bg-white p-5 shadow-[var(--elev-2)] sm:rounded-sheet sm:p-8">
      {/* "Easy sign-in" badge */}
      <div className="mb-4 flex justify-center sm:mb-6">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-default)] bg-[var(--bg-surface)] px-3.5 py-1.5 text-xs tracking-wide text-[var(--text-muted)]">
          <Sparkles className="h-3.5 w-3.5" />
          {t('badge')}
        </span>
      </div>

      <AnimatePresence mode="wait" initial={false}>
        {step === 'phone' ? (
          <motion.div key="phone" {...stepMotion}>
            <h1 className="text-center text-2xl font-bold tracking-tight text-[var(--text-primary)]">
              {t('title')}
            </h1>
            <p className="mt-2 text-center text-sm text-[var(--text-muted)]">
              {byEmail ? t('emailSubtitle') : t('subtitle')}
            </p>

            <div className="mt-5 sm:mt-7">
              <label className="mb-2 block text-sm text-[var(--text-secondary)]">
                {byEmail ? t('emailLabel') : t('phoneLabel')}
              </label>
              <input
                dir="ltr"
                type={byEmail ? 'email' : 'tel'}
                inputMode={byEmail ? 'email' : 'numeric'}
                autoComplete={byEmail ? 'email' : 'tel'}
                autoCapitalize="none"
                spellCheck={false}
                autoFocus
                value={phone}
                onChange={(e) => setPhone(byEmail ? e.target.value : toEnglishDigits(e.target.value))}
                onKeyDown={(e) => e.key === 'Enter' && requestOtp()}
                placeholder={byEmail ? t('emailPlaceholder') : t('phonePlaceholder')}
                className={`w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] px-4 py-3 text-center font-mono text-lg ${byEmail ? 'tracking-normal' : 'tracking-wider'} text-[var(--text-primary)] outline-none transition-[border-color,background-color,box-shadow] duration-150 placeholder:text-[var(--text-hint)] focus:border-[var(--accent)] focus:bg-white focus:shadow-[0_0_0_3px_rgba(10,132,255,0.12)]`}
              />
            </div>

            {error && (
              <p className="mt-3 text-sm text-danger">{errorText(error)}</p>
            )}

            <button
              onClick={requestOtp}
              disabled={loading}
              className="marketing-pressable mt-5 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[var(--text-primary)] px-4 text-sm font-medium text-white hover:bg-black disabled:opacity-50 sm:mt-6"
            >
              {loading && <Loader2 className="h-4 w-4 animate-spin" />}
              {loading ? t('sending') : t('sendCode')}
            </button>

            <p className="mt-4 text-center text-xs leading-6 text-[var(--text-muted)] sm:mt-6">
              {t('agreePrefix')}{' '}
              <Link href="/terms" className="font-medium text-[var(--text-secondary)] underline underline-offset-4 hover:text-[var(--text-primary)]">{t('agreeTerms')}</Link>{' '}
              {t('agreeAnd')}{' '}
              <Link href="/privacy" className="font-medium text-[var(--text-secondary)] underline underline-offset-4 hover:text-[var(--text-primary)]">{t('agreePrivacy')}</Link>
              {locale === 'en' ? '' : ' '}{t('agreeSuffix')}
            </p>
          </motion.div>
        ) : (
          <motion.div key="otp" {...stepMotion}>
            <button
              onClick={() => {
                setStep('phone')
                setError(null)
                setCode(Array(OTP_LENGTH).fill(''))
                setCodeVerified(false)
                submittingRef.current = false
              }}
                          className="mb-2 inline-flex min-h-11 items-center gap-1 rounded-lg px-1 text-sm text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)] sm:mb-4"
            >
              <ArrowLeft className="h-4 w-4 rtl:rotate-180" />
              {byEmail ? t('changeEmail') : t('changeNumber')}
            </button>

            <h1 className="text-center text-2xl font-bold tracking-tight text-[var(--text-primary)]">
              {t('otpTitle')}
            </h1>
            <p dir="auto" className="mt-2 text-center text-sm text-[var(--text-muted)]">
              {byEmail ? t('emailOtpSubtitle', { email: phone.trim() }) : t('otpSubtitle', { phone })}
            </p>

            {isNewUser && (
              <div className="mt-4 sm:mt-5">
                <label className="mb-2 block text-sm text-[var(--text-secondary)]">
                  {t('nameLabel')} <span className="text-danger">*</span>
                </label>
                <input
                  ref={nameInputRef}
                  value={name}
                  onChange={(e) => {
                    const nextName = e.target.value
                    setName(nextName)
                    if (codeVerified) {
                      setError(nextName.trim().length >= 3 ? null : 'NAME_REQUIRED')
                    }
                  }}
                  onKeyDown={(e) => {
                    if (
                      e.key === 'Enter' &&
                      codeVerified &&
                      name.trim().length >= 3 &&
                      !loading &&
                      !success
                    ) {
                      void verify(code.join(''))
                    }
                  }}
                  placeholder={t('namePlaceholder')}
                  autoFocus
                  required
                  className={`min-h-12 w-full rounded-xl border bg-[var(--bg-surface)] px-4 text-base text-[var(--text-primary)] outline-none transition-[border-color,background-color,box-shadow] duration-150 placeholder:text-[var(--text-hint)] focus:border-[var(--accent)] focus:bg-white focus:shadow-[0_0_0_3px_rgba(10,132,255,0.12)] ${
                    codeVerified && name.trim().length >= 3
                      ? 'border-success'
                      : error === 'NAME_REQUIRED'
                      ? 'border-danger'
                      : 'border-[var(--border-default)]'
                  }`}
                />
                {error === 'NAME_REQUIRED' && (
                  <p className="mt-1.5 text-xs text-danger">{t('errors.NAME_REQUIRED')}</p>
                )}
              </div>
            )}

            {/* Digit boxes — shake replays on every wrong code via shakeKey */}
            <motion.div
              key={shakeKey}
              dir="ltr"
              animate={
                shakeKey > 0 && !reduce
                  ? { x: [0, -8, 8, -6, 6, -3, 3, 0] }
                  : undefined
              }
              transition={{ duration: 0.4 }}
              className="mt-5 flex justify-center gap-1.5 sm:mt-6 sm:gap-2.5"
            >
              {code.map((digit, i) => (
                <motion.input
                  key={i}
                  ref={(el) => {
                    otpRefs.current[i] = el
                  }}
                  initial={reduce ? false : { opacity: 0, y: 12 }}
                  animate={{
                    opacity: 1,
                    y: 0,
                    scale: !reduce && digit ? [1.12, 1] : 1,
                  }}
                  transition={{
                    duration: 0.35,
                    delay: reduce ? 0 : 0.05 * i,
                    ease: EASE,
                  }}
                  type="text"
                  inputMode="numeric"
                  autoComplete={i === 0 ? 'one-time-code' : 'off'}
                  maxLength={OTP_LENGTH}
                  disabled={success || codeVerified}
                  value={digit}
                  onChange={(e) => handleOtpChange(i, e.target.value)}
                  onKeyDown={(e) => handleOtpKeyDown(i, e)}
                  aria-label={t('digitLabel', { n: i + 1 })}
                  className={`h-12 w-[clamp(2.35rem,11vw,3rem)] rounded-xl border text-center font-mono text-xl outline-none transition-[border-color,background-color,box-shadow] sm:h-14 sm:rounded-2xl sm:text-2xl ${
                    success || codeVerified
                      ? 'border-success text-success'
                      : error === 'INVALID_CODE'
                        ? 'border-danger text-[var(--text-primary)]'
                        : digit
                          ? 'border-[var(--border-strong)] text-[var(--text-primary)]'
                          : 'border-[var(--border-default)] text-[var(--text-primary)]'
                  } bg-[var(--bg-surface)] focus:border-[var(--accent)] focus:bg-white focus:shadow-[0_0_0_3px_rgba(10,132,255,0.1)]`}
                />
              ))}
            </motion.div>

            {/* Status line: verifying spinner → success check → error.
                role=status + aria-live announce the transitions for screen
                readers; the icon swap alone is silent. */}
            <div className="mt-3 flex min-h-6 items-center justify-center text-sm sm:mt-4" role="status" aria-live="polite">
              <AnimatePresence mode="wait">
                {success ? (
                  <motion.span
                    key="ok"
                    initial={{ opacity: 0, scale: 0.8 }}
                    animate={{ opacity: 1, scale: 1 }}
                    transition={{ type: 'spring', stiffness: 300, damping: 20 }}
                    className="inline-flex items-center gap-1.5 text-success"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    {t('success')}
                  </motion.span>
                ) : loading ? (
                  <motion.span
                    key="busy"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    className="inline-flex items-center gap-1.5 text-[var(--text-secondary)]"
                  >
                    <Loader2 className="h-4 w-4 animate-spin" />
                    {t('verifying')}
                  </motion.span>
                ) : error && error !== 'NAME_REQUIRED' ? (
                  <motion.span
                    key="err"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    className="text-danger"
                    role="alert"
                  >
                    {errorText(error)}
                  </motion.span>
                ) : (
                  <motion.span
                    key="hint"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    className="text-xs text-[var(--text-muted)]"
                  >
                    {t('autoVerifyHint')}
                  </motion.span>
                )}
              </AnimatePresence>
            </div>

            {/* Manual verify button — lets the user submit after typing their
                name (auto-verify fires on 6th digit but won't re-fire on name
                edits, so this button is the explicit path for new users). */}
            {isNewUser && (
              <button
                type="button"
                onClick={() => {
                  if (codeVerified && name.trim().length >= 3 && !loading && !success) {
                    void verify(code.join(''))
                  }
                }}
                disabled={
                  loading ||
                  success ||
                  !codeVerified ||
                  name.trim().length < 3
                }
                className="marketing-pressable mt-3 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-black px-5 text-sm font-semibold text-white shadow-[var(--shadow-control)] disabled:cursor-not-allowed disabled:opacity-40"
              >
                {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
                {t('verify')}
              </button>
            )}

            <div className="mt-3 text-center text-sm sm:mt-4">
              {resendIn > 0 ? (
                <span className="text-[var(--text-muted)]">
                  {t('resendIn', { seconds: resendIn })}
                </span>
              ) : (
                <button
                  onClick={requestOtp}
                  disabled={loading || success}
                  className="inline-flex min-h-11 items-center justify-center rounded-xl px-4 text-sm font-medium text-[var(--text-secondary)] underline-offset-4 transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] hover:underline disabled:opacity-50"
                >
                  {t('resend')}
                </button>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
