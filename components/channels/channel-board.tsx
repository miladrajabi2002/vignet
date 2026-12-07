'use client'

import { AnimatePresence } from 'framer-motion'
import { type ReactNode, useEffect, useState } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import { SideSheet } from '@/components/ui/side-sheet'
import { StatusChip, type ChipTone } from '@/components/ui/status-chip'
import { cn } from '@/lib/utils'

/** One state vocabulary for every connection, whatever it is made of. */
export type ChannelStatus = 'on' | 'off' | 'attention' | 'paused'

export interface ChannelBoardItem {
  key: string
  label: string
  /** One line under the name: the connected account, or what the channel is for. */
  hint: string
  sheetHint?: string
  status: ChannelStatus
  mark: ReactNode
  /** How much room the sheet needs: a form beside its preview, or a full editor. */
  size?: 'lg' | 'xl'
  content: ReactNode
}

// The sheet is only as wide as what it holds, so a short form never opens
// onto an empty canvas.
const SHEET_WIDTH: Record<NonNullable<ChannelBoardItem['size']>, string> = {
  lg: 'md:w-[min(58rem,calc(100vw-1.5rem))]',
  xl: 'md:w-[min(68rem,calc(100vw-1.5rem))]',
}

const TONE: Record<ChannelStatus, ChipTone> = {
  on: 'ok',
  off: 'neutral',
  attention: 'danger',
  paused: 'warn',
}

const STATUS_KEY: Record<ChannelStatus, string> = {
  on: 'statusOn',
  off: 'statusOff',
  attention: 'statusAttention',
  paused: 'statusPaused',
}

/**
 * The agent's connections as a board of short cards. A card opens its
 * connection in a side sheet, so the page itself only ever answers «what is
 * connected?». `?open=<KEY>` opens a sheet directly (links from «اتصال‌ها»,
 * the Instagram OAuth return).
 */
export function ChannelBoard({
  items,
  initialOpen,
}: {
  items: ChannelBoardItem[]
  initialOpen?: string | null
}) {
  const t = useTranslations('channels')
  const fa = useLocale() !== 'en'
  const [openKey, setOpenKey] = useState<string | null>(
    initialOpen && items.some((item) => item.key === initialOpen) ? initialOpen : null,
  )
  const open = items.find((item) => item.key === openKey) ?? null
  const connected = items.filter((item) => item.status !== 'off')
  const rest = items.filter((item) => item.status === 'off')
  const groups = [
    { key: 'connected', title: fa ? 'وصل‌شده' : 'Connected', items: connected },
    { key: 'new', title: fa ? 'اتصال تازه' : 'Add a connection', items: rest },
  ].filter((group) => group.items.length > 0)

  // Keep the address in step so a reload (or a shared link) lands on the same sheet.
  useEffect(() => {
    const url = new URL(window.location.href)
    if (openKey) url.searchParams.set('open', openKey)
    else url.searchParams.delete('open')
    window.history.replaceState(window.history.state, '', url)
  }, [openKey])

  return (
    <>
      {/* SC-x2: what is connected first, then «اتصال تازه». Phones get one
          column of equal rows (mark, name, state); cards from 640px. */}
      {groups.map((group) => (
        <section key={group.key} aria-label={group.title} className={cn(group.key === 'new' && connected.length > 0 && 'mt-6')}>
          {connected.length > 0 && rest.length > 0 && (
            <h2 className="mb-2.5 px-1 text-[13px] font-bold text-[var(--text-secondary)]">{group.title}</h2>
          )}
          <ul className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 sm:gap-3 lg:grid-cols-3" aria-label={t('mobileChannelList')}>
            {group.items.map((item) => (
              <li key={item.key}>
                <button
                  type="button"
                  onClick={() => setOpenKey(item.key)}
                  aria-haspopup="dialog"
                  className="spatial-surface grid h-full min-h-[4.5rem] w-full grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-3 rounded-card p-3.5 text-start ui-card-hover hover:border-[var(--border-strong)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] sm:grid-cols-[auto_minmax(0,1fr)] sm:p-5"
                >
                  <span className="sm:col-start-1 sm:row-start-1">{item.mark}</span>
                  <span className="min-w-0 sm:col-span-2 sm:row-start-2">
                    <span className="block truncate text-sm font-bold text-[var(--text-primary)]">{item.label}</span>
                    <span className="mt-0.5 block truncate text-xs text-[var(--text-muted)]"><bdi>{item.hint}</bdi></span>
                  </span>
                  <span className="sm:col-start-2 sm:row-start-1 sm:justify-self-end">
                    <StatusChip tone={TONE[item.status]} dot={item.status !== 'off'}>
                      {t(STATUS_KEY[item.status])}
                    </StatusChip>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}

      <AnimatePresence>
      {open && (
        <SideSheet
          title={open.label}
          subtitle={open.sheetHint ?? open.hint}
          icon={open.mark}
          badge={
            <StatusChip tone={TONE[open.status]} dot={open.status !== 'off'}>
              {t(STATUS_KEY[open.status])}
            </StatusChip>
          }
          onClose={() => setOpenKey(null)}
          className={cn(
            'md:transition-[width] md:duration-enter md:ease-out motion-reduce:transition-none',
            open.size && SHEET_WIDTH[open.size],
          )}
        >
          {open.content}
        </SideSheet>
      )}
      </AnimatePresence>
    </>
  )
}
