import Link from 'next/link'
import { ChevronLeft, ChevronRight, ShoppingBag, TriangleAlert } from '@/components/ui/icons'
import { prisma } from '@/lib/prisma'
import { PaymentReviewSheet } from '@/components/payments/payment-review-sheet'
import { PurchaseCard } from '@/components/payments/purchase-card'
import { PurchaseDock } from '@/components/payments/purchase-dock'
import { displayOrderCode } from '@/lib/commerce/order-ref'
import { awaitingHandlingWhere, loadConversationPurchases } from '@/lib/payments/card/fulfilment'
import { OWNER_PAYMENT_SELECT, toOwnerPayment } from '@/lib/payments/card/owner-payment'

/**
 * A conversation's open payments and paid orders, one row look for all
 * (AttentionBar): «منتظر تأیید شما» when a customer said they paid and no
 * bank SMS has matched, the paid orders to deliver («خرید موفق»), then
 * «در انتظار واریز» while a transfer is still due. Each payment row opens the
 * decision sheet (PaymentReviewSheet); the card in the thread is only a
 * receipt.
 *
 * Phones have one tab over the reply box for what waits on the owner: a
 * payment to review first (the customer is held until then), else the paid
 * orders, else a payment still waiting for its transfer. What docks is
 * marked `data-dock` here, so phones hide it at the top of the thread.
 * Tolerates a database without the gateway tables (before the migration).
 */
export async function ConversationPaymentBanner({ workspaceId, conversationId, locale }: { workspaceId: string; conversationId: string; locale: 'fa' | 'en' }) {
	const fa = locale !== 'en'
	const payments = await prisma.cardPayment.findMany({
		where: { workspaceId, conversationId, status: { in: ['CLAIMED', 'PENDING'] } },
		orderBy: { createdAt: 'desc' },
		take: 3,
		select: OWNER_PAYMENT_SELECT,
	}).catch(() => [])
	// Paid orders the owner still has to deliver.
	const purchases = await loadConversationPurchases(workspaceId, conversationId, { awaitingOnly: true }).catch(() => [])
	if (!payments.length && !purchases.length) return null
	// Phones have one tab over the reply box: the newest claim, else the paid orders, else a pending transfer.
	const dockClaimId = payments.find((payment) => payment.status === 'CLAIMED')?.id ?? null
	const toHandle = purchases.flatMap((purchase) => (purchase.paymentId ? [{ ...purchase, paymentId: purchase.paymentId }] : []))
	const dockPendingId = dockClaimId || toHandle.length ? null : payments.find((payment) => payment.status === 'PENDING')?.id ?? null
	const count = (value: number) => value.toLocaleString(fa ? 'fa-IR' : 'en-US')
	return (
		<div className="grid shrink-0 gap-2">
			{payments.filter((payment) => payment.status === 'CLAIMED').map((payment) => (
				<PaymentReviewSheet
					key={`${conversationId}:${payment.id}`}
					locale={locale}
					dock={payment.id === dockClaimId}
					payment={toOwnerPayment(payment)}
				/>
			))}
			{toHandle.length ? (
				<PurchaseDock
					// A new thread brings a new reply box: look for its slot again.
					key={`${conversationId}:${toHandle.map((purchase) => purchase.paymentId).join(',')}`}
					locale={locale}
					dock={!dockClaimId}
					purchases={toHandle.map((purchase) => ({
						paymentId: purchase.paymentId,
						code: displayOrderCode(purchase.code),
						total: purchase.total,
						summary: purchase.lines.map((line) => `${line.name}${line.quantity > 1 ? ` ×${count(line.quantity)}` : ''}`).join('، '),
						paidAt: purchase.paidAt.toISOString(),
						customerName: purchase.customerName,
						card: <PurchaseCard purchase={purchase} locale={locale} conversationLink={false} actions={false} variant="plain" />,
					}))}
				/>
			) : null}
			{payments.filter((payment) => payment.status === 'PENDING').map((payment) => (
				<PaymentReviewSheet
					key={`${conversationId}:${payment.id}`}
					locale={locale}
					// Waiting for the transfer docks only when nothing needs the owner.
					dock={payment.id === dockPendingId}
					payment={toOwnerPayment(payment)}
				/>
			))}
		</div>
	)
}

/**
 * Above the inbox: what waits for the owner, as one quiet list (the same row
 * look as inside a conversation): each payment to review, linking to its
 * chat, and the paid orders to deliver.
 */
export async function PaymentReviewStrip({ workspaceId, locale }: { workspaceId: string; locale: 'fa' | 'en' }) {
	const fa = locale !== 'en'
	const [payments, paidWaiting, paidWaitingInChats] = await Promise.all([
		prisma.cardPayment.findMany({
			where: { workspaceId, status: 'CLAIMED' },
			orderBy: { claimedAt: 'desc' },
			take: 6,
			select: { id: true, reference: true, payAmount: true, conversationId: true, customerName: true },
		}).catch(() => []),
		prisma.cardPayment.count({ where: awaitingHandlingWhere(workspaceId) }).catch(() => 0),
		prisma.cardPayment.count({ where: { ...awaitingHandlingWhere(workspaceId), conversationId: { not: null } } }).catch(() => 0),
	])
	if (!payments.length && !paidWaiting) return null
	// Orders paid in a chat are flagged in the inbox; one paid by a link or a
	// connected site has no chat, so the list goes to the orders page instead.
	const paidHref = paidWaitingInChats === paidWaiting ? '/conversations?sales=PAID' : '/products/orders?status=processing'
	const nf = new Intl.NumberFormat(fa ? 'fa-IR' : 'en-US')
	const Chevron = fa ? ChevronLeft : ChevronRight
	return (
		<section className="attn-list" aria-label={fa ? 'منتظر شما' : 'Waiting for you'}>
			{payments.map((payment) => (
				<Link key={payment.id} href={payment.conversationId ? `/conversations/${payment.conversationId}` : '/payments'} data-tone="amber" className="attn-row">
					<span className="cv-attn-ic" aria-hidden><TriangleAlert className="size-4" /></span>
					<span className="cv-attn-tx">
						<b>{fa ? 'پرداخت منتظر تأیید شما' : 'Payment waiting for you'}</b>
						<small><span dir="ltr" className="font-mono">#{displayOrderCode(payment.reference)}</span>{payment.customerName ? ` · ${payment.customerName}` : ''}</small>
					</span>
					<span className="cv-attn-amt">{nf.format(payment.payAmount)} {fa ? 'تومان' : 'Toman'}</span>
					<Chevron className="size-4 shrink-0 text-[var(--text-muted)]" aria-hidden />
				</Link>
			))}
			{paidWaiting > 0 ? (
				<Link href={paidHref} data-tone="ok" className="attn-row">
					<span className="cv-attn-ic" aria-hidden><ShoppingBag className="size-4" /></span>
					<span className="cv-attn-tx">
						<b>{fa ? `${nf.format(paidWaiting)} خرید موفق` : `${paidWaiting} paid order${paidWaiting === 1 ? '' : 's'}`}</b>
						<small>{fa ? 'منتظر ارسال یا رسیدگی شما' : 'Waiting for you to deliver'}</small>
					</span>
					<span className="attn-row-cta">{fa ? 'نمایش' : 'Show'}</span>
					<Chevron className="size-4 shrink-0 text-[var(--text-muted)]" aria-hidden />
				</Link>
			) : null}
		</section>
	)
}
