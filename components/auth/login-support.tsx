'use client'

import { Headset, Mail, Phone, Send } from '@/components/ui/icons'
import { useEffect, useId, useRef, useState } from 'react'
import { MobileBottomSheet } from '@/components/ui/mobile-bottom-sheet'
import {
  CONTACT_EMAIL,
  SUPPORT_PHONE_DISPLAY,
  SUPPORT_PHONE_E164,
  SUPPORT_TELEGRAM_URL,
  SUPPORT_TELEGRAM_USERNAME,
  UK_PHONE_DISPLAY,
  UK_PHONE_E164,
} from '@/lib/marketing/contact'

const copy = {
  fa: {
    label: 'پشتیبانی',
    title: 'پشتیبانی ویجنت',
    close: 'بستن',
    channels: [
      { title: 'تماس تلفنی', detail: SUPPORT_PHONE_DISPLAY, href: `tel:${SUPPORT_PHONE_E164}`, icon: Phone },
      { title: 'پیام در تلگرام', detail: `@${SUPPORT_TELEGRAM_USERNAME}`, href: SUPPORT_TELEGRAM_URL, icon: Send },
    ],
  },
  en: {
    label: 'Support',
    title: 'Vigent support',
    close: 'Close',
    channels: [
      { title: 'Call us', detail: UK_PHONE_DISPLAY, href: `tel:${UK_PHONE_E164}`, icon: Phone },
      { title: 'Email us', detail: CONTACT_EMAIL.en, href: `mailto:${CONTACT_EMAIL.en}`, icon: Mail },
    ],
  },
} as const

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
  const rootRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const popoverId = useId()
  const { label, title, close, channels } = copy[locale]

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

  const links = channels.map(({ title: channelTitle, detail, href, icon: Icon }) => (
    <a
      key={href}
      href={href}
      onClick={() => {
        setOpen(false)
        if (desktop) triggerRef.current?.focus({ preventScroll: true })
      }}
      className="flex min-h-14 items-center gap-3 rounded-md px-3 py-2 text-[var(--text-primary)] transition-colors active:bg-[var(--bg-hover)] focus-visible:bg-[var(--bg-hover)] focus-visible:outline focus-visible:outline-1 focus-visible:-outline-offset-1 md:min-h-12 md:py-1 md:hover:bg-[var(--bg-surface)]"
    >
      <Icon aria-hidden="true" className="size-4 shrink-0 text-[var(--text-secondary)]" strokeWidth={1.75} />
      <span className="min-w-0 text-sm font-medium">
        {channelTitle}
        <bdi dir="ltr" className="block break-words text-xs font-normal text-[var(--text-muted)]">{detail}</bdi>
      </span>
    </a>
  ))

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
        aria-label={label}
        aria-haspopup={desktop ? undefined : 'dialog'}
        aria-expanded={open}
        aria-controls={open && desktop ? popoverId : undefined}
        onClick={() => setOpen((current) => !current)}
        className={`spatial-press inline-flex h-11 w-11 items-center justify-center gap-2 rounded-full ${plain ? 'bg-transparent' : 'bg-white/90'} text-[var(--text-secondary)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white lg:w-auto lg:rounded-xl lg:border lg:border-[var(--border-default)] lg:bg-white lg:px-3.5 lg:text-sm lg:font-medium lg:hover:bg-[var(--bg-surface)] lg:hover:text-[var(--text-primary)] lg:focus-visible:outline-[var(--focus-ring)]`}
      >
        <Headset aria-hidden="true" className="size-5 lg:size-4" strokeWidth={1.75} />
        <span className="hidden lg:inline">{label}</span>
      </button>

      {open && desktop && (
        <div
          id={popoverId}
          role="group"
          aria-label={title}
          className={`absolute end-0 top-full z-30 mt-2 w-56 rounded-control border border-[var(--border-subtle)] bg-white p-1 shadow-[var(--elev-2)] ${align === 'start' ? 'lg:start-0 lg:end-auto' : ''}`}
        >
          {links}
        </div>
      )}

      {!desktop && (
        <MobileBottomSheet
          open={open}
          title={title}
          closeLabel={close}
          triggerRef={triggerRef}
          onClose={() => setOpen(false)}
          contentClassName="px-2 pt-2"
        >
          {links}
        </MobileBottomSheet>
      )}
    </div>
  )
}
