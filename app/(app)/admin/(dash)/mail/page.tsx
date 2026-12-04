import { AlertTriangle } from '@/components/ui/icons'
import { prisma } from '@/lib/prisma'
import { ADMIN_MAILBOX_ADDRESSES, mailboxOf } from '@/lib/email/admin-mailbox'
import { AdminMailbox, type AdminMailAttachmentMeta, type AdminMailboxItem } from '@/components/admin/admin-mailbox'

export const dynamic = 'force-dynamic'

/** Resend's stored attachment metadata → what the reader shows. */
function attachmentsOf(value: unknown): AdminMailAttachmentMeta[] {
  if (!Array.isArray(value)) return []
  return value.flatMap((raw): AdminMailAttachmentMeta[] => {
    if (!raw || typeof raw !== 'object') return []
    const row = raw as Record<string, unknown>
    // Inline images are part of the HTML body, not files to open.
    if (row.content_disposition === 'inline' && row.content_id) return []
    const filename = typeof row.filename === 'string' && row.filename ? row.filename : 'attachment'
    return [{
      id: typeof row.id === 'string' ? row.id : null,
      filename,
      size: typeof row.size === 'number' ? row.size : null,
      contentType: typeof row.content_type === 'string' ? row.content_type : null,
    }]
  })
}

export default async function AdminMailPage() {
  const mailboxReady = Boolean(
    process.env.RESEND_API_KEY &&
    process.env.RESEND_WEBHOOK_SECRET &&
    (process.env.ADMIN_MAIL_FORWARD_TO || process.env.ALERT_EMAIL),
  )
  const rows = await prisma.adminMailboxMessage.findMany({
    orderBy: { receivedAt: 'desc' },
    take: 120,
  })
  const items: AdminMailboxItem[] = rows.map((row) => {
    const direction = row.direction === 'out' ? 'out' : 'in'
    return {
      id: row.id,
      direction,
      from: row.from,
      to: row.to,
      subject: row.subject,
      text: row.text,
      html: row.html,
      preview: row.preview,
      receivedAt: row.receivedAt.toISOString(),
      readAt: row.readAt?.toISOString() ?? null,
      repliedAt: row.repliedAt?.toISOString() ?? null,
      replyText: row.replyText,
      attachments: attachmentsOf(row.attachments),
      // A sent copy belongs to the mailbox it was sent from.
      mailbox: direction === 'out' ? row.from : mailboxOf(row.to),
    }
  })

  return (
    <div className="space-y-3">
      {!mailboxReady && (
        <div className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-amber-950">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
          <div>
            <p className="text-[13px] font-bold">دریافت ایمیل هنوز فعال نشده است</p>
            <p className="mt-1 text-[13px] leading-6 text-amber-900">رکوردهای DNS و تنظیمات Resend را کامل کنید؛ پس از آن پیام‌ها خودکار اینجا می‌آیند و به ایمیل شخصی شما فوروارد می‌شوند.</p>
          </div>
        </div>
      )}
      <AdminMailbox initialItems={items} mailboxes={ADMIN_MAILBOX_ADDRESSES} />
    </div>
  )
}
