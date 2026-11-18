import type { PlanDef } from '@/lib/billing/plans'

/*
 * Prices as each site shows them: vigent.ir in toman (the card gateway's
 * Rial price / 10), vigent.me in US dollars (the NowPayments price the admin
 * panel stores beside it). Checkout charges exactly these two amounts.
 */

export function planPriceLabel(def: Pick<PlanDef, 'priceIRR' | 'priceUSD'>, locale: 'fa' | 'en'): string {
	if (locale === 'en') return `$${new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(def.priceUSD)}`
	return new Intl.NumberFormat('fa-IR').format(def.priceIRR / 10)
}

/**
 * The per-reply price in dollars. Reply credit is stored in Rial only, so the
 * dollar figure uses the same Rial-to-dollar ratio as the Pro plan's two list
 * prices (the plan admins price most carefully), rounded to a tenth of a cent.
 */
export function replyPriceUsd(replyPriceIRR: number, reference: Pick<PlanDef, 'priceIRR' | 'priceUSD'>): number {
	if (!reference.priceIRR || !reference.priceUSD) return 0
	return Math.max(0.001, Math.round(((replyPriceIRR * reference.priceUSD) / reference.priceIRR) * 1000) / 1000)
}
