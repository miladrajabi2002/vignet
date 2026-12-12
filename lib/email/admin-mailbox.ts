import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { getResendClient } from '@/lib/email/resend'

/**
 * The platform's public mailboxes, all shown on the admin Mail page:
 * ADMIN_MAILBOX_ADDRESS is a comma-separated list (info@vigent.ir,
 * info@vigent.me). The first one is the primary address.
 */
export const ADMIN_MAILBOX_ADDRESSES: readonly string[] = (
  process.env.ADMIN_MAILBOX_ADDRESS || 'info@vigent.ir,info@vigent.me'
)
  .split(',')
  .map((address) => address.trim().toLowerCase())
  .filter(Boolean)

/** @deprecated the primary mailbox; use ADMIN_MAILBOX_ADDRESSES. */
export const ADMIN_MAILBOX_ADDRESS = ADMIN_MAILBOX_ADDRESSES[0] ?? 'info@vigent.ir'

const ADMIN_MAIL_FROM =
  process.env.ADMIN_MAIL_FROM || 'Vigent <info@vigent.ir>'

/** "Vigent <info@vigent.ir>" → "Vigent <info@vigent.me>" for a reply from that mailbox. */
function fromFor(mailbox: string): string {
  const name = ADMIN_MAIL_FROM.match(/^\s*([^<]+?)\s*</)?.[1] || 'Vigent'
  return `${name} <${mailbox}>`
}

/** Which of our mailboxes a message was sent to (the primary one if none matches). */
export function mailboxOf(recipients: string[] | null | undefined): string {
  for (const recipient of recipients ?? []) {
    const address = bareAddress(recipient)
    if (address && ADMIN_MAILBOX_ADDRESSES.includes(address)) return address
  }
  return ADMIN_MAILBOX_ADDRESS
}

export interface InboundEmailEventData {
  email_id: string
  created_at: string
  from: string
  to: string[]
  cc?: string[] | null
  message_id?: string | null
  subject?: string | null
  attachments?: unknown[]
}

function plainPreview(text: string | null | undefined, html: string | null | undefined): string {
  const source = text || html?.replace(/<[^>]*>/g, ' ') || ''
  return source
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 280)
}

function bareAddress(value: string): string | null {
  const bracketed = value.match(/<([^<>]+)>/)?.[1]
  const candidate = (bracketed || value).trim().toLowerCase()
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(candidate) ? candidate : null
}

export function isAdminMailboxRecipient(recipients: string[]): boolean {
  return recipients.some((recipient) => {
    const address = bareAddress(recipient)
    return address !== null && ADMIN_MAILBOX_ADDRESSES.includes(address)
  })
}

/** Persist one verified Resend inbound event and forward it to the owner's inbox. */
export async function ingestAdminMailboxEmail(
  event: InboundEmailEventData,
  webhookEventId: string,
): Promise<{ created: boolean; forwarded: boolean }> {
  const resend = getResendClient()
  if (!resend) throw new Error('RESEND_NOT_CONFIGURED')

  const { data: email, error } = await resend.emails.receiving.get(event.email_id)
  if (error || !email) throw new Error(`RESEND_RECEIVE_FAILED:${error?.message || 'unknown'}`)

  let created = false
  let stored = await prisma.adminMailboxMessage.findUnique({
    where: { providerEmailId: event.email_id },
  })

  if (!stored) {
    try {
      stored = await prisma.adminMailboxMessage.create({
        data: {
          providerEmailId: event.email_id,
          webhookEventId,
          messageId: email.message_id || event.message_id || null,
          from: email.from || event.from,
          to: email.to?.length ? email.to : event.to,
          cc: email.cc || event.cc || [],
          replyTo: email.reply_to || [],
          subject: (email.subject || event.subject || '(بدون موضوع)').replace(/[\r\n]+/g, ' ').slice(0, 240),
          text: email.text,
          html: email.html,
          preview: plainPreview(email.text, email.html) || 'پیام بدون متن',
          attachments: (email.attachments || event.attachments || []) as unknown as Prisma.InputJsonValue,
          receivedAt: new Date(email.created_at || event.created_at),
        },
      })
      created = true
    } catch (createError) {
      if (!(createError instanceof Prisma.PrismaClientKnownRequestError) || createError.code !== 'P2002') {
        throw createError
      }
      stored = await prisma.adminMailboxMessage.findUniqueOrThrow({
        where: { providerEmailId: event.email_id },
      })
    }
  }

  // New mail is only forwarded (the console lists sent mail only); it is not written into
  // the admin's own business workspace, where it mixed sales offers in with
  // that business's orders and handoffs.

  const forwardTo = (process.env.ADMIN_MAIL_FORWARD_TO || process.env.ALERT_EMAIL || '').trim()
  const forwardAddress = bareAddress(forwardTo)
  if (!forwardTo || (forwardAddress && ADMIN_MAILBOX_ADDRESSES.includes(forwardAddress)) || stored.forwardedAt) {
    return { created, forwarded: Boolean(stored.forwardedAt) }
  }

  const forwarded = await resend.emails.receiving.forward({
    emailId: event.email_id,
    to: forwardTo,
    from: fromFor(mailboxOf(stored.to)),
    passthrough: true,
  })
  if (forwarded.error) throw new Error(`RESEND_FORWARD_FAILED:${forwarded.error.message}`)

  await prisma.adminMailboxMessage.update({
    where: { id: stored.id },
    data: { forwardedAt: new Date() },
  })
  return { created, forwarded: true }
}

export async function replyToAdminMailboxMessage(
  id: string,
  replyText: string,
  attachments: AdminMailAttachment[] = [],
): Promise<void> {
  const resend = getResendClient()
  if (!resend) throw new Error('RESEND_NOT_CONFIGURED')
  const message = await prisma.adminMailboxMessage.findUnique({ where: { id } })
  if (!message) throw new Error('MAIL_NOT_FOUND')

  const recipient = bareAddress(message.replyTo[0] || message.from)
  if (!recipient) throw new Error('MAIL_RECIPIENT_INVALID')
  const subject = /^re:/i.test(message.subject) ? message.subject : `Re: ${message.subject}`
  const headers = message.messageId
    ? { 'In-Reply-To': message.messageId, References: message.messageId }
    : undefined
  const total = attachments.reduce((sum, file) => sum + file.content.length, 0)
  if (total > ADMIN_MAIL_MAX_ATTACHMENT_BYTES) throw new Error('MAIL_ATTACHMENTS_TOO_LARGE')
  // Answer from the mailbox the customer wrote to (info@vigent.me stays .me).
  const mailbox = mailboxOf(message.to)
  const { data, error } = await resend.emails.send({
    from: fromFor(mailbox),
    to: recipient,
    subject,
    text: replyText,
    headers,
    attachments: attachments.length
      ? attachments.map((file) => ({ filename: file.filename, content: file.content }))
      : undefined,
  })
  if (error || !data) throw new Error(`RESEND_REPLY_FAILED:${error?.message || 'unknown'}`)
  await recordSentMail({ providerEmailId: data.id, from: mailbox, to: [recipient], subject, text: replyText, attachments })

  await prisma.adminMailboxMessage.update({
    where: { id },
    data: {
      readAt: message.readAt || new Date(),
      repliedAt: new Date(),
      replyText,
      replyProviderEmailId: data.id,
    },
  })
}

/** Total attachment budget per outgoing mail (Resend's own cap is 40MB after Base64). */
export const ADMIN_MAIL_MAX_ATTACHMENT_BYTES = 20 * 1024 * 1024

export interface AdminMailAttachment {
  filename: string
  content: Buffer
}

/** Send a fresh mail from one of our mailboxes (optionally with attachments). */
export async function sendAdminMailboxEmail(input: {
  from: string
  to: string[]
  subject: string
  text: string
  attachments?: AdminMailAttachment[]
}): Promise<void> {
  const resend = getResendClient()
  if (!resend) throw new Error('RESEND_NOT_CONFIGURED')
  const from = input.from.trim().toLowerCase()
  if (!ADMIN_MAILBOX_ADDRESSES.includes(from)) throw new Error('MAIL_SENDER_INVALID')
  const to = input.to.map(bareAddress)
  if (!to.length || to.some((address) => !address)) throw new Error('MAIL_RECIPIENT_INVALID')
  const attachments = input.attachments ?? []
  const total = attachments.reduce((sum, file) => sum + file.content.length, 0)
  if (total > ADMIN_MAIL_MAX_ATTACHMENT_BYTES) throw new Error('MAIL_ATTACHMENTS_TOO_LARGE')

  const { data, error } = await resend.emails.send({
    from: fromFor(from),
    to: to as string[],
    subject: input.subject.replace(/[\r\n]+/g, ' ').slice(0, 240),
    text: input.text,
    attachments: attachments.length
      ? attachments.map((file) => ({ filename: file.filename, content: file.content }))
      : undefined,
  })
  if (error || !data) throw new Error(`RESEND_SEND_FAILED:${error?.message || 'unknown'}`)
  await recordSentMail({ providerEmailId: data.id, from, to: to as string[], subject: input.subject, text: input.text, attachments })
}

/**
 * Keeps a copy of what the panel sent («ارسال‌شده»). Never blocks the send:
 * the mail is already out, so a failed copy only logs.
 */
async function recordSentMail(input: {
  providerEmailId: string
  from: string
  to: string[]
  subject: string
  text: string
  attachments: AdminMailAttachment[]
}): Promise<void> {
  const now = new Date()
  try {
    await prisma.adminMailboxMessage.create({
    data: {
      providerEmailId: input.providerEmailId,
      from: input.from,
      to: input.to,
      subject: input.subject.replace(/[\r\n]+/g, ' ').slice(0, 240),
      text: input.text,
      preview: plainPreview(input.text, null) || '—',
      attachments: input.attachments.map((file) => ({ filename: file.filename, size: file.content.length })) as unknown as Prisma.InputJsonValue,
      receivedAt: now,
      readAt: now,
      direction: 'out',
    },
    })
  } catch (error) {
    console.error('[admin-mailbox] could not keep a sent copy:', error)
  }
}
