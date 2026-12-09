import Link from 'next/link'
import { ChevronDown, CircleAlert, Hourglass, PartyPopper, ShoppingBag } from '@/components/ui/icons'
import { prisma } from '@/lib/prisma'
import { PaymentActions, PaymentHandledButton } from '@/components/payments/payment-actions'
import { PaymentReviewSheet } from '@/components/payments/payment-review-sheet'
import { PurchaseCard } from '@/components/payments/purchase-card'
import { PurchaseDock } from '@/components/payments/purchase-dock'
import { displayOrderCode } from '@/lib/commerce/order-ref'
import { awaitingHandlingWhere, loadConversationPurchases } from '@/lib/payments/card/fulfilment'

/**
 * «بررسی پرداخت» inside a conversation: a customer said they paid and no bank
 * SMS has matched, so the owner decides — a quiet bar that opens the review
 * sheet (PaymentReviewSheet) until they do. A
 * payment that is simply waiting for its transfer shows as a quiet line.
 *
 * Phones have one tab over the reply box for what waits on the owner: a
 * payment to review takes it first (the customer is held until then), else
 * the paid orders to deliver («خرید موفق», PurchaseDock). What docks is
 * marked `data-dock` here, so phones hide it at the top of the thread.
 * Tolerates a database without the gateway tables (before the migration).
 */
export async function ConversationPaymentBanner({ workspaceId, conversationId, locale }: { workspaceId: string; conversationId: string; locale: 'fa' | 'en' }) {
	const fa = locale !== 'en'
	const payments = await prisma.cardPayment.findMany({
		where: { workspaceId, conversationId, status: { in: ['CLAIMED', 'PENDING'] } },
		orderBy: { createdAt: 'desc' },
		take: 3,
		include: { card: { select: { bankKey: true, last4: true } } },
	}).catch(() => [])
	// Paid orders the owner still has to deliver.
	const purchases = await loadConversationPurchases(workspaceId, conversationId, { awaitingOnly: true }).catch(() => [])
	if (!payments.length && !purchases.length) return null
	const money = (value: number) => `${value.toLocaleString(fa ? 'fa-IR' : 'en-US')} ${fa ? 'تومان' : 'Toman'}`
	const reviewDocks = payments.some((payment) => payment.status === 'CLAIMED')
	const docked = reviewDocks ? [] : purchases.flatMap((purchase) => (purchase.paymentId ? [{ ...purchase, paymentId: purchase.paymentId }] : []))
	return (
		<div className="grid shrink-0 gap-2">
			{docked.length ? (
				<PurchaseDock
					// A new thread brings a new reply box: look for its slot again.
					key={`${conversationId}:${docked.map((purchase) => purchase.paymentId).join(',')}`}
					locale={locale}
					purchases={docked.map((purchase) => ({
						paymentId: purchase.paymentId,
						code: displayOrderCode(purchase.code),
						total: purchase.total,
						paidAt: purchase.paidAt.toISOString(),
						customerName: purchase.customerName,
						card: <PurchaseCard purchase={purchase} locale={locale} conversationLink={false} actions={false} variant="plain" />,
					}))}
				/>
			) : null}
			{purchases.map((purchase) => {
				const lines = purchase.lines.map((line) => `${line.name}${line.quantity > 1 ? ` ×${line.quantity.toLocaleString(fa ? 'fa-IR' : 'en-US')}` : ''}`).join('، ')
				return (
					<details key={purchase.id} data-dock={docked.some((item) => item.id === purchase.id) ? '' : undefined} className="group rounded-card border border-emerald-300 bg-emerald-50">
						<summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-2.5 gap-y-1.5 px-3.5 py-2.5 [&::-webkit-details-marker]:hidden">
							<PartyPopper className="size-[18px] shrink-0 text-emerald-700" aria-hidden />
							<span className="text-[15px] font-bold text-emerald-900">{fa ? 'خرید موفق' : 'Paid order'}</span>
							<span dir="ltr" className="font-mono text-[13px] font-bold text-emerald-900">#{displayOrderCode(purchase.code)}</span>
							<span className="text-[13px] font-bold text-emerald-900">{money(purchase.total)}</span>
							<span className="min-w-0 flex-1 truncate text-[13px] text-emerald-800">· {lines}</span>
							<span className="inline-flex items-center gap-1 text-[13px] font-medium text-emerald-800">{fa ? 'جزئیات' : 'Details'}<ChevronDown className="size-4 transition-transform group-open:rotate-180" aria-hidden /></span>
						</summary>
						<div className="grid gap-3 border-t border-emerald-200 p-3">
							<p className="flex items-start gap-2 text-[13px] leading-6 text-emerald-900">
								<ShoppingBag className="mt-0.5 size-4 shrink-0" aria-hidden />
								{fa
									? 'مشتری پول را پرداخت کرده است. سفارش را آماده و ارسال کنید (یا خدمت را شروع کنید)، بعد «رسیدگی شد» را بزنید تا از فهرست «خرید موفق» بیرون برود.'
									: 'The customer has paid. Prepare and send the order (or start the service), then mark it handled to take it off the «Paid order» list.'}
							</p>
							<PurchaseCard purchase={purchase} locale={locale} conversationLink={false} />
						</div>
						<div className="flex justify-end px-3.5 pb-2.5 group-open:hidden">
							{purchase.paymentId ? <PaymentHandledButton paymentId={purchase.paymentId} handled={false} /> : null}
						</div>
					</details>
				)
			})}
			{payments.map((payment) => payment.status === 'CLAIMED' ? (
				<PaymentReviewSheet
					key={payment.id}
					locale={locale}
					// Phones dock the newest claim over the reply box; any other stays here.
					dock={payment.id === payments.find((item) => item.status === 'CLAIMED')?.id}
					payment={{
						id: payment.id,
						code: displayOrderCode(payment.reference),
						payAmount: payment.payAmount,
						bankKey: payment.card.bankKey,
						last4: payment.card.last4,
						customerName: payment.customerName,
						claimedAt: payment.claimedAt?.toISOString() ?? null,
					}}
				/>
			) : (
				<section key={payment.id} className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5 rounded-card border border-amber-200 bg-amber-50/80 px-3.5 py-2.5">
					<Hourglass className="size-4 shrink-0 text-amber-700" aria-hidden />
					<p className="min-w-0 flex-1 text-[13px] leading-7 text-amber-900">
						{fa ? 'در انتظار واریز' : 'Waiting for the transfer'} <span dir="ltr" className="font-mono font-bold">#{displayOrderCode(payment.reference)}</span> · {money(payment.payAmount)} {fa ? 'به کارت' : 'to card'} <span dir="ltr" className="font-mono">…{payment.card.last4}</span>{fa ? '. با رسیدن پیامک بانک خودکار تأیید می‌شود.' : '. It confirms by itself when the bank SMS arrives.'}
					</p>
					<PaymentActions paymentId={payment.id} mode="pending" compact />
				</section>
			))}
		</div>
	)
}

/** Above the inbox: payments waiting for the owner's decision, each linking to its conversation. */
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
	// Orders paid in a chat are flagged in the inbox; one paid by a link or a
	// connected site has no chat, so the list goes to the orders page instead.
	const paidHref = paidWaitingInChats === paidWaiting ? '/conversations?sales=PAID' : '/products/orders?status=processing'
	const paidLine = paidWaiting > 0 ? (
		<Link href={paidHref} className="flex min-h-11 items-center gap-2 rounded-card border border-emerald-300 bg-emerald-50 px-3.5 text-[13px] font-semibold text-emerald-900 hover:border-emerald-400">
			<PartyPopper className="size-4 shrink-0 text-emerald-700" aria-hidden />
			{fa ? `${paidWaiting.toLocaleString('fa-IR')} خرید موفق منتظر ارسال یا رسیدگی شماست` : `${paidWaiting} paid order${paidWaiting === 1 ? '' : 's'} waiting for you to deliver`}
			<span className="ms-auto text-[13px] font-medium text-emerald-700">{fa ? 'نمایش' : 'Show'}</span>
		</Link>
	) : null
	if (!payments.length) return paidLine
	return (
		<>
		{paidLine}
		<section role="alert" className="rounded-card border border-red-300 bg-red-50 p-3.5">
			<h2 className="flex items-center gap-2 text-sm font-bold text-red-800"><CircleAlert className="size-4" aria-hidden />{fa ? `${payments.length.toLocaleString('fa-IR')} پرداخت منتظر بررسی شماست` : `${payments.length} payment${payments.length === 1 ? '' : 's'} waiting for your review`}</h2>
			<ul className="mt-2 flex flex-wrap gap-2">
				{payments.map((payment) => (
					<li key={payment.id}>
						<Link href={payment.conversationId ? `/conversations/${payment.conversationId}` : '/payments'} className="inline-flex min-h-9 items-center gap-2 rounded-full border border-red-200 bg-white px-3 text-[13px] text-red-900 hover:border-red-400">
							<span dir="ltr" className="font-mono font-bold">#{displayOrderCode(payment.reference)}</span>
							<span>{payment.payAmount.toLocaleString(fa ? 'fa-IR' : 'en-US')} {fa ? 'تومان' : 'Toman'}</span>
							{payment.customerName ? <span className="text-red-700">· {payment.customerName}</span> : null}
						</Link>
					</li>
				))}
			</ul>
		</section>
		</>
	)
}
