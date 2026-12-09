/**
 * A payment as the owner sees it in a conversation: the slim receipt in the
 * thread, the bar over the reply box and the decision sheet all read this one
 * shape. Pure, so the API route, server components and client components share it.
 */
import { displayOrderCode } from '@/lib/commerce/order-ref'
import type { CardPayStatus } from '@/lib/payments/card/pay-card'

export interface OwnerPayment {
  id: string
  authority: string
  status: CardPayStatus
  /** Display code, without the leading #. */
  code: string
  /** The exact amount to transfer, whole tomans. */
  payAmount: number
  bankKey: string
  last4: string
  customerName: string | null
  /** AUTO (bank SMS) | OWNER | ADMIN | OPERATOR. */
  confirmedBy: string | null
  createdAt: string
  expiresAt: string
  holdUntil: string
  claimedAt: string | null
  paidAt: string | null
  resolvedAt: string | null
}

type Row = {
  id: string
  authority: string
  status: string
  reference: string
  payAmount: number
  customerName: string | null
  confirmedBy: string | null
  createdAt: Date
  expiresAt: Date
  holdUntil: Date
  claimedAt: Date | null
  paidAt: Date | null
  resolvedAt: Date | null
  card: { bankKey: string; last4: string }
}

/** The Prisma select that `toOwnerPayment` needs. */
export const OWNER_PAYMENT_SELECT = {
  id: true,
  authority: true,
  status: true,
  reference: true,
  payAmount: true,
  customerName: true,
  confirmedBy: true,
  createdAt: true,
  expiresAt: true,
  holdUntil: true,
  claimedAt: true,
  paidAt: true,
  resolvedAt: true,
  card: { select: { bankKey: true, last4: true } },
} as const

export function toOwnerPayment(row: Row): OwnerPayment {
  return {
    id: row.id,
    authority: row.authority,
    status: row.status as CardPayStatus,
    code: displayOrderCode(row.reference),
    payAmount: row.payAmount,
    bankKey: row.card.bankKey,
    last4: row.card.last4,
    customerName: row.customerName,
    confirmedBy: row.confirmedBy,
    createdAt: row.createdAt.toISOString(),
    expiresAt: row.expiresAt.toISOString(),
    holdUntil: row.holdUntil.toISOString(),
    claimedAt: row.claimedAt?.toISOString() ?? null,
    paidAt: row.paidAt?.toISOString() ?? null,
    resolvedAt: row.resolvedAt?.toISOString() ?? null,
  }
}

/** Still waiting for money or for the owner. */
export function isOpenPayment(status: CardPayStatus): boolean {
  return status === 'PENDING' || status === 'CLAIMED'
}
