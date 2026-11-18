import { NextResponse } from 'next/server'
import { isAdminAuthedRequest } from '@/lib/admin/auth'
import { prisma } from '@/lib/prisma'
import { getResendClient } from '@/lib/email/resend'

type Params = { params: Promise<{ messageId: string; attachmentId: string }> }

/**
 * Opens one attachment of a received mail. Resend keeps the file; this asks
 * it for a short-lived signed link and redirects there.
 */
export async function GET(req: Request, props: Params) {
  if (!(await isAdminAuthedRequest(req))) {
    return NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401 })
  }
  const { messageId, attachmentId } = await props.params
  if (!/^[\w-]{4,120}$/.test(attachmentId)) return NextResponse.json({ error: 'INVALID' }, { status: 400 })
  const message = await prisma.adminMailboxMessage.findUnique({
    where: { id: messageId },
    select: { providerEmailId: true, direction: true },
  })
  if (!message || message.direction !== 'in') return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 })
  const resend = getResendClient()
  if (!resend) return NextResponse.json({ error: 'RESEND_NOT_CONFIGURED' }, { status: 503 })
  const { data, error } = await resend.emails.receiving.attachments.get({ emailId: message.providerEmailId, id: attachmentId })
  if (error || !data?.download_url) {
    console.error('[admin-mailbox] attachment lookup failed:', error)
    return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 })
  }
  return NextResponse.redirect(data.download_url, 302)
}
