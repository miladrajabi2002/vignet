'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowRight,
  Check,
  FileText,
  ImageIcon,
  Inbox,
  Loader2,
  Mail,
  MailOpen,
  Paperclip,
  PenSquare,
  Reply,
  Search,
  Send,
  X,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { AdminMailCompose } from '@/components/admin/admin-mail-compose'

export interface AdminMailAttachmentMeta {
  /** Resend's attachment id (received mail only); sent copies keep just name and size. */
  id: string | null
  filename: string
  size: number | null
  contentType: string | null
}

export interface AdminMailboxItem {
  id: string
  direction: 'in' | 'out'
  from: string
  to: string[]
  subject: string
  text: string | null
  html: string | null
  preview: string
  receivedAt: string
  readAt: string | null
  repliedAt: string | null
  replyText: string | null
  attachments: AdminMailAttachmentMeta[]
  /** Which of our mailboxes it belongs to (info@vigent.ir / info@vigent.me). */
  mailbox: string
}

type Folder = 'in' | 'out'

const MAX_REPLY_BYTES = 20 * 1024 * 1024

/** "Name <a@b.c>" → { name: "Name", address: "a@b.c" } */
function parseAddress(value: string): { name: string; address: string } {
  const match = value.match(/^\s*"?([^"<]*?)"?\s*<([^>]+)>\s*$/)
  if (match) return { name: match[1].trim() || match[2].trim(), address: match[2].trim() }
  return { name: value.trim().split('@')[0] || value.trim(), address: value.trim() }
}

const AVATAR_TONES = ['#5b3de8', '#0f766e', '#b45309', '#be185d', '#1d4ed8', '#4d7c0f', '#7c3aed', '#c2410c']
function toneOf(seed: string): string {
  let h = 0
  for (const ch of seed) h = (h * 31 + ch.charCodeAt(0)) >>> 0
  return AVATAR_TONES[h % AVATAR_TONES.length]
}

function initialOf(name: string): string {
  const letter = name.replace(/[^\p{L}\p{N}]/gu, '')[0]
  return (letter || '?').toUpperCase()
}

const faTime = new Intl.DateTimeFormat('fa-IR', { hour: '2-digit', minute: '2-digit', hour12: false })
const faDay = new Intl.DateTimeFormat('fa-IR-u-ca-persian', { day: 'numeric', month: 'long' })
const faWeekday = new Intl.DateTimeFormat('fa-IR-u-ca-persian', { weekday: 'long' })
const faDate = new Intl.DateTimeFormat('fa-IR-u-ca-persian', { year: 'numeric', month: 'long', day: 'numeric' })
/** «جمعه ۲۲ آبان ۱۴۰۵، ۰۰:۳۶» */
const faFull = { format: (at: Date) => `${faWeekday.format(at)} ${faDate.format(at)}، ${faTime.format(at)}` }
const faYear = new Intl.DateTimeFormat('fa-IR-u-ca-persian', { year: 'numeric', month: 'numeric', day: 'numeric' })

/** Today → time; this year → day and month; older → the full date. */
function shortWhen(iso: string, now: Date): string {
  const at = new Date(iso)
  if (at.toDateString() === now.toDateString()) return faTime.format(at)
  if (now.getTime() - at.getTime() < 300 * 86_400_000) return faDay.format(at)
  return faYear.format(at)
}

function formatSize(bytes: number | null): string {
  if (!bytes) return ''
  return bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`
}

export function AdminMailbox({ initialItems, mailboxes }: { initialItems: AdminMailboxItem[]; mailboxes: readonly string[] }) {
  const [allItems, setItems] = useState(initialItems)
  const [folder, setFolder] = useState<Folder>('in')
  // '' = every mailbox; otherwise one address.
  const [mailboxFilter, setMailboxFilter] = useState('')
  const [query, setQuery] = useState('')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [mobileOpen, setMobileOpen] = useState(false)
  const [composeOpen, setComposeOpen] = useState(false)
  const [flash, setFlash] = useState<string | null>(null)
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 60_000)
    return () => window.clearInterval(id)
  }, [])

  const items = useMemo(() => {
    const needle = query.trim().toLowerCase()
    return allItems.filter((item) =>
      item.direction === folder &&
      (!mailboxFilter || item.mailbox === mailboxFilter) &&
      (!needle || `${item.from} ${item.to.join(' ')} ${item.subject} ${item.preview}`.toLowerCase().includes(needle)),
    )
  }, [allItems, folder, mailboxFilter, query])
  const unread = allItems.filter((item) => item.direction === 'in' && !item.readAt).length
  const selected = useMemo(() => allItems.find((item) => item.id === selectedId) ?? null, [allItems, selectedId])

  // Desktop opens the newest unread (or newest) message of the folder.
  useEffect(() => {
    if (selectedId && items.some((item) => item.id === selectedId)) return
    if (!window.matchMedia('(min-width: 768px)').matches) return
    const next = items.find((item) => !item.readAt) ?? items[0]
    if (next) void open(next.id, false)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [folder, mailboxFilter])

  useEffect(() => {
    if (!flash) return
    const id = window.setTimeout(() => setFlash(null), 3200)
    return () => window.clearTimeout(id)
  }, [flash])

  async function open(id: string, mobile = true) {
    setSelectedId(id)
    if (mobile) setMobileOpen(true)
    const item = allItems.find((row) => row.id === id)
    if (!item || item.readAt) return
    const readAt = new Date().toISOString()
    setItems((current) => current.map((row) => (row.id === id ? { ...row, readAt } : row)))
    await fetch(`/api/admin/mail/${id}/read`, { method: 'POST' }).catch(() => undefined)
  }

  async function markUnread(id: string) {
    setItems((current) => current.map((row) => (row.id === id ? { ...row, readAt: null } : row)))
    setMobileOpen(false)
    await fetch(`/api/admin/mail/${id}/read`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ unread: true }),
    }).catch(() => undefined)
  }

  const onReplied = useCallback((id: string, text: string, files: File[]) => {
    const repliedAt = new Date().toISOString()
    setItems((current) => {
      const original = current.find((row) => row.id === id)
      const updated = current.map((row) => (row.id === id ? { ...row, replyText: text, repliedAt, readAt: row.readAt || repliedAt } : row))
      if (!original) return updated
      const to = parseAddress(original.from).address
      const sent: AdminMailboxItem = {
        id: `sent-${Date.now()}`,
        direction: 'out',
        from: original.mailbox,
        to: [to],
        subject: /^re:/i.test(original.subject) ? original.subject : `Re: ${original.subject}`,
        text,
        html: null,
        preview: text.slice(0, 180),
        receivedAt: repliedAt,
        readAt: repliedAt,
        repliedAt: null,
        replyText: null,
        attachments: files.map((file) => ({ id: null, filename: file.name, size: file.size, contentType: file.type || null })),
        mailbox: original.mailbox,
      }
      return [sent, ...updated]
    })
    setFlash('پاسخ ارسال شد.')
  }, [])

  return (
    <div className="space-y-3">
      <div
        className={cn(
          'md:flex md:h-[calc(100dvh-8.75rem)] md:min-h-[34rem] md:overflow-hidden md:rounded-sheet md:border md:border-black/[0.07] md:bg-white md:shadow-[var(--elev-2)]',
        )}
      >
        {/* List */}
        <section aria-label="فهرست ایمیل‌ها" className="flex min-w-0 flex-col overflow-hidden rounded-card border border-black/[0.07] bg-white md:w-[22rem] md:shrink-0 md:rounded-none md:border-0 md:border-e md:border-[var(--border-subtle)] lg:w-[25rem]">
          <div className="flex items-center gap-2 px-4 pb-2 pt-4">
            <div className="min-w-0 flex-1">
              <h1 className="text-[17px] font-bold text-[var(--text-primary)]">ایمیل</h1>
              <p className="mt-0.5 text-[12px] text-[var(--text-muted)]">
                {unread ? `${unread.toLocaleString('fa-IR')} پیام خوانده‌نشده` : 'همهٔ پیام‌ها خوانده شده‌اند'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setComposeOpen(true)}
              className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-xl bg-[#111] px-3.5 text-[13px] font-bold text-white transition-colors hover:bg-black"
            >
              <PenSquare className="size-4" aria-hidden="true" />
              نوشتن
            </button>
          </div>

          <div className="space-y-2 px-4 pb-3">
            <div role="tablist" aria-label="پوشه" className="ui-seg ui-seg-solid grid w-full grid-cols-2 text-[13px]">
              {([['in', 'ورودی', Inbox], ['out', 'ارسال‌شده', Send]] as const).map(([key, label, Icon]) => (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={folder === key}
                  onClick={() => setFolder(key)}
                  className="ui-seg-tab inline-flex min-h-9 items-center justify-center gap-1.5"
                >
                  <Icon className="size-3.5" aria-hidden="true" />
                  {label}
                  {key === 'in' && unread > 0 && <span className="tabular-nums text-[var(--signal-strong)]">{unread.toLocaleString('fa-IR')}</span>}
                </button>
              ))}
            </div>
            {mailboxes.length > 1 && (
              <div className="no-scrollbar flex gap-1.5 overflow-x-auto" role="group" aria-label="صندوق">
                {['', ...mailboxes].map((mailbox) => (
                  <button
                    key={mailbox || 'all'}
                    type="button"
                    aria-pressed={mailboxFilter === mailbox}
                    onClick={() => setMailboxFilter(mailbox)}
                    className={cn(
                      'inline-flex min-h-8 shrink-0 items-center rounded-full border px-3 text-[12px] font-medium transition-colors',
                      mailboxFilter === mailbox
                        ? 'border-[#111] bg-[#111] text-white'
                        : 'border-black/[0.09] bg-white text-[var(--text-secondary)] hover:text-[var(--text-primary)]',
                    )}
                  >
                    {mailbox ? <bdi dir="ltr">{mailbox}</bdi> : 'همه'}
                  </button>
                ))}
              </div>
            )}
            <label className="flex h-10 items-center gap-2 rounded-xl bg-[var(--bg-muted)] px-3 text-[var(--text-muted)] focus-within:ring-2 focus-within:ring-[var(--focus-field-halo)]">
              <Search className="size-4 shrink-0" aria-hidden="true" />
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="جست‌وجو در فرستنده، موضوع و متن"
                aria-label="جست‌وجو در ایمیل‌ها"
                className="h-full min-w-0 flex-1 bg-transparent text-[16px] text-[var(--text-primary)] outline-none placeholder:text-[var(--text-hint)] md:text-[14px]"
              />
              {query && (
                <button type="button" onClick={() => setQuery('')} aria-label="پاک کردن جست‌وجو" className="grid size-7 place-items-center rounded-full hover:bg-black/[0.06]">
                  <X className="size-3.5" />
                </button>
              )}
            </label>
          </div>

          <ul className="admin-scroll min-h-0 flex-1 divide-y divide-[var(--border-subtle)] border-t border-[var(--border-subtle)] md:overflow-y-auto">
            {items.map((item) => {
              const active = item.id === selectedId
              const who = parseAddress(folder === 'in' ? item.from : item.to[0] ?? '')
              const isUnread = item.direction === 'in' && !item.readAt
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => void open(item.id)}
                    aria-current={active ? 'true' : undefined}
                    className={cn(
                      'relative flex w-full items-start gap-3 px-4 py-3 text-start transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--focus-ring)]',
                      active ? 'md:bg-[var(--signal-soft)]' : 'hover:bg-[var(--bg-surface)]',
                    )}
                  >
                    {isUnread && <span className="absolute start-1.5 top-[1.35rem] size-2 rounded-full bg-[var(--signal)]" aria-label="خوانده‌نشده" />}
                    <span className="grid size-10 shrink-0 place-items-center rounded-full text-[15px] font-bold text-white" style={{ background: toneOf(who.address) }} aria-hidden="true">
                      {initialOf(who.name)}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-baseline gap-2">
                        <bdi className={cn('min-w-0 flex-1 truncate text-[14px]', isUnread ? 'font-bold text-[var(--text-primary)]' : 'font-semibold text-[var(--text-secondary)]')}>
                          {folder === 'out' && <span className="font-normal text-[var(--text-muted)]">به </span>}
                          {who.name}
                        </bdi>
                        <time className={cn('shrink-0 text-[12px] tabular-nums', isUnread ? 'font-bold text-[var(--signal-strong)]' : 'text-[var(--text-muted)]')}>{shortWhen(item.receivedAt, now)}</time>
                      </span>
                      <span className={cn('mt-0.5 block truncate text-[13px]', isUnread ? 'font-bold text-[var(--text-primary)]' : 'text-[var(--text-primary)]')} dir="auto">
                        {item.subject}
                      </span>
                      <span className="mt-0.5 flex items-center gap-1.5 text-[13px] text-[var(--text-muted)]">
                        <span className="min-w-0 flex-1 truncate" dir="auto">{item.preview}</span>
                        {item.attachments.length > 0 && <Paperclip className="size-3.5 shrink-0" aria-label="پیوست دارد" />}
                        {item.repliedAt && <Reply className="size-3.5 shrink-0 text-[var(--ok)]" aria-label="پاسخ داده شده" />}
                      </span>
                      {mailboxes.length > 1 && !mailboxFilter && (
                        <span dir="ltr" className="mt-1.5 inline-block rounded-md bg-[var(--bg-muted)] px-1.5 py-0.5 text-[12px] text-[var(--text-muted)]">{item.mailbox}</span>
                      )}
                    </span>
                  </button>
                </li>
              )
            })}
            {!items.length && (
              <li className="px-6 py-16 text-center">
                <span className="mx-auto grid size-12 place-items-center rounded-2xl bg-[var(--bg-muted)] text-[var(--text-muted)]">
                  {query ? <Search className="size-5" /> : folder === 'in' ? <Inbox className="size-5" /> : <Send className="size-5" />}
                </span>
                <p className="mt-3 text-[14px] font-bold text-[var(--text-primary)]">
                  {query ? 'چیزی پیدا نشد' : folder === 'in' ? 'صندوق ورودی خالی است' : 'هنوز ایمیلی نفرستاده‌اید'}
                </p>
                <p className="mt-1 text-[13px] text-[var(--text-muted)]">
                  {query ? 'کلمهٔ دیگری را امتحان کنید.' : folder === 'in' ? <>پیام‌های <bdi dir="ltr">{mailboxes.join('، ')}</bdi> اینجا می‌آیند.</> : 'ایمیل‌هایی که از پنل می‌فرستید اینجا می‌مانند.'}
                </p>
              </li>
            )}
          </ul>
        </section>

        {/* Reader: a pane on desktop, a full screen on phones */}
        <section
          aria-label="متن ایمیل"
          className={cn(
            'min-w-0 flex-1 flex-col bg-white',
            mobileOpen ? 'fixed inset-0 z-[60] flex md:static md:z-auto' : 'hidden md:flex',
          )}
        >
          {selected ? (
            <MailReader
              key={selected.id}
              item={selected}
              onBack={() => setMobileOpen(false)}
              onMarkUnread={() => void markUnread(selected.id)}
              onReplied={onReplied}
            />
          ) : (
            <div className="grid flex-1 place-items-center p-8 text-center">
              <div>
                <span className="mx-auto grid size-14 place-items-center rounded-2xl bg-[var(--bg-muted)] text-[var(--text-muted)]">
                  <Mail className="size-6" />
                </span>
                <p className="mt-3 text-[14px] font-semibold text-[var(--text-muted)]">یک ایمیل را برای خواندن انتخاب کنید.</p>
              </div>
            </div>
          )}
        </section>
      </div>

      {flash && (
        <div role="status" className="fixed inset-x-0 bottom-[calc(6rem+env(safe-area-inset-bottom))] z-[90] mx-auto w-fit max-w-[calc(100vw-2rem)] rounded-full bg-[#111] px-4 py-2.5 text-[13px] font-semibold text-white shadow-[var(--elev-2)] md:bottom-8">
          <Check className="me-1.5 inline size-4 text-emerald-400" />
          {flash}
        </div>
      )}

      <AdminMailCompose
        open={composeOpen}
        onClose={() => setComposeOpen(false)}
        mailboxes={mailboxes}
        onSent={(sent) => {
          setItems((current) => [sent, ...current])
          setComposeOpen(false)
          setFolder('out')
          setSelectedId(sent.id)
          setFlash('ایمیل ارسال شد.')
        }}
      />
    </div>
  )
}

function MailReader({
  item,
  onBack,
  onMarkUnread,
  onReplied,
}: {
  item: AdminMailboxItem
  onBack: () => void
  onMarkUnread: () => void
  onReplied: (id: string, text: string, files: File[]) => void
}) {
  const sender = parseAddress(item.from)
  const replyRef = useRef<HTMLTextAreaElement>(null)
  const incoming = item.direction === 'in'

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header className="flex shrink-0 items-center gap-1 border-b border-[var(--border-subtle)] px-2 pb-2 pt-[max(0.5rem,env(safe-area-inset-top))] md:px-4 md:py-2.5">
        <button type="button" onClick={onBack} aria-label="بازگشت به فهرست" className="grid size-11 shrink-0 place-items-center rounded-full hover:bg-black/[0.05] md:hidden">
          <ArrowRight className="size-5" />
        </button>
        <span className="min-w-0 flex-1" />
        {incoming && (
          <>
            <button type="button" onClick={() => replyRef.current?.focus()} className="inline-flex min-h-10 items-center gap-1.5 rounded-xl px-3 text-[13px] font-semibold text-[var(--text-secondary)] hover:bg-black/[0.05] hover:text-[var(--text-primary)]">
              <Reply className="size-4" /> پاسخ
            </button>
            <button type="button" onClick={onMarkUnread} title="علامت خوانده‌نشده" aria-label="علامت خوانده‌نشده" className="grid size-10 place-items-center rounded-xl text-[var(--text-secondary)] hover:bg-black/[0.05] hover:text-[var(--text-primary)]">
              <MailOpen className="size-4" />
            </button>
          </>
        )}
      </header>

      <div className="admin-scroll min-h-0 flex-1 overflow-y-auto overscroll-contain">
        <div className="mx-auto max-w-3xl px-4 py-5 md:px-8 md:py-7">
          <h2 className="break-words text-[20px] font-bold leading-8 text-[var(--text-primary)]" dir="auto">{item.subject}</h2>
          <div className="mt-4 flex items-start gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-full text-[15px] font-bold text-white" style={{ background: toneOf(sender.address) }} aria-hidden="true">
              {initialOf(sender.name)}
            </span>
            <div className="min-w-0 flex-1 text-[13px]">
              <p className="flex flex-wrap items-baseline gap-x-2">
                <bdi className="text-[14px] font-bold text-[var(--text-primary)]">{sender.name}</bdi>
                <bdi dir="ltr" className="text-[var(--text-muted)]">{sender.address}</bdi>
              </p>
              <p className="mt-0.5 text-[var(--text-muted)]">
                به <bdi dir="ltr">{item.to.map((to) => parseAddress(to).address).join(', ')}</bdi>
              </p>
              <time className="mt-0.5 block text-[12px] text-[var(--text-muted)] sm:hidden" dateTime={item.receivedAt}>{faFull.format(new Date(item.receivedAt))}</time>
            </div>
            <time className="hidden shrink-0 pt-0.5 text-[12px] text-[var(--text-muted)] sm:block" dateTime={item.receivedAt}>{faFull.format(new Date(item.receivedAt))}</time>
          </div>

          <div className="mt-6">
            {item.html ? <HtmlBody html={item.html} /> : (
              <div className="whitespace-pre-wrap break-words text-[15px] leading-8 text-[var(--text-primary)]" dir="auto">{item.text || item.preview}</div>
            )}
          </div>

          {item.attachments.length > 0 && (
            <div className="mt-6">
              <p className="mb-2 flex items-center gap-1.5 text-[13px] font-bold text-[var(--text-secondary)]">
                <Paperclip className="size-3.5" /> {item.attachments.length.toLocaleString('fa-IR')} پیوست
              </p>
              <ul className="grid gap-2 sm:grid-cols-2">
                {item.attachments.map((file, index) => {
                  const Icon = file.contentType?.startsWith('image/') ? ImageIcon : FileText
                  const body = (
                    <>
                      <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-[var(--bg-muted)] text-[var(--text-secondary)]"><Icon className="size-4" /></span>
                      <span className="min-w-0 flex-1">
                        <bdi dir="ltr" className="block truncate text-[13px] font-semibold text-[var(--text-primary)]">{file.filename}</bdi>
                        <span dir="ltr" className="block text-[12px] text-[var(--text-muted)]">{formatSize(file.size) || file.contentType || ''}</span>
                      </span>
                    </>
                  )
                  return (
                    <li key={`${file.filename}-${index}`}>
                      {incoming && file.id ? (
                        <a href={`/api/admin/mail/${item.id}/attachments/${file.id}`} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2.5 rounded-xl border border-black/[0.08] p-2 transition-colors hover:border-[var(--signal-border)] hover:bg-[var(--signal-soft)]">
                          {body}
                        </a>
                      ) : (
                        <div className="flex items-center gap-2.5 rounded-xl border border-black/[0.08] p-2">{body}</div>
                      )}
                    </li>
                  )
                })}
              </ul>
            </div>
          )}

          {item.replyText && (
            <div className="mt-6 rounded-2xl border border-emerald-200 bg-emerald-50/70 px-4 py-3">
              <p className="flex items-center gap-1.5 text-[12px] font-bold text-emerald-800">
                <Reply className="size-3.5" /> پاسخ شما
                {item.repliedAt && <span className="font-normal text-emerald-800/70">· {faFull.format(new Date(item.repliedAt))}</span>}
              </p>
              <p className="mt-2 whitespace-pre-wrap text-[14px] leading-7 text-emerald-950/80" dir="auto">{item.replyText}</p>
            </div>
          )}
        </div>
      </div>

      {incoming && <ReplyBox item={item} inputRef={replyRef} onReplied={onReplied} />}
    </div>
  )
}

/** A received mail's HTML in a sandboxed frame: no scripts, links open outside, remote images on request. */
function HtmlBody({ html }: { html: string }) {
  const ref = useRef<HTMLIFrameElement>(null)
  const [height, setHeight] = useState(200)
  const remote = /<img[^>]+src\s*=\s*["']?https?:/i.test(html)
  const [images, setImages] = useState(false)
  const doc = useMemo(
    () => `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data: cid:${images ? ' https: http:' : ''}; style-src 'unsafe-inline'; font-src data:"><base target="_blank"><style>html,body{margin:0;padding:0;background:#fff}body{font:15px/1.8 Vazirmatn,Tahoma,system-ui,sans-serif;color:#1c1917;overflow-wrap:anywhere}img{max-width:100%;height:auto}table{max-width:100%!important}a{color:#4c2fd0}pre{white-space:pre-wrap}</style></head><body dir="auto">${html}</body></html>`,
    [html, images],
  )
  const measure = useCallback(() => {
    const body = ref.current?.contentDocument?.documentElement
    if (body) setHeight(Math.max(120, Math.ceil(body.scrollHeight)))
  }, [])
  useEffect(() => {
    const frame = ref.current
    if (!frame) return
    let observer: ResizeObserver | null = null
    const onLoad = () => {
      measure()
      const root = frame.contentDocument?.documentElement
      if (root && typeof ResizeObserver !== 'undefined') {
        observer = new ResizeObserver(measure)
        observer.observe(root)
      }
    }
    frame.addEventListener('load', onLoad)
    return () => {
      frame.removeEventListener('load', onLoad)
      observer?.disconnect()
    }
  }, [doc, measure])
  return (
    <div>
      {remote && !images && (
        <div className="mb-3 flex items-center gap-2 rounded-xl bg-[var(--bg-surface)] px-3 py-2 text-[13px] text-[var(--text-muted)]">
          <ImageIcon className="size-4 shrink-0" />
          <span className="min-w-0 flex-1">تصاویر بیرونی برای حفظ حریم خصوصی نمایش داده نشد.</span>
          <button type="button" onClick={() => setImages(true)} className="shrink-0 font-bold text-[var(--signal-strong)]">نمایش</button>
        </div>
      )}
      <iframe
        ref={ref}
        title="متن ایمیل"
        srcDoc={doc}
        sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox"
        referrerPolicy="no-referrer"
        className="block w-full border-0"
        style={{ height }}
      />
    </div>
  )
}

function ReplyBox({
  item,
  inputRef,
  onReplied,
}: {
  item: AdminMailboxItem
  inputRef: React.RefObject<HTMLTextAreaElement | null>
  onReplied: (id: string, text: string, files: File[]) => void
}) {
  const [text, setText] = useState('')
  const [files, setFiles] = useState<File[]>([])
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const total = files.reduce((sum, file) => sum + file.size, 0)
  const tooLarge = total > MAX_REPLY_BYTES
  const to = parseAddress(item.from)

  async function send() {
    if (sending || !text.trim() || tooLarge) return
    setSending(true)
    setError(null)
    try {
      let response: Response
      if (files.length) {
        const body = new FormData()
        body.set('text', text)
        files.forEach((file) => body.append('files', file))
        response = await fetch(`/api/admin/mail/${item.id}/reply`, { method: 'POST', body })
      } else {
        response = await fetch(`/api/admin/mail/${item.id}/reply`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text }),
        })
      }
      if (!response.ok) throw new Error(String(response.status))
      onReplied(item.id, text.trim(), files)
      setText('')
      setFiles([])
      if (inputRef.current) inputRef.current.style.height = 'auto'
    } catch (e) {
      setError(e instanceof Error && e.message === '413' ? 'حجم پیوست‌ها بیش از ۲۰ مگابایت است.' : 'پاسخ ارسال نشد؛ تنظیمات Resend را بررسی کنید.')
    } finally {
      setSending(false)
    }
  }

  return (
    <div className="shrink-0 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 md:px-6 md:pb-4">
      <div className="mx-auto max-w-3xl">
        <p className="mb-1.5 truncate px-1 text-[12px] text-[var(--text-muted)]">
          پاسخ به <bdi className="font-semibold text-[var(--text-secondary)]">{to.name}</bdi> از <bdi dir="ltr">{item.mailbox}</bdi>
        </p>
        <div className="rounded-2xl border border-black/[0.09] bg-white p-1.5 transition-shadow focus-within:shadow-[0_0_0_1.5px_var(--focus-ring)]">
          <textarea
            ref={inputRef}
            value={text}
            onChange={(event) => {
              setText(event.target.value)
              event.target.style.height = 'auto'
              event.target.style.height = `${Math.min(event.target.scrollHeight, 220)}px`
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
                event.preventDefault()
                void send()
              }
            }}
            rows={2}
            maxLength={10_000}
            dir="auto"
            placeholder="پاسخ را بنویسید…"
            aria-label="متن پاسخ"
            className="block max-h-56 min-h-14 w-full resize-none bg-transparent px-2.5 py-2 text-[16px] leading-7 outline-none placeholder:text-[var(--text-hint)] md:text-[15px]"
          />
          {files.length > 0 && (
            <ul className="flex flex-wrap gap-1.5 px-1.5 pb-1.5">
              {files.map((file, index) => (
                <li key={`${file.name}-${index}`} className="inline-flex max-w-full items-center gap-1.5 rounded-lg bg-[var(--bg-muted)] py-1 pe-1 ps-2.5 text-[12px]">
                  <bdi dir="ltr" className="max-w-[12rem] truncate">{file.name}</bdi>
                  <span dir="ltr" className="text-[var(--text-muted)]">{formatSize(file.size)}</span>
                  <button type="button" aria-label={`حذف ${file.name}`} onClick={() => setFiles((current) => current.filter((_, i) => i !== index))} className="grid size-6 place-items-center rounded-md hover:bg-black/[0.06]">
                    <X className="size-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <div className="flex items-center gap-1 border-t border-[var(--border-subtle)] px-1 pt-1.5">
            <button type="button" onClick={() => fileInput.current?.click()} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2.5 text-[13px] font-semibold text-[var(--text-secondary)] hover:bg-black/[0.05]">
              <Paperclip className="size-4" /> پیوست
            </button>
            <input
              ref={fileInput}
              type="file"
              multiple
              hidden
              onChange={(event) => {
                const picked = Array.from(event.target.files ?? [])
                setFiles((current) => [...current, ...picked].slice(0, 10))
                event.target.value = ''
              }}
            />
            <span className={cn('min-w-0 flex-1 truncate text-[12px]', error || tooLarge ? 'text-[var(--danger-ink)]' : 'text-[var(--text-hint)]')} role={error ? 'alert' : undefined}>
              {error ?? (tooLarge ? 'حجم پیوست‌ها بیش از ۲۰ مگابایت است.' : <span className="hidden md:inline">Ctrl + Enter برای ارسال</span>)}
            </span>
            <button
              type="button"
              onClick={() => void send()}
              disabled={sending || !text.trim() || tooLarge}
              className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-xl bg-[#111] px-4 text-[13px] font-bold text-white transition-opacity disabled:opacity-40"
            >
              {sending ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
              {sending ? 'در حال ارسال…' : 'ارسال پاسخ'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
