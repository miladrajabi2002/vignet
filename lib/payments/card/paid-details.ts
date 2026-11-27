/**
 * Pay first, details after: a chat order paid through the Vigent gateway
 * before the customer gave their name, phone and address. The details are
 * then asked in the chat (the «paid» notice ends with the question) and on
 * the hosted payment page (a short form under the receipt); whichever comes
 * first completes the order. Until then the order is not placed on the
 * connected store, and the owner is told once it is complete.
 */
import type { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { captureError } from '@/lib/errors/capture'
import { orderRef } from '@/lib/commerce/order-ref'
import {
  applyOrderSlots,
  composeDetailsAfterPayment,
  composeDetailsComplete,
  missingDeliverySlots,
  type OrderDraftItem,
  type OrderDraftState,
  type OrderLang,
  type OrderSlot,
  type OrderSlotValues,
} from '@/lib/commerce/order-capture'

/** A paid order still waiting for its details is asked about this long. */
export const PAID_DETAILS_WINDOW_MS = 7 * 24 * 3_600_000
const DETAIL_SLOTS: OrderSlot[] = ['name', 'phone', 'address']

const draftSelect = {
  id: true,
  code: true,
  number: true,
  status: true,
  workspaceId: true,
  conversationId: true,
  items: true,
  customerName: true,
  customerPhone: true,
  city: true,
  address: true,
  postalCode: true,
  note: true,
  expecting: true,
  externalOrderId: true,
  paidAt: true,
} satisfies Prisma.OrderDraftSelect

type PaidDraft = Prisma.OrderDraftGetPayload<{ select: typeof draftSelect }>

function items(value: Prisma.JsonValue): OrderDraftItem[] {
  if (!Array.isArray(value)) return []
  return value.flatMap((raw) => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return []
    const row = raw as Record<string, unknown>
    if (typeof row.productId !== 'string' || typeof row.name !== 'string') return []
    return [{
      productId: row.productId,
      variationId: typeof row.variationId === 'number' ? row.variationId : null,
      name: row.name,
      variant: typeof row.variant === 'string' ? row.variant : null,
      quantity: typeof row.quantity === 'number' && row.quantity > 0 ? row.quantity : 1,
      unitPrice: typeof row.unitPrice === 'number' ? row.unitPrice : null,
      url: typeof row.url === 'string' ? row.url : null,
      maxQuantity: typeof row.maxQuantity === 'number' ? row.maxQuantity : null,
      ...(row.shipped === false ? { shipped: false } : {}),
    }]
  })
}

export function paidDraftState(row: PaidDraft): OrderDraftState {
  return {
    code: row.code,
    number: row.number ?? null,
    status: 'PAID',
    items: items(row.items),
    customerName: row.customerName,
    customerPhone: row.customerPhone,
    city: row.city,
    address: row.address,
    postalCode: row.postalCode,
    note: row.note,
    expecting: (row.expecting as OrderSlot | null) ?? null,
  }
}

export function draftMissingDetails(row: PaidDraft): OrderSlot[] {
  return missingDeliverySlots(paidDraftState(row))
}

/**
 * The «paid» notice's question, for a paid order with details still missing.
 * Marks the draft as waiting for them (its `expecting`), which is what the
 * chat turn looks for. Null when nothing is missing.
 */
export async function detailsAskAfterPayment(draftId: string, lang: OrderLang): Promise<string | null> {
  const row = await prisma.orderDraft.findUnique({ where: { id: draftId }, select: draftSelect })
  if (!row || row.status !== 'PAID') return null
  const missing = draftMissingDetails(row)
  if (!missing.length) return null
  await prisma.orderDraft.update({ where: { id: row.id }, data: { expecting: missing[0] } }).catch(() => {})
  return composeDetailsAfterPayment(paidDraftState(row), missing, lang, { first: true })
}

/** The conversation's paid order that is still waiting for its details. */
export async function loadPaidDraftAwaitingDetails(conversationId: string, now = new Date()): Promise<PaidDraft | null> {
  const row = await prisma.orderDraft.findFirst({
    where: {
      conversationId,
      checkoutMode: 'CARD_TRANSFER',
      status: 'PAID',
      expecting: { in: DETAIL_SLOTS },
      paidAt: { gt: new Date(now.getTime() - PAID_DETAILS_WINDOW_MS) },
    },
    orderBy: { paidAt: 'desc' },
    select: draftSelect,
  })
  if (!row) return null
  if (!draftMissingDetails(row).length) {
    // Completed elsewhere (the payment page) without clearing the mark.
    await prisma.orderDraft.update({ where: { id: row.id }, data: { expecting: null } }).catch(() => {})
    return null
  }
  return row
}

export interface DetailsInput {
  name?: string | null
  phone?: string | null
  city?: string | null
  address?: string | null
  postalCode?: string | null
}

export type ApplyDetailsResult =
  | { kind: 'unchanged'; missing: OrderSlot[]; state: OrderDraftState }
  | { kind: 'partial'; missing: OrderSlot[]; state: OrderDraftState }
  | { kind: 'complete'; state: OrderDraftState }

/**
 * Merge the customer's details into a paid draft. When nothing is missing
 * any more, the order is completed (store, customer card, owner alert).
 */
export async function applyPaidDetails(draftId: string, input: DetailsInput, source: 'chat' | 'page'): Promise<ApplyDetailsResult | null> {
  const row = await prisma.orderDraft.findUnique({ where: { id: draftId }, select: draftSelect })
  if (!row || row.status !== 'PAID') return null
  const state = paidDraftState(row)
  const before = missingDeliverySlots(state)
  // A complete order is never changed again (the pay link is not a login),
  // and the page only fills what is missing; the chat may correct a detail
  // while the order is still waiting.
  if (!before.length) return { kind: 'complete', state }
  const allowed = (slot: OrderSlot) => source === 'chat' || before.includes(slot)
  const slots: OrderSlotValues = {
    ...(input.name && allowed('name') ? { name: input.name } : {}),
    ...(input.phone && allowed('phone') ? { phone: input.phone } : {}),
    ...(input.city && allowed('address') ? { city: input.city } : {}),
    ...(input.address && allowed('address') ? { address: input.address } : {}),
    ...(input.postalCode && allowed('address') ? { postalCode: input.postalCode } : {}),
  }
  const changed = applyOrderSlots(state, slots)
  const missing = missingDeliverySlots(state)
  if (!changed) return missing.length ? { kind: 'unchanged', missing, state } : { kind: 'complete', state }
  await prisma.orderDraft.update({
    where: { id: row.id },
    data: {
      customerName: state.customerName,
      customerPhone: state.customerPhone,
      city: state.city,
      address: state.address,
      postalCode: state.postalCode,
      expecting: missing[0] ?? null,
    },
  })
  if (missing.length) return { kind: 'partial', missing, state }
  await completePaidDetails(row, state, source)
  return { kind: 'complete', state }
}

/** Every detail is in: the store gets the order, the customer list the address, the owner a note. */
async function completePaidDetails(row: PaidDraft, state: OrderDraftState, source: 'chat' | 'page'): Promise<void> {
  const workspaceId = row.workspaceId
  try {
    const payment = await prisma.cardPayment.findFirst({ where: { orderDraftId: row.id, status: 'PAID' }, orderBy: { paidAt: 'desc' } })
    if (payment) {
      const updated = await prisma.cardPayment.update({
        where: { id: payment.id },
        data: { customerName: payment.customerName ?? state.customerName, customerPhone: payment.customerPhone ?? state.customerPhone },
      })
      const { recordPaidCustomer } = await import('@/lib/payments/card/fulfilment')
      await recordPaidCustomer(updated)
    }
    // The connected store gets the order now that it has an address.
    if (!row.externalOrderId) {
      await prisma.orderDraft.update({ where: { id: row.id }, data: { storeSyncAt: new Date(), storeSyncTries: 0, storeSyncError: null } })
      void import('@/lib/payments/card/store-order')
        .then((store) => store.placeCardOrderOnStore(row.id))
        .catch((error) => captureError('cardpay:store-order', error, { workspaceId }))
    }
    const { notifyWorkspace } = await import('@/lib/notifications/create')
    const code = orderRef(row)
    await notifyWorkspace({
      workspaceId,
      type: 'SYSTEM',
      preference: 'paymentNotifications',
      title: `مشخصات ارسال سفارش ${code} رسید`,
      body: [state.customerName, state.customerPhone, [state.city, state.address].filter(Boolean).join('، ')].filter(Boolean).join(' · '),
      link: row.conversationId ? `/conversations/${row.conversationId}` : '/payments',
    })
    // Filled on the payment page: the chat says so too, so the thread reads straight.
    if (source === 'page' && row.conversationId) {
      const conversation = await prisma.conversation.findUnique({ where: { id: row.conversationId }, select: { id: true, agentId: true, channel: true, externalId: true } })
      if (conversation) {
        const { deliverAssistantNotice, lastCustomerLang } = await import('@/lib/commerce/checkout-service')
        const lang = await lastCustomerLang(conversation.id).catch((): OrderLang => 'fa')
        await deliverAssistantNotice(conversation, composeDetailsComplete(state, code, lang), { paidDetails: true, orderDraftId: row.id })
      }
    }
  } catch (error) {
    captureError('cardpay:paid-details', error, { workspaceId })
  }
}

/** For the payment page: what the form shows, or null when nothing is asked. */
export async function paidDetailsForm(orderDraftId: string): Promise<{
  missing: OrderSlot[]
  shipped: boolean
  values: { name: string; phone: string; city: string; address: string; postalCode: string }
} | null> {
  const row = await prisma.orderDraft.findUnique({ where: { id: orderDraftId }, select: draftSelect })
  if (!row) return null
  const state = paidDraftState(row)
  const missing = missingDeliverySlots(state)
  if (!missing.length) return null
  return {
    missing,
    shipped: state.items.some((item) => item.shipped !== false) || !state.items.length,
    values: { name: state.customerName ?? '', phone: state.customerPhone ?? '', city: state.city ?? '', address: state.address ?? '', postalCode: state.postalCode ?? '' },
  }
}
