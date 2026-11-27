import type { ChannelType, Prisma } from '@prisma/client'
import { contactPhoneLookupVariants } from '@/lib/phone'
import { readContactAddress } from '@/lib/crm/contact-address'
import { prisma } from '@/lib/prisma'
import { getCurrentUser } from '@/lib/session'
import { searchVariants } from '@/lib/search/persian'
import { AUDIENCE_WHERE, CUSTOMER_WHERE } from '@/lib/crm/customer'

export const dynamic = 'force-dynamic'

const STAGES = new Set(['lead', 'qualified', 'customer', 'lost'])
const CHANNEL_FIELD: Partial<Record<ChannelType, keyof Prisma.ContactWhereInput>> = {
  TELEGRAM: 'telegramId',
  WHATSAPP: 'whatsappId',
  INSTAGRAM: 'instagramId',
  RUBIKA: 'rubikaId',
  BALE: 'baleId',
}

function csvCell(value: unknown) {
  let text = value == null ? '' : String(value)
  // Prevent spreadsheet applications from interpreting user-controlled cells
  // as formulas when the exported file is opened.
  if (/^[\t\r ]*[=+\-@]/.test(text)) text = `'${text}`
  return `"${text.replaceAll('"', '""')}"`
}

export async function GET(request: Request) {
  const user = await getCurrentUser()
  if (!user) {
    return Response.json({ error: 'UNAUTHORIZED' }, { status: 401 })
  }

  const params = new URL(request.url).searchParams
  const query = params.get('q')?.trim().slice(0, 120) ?? ''
  const requestedStage = params.get('stage') ?? ''
  const stage = STAGES.has(requestedStage) ? requestedStage : ''
  const requestedChannel = params.get('channel') as ChannelType | null
  const channelField = requestedChannel
    ? CHANNEL_FIELD[requestedChannel]
    : undefined
  const tag = params.get('tag')?.trim().slice(0, 40) ?? ''
  const phoneVariants = contactPhoneLookupVariants(query)
  const selectedIds = (params.get('ids') ?? '')
    .split(',')
    .map((id) => id.trim())
    .filter((id) => id.length > 0 && id.length <= 64)
    .slice(0, 5000)
  const view = params.get('view')
  const fileLabel = view === 'audience' ? 'audience' : view === 'all' ? 'contacts' : 'customers'

  const where: Prisma.ContactWhereInput = {
    workspaceId: user.workspaceId,
    // Which list: customers (default), the audience (?view=audience), or both (?view=all).
    ...(view === 'audience' ? AUDIENCE_WHERE : view === 'all' ? {} : CUSTOMER_WHERE),
    ...(stage ? { stage } : {}),
    ...(tag ? { tags: { has: tag } } : {}),
    ...(channelField ? { [channelField]: { not: null } } : {}),
    ...(query
      ? {
          OR: searchVariants(query).flatMap((term): Prisma.ContactWhereInput[] => [
            { name: { contains: term, mode: 'insensitive' } },
            { phone: { contains: term } },
            ...(phoneVariants.length ? [{ phone: { in: phoneVariants } }] : []),
            { telegramUsername: { contains: term, mode: 'insensitive' } },
            { baleUsername: { contains: term, mode: 'insensitive' } },
            { rubikaUsername: { contains: term, mode: 'insensitive' } },
            { whatsappName: { contains: term, mode: 'insensitive' } },
            { instagramUsername: { contains: term, mode: 'insensitive' } },
            { tags: { has: term } },
          ]),
        }
      : {}),
  }

  const encoder = new TextEncoder()
  let cursor: string | undefined
  let headerSent = false

  const stream = new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        if (!headerSent) {
          controller.enqueue(
            encoder.encode(
              `\uFEFF${[
                'ID',
                'Name',
                'Phone',
                'Stage',
                'Tags',
                'Channels',
                'Messaging consent',
                'Last activity',
                'Created at',
                'Notes',
                'City',
                'Address',
                'Postal code',
              ].map(csvCell).join(',')}\r\n`,
            ),
          )
          headerSent = true
        }

        const rows = await prisma.contact.findMany({
          // A picked selection (?ids=a,b,c) exports exactly those rows, still
          // only within this workspace; list filters do not apply to it.
          where: selectedIds.length ? { workspaceId: user.workspaceId, id: { in: selectedIds } } : where,
          orderBy: { id: 'asc' },
          take: 1000,
          ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
          select: {
            id: true,
            name: true,
            phone: true,
            stage: true,
            tags: true,
            notes: true,
            marketingOptIn: true,
            createdAt: true,
            updatedAt: true,
            lastActivityAt: true,
            metadata: true,
            telegramId: true,
            whatsappId: true,
            instagramId: true,
            rubikaId: true,
            baleId: true,
          },
        })

        if (rows.length === 0) {
          controller.close()
          return
        }

        const body = rows
          .map((contact) => {
            const channels = [
              contact.telegramId && 'Telegram',
              contact.whatsappId && 'WhatsApp',
              contact.instagramId && 'Instagram',
              contact.rubikaId && 'Rubika',
              contact.baleId && 'Bale',
            ].filter(Boolean)
            const address = readContactAddress(contact.metadata)
            return [
              contact.id,
              contact.name,
              contact.phone,
              contact.stage,
              contact.tags.join(' | '),
              channels.join(' | '),
              contact.marketingOptIn ? 'Yes' : 'No',
              (contact.lastActivityAt ?? contact.updatedAt).toISOString(),
              contact.createdAt.toISOString(),
              contact.notes,
              address?.city,
              address?.address,
              address?.postalCode,
            ].map(csvCell).join(',')
          })
          .join('\r\n')

        controller.enqueue(encoder.encode(`${body}\r\n`))
        cursor = rows.at(-1)?.id
        if (rows.length < 1000) controller.close()
      } catch (error) {
        console.error('Failed to export contacts', {
          workspaceId: user.workspaceId,
          error,
        })
        controller.error(error)
      }
    },
  })

  const date = new Date().toISOString().slice(0, 10)
  return new Response(stream, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="vigent-${fileLabel}-${date}.csv"`,
      'Cache-Control': 'private, no-store, max-age=0',
      'X-Content-Type-Options': 'nosniff',
    },
  })
}
