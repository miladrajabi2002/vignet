'use client'

import { AnimatePresence } from 'framer-motion'
import { useRef, useState } from 'react'
import { Loader2, Paperclip, Send, X } from '@/components/ui/icons'
import { SideSheet } from '@/components/ui/side-sheet'
import { cn } from '@/lib/utils'
import type { AdminMailboxItem } from '@/components/admin/admin-mailbox'

const MAX_BYTES = 20 * 1024 * 1024

function formatSize(bytes: number): string {
  return bytes >= 1024 * 1024
    ? `${(bytes / 1024 / 1024).toFixed(1)} MB`
    : `${Math.max(1, Math.round(bytes / 1024))} KB`
}

/** A new mail from one of our mailboxes: a drawer on desktop, a tall sheet on phones. */
export function AdminMailCompose({
  open,
  onClose,
  mailboxes,
  onSent,
}: {
  open: boolean
  onClose: () => void
  mailboxes: readonly string[]
  onSent: (sent: AdminMailboxItem) => void
}) {
  const [from, setFrom] = useState(mailboxes[0] ?? '')
  const [to, setTo] = useState('')
  const [subject, setSubject] = useState('')
  const [text, setText] = useState('')
  const [files, setFiles] = useState<File[]>([])
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)

  const total = files.reduce((sum, file) => sum + file.size, 0)
  const tooLarge = total > MAX_BYTES
  // The server splits and checks the addresses; here a non-empty field is enough.
  const recipients = to.replaceAll('،', ',').replaceAll(';', ',').split(',').map((part) => part.trim()).filter(Boolean)
  const ready = recipients.length > 0 && subject.trim() && text.trim() && !tooLarge

  async function submit(event?: React.FormEvent) {
    event?.preventDefault()
    if (sending || !ready) return
    setSending(true)
    setError(null)
    try {
      const body = new FormData()
      body.set('from', from)
      body.set('to', to)
      body.set('subject', subject)
      body.set('text', text)
      files.forEach((file) => body.append('files', file))
      const response = await fetch('/api/admin/mail/send', { method: 'POST', body })
      if (!response.ok) throw new Error(String(response.status))
      const now = new Date().toISOString()
      onSent({
        id: `sent-${Date.now()}`,
        direction: 'out',
        from,
        to: recipients,
        subject: subject.trim(),
        text: text.trim(),
        html: null,
        preview: text.trim().slice(0, 180),
        receivedAt: now,
        readAt: now,
        repliedAt: null,
        replyText: null,
        attachments: files.map((file) => ({ id: null, filename: file.name, size: file.size, contentType: file.type || null })),
        mailbox: from,
      })
      setTo('')
      setSubject('')
      setText('')
      setFiles([])
    } catch (e) {
      const status = e instanceof Error ? e.message : ''
      setError(status === '413' ? 'حجم پیوست‌ها بیش از ۲۰ مگابایت است.' : status === '400' ? 'نشانی گیرنده درست نیست.' : 'ایمیل ارسال نشد؛ تنظیمات Resend را بررسی کنید.')
    } finally {
      setSending(false)
    }
  }


  return (
    <AnimatePresence>
      {open && (
    <SideSheet
      title="ایمیل تازه"
      onClose={onClose}
      footer={
        <div className="flex items-center gap-2">
          <span className={cn('min-w-0 flex-1 text-[12px]', error ? 'text-[var(--danger-ink)]' : 'text-[var(--text-hint)]')} role={error ? 'alert' : undefined}>
            {error ?? <span className="hidden md:inline">Ctrl + Enter برای ارسال</span>}
          </span>
          <button
            type="submit"
            form="admin-mail-compose"
            disabled={sending || !ready}
            className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl bg-[#111] px-5 text-[15px] font-bold text-white transition-opacity disabled:opacity-40"
          >
            {sending ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
            {sending ? 'در حال ارسال…' : 'ارسال'}
          </button>
        </div>
      }
    >
      <form
        id="admin-mail-compose"
        onSubmit={submit}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
            event.preventDefault()
            void submit()
          }
        }}
        className="space-y-4"
      >
        {mailboxes.length > 1 ? (
          <div>
            <p className="ui-field-label">ارسال از</p>
            <div role="radiogroup" aria-label="ارسال از" className="ui-seg ui-seg-solid grid text-[13px]" style={{ gridTemplateColumns: `repeat(${mailboxes.length}, minmax(0, 1fr))` }}>
              {mailboxes.map((address) => (
                <button key={address} type="button" role="radio" aria-checked={from === address} data-active={from === address ? 'true' : undefined} onClick={() => setFrom(address)} className="ui-seg-tab min-h-9">
                  <bdi dir="ltr">{address}</bdi>
                </button>
              ))}
            </div>
          </div>
        ) : (
          <p className="text-[13px] text-[var(--text-muted)]">ارسال از <bdi dir="ltr" className="font-semibold text-[var(--text-secondary)]">{from}</bdi></p>
        )}

        <div>
          <label htmlFor="mail-to" className="ui-field-label">به</label>
          <input id="mail-to" required dir="ltr" inputMode="email" autoComplete="email" value={to} onChange={(event) => setTo(event.target.value)} placeholder="name@example.com" className="input text-[15px] md:text-sm" />
          <p className="mt-1 text-[12px] text-[var(--text-hint)]">چند گیرنده را با کاما جدا کنید.</p>
        </div>

        <div>
          <label htmlFor="mail-subject" className="ui-field-label">موضوع</label>
          <input id="mail-subject" required dir="auto" maxLength={240} value={subject} onChange={(event) => setSubject(event.target.value)} className="input text-[15px] md:text-sm" />
        </div>

        <div>
          <label htmlFor="mail-text" className="ui-field-label">متن</label>
          <textarea id="mail-text" required dir="auto" rows={10} maxLength={50_000} value={text} onChange={(event) => setText(event.target.value)} className="input min-h-56 resize-y text-[15px] leading-7 md:text-sm" />
        </div>

        <div>
          <button type="button" onClick={() => fileInput.current?.click()} className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-black/[0.09] bg-white px-3 text-[13px] font-semibold text-[var(--text-secondary)] hover:bg-[var(--bg-surface)]">
            <Paperclip className="size-4" /> افزودن پیوست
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
          {files.length > 0 && (
            <ul className="mt-2 space-y-1.5">
              {files.map((file, index) => (
                <li key={`${file.name}-${index}`} className="flex items-center gap-2 rounded-xl bg-[var(--bg-muted)] py-1.5 pe-1.5 ps-3 text-[13px]">
                  <bdi dir="ltr" className="min-w-0 flex-1 truncate">{file.name}</bdi>
                  <span dir="ltr" className="shrink-0 text-[12px] text-[var(--text-muted)]">{formatSize(file.size)}</span>
                  <button type="button" aria-label={`حذف ${file.name}`} onClick={() => setFiles((current) => current.filter((_, i) => i !== index))} className="grid size-7 shrink-0 place-items-center rounded-lg hover:bg-black/[0.06]">
                    <X className="size-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <p className={cn('mt-1.5 text-[12px]', tooLarge ? 'text-[var(--danger-ink)]' : 'text-[var(--text-hint)]')}>
            مجموع پیوست‌ها: <bdi dir="ltr">{formatSize(total)} / 20 MB</bdi>
          </p>
        </div>
      </form>
    </SideSheet>
      )}
    </AnimatePresence>
  )
}
