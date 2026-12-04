import { type Tx } from '@/lib/prisma'
import type { ChannelType, Prisma } from '@prisma/client'
import { withContactIdentityLocks } from '@/lib/crm/contact-identity-lock'
import {
  contactPhoneLookupVariants,
  normalizeContactPhone,
} from '@/lib/phone'
import { mergedMetadata } from '@/lib/crm/contact-metadata-merge'
import { cleanContactName } from '@/lib/crm/display'
import {
  assertWorkspaceResourceCapacity,
  getWorkspaceResourceLimit,
  WorkspaceResourceLimitError,
} from '@/lib/billing/entitlements'

type MessengerType = Extract<
  ChannelType,
  'TELEGRAM' | 'BALE' | 'RUBIKA' | 'WHATSAPP' | 'INSTAGRAM'
>

type ContactRow = Awaited<ReturnType<typeof readContactRows>>[number]

function channelIdField(type: MessengerType) {
  switch (type) {
    case 'TELEGRAM': return 'telegramId' as const
    case 'BALE': return 'baleId' as const
    case 'RUBIKA': return 'rubikaId' as const
    case 'WHATSAPP': return 'whatsappId' as const
    case 'INSTAGRAM': return 'instagramId' as const
  }
}

function profileFields(type: MessengerType) {
  switch (type) {
    case 'TELEGRAM': return { username: 'telegramUsername', avatar: 'telegramAvatarUrl' } as const
    case 'BALE': return { username: 'baleUsername', avatar: 'baleAvatarUrl' } as const
    case 'RUBIKA': return { username: 'rubikaUsername', avatar: 'rubikaAvatarUrl' } as const
    case 'WHATSAPP': return { username: 'whatsappName', avatar: 'whatsappAvatarUrl' } as const
    case 'INSTAGRAM': return { username: 'instagramUsername', avatar: 'instagramAvatarUrl' } as const
  }
}

const contactSelect = {
  id: true,
  name: true,
  phone: true,
  tags: true,
  stage: true,
  notes: true,
  metadata: true,
  createdAt: true,
  lastActivityAt: true,
  telegramId: true,
  whatsappId: true,
  instagramId: true,
  rubikaId: true,
  baleId: true,
  telegramUsername: true,
  telegramAvatarUrl: true,
  baleUsername: true,
  baleAvatarUrl: true,
  rubikaUsername: true,
  rubikaAvatarUrl: true,
  whatsappName: true,
  whatsappAvatarUrl: true,
  instagramUsername: true,
  instagramAvatarUrl: true,
  instagramFollowers: true,
  marketingOptIn: true,
  marketingOptInAt: true,
  marketingOptOutAt: true,
  identifiedAt: true,
  aiBrief: true,
  customFields: true,
} satisfies Prisma.ContactSelect

async function readContactRows(
  tx: Tx,
  workspaceId: string,
  ids: string[],
) {
  return tx.contact.findMany({
    where: { workspaceId, id: { in: ids } },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    select: contactSelect,
  })
}

function laterDate(a: Date | null, b: Date | null): Date | null {
  if (!a) return b
  if (!b) return a
  return a > b ? a : b
}

function consentState(rows: ContactRow[]) {
  const optInAt = rows.reduce<Date | null>((value, row) => laterDate(value, row.marketingOptInAt), null)
  const optOutAt = rows.reduce<Date | null>((value, row) => laterDate(value, row.marketingOptOutAt), null)
  return {
    marketingOptIn: optInAt && (!optOutAt || optInAt > optOutAt)
      ? true
      : optOutAt
        ? false
        : rows.some((row) => row.marketingOptIn),
    marketingOptInAt: optInAt,
    marketingOptOutAt: optOutAt,
  }
}

function earliestDate(rows: ContactRow[], key: 'identifiedAt'): Date | null {
  return rows.reduce<Date | null>((value, row) => {
    const date = row[key]
    return date && (!value || date < value) ? date : value
  }, null)
}

/** Owner-entered profile values of every merged row; the survivor's label wins. */
function mergedCustomFields(rows: ContactRow[]): Prisma.InputJsonValue | undefined {
  const fields = new Map<string, unknown>()
  for (const row of rows) {
    if (!Array.isArray(row.customFields)) continue
    for (const field of row.customFields) {
      const label = field && typeof field === 'object' && 'label' in field ? String(field.label).trim() : ''
      if (label && !fields.has(label)) fields.set(label, field)
    }
  }
  return fields.size ? ([...fields.values()] as Prisma.InputJsonValue) : undefined
}

/**
 * identifiedAt for a row becoming a customer now, or null when the plan's
 * customer limit is reached — the person then stays audience (inbox name and
 * photo, no customers-list row) until the owner upgrades.
 */
async function identifyWithinLimit(tx: Tx, workspaceId: string, limit: number): Promise<Date | null> {
  try {
    await assertWorkspaceResourceCapacity(tx, workspaceId, 'customers', limit)
    return new Date()
  } catch (error) {
    if (error instanceof WorkspaceResourceLimitError) return null
    throw error
  }
}

function firstValue<K extends keyof ContactRow>(rows: ContactRow[], key: K): ContactRow[K] {
  return rows.find((row) => row[key] != null && row[key] !== '')?.[key] ?? rows[0][key]
}

async function moveCampaignRecipients(
  tx: Tx,
  survivorId: string,
  duplicateId: string,
) {
  const recipients = await tx.campaignRecipient.findMany({
    where: { contactId: duplicateId },
    select: { id: true, campaignId: true },
  })
  for (const recipient of recipients) {
    const existing = await tx.campaignRecipient.findFirst({
      where: { campaignId: recipient.campaignId, contactId: survivorId },
      select: { id: true },
    })
    if (existing) {
      await tx.campaignRecipient.delete({ where: { id: recipient.id } })
    } else {
      await tx.campaignRecipient.update({
        where: { id: recipient.id },
        data: { contactId: survivorId },
      })
    }
  }
}

/**
 * Merge duplicate CRM rows without losing their conversations or downstream
 * campaign/booking/order references. The oldest row survives for stable URLs.
 */
async function mergeContacts(
  tx: Tx,
  workspaceId: string,
  ids: string[],
  canonicalPhone: string | null,
): Promise<ContactRow> {
  const rows = await readContactRows(tx, workspaceId, [...new Set(ids)])
  if (rows.length === 0) throw new Error('CONTACT_IDENTITY_NOT_FOUND')
  if (rows.length === 1) return rows[0]

  // A canonical phone is the workspace's primary customer identity. Different
  // platform ids (including an account replacement on one channel) therefore
  // do not prevent a merge; all conversations move to the same CRM customer.
  // The currently observed channel id is written after this merge and becomes
  // the active routing identity for that channel.
  const survivor = rows[0]
  const duplicates = rows.slice(1)
  for (const duplicate of duplicates) {
    await moveCampaignRecipients(tx, survivor.id, duplicate.id)
    await Promise.all([
      tx.conversation.updateMany({ where: { contactId: duplicate.id }, data: { contactId: survivor.id } }),
      tx.appointment.updateMany({ where: { contactId: duplicate.id }, data: { contactId: survivor.id } }),
      tx.storeOrder.updateMany({ where: { contactId: duplicate.id }, data: { contactId: survivor.id } }),
      tx.instagramFollowGate.updateMany({ where: { contactId: duplicate.id }, data: { contactId: survivor.id } }),
      // In-chat carts, course places and restock requests belong to the same
      // person; left behind they sat on the trashed duplicate and vanished
      // from the survivor's buyer score.
      tx.orderDraft.updateMany({ where: { contactId: duplicate.id }, data: { contactId: survivor.id } }),
      tx.courseEnrollment.updateMany({ where: { contactId: duplicate.id }, data: { contactId: survivor.id } }),
      tx.restockAlert.updateMany({ where: { contactId: duplicate.id }, data: { contactId: survivor.id } }),
      tx.skillFinding.updateMany({ where: { contactId: duplicate.id }, data: { contactId: survivor.id } }),
      tx.contactManualOrder.updateMany({ where: { contactId: duplicate.id }, data: { contactId: survivor.id } }),
    ])
  }

  const all = [survivor, ...duplicates]
  const notes = [...new Set(all.map((row) => row.notes?.trim()).filter((value): value is string => Boolean(value)))]
  const briefs = [...new Set(all.map((row) => row.aiBrief?.trim()).filter((value): value is string => Boolean(value)))]
  const consent = consentState(all)
  await tx.contact.update({
    where: { id: survivor.id },
    data: {
      name: firstValue(all, 'name'),
      phone: canonicalPhone ?? normalizeContactPhone(firstValue(all, 'phone')) ?? firstValue(all, 'phone'),
      tags: [...new Set(all.flatMap((row) => row.tags))],
      stage: firstValue(all, 'stage'),
      notes: notes.length ? notes.join('\n\n') : null,
      aiBrief: briefs.length ? briefs.join('\n') : null,
      customFields: mergedCustomFields(all),
      // One of them a customer makes the person a customer, since then.
      identifiedAt: earliestDate(all, 'identifiedAt'),
      metadata: mergedMetadata(all) as Prisma.InputJsonValue | undefined,
      lastActivityAt: all.reduce<Date | null>((value, row) => laterDate(value, row.lastActivityAt), null),
      telegramId: firstValue(all, 'telegramId'),
      whatsappId: firstValue(all, 'whatsappId'),
      instagramId: firstValue(all, 'instagramId'),
      rubikaId: firstValue(all, 'rubikaId'),
      baleId: firstValue(all, 'baleId'),
      telegramUsername: firstValue(all, 'telegramUsername'),
      telegramAvatarUrl: firstValue(all, 'telegramAvatarUrl'),
      baleUsername: firstValue(all, 'baleUsername'),
      baleAvatarUrl: firstValue(all, 'baleAvatarUrl'),
      rubikaUsername: firstValue(all, 'rubikaUsername'),
      rubikaAvatarUrl: firstValue(all, 'rubikaAvatarUrl'),
      whatsappName: firstValue(all, 'whatsappName'),
      whatsappAvatarUrl: firstValue(all, 'whatsappAvatarUrl'),
      instagramUsername: firstValue(all, 'instagramUsername'),
      instagramAvatarUrl: firstValue(all, 'instagramAvatarUrl'),
      instagramFollowers: firstValue(all, 'instagramFollowers'),
      ...consent,
    },
  })
  // Soft-delete the duplicates explicitly on the transaction (the global
  // soft-delete extension converts root-level deletes only — inside a
  // $transaction callback the trash stamp must join this transaction).
  await tx.contact.updateMany({
    where: { id: { in: duplicates.map((row) => row.id) } },
    data: { deletedAt: new Date() },
  })
  const [merged] = await readContactRows(tx, workspaceId, [survivor.id])
  return merged
}

export async function resolveInboundContact(params: {
  workspaceId: string
  channel: MessengerType
  senderId: string
  senderName?: string
  senderPhone?: string
  senderUsername?: string
  senderAvatarUrl?: string
}): Promise<string | null> {
  const canonicalPhone = normalizeContactPhone(params.senderPhone)
  const variants = contactPhoneLookupVariants(canonicalPhone)
  const idField = channelIdField(params.channel)
  const profile = profileFields(params.channel)
  const identities = [
    `${params.channel}:${params.senderId}`,
    ...(canonicalPhone ? [`phone:${canonicalPhone}`] : []),
  ]

  const { limit } = await getWorkspaceResourceLimit(params.workspaceId, 'customers')
  try {
    return await withContactIdentityLocks(params.workspaceId, identities, async (tx) => {
    const candidates = await tx.contact.findMany({
      where: {
        workspaceId: params.workspaceId,
        OR: [
          { [idField]: params.senderId },
          ...(variants.length ? [{ phone: { in: variants } }] : []),
        ],
      },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      select: {
        id: true,
        telegramId: true,
        whatsappId: true,
        instagramId: true,
        rubikaId: true,
        baleId: true,
      },
    })

    let contactId: string
    if (candidates.length === 0) {
      // A customer is someone we can name or reach. A sender id and a handle
      // alone (an Instagram DM) is not one: the conversation stays without a
      // contact until applyContactIdentity learns a name or a phone.
      if (!cleanContactName(params.senderName) && !canonicalPhone) return null
      // A channel profile name is audience, not a customer: everyone who
      // comments on a post that runs a scenario has one. A phone (a WhatsApp
      // sender) is someone the business can reach — a customer.
      const created = await tx.contact.create({
        data: {
          workspaceId: params.workspaceId,
          name: params.senderName ?? null,
          phone: canonicalPhone,
          identifiedAt: canonicalPhone ? await identifyWithinLimit(tx, params.workspaceId, limit) : null,
          [idField]: params.senderId,
          [profile.username]: params.senderUsername ?? undefined,
          [profile.avatar]: params.senderAvatarUrl ?? undefined,
          lastActivityAt: new Date(),
        },
        select: { id: true },
      })
      contactId = created.id
    } else {
      const merged = await mergeContacts(
        tx,
        params.workspaceId,
        candidates.map((candidate) => candidate.id),
        canonicalPhone,
      )
      contactId = merged.id
      const identifiedAt = canonicalPhone && !merged.identifiedAt
        ? await identifyWithinLimit(tx, params.workspaceId, limit)
        : null
      await tx.contact.update({
        where: { id: contactId },
        data: {
          [idField]: params.senderId,
          ...(canonicalPhone ? { phone: canonicalPhone } : {}),
          ...(identifiedAt ? { identifiedAt } : {}),
          ...(!merged.name && params.senderName ? { name: params.senderName } : {}),
          ...(params.senderUsername ? { [profile.username]: params.senderUsername } : {}),
          ...(params.senderAvatarUrl ? { [profile.avatar]: params.senderAvatarUrl } : {}),
          lastActivityAt: new Date(),
        },
      })
    }
    return contactId
    })
  } catch (error) {
    if (error instanceof WorkspaceResourceLimitError) return null
    throw error
  }
}

/** Apply a phone/name learned later in a conversation and merge any duplicate. */
export async function applyContactIdentity(params: {
  workspaceId: string
  conversationId: string
  contactId: string | null
  name: string | null
  phone: string | null
}): Promise<string | null> {
  const canonicalPhone = normalizeContactPhone(params.phone)
  // A customer is someone we can name or reach. With no usable name and no
  // valid phone there is nothing to apply — and for a conversation that has no
  // contact yet (an anonymous web visitor) creating one would put an empty
  // «بدون نام» row in the customers list.
  if (!params.name?.trim() && !canonicalPhone) return params.contactId
  const variants = contactPhoneLookupVariants(canonicalPhone)
  const identities = [
    `conversation:${params.conversationId}`,
    ...(params.contactId ? [`contact:${params.contactId}`] : []),
    ...(canonicalPhone ? [`phone:${canonicalPhone}`] : []),
  ]

  const { limit } = await getWorkspaceResourceLimit(params.workspaceId, 'customers')
  try {
    return await withContactIdentityLocks(params.workspaceId, identities, async (tx) => {
    // A name and number can arrive together on two requests. Use the contact
    // the preceding request attached while this turn was waiting for the lock.
    const linked = await tx.conversation.findFirst({
      where: { id: params.conversationId, workspaceId: params.workspaceId },
      select: { contactId: true },
    })
    const attachedContactId = linked?.contactId ?? params.contactId
    const candidates = await tx.contact.findMany({
      where: {
        workspaceId: params.workspaceId,
        OR: [
          ...(attachedContactId ? [{ id: attachedContactId }] : []),
          ...(variants.length ? [{ phone: { in: variants } }] : []),
        ],
      },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      select: { id: true },
    })

    let contactId: string
    if (candidates.length === 0) {
      const created = await tx.contact.create({
        data: {
          workspaceId: params.workspaceId,
          name: params.name,
          phone: canonicalPhone,
          // Told us who they are: a customer, unless the plan is full.
          identifiedAt: await identifyWithinLimit(tx, params.workspaceId, limit),
          lastActivityAt: new Date(),
        },
        select: { id: true },
      })
      contactId = created.id
    } else {
      const merged = await mergeContacts(
        tx,
        params.workspaceId,
        candidates.map((candidate) => candidate.id),
        canonicalPhone,
      )
      contactId = merged.id
      // An Instagram follower who now gives their name or phone in the chat
      // becomes a customer.
      const identifiedAt = merged.identifiedAt
        ? null
        : await identifyWithinLimit(tx, params.workspaceId, limit)
      await tx.contact.update({
        where: { id: contactId },
        data: {
          ...(identifiedAt ? { identifiedAt } : {}),
          // A placeholder profile name («None») is no name at all.
          ...(!cleanContactName(merged.name) && params.name ? { name: params.name } : {}),
          ...(canonicalPhone ? { phone: canonicalPhone } : {}),
          lastActivityAt: new Date(),
        },
      })
    }

    await tx.conversation.update({
      where: { id: params.conversationId },
      data: { contactId },
    })
    // A cart, course place or restock request filed in this chat before the
    // customer was known now belongs to them.
    await Promise.all([
      tx.orderDraft.updateMany({ where: { conversationId: params.conversationId, contactId: null }, data: { contactId } }),
      tx.courseEnrollment.updateMany({ where: { conversationId: params.conversationId, contactId: null }, data: { contactId } }),
      tx.restockAlert.updateMany({ where: { conversationId: params.conversationId, contactId: null }, data: { contactId } }),
    ])
    return contactId
    })
  } catch (error) {
    if (error instanceof WorkspaceResourceLimitError) return null
    throw error
  }
}
