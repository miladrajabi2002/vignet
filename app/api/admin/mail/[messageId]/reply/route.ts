import { revalidatePath } from 'next/cache'
import { NextResponse } from 'next/server'
import { z } from 'zod'
import { isAdminAuthedRequest } from '@/lib/admin/auth'
import { ADMIN_MAIL_MAX_ATTACHMENT_BYTES, replyToAdminMailboxMessage } from '@/lib/email/admin-mailbox'

const schema = z.object({ text: z.string().trim().min(1).max(10_000) })

export const runtime = 'nodejs'
type Params = { params: Promise<{ messageId: string }> }

export async function POST(req: Request, props: Params) {
  if (!(await isAdminAuthedRequest(req))) {
    return NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401 })
  }
  // JSON (text only) or multipart (text + files).
  const multipart = (req.headers.get('content-type') ?? '').includes('multipart/form-data')
  const form = multipart ? await req.formData().catch(() => null) : null
  const input = schema.safeParse(multipart ? { text: form?.get('text') } : await req.json().catch(() => null))
  if (!input.success) {
    return NextResponse.json({ error: 'INVALID_REPLY' }, { status: 400 })
  }
  const files = (form?.getAll('files') ?? []).filter((entry): entry is File => entry instanceof File && entry.size > 0)
  if (files.length > 10 || files.reduce((sum, file) => sum + file.size, 0) > ADMIN_MAIL_MAX_ATTACHMENT_BYTES) {
    return NextResponse.json({ error: 'ATTACHMENTS_TOO_LARGE' }, { status: 413 })
  }
  const attachments = await Promise.all(files.map(async (file) => ({
    filename: file.name.replace(/[\\/\r\n]+/g, '_').slice(0, 200) || 'attachment',
    content: Buffer.from(await file.arrayBuffer()),
  })))
  const { messageId } = await props.params
  try {
    await replyToAdminMailboxMessage(messageId, input.data.text, attachments)
    revalidatePath('/admin/mail')
    revalidatePath('/admin', 'layout')
    return NextResponse.json({ ok: true })
  } catch (error) {
    console.error('[admin-mailbox] reply failed:', error)
    return NextResponse.json({ error: 'REPLY_FAILED' }, { status: 502 })
  }
}
