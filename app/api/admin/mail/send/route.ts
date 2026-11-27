import { NextResponse } from 'next/server'
import { isAdminAuthedRequest } from '@/lib/admin/auth'
import {
  ADMIN_MAIL_MAX_ATTACHMENT_BYTES,
  sendAdminMailboxEmail,
} from '@/lib/email/admin-mailbox'

export const runtime = 'nodejs'

export async function POST(req: Request) {
  if (!(await isAdminAuthedRequest(req))) {
    return NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401 })
  }
  const form = await req.formData().catch(() => null)
  if (!form) return NextResponse.json({ error: 'INVALID_MAIL' }, { status: 400 })

  const from = String(form.get('from') ?? '')
  const to = String(form.get('to') ?? '').replaceAll('،', ',').split(/[,\s;]+/).filter(Boolean).slice(0, 20)
  const subject = String(form.get('subject') ?? '').trim()
  const text = String(form.get('text') ?? '').trim()
  if (!to.length || !subject || !text || text.length > 50_000) {
    return NextResponse.json({ error: 'INVALID_MAIL' }, { status: 400 })
  }

  const files = form.getAll('files').filter((entry): entry is File => entry instanceof File && entry.size > 0)
  if (files.length > 10 || files.reduce((sum, file) => sum + file.size, 0) > ADMIN_MAIL_MAX_ATTACHMENT_BYTES) {
    return NextResponse.json({ error: 'ATTACHMENTS_TOO_LARGE' }, { status: 413 })
  }
  const attachments = await Promise.all(files.map(async (file) => ({
    filename: file.name.replace(/[\\/\r\n]+/g, '_').slice(0, 200) || 'attachment',
    content: Buffer.from(await file.arrayBuffer()),
  })))

  try {
    await sendAdminMailboxEmail({ from, to, subject, text, attachments })
    return NextResponse.json({ ok: true })
  } catch (error) {
    const code = error instanceof Error ? error.message : ''
    if (code === 'MAIL_SENDER_INVALID' || code === 'MAIL_RECIPIENT_INVALID') {
      return NextResponse.json({ error: 'INVALID_MAIL' }, { status: 400 })
    }
    console.error('[admin-mailbox] send failed:', error)
    return NextResponse.json({ error: 'SEND_FAILED' }, { status: 502 })
  }
}
