import { NextResponse } from 'next/server'
import { z } from 'zod'
import { getCurrentUser } from '@/lib/session'
import { prisma } from '@/lib/prisma'
import { cancelOpenCardPayments, confirmCardPayment, rejectCardPayment, setCardPayBlockForPayment } from '@/lib/payments/card/service'
import { deletablePaymentsWhere, setPaymentHandled } from '@/lib/payments/card/fulfilment'
import { OWNER_PAYMENT_SELECT, toOwnerPayment } from '@/lib/payments/card/owner-payment'

type Params = { params: Promise<{ paymentId: string }> }

const schema = z.object({ action: z.enum(['confirm', 'reject', 'cancel', 'block', 'unblock', 'handled', 'unhandled']) })

/**
 * Where a payment stands, for the owner: the receipt in the conversation and
 * the bar over the reply box follow it. Takes the id or the public authority
 * (the card in the thread knows only that).
 */
export async function GET(_req: Request, props: Params) {
  const { paymentId } = await props.params
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401 })
  const payment = await prisma.cardPayment.findFirst({
    where: { OR: [{ id: paymentId }, { authority: paymentId }], workspaceId: user.workspaceId },
    select: OWNER_PAYMENT_SELECT,
  })
  if (!payment) return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 })
  return NextResponse.json(toOwnerPayment(payment), { headers: { 'Cache-Control': 'no-store' } })
}

/**
 * The owner's own decision on a payment: confirm it by hand, reject a claim,
 * withdraw a link, stop (and allow again) card-to-card for its customer, or
 * mark a paid order delivered.
 */
export async function PATCH(req: Request, props: Params) {
  const { paymentId } = await props.params
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401 })
  const parsed = schema.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: 'INVALID_INPUT' }, { status: 400 })
  // The conversation's payment card knows only its public authority.
  const payment = await prisma.cardPayment.findFirst({ where: { OR: [{ id: paymentId }, { authority: paymentId }], workspaceId: user.workspaceId }, select: { id: true } })
  if (!payment) return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 })

  if (parsed.data.action === 'block' || parsed.data.action === 'unblock') {
    const done = await setCardPayBlockForPayment(user.workspaceId, payment.id, parsed.data.action === 'block')
    return done ? NextResponse.json({ ok: true }) : NextResponse.json({ error: 'NO_CUSTOMER' }, { status: 409 })
  }
  if (parsed.data.action === 'handled' || parsed.data.action === 'unhandled') {
    const done = await setPaymentHandled(user.workspaceId, payment.id, parsed.data.action === 'handled')
    return done ? NextResponse.json({ ok: true }) : NextResponse.json({ error: 'NOT_PAID' }, { status: 409 })
  }
  let changed = false
  if (parsed.data.action === 'confirm') changed = (await confirmCardPayment(payment.id, 'OWNER')).changed
  else if (parsed.data.action === 'reject') changed = (await rejectCardPayment(payment.id)).changed
  else changed = (await cancelOpenCardPayments({ id: payment.id })) > 0
  if (!changed) return NextResponse.json({ error: 'ALREADY_FINAL' }, { status: 409 })
  return NextResponse.json({ ok: true })
}

/**
 * The owner trashes a payment: it leaves the gateway's list and counts (undo
 * for a few minutes, purged after 7 days). An open one is withdrawn first:
 * until then a late deposit SMS must find it.
 */
export async function DELETE(_req: Request, props: Params) {
  const { paymentId } = await props.params
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401 })
  const payment = await prisma.cardPayment.findFirst({ where: { OR: [{ id: paymentId }, { authority: paymentId }], workspaceId: user.workspaceId }, select: { id: true, status: true } })
  if (!payment) return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 })
  if (payment.status === 'PENDING' || payment.status === 'CLAIMED') return NextResponse.json({ error: 'OPEN' }, { status: 409 })
  const removed = await prisma.cardPayment.deleteMany({ where: { id: payment.id, ...deletablePaymentsWhere(user.workspaceId) } })
  if (!removed.count) return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 })
  return NextResponse.json({ ok: true })
}
