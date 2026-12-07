'use client'

import { Check, ChevronLeft, Copy, ExternalLink, Headset, Mail, Phone } from '@/components/ui/icons'
import { useEffect, useId, useRef, useState, type ComponentType } from 'react'
import { MobileBottomSheet } from '@/components/ui/mobile-bottom-sheet'
import { TelegramIcon } from '@/components/marketing/social-links'
import { SupportHoursLine, SupportStatusBadge } from '@/components/support/support-hours'
import {
  CONTACT_EMAIL,
  isSupportOnline,
  SUPPORT_PHONE_DISPLAY,
  SUPPORT_PHONE_E164,
  SUPPORT_TELEGRAM_URL,
  SUPPORT_TELEGRAM_USERNAME,
  UK_PHONE_DISPLAY,
  UK_PHONE_E164,
} from '@/lib/marketing/contact'

type Channel = {
  title: string
  detail: string
  /** Read left to right (a handle, an address, a +44 number). */
  ltr?: boolean
  href: string
  external?: boolean
  /** Desktop can rarely dial a tel: link, so the number gets a copy button there. */
  copy?: string
  icon: ComponentType<{ className?: string }>
}

const FA_DIGITS = '۰۱۲۳۴۵۶۷۸۹'
const faDigits = (value: string) => value.replace(/\d/g, (digit) => FA_DIGITS[Number(digit)])
/** 09128352271 → ۰۹۱۲ ۸۳۵ ۲۲۷۱ */
const faPhone = (value: string) => faDigits(value.replace(/^(\d{4})(\d{3})(\d{4})$/, '$1 $2 $3'))

const copy: Record<'fa' | 'en', {
  label: string
  title: string
  description: string
  close: string
  copy: string
  copied: string
  newTab: string
  /** Iranian support hours (lib/marketing/contact.ts); none on the English site. */
  hours: boolean
  channels: Channel[]
}> = {
  fa: {
    label: 'پشتیبانی',
    title: 'پشتیبانی ویجنت',
    description: 'برای ورود یا ثبت‌نام کمک لازم دارید؟',
    close: 'بستن',
    copy: 'کپی شماره',
    copied: 'شماره کپی شد',
    newTab: '(در زبانهٔ تازه)',
    hours: true,
    channels: [
      { title: 'پیام در تلگرام', detail: `@${SUPPORT_TELEGRAM_USERNAME}`, ltr: true, href: SUPPORT_TELEGRAM_URL, external: true, icon: TelegramIcon },
      { title: 'تماس تلفنی', detail: faPhone(SUPPORT_PHONE_DISPLAY), href: `tel:${SUPPORT_PHONE_E164}`, copy: SUPPORT_PHONE_DISPLAY, icon: Phone },
    ],
  },
  en: {
    label: 'Support',
    title: 'Vigent support',
    description: 'Need a hand signing in?',
    close: 'Close',
    copy: 'Copy number',
    copied: 'Number copied',
    newTab: '(opens in a new tab)',
    hours: false,
    channels: [
      { title: 'Email us', detail: CONTACT_EMAIL.en, ltr: true, href: `mailto:${CONTACT_EMAIL.en}`, icon: Mail },
      { title: 'Call us', detail: UK_PHONE_DISPLAY, ltr: true, href: `tel:${UK_PHONE_E164}`, copy: UK_PHONE_E164, icon: Phone },
    ],
  },
}

/**
 * `align` is the side the desktop popover lines up with: the sign-in page
 * keeps the button at the frame's start corner, the setup header at its end.
 */
export function LoginSupport({ locale, align = 'start', plain = false }: {
  locale: keyof typeof copy
  align?: 'start' | 'end'
  /** On a light header (setup) the phone button drops its white disc. */
  plain?: boolean
}) {
  const [open, setOpen] = useState(false)
  const [desktop, setDesktop] = useState(false)
  const [online, setOnline] = useState(true)
  const [copied, setCopied] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const popoverId = useId()
  const titleId = useId()
  const text = copy[locale]

  useEffect(() => {
    const media = window.matchMedia('(min-width: 768px)')
    setDesktop(media.matches)
    const onChange = () => {
      setOpen(false)
      setDesktop(media.matches)
    }
    media.addEventListener('change', onChange)
    return () => media.removeEventListener('change', onChange)
  }, [])

  useEffect(() => {
    if (!open || !desktop) return
    function onPointerDown(event: PointerEvent) {
      if (event.target instanceof Node && !rootRef.current?.contains(event.target)) setOpen(false)
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== 'Escape' || event.defaultPrevented) return
      event.preventDefault()
      setOpen(false)
      triggerRef.current?.focus({ preventScroll: true })
    }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [desktop, open])

  useEffect(() => {
    if (!copied) return
    const timer = window.setTimeout(() => setCopied(false), 1800)
    return () => window.clearTimeout(timer)
  }, [copied])

  function toggle() {
    if (!open) {
      setOnline(isSupportOnline())
      setCopied(false)
    }
    setOpen((current) => !current)
  }

  async function copyNumber(value: string) {
    try {
      await navigator.clipboard.writeText(value)
      setCopied(true)
    } catch {
      // No clipboard (insecure context, denied): the number stays on screen to read.
    }
  }

  const status = text.hours && <SupportStatusBadge online={online} />
  const hours = text.hours && <SupportHoursLine />

  const close = () => {
    setOpen(false)
    if (desktop) triggerRef.current?.focus({ preventScroll: true })
  }

  const rows = text.channels.map(({ title, detail, ltr, href, external, copy: copyValue, icon: Icon }, index) => {
    const body = (
      <>
        <span className="grid size-[2.375rem] shrink-0 place-items-center rounded-control bg-[var(--bg-muted)] text-[var(--text-secondary)]">
          <Icon aria-hidden="true" className="size-[1.125rem]" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[13.5px] font-medium leading-6 text-[var(--text-primary)] max-md:text-[14.5px]">{title}</span>
          {ltr
            ? <bdi dir="ltr" className="block truncate text-xs leading-5 text-[var(--text-muted)]">{detail}</bdi>
            : <span className="block truncate text-xs leading-5 text-[var(--text-muted)]">{detail}</span>}
        </span>
      </>
    )
    const linkProps = {
      href,
      onClick: close,
      ...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {}),
    }

    if (!desktop) {
      return (
        // An inset hairline between rows, starting after the icon (iOS grouped list).
        <li key={href} className={index > 0 ? 'relative before:absolute before:end-0 before:start-[4.125rem] before:top-0 before:h-px before:bg-[var(--border-subtle)]' : undefined}>
          <a
            {...linkProps}
            className="flex min-h-16 items-center gap-3 px-3.5 py-3 transition-colors active:bg-[var(--bg-hover)] focus-visible:bg-[var(--bg-hover)] focus-visible:outline-none"
          >
            {body}
            {external && <span className="sr-only">{text.newTab}</span>}
            <ChevronLeft aria-hidden="true" className="size-[1.125rem] shrink-0 text-[var(--text-hint)] ltr:rotate-180" />
          </a>
        </li>
      )
    }

    return (
      <li key={href} className="group/row relative">
        <a
          {...linkProps}
          className="flex min-h-14 items-center gap-3 rounded-control py-2 pe-12 ps-2.5 transition-colors hover:bg-[var(--bg-hover)] focus-visible:bg-[var(--bg-hover)] focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
        >
          {body}
          {external && <span className="sr-only">{text.newTab}</span>}
        </a>
        {copyValue ? (
          <button
            type="button"
            onClick={() => void copyNumber(copyValue)}
            aria-label={copied ? text.copied : text.copy}
            title={copied ? text.copied : text.copy}
            className="absolute end-2.5 top-1/2 grid size-[1.875rem] -translate-y-1/2 place-items-center rounded-full border border-[var(--border-default)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
          >
            {copied ? <Check aria-hidden="true" className="size-3.5 text-[var(--green,#16a34a)]" /> : <Copy aria-hidden="true" className="size-3.5" />}
          </button>
        ) : external ? (
          <ExternalLink aria-hidden="true" className="pointer-events-none absolute end-4 top-1/2 size-4 -translate-y-1/2 text-[var(--text-hint)] transition-colors group-hover/row:text-[var(--text-secondary)]" />
        ) : null}
      </li>
    )
  })

  return (
    <div
      ref={rootRef}
      className="relative"
      onBlur={(event) => {
        if (desktop && event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpen(false)
      }}
    >
      <button
        ref={triggerRef}
        type="button"
        aria-label={text.label}
        aria-haspopup={desktop ? undefined : 'dialog'}
        aria-expanded={open}
        aria-controls={open && desktop ? popoverId : undefined}
        onClick={toggle}
        className={plain
          // The setup header: the panel's quiet round button on phones, its bordered pill on desktop.
          ? 'spatial-press inline-flex h-10 w-10 items-center justify-center gap-2 rounded-full bg-[rgba(var(--ink-rgb),0.055)] text-[var(--text-secondary)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] lg:h-[2.375rem] lg:w-auto lg:border lg:border-[var(--border-default)] lg:bg-[var(--bg-elevated)] lg:px-3.5 lg:text-[13px] lg:font-medium lg:shadow-[var(--shadow-xs)] lg:hover:bg-[var(--bg-hover)] lg:hover:text-[var(--text-primary)] lg:aria-expanded:border-transparent lg:aria-expanded:bg-[var(--text-primary)] lg:aria-expanded:text-[var(--on-ink)]'
          // The sign-in page: a white disc on the photo on phones, the panel's pill on desktop.
          : 'spatial-press inline-flex h-11 w-11 items-center justify-center gap-2 rounded-full bg-white/90 text-[var(--text-secondary)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white lg:h-[2.375rem] lg:w-auto lg:border lg:border-[var(--border-default)] lg:bg-[var(--bg-elevated)] lg:px-3.5 lg:text-[13px] lg:font-medium lg:shadow-[var(--shadow-xs)] lg:hover:bg-[var(--bg-hover)] lg:hover:text-[var(--text-primary)] lg:focus-visible:outline-[var(--focus-ring)] lg:aria-expanded:border-transparent lg:aria-expanded:bg-[var(--text-primary)] lg:aria-expanded:text-[var(--on-ink)]'}
      >
        <Headset aria-hidden="true" className={plain ? 'size-[1.125rem] lg:size-4' : 'size-5 lg:size-4'} strokeWidth={1.75} />
        <span className="hidden lg:inline">{text.label}</span>
      </button>

      {open && desktop && (
        <div
          id={popoverId}
          role="group"
          aria-labelledby={titleId}
          className={`absolute end-0 top-full z-30 mt-2 w-[18.75rem] rounded-[20px] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-2 shadow-[0_12px_32px_-8px_rgba(17,17,17,0.16),0_2px_6px_rgba(17,17,17,0.06)] motion-safe:animate-[support-pop_160ms_cubic-bezier(0.23,1,0.32,1)] ${align === 'start' ? 'origin-top-right ltr:origin-top-left lg:start-0 lg:end-auto' : 'origin-top-left ltr:origin-top-right'}`}
        >
          <div className="px-2.5 pb-3 pt-2.5">
            <div className="flex items-center justify-between gap-3">
              <p id={titleId} className="text-[15px] font-bold text-[var(--text-primary)]">{text.title}</p>
              {status}
            </div>
            <p className="mt-0.5 text-xs leading-5 text-[var(--text-muted)]">{text.description}</p>
          </div>
          <div aria-hidden="true" className="mx-1.5 mb-1.5 h-px bg-[var(--border-subtle)]" />
          <ul className="space-y-0.5">{rows}</ul>
          {hours && <div className="px-2.5 pb-1.5 pt-2.5">{hours}</div>}
          <span role="status" className="sr-only">{copied ? text.copied : ''}</span>
        </div>
      )}

      {!desktop && (
        <MobileBottomSheet
          open={open}
          title={text.title}
          description={text.description}
          closeLabel={text.close}
          triggerRef={triggerRef}
          onClose={() => setOpen(false)}
          contentClassName="px-4 pt-1"
        >
          {status && <div className="mb-3">{status}</div>}
          <ul className="overflow-hidden rounded-card border border-[var(--border-subtle)] bg-[var(--bg-elevated)]">{rows}</ul>
          {hours && <div className="flex justify-center pb-1 pt-3.5">{hours}</div>}
        </MobileBottomSheet>
      )}
    </div>
  )
}
