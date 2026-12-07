import { prisma } from '@/lib/prisma'
import type { SiteLocale } from '../ui'

/**
 * C-1: one line of real proof under the hero buttons. Both numbers are
 * counted live (the page revalidates every 5 minutes) and the line stays
 * hidden until they are big enough to mean something. Never a made-up figure.
 */
const MIN_REPLIES = 500
const MIN_BUSINESSES = 5
const WINDOW_DAYS = 30

export async function heroProofNumbers(): Promise<{ replies: number; businesses: number } | null> {
	const since = new Date(Date.now() - WINDOW_DAYS * 86_400_000)
	try {
		const [replies, active] = await Promise.all([
			prisma.message.count({ where: { role: 'ASSISTANT', createdAt: { gte: since } } }),
			prisma.conversation.groupBy({ by: ['workspaceId'], where: { updatedAt: { gte: since } } }),
		])
		return { replies, businesses: active.length }
	} catch {
		return null
	}
}

const fmt = (n: number, locale: SiteLocale) => new Intl.NumberFormat(locale === 'fa' ? 'fa-IR' : 'en-US').format(n)

export async function HeroProof({ locale }: { locale: SiteLocale }) {
	const numbers = await heroProofNumbers()
	if (!numbers || numbers.replies < MIN_REPLIES || numbers.businesses < MIN_BUSINESSES) return null
	const fa = locale === 'fa'
	return (
		<p className="relative mt-4 flex items-center justify-center gap-2 text-[13px] text-vg-cap lg:mt-6 lg:text-[15px]">
			<span aria-hidden className="size-1.5 shrink-0 rounded-full bg-[#d4a017]" />
			{fa ? (
				<span><b className="font-bold text-vg-ink">{fmt(numbers.replies, locale)}</b> پاسخ خودکار برای <b className="font-bold text-vg-ink">{fmt(numbers.businesses, locale)}</b> کسب‌وکار در ۳۰ روز گذشته</span>
			) : (
				<span><b className="font-bold text-vg-ink">{fmt(numbers.replies, locale)}</b> automatic replies for <b className="font-bold text-vg-ink">{fmt(numbers.businesses, locale)}</b> businesses in the last 30 days</span>
			)}
		</p>
	)
}
