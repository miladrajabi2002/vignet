'use client'

import { useLocale } from 'next-intl'
import { StatusChip, type ChipTone } from '@/components/ui/status-chip'
import { cn } from '@/lib/utils'

/**
 * One chip per card-payment state, the same on the payments page and on the
 * receipt in a conversation. Tones follow the chip rules: in progress is
 * `signal` (gold), «waiting for you» is `warn` (amber), so the receipt agrees
 * with the bar over the thread.
 */
export const PAYMENT_STATUS: Record<string, { tone: ChipTone; fa: string; en: string }> = {
	PENDING: { tone: 'signal', fa: 'در انتظار واریز', en: 'Waiting for transfer' },
	CLAIMED: { tone: 'warn', fa: 'منتظر تأیید شما', en: 'Waiting for you' },
	PAID: { tone: 'ok', fa: 'پرداخت‌شده', en: 'Paid' },
	EXPIRED: { tone: 'neutral', fa: 'منقضی', en: 'Expired' },
	FAILED: { tone: 'danger', fa: 'رد شد', en: 'Rejected' },
	CANCELLED: { tone: 'neutral', fa: 'لغو شد', en: 'Cancelled' },
}

export function paymentStatusLabel(status: string, fa: boolean): string {
	const entry = PAYMENT_STATUS[status] ?? PAYMENT_STATUS.CANCELLED
	return fa ? entry.fa : entry.en
}

export function PaymentStatusChip({ status, confirmedBy, size = 'md', className }: { status: string; confirmedBy?: string | null; size?: 'sm' | 'md'; className?: string }) {
	const fa = useLocale() !== 'en'
	const tone = PAYMENT_STATUS[status] ?? PAYMENT_STATUS.CANCELLED
	const byHand = status === 'PAID' && confirmedBy && confirmedBy !== 'AUTO'
	return (
		<StatusChip tone={tone.tone} dot pulse={status === 'PENDING' || status === 'CLAIMED'} className={cn(size === 'sm' && 'text-[12px]', className)}>
			{fa ? tone.fa : tone.en}{byHand ? (fa ? ' · دستی' : ' · by hand') : ''}
		</StatusChip>
	)
}
