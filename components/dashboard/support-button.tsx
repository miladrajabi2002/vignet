'use client'

import { AnimatePresence } from 'framer-motion'
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useLocale } from 'next-intl'
import { BookOpen, Check, Copy, Headphones, Phone, Sparkles } from '@/components/ui/icons'
import { TelegramIcon } from '@/components/marketing/social-links'
import { SideSheet } from '@/components/ui/side-sheet'
import { SupportHoursLine, SupportStatusBadge } from '@/components/support/support-hours'
import {
  isSupportOnline,
  SUPPORT_PHONE_DISPLAY,
  SUPPORT_PHONE_E164,
  SUPPORT_TELEGRAM_URL,
} from '@/lib/marketing/contact'
import { LATIN_DIGIT_RE, latinDigitToPersian } from '@/lib/agent/parsers/digits'
import { IconSwap } from '@/components/ui/icon-swap'
import { OPEN_SUPPORT_EVENT } from '@/lib/shell-events'

/**
 * Header support entry. The sheet leads with the two ways to reach a person
 * (call, Telegram message) as two equal tiles side by side, then the number
 * itself with copy, then self-serve links. Like every panel in the dashboard
 * it is a SideSheet: a drawer on the inline-end edge, a bottom sheet on phones.
 *
 * `phone`: the quiet round button of the phone header; otherwise the top
 * bar's square one. Both are in the page (CSS shows one per width), so only
 * the one for the current width answers OPEN_SUPPORT_EVENT: one sheet.
 *
 * `trigger={false}`: no button, only the sheet, still opened by the event.
 * The owner's phone header puts the admin shortcut in support's place.
 */
export function SupportButton({ variant = 'bar', trigger = true }: { variant?: 'bar' | 'phone'; trigger?: boolean } = {}) {
  const fa = useLocale() !== 'en'
  const [open, setOpen] = useState(false)
  const [copied, setCopied] = useState(false)
  const [active, setActive] = useState(false)
  // Read when the sheet opens (not during render): the server can't know the hour.
  const [online, setOnline] = useState(true)
  const phone = fa ? SUPPORT_PHONE_DISPLAY.replace(LATIN_DIGIT_RE, latinDigitToPersian) : SUPPORT_PHONE_DISPLAY

  useEffect(() => {
    const query = window.matchMedia(variant === 'phone' ? '(max-width: 767px)' : '(min-width: 768px)')
    const update = () => setActive(query.matches)
    update()
    query.addEventListener('change', update)
    return () => query.removeEventListener('change', update)
  }, [variant])

  // «بیشتر» and the phone conversation bar (which covers the header) open support by event.
  useEffect(() => {
    if (!active) return
    const onOpen = () => {
      setOnline(isSupportOnline())
      setOpen(true)
    }
    window.addEventListener(OPEN_SUPPORT_EVENT, onOpen)
    return () => window.removeEventListener(OPEN_SUPPORT_EVENT, onOpen)
  }, [active])

  async function copyPhone() {
    try {
      await navigator.clipboard.writeText(SUPPORT_PHONE_DISPLAY)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2_000)
    } catch {
      setCopied(false)
    }
  }

  // Gold system (artifact «پنل طلایی»): elevated cards on the canvas, an ink
  // tile for the person-to-person ways, a gold strip for the number itself.
  const tile = 'spatial-press group flex min-h-[7.25rem] w-full flex-col items-start justify-between gap-3 rounded-[var(--radius-card)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3.5 text-start shadow-[var(--elev-1)] transition-[border-color,box-shadow] hover:border-[var(--border-default)] hover:shadow-[var(--elev-2)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]'

  return (
    <>
      {trigger && (
      <button
        type="button"
        onClick={() => {
          setOnline(isSupportOnline())
          setOpen(true)
        }}
        aria-label={fa ? 'پشتیبانی ویجنت' : 'Vigent support'}
        title={fa ? 'پشتیبانی' : 'Support'}
        aria-haspopup="dialog"
        aria-expanded={open}
        className={variant === 'phone' ? 'shell-qbtn' : 'shell-ibtn'}
      >
        <Headphones aria-hidden="true" className="h-[17px] w-[17px]" />
      </button>
      )}

      <AnimatePresence>
      {open && active && (
      <SideSheet
        onClose={() => setOpen(false)}
        title={fa ? 'پشتیبانی ویجنت' : 'Vigent support'}
        subtitle={fa ? 'یک نفر از تیم ما جواب می‌دهد؛ هر راهی راحت‌تر است.' : 'A real person from our team answers — pick whichever is easier.'}
        closeLabel={fa ? 'بستن پنجره پشتیبانی' : 'Close support dialog'}
        icon={<span aria-hidden="true" className="pageh-tile !m-0"><Headphones /></span>}
        badge={fa ? <SupportStatusBadge online={online} /> : undefined}
        className="md:w-[min(28rem,calc(100vw-1.5rem))]"
        fit
      >
        <div dir={fa ? 'rtl' : 'ltr'} className="space-y-3">
          <div className="grid grid-cols-2 gap-2.5">
            <a href={`tel:${SUPPORT_PHONE_E164}`} className={tile}>
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-[var(--text-primary)] text-[var(--on-ink)]"><Phone aria-hidden="true" className="h-[18px] w-[18px]" /></span>
              <span className="min-w-0">
                <span className="block text-[15px] font-bold leading-6 text-[var(--text-primary)]">{fa ? 'تماس تلفنی' : 'Call us'}</span>
                <span className="block text-[12px] leading-5 text-[var(--text-muted)]">{fa ? 'سریع‌ترین راه' : 'The fastest way'}</span>
              </span>
            </a>
            <a href={SUPPORT_TELEGRAM_URL} target="_blank" rel="noopener noreferrer" className={tile}>
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-[rgba(34,158,217,0.14)] text-[#229ED9]"><TelegramIcon className="h-[18px] w-[18px]" /></span>
              <span className="min-w-0">
                <span className="block text-[15px] font-bold leading-6 text-[var(--text-primary)]">{fa ? 'پیام در تلگرام' : 'Telegram'}</span>
                <span className="block text-[12px] leading-5 text-[var(--text-muted)]">{fa ? 'با اسکرین‌شات خطا' : 'Send a screenshot'}</span>
              </span>
            </a>
          </div>

          <div className="flex min-h-14 items-center gap-2 rounded-[var(--radius-card)] bg-[var(--g-tint)] px-4 text-[var(--g-tint-tx,#5c4400)]">
            <span className="text-[12.5px] opacity-80">{fa ? 'شماره پشتیبانی' : 'Support number'}</span>
            <bdi dir="ltr" className="ms-auto text-[16px] font-bold tabular-nums">{phone}</bdi>
            <button
              type="button"
              onClick={copyPhone}
              aria-label={fa ? 'کپی شماره پشتیبانی' : 'Copy support number'}
              className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[var(--bg-elevated)] px-3 text-[12px] font-semibold text-[var(--text-primary)] shadow-[var(--shadow-xs)] spatial-press focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
            >
              <IconSwap active={copied} idle={<Copy aria-hidden="true" className="h-3.5 w-3.5" />} done={<Check aria-hidden="true" className="h-3.5 w-3.5 text-[var(--ok)]" />} />
              {copied ? (fa ? 'کپی شد' : 'Copied') : (fa ? 'کپی' : 'Copy')}
            </button>
          </div>

          <p className="px-1 pt-2 text-[12px] font-medium text-[var(--text-muted)]">{fa ? 'یا خودتان پیدا کنید' : 'Or find it yourself'}</p>
          <div className="grid grid-cols-2 gap-2">
            <Link href="/vigento" onClick={() => setOpen(false)} className="rail-ask spatial-press !mb-0 min-h-12 justify-center">
              <span className="rail-ask-tile"><Sparkles aria-hidden="true" className="h-4 w-4 text-[var(--g-lite)]" /></span>
              {fa ? 'پرسیدن از ویجنتو' : 'Ask Vigento'}
            </Link>
            <Link href="/docs" onClick={() => setOpen(false)} className="spatial-press flex min-h-12 items-center justify-center gap-2 rounded-full border border-[var(--border-default)] bg-[var(--bg-elevated)] text-[13px] font-semibold text-[var(--text-primary)] shadow-[var(--shadow-xs)] hover:bg-[var(--bg-hover)]">
              <BookOpen aria-hidden="true" className="h-4 w-4" />
              {fa ? 'راهنمای پنل' : 'Docs'}
            </Link>
          </div>
          {fa && <div className="flex justify-center pt-1"><SupportHoursLine /></div>}
        </div>
      </SideSheet>
      )}
      </AnimatePresence>
    </>
  )
}
