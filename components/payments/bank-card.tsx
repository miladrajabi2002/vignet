import type { CSSProperties } from 'react'
import { bankByKey, bankLogoUrl, formatPan } from '@/lib/payments/card/bins'
import { cn } from '@/lib/utils'

/**
 * The face of a bank card, the way Iranian cards look: the bank's colour,
 * its mark on a white tile, the chip, the Shetab arrow at the edge, the
 * sixteen digits across the middle, then the cardholder and a masked
 * expiry. Sizes follow the card's own width, so one face serves the
 * customer's pay page, the dashboard lists and the small chat bubbles.
 */
export function BankCardFace({
	bankKey,
	pan,
	holder,
	lang = 'fa',
	size = 'md',
	muted = false,
	className,
}: {
	bankKey: string
	/** 16 digits, or a masked form like «603799******5678». */
	pan: string
	holder?: string | null
	lang?: 'fa' | 'en'
	size?: 'sm' | 'md'
	/** A switched-off card. */
	muted?: boolean
	className?: string
}) {
	const bank = bankByKey(bankKey)
	const logo = bankLogoUrl(bank, 'color')
	// Already-spaced masks («6104 33•• •••• 5675») are kept as they are.
	const number = /^\d{16}$/.test(pan) ? formatPan(pan) : pan.includes(' ') ? pan : pan.replace(/(.{4})(?=.)/g, '$1 ')
	const small = size === 'sm'
	return (
		<div
			dir={lang === 'en' ? 'ltr' : 'rtl'}
			className={cn(
				'relative aspect-[1.586] w-full overflow-hidden text-white transition-[filter,opacity] duration-enter',
				small ? 'rounded-control' : 'rounded-card',
				muted && 'opacity-60 grayscale',
				className,
			)}
			style={{
				containerType: 'inline-size',
				'--bank-deep': bank.colors[0],
				'--bank-light': bank.colors[1],
				background: 'radial-gradient(120% 90% at 0% 0%, rgba(255,255,255,.16), transparent 55%), linear-gradient(135deg, var(--bank-light), var(--bank-deep) 85%)',
				// A tight neutral lift: a bank-coloured glow smeared under the card
				// wherever it sat inside a bubble or an animated chat.
				boxShadow: small
					? 'inset 0 1px 0 rgba(255,255,255,.2), inset 0 0 0 1px rgba(0,0,0,.06), 0 1px 2px rgba(17,17,17,.12)'
					: 'inset 0 1px 0 rgba(255,255,255,.2), inset 0 0 0 1px rgba(0,0,0,.06), 0 1px 2px rgba(17,17,17,.1), 0 8px 18px -12px rgba(17,17,17,.35)',
			} as CSSProperties}
		>
			{/* The Shetab arrow sits on the left edge of every Iranian card, whatever the language. */}
			<ShetabArrow />
			<div className="absolute inset-0 flex flex-col" style={{ padding: '6.5cqi 7cqi 6cqi' }}>
				<div className="flex items-start justify-between">
					<span className={cn('grid shrink-0 place-items-center', bank.key === 'unknown' ? 'bg-white/15 ring-1 ring-inset ring-white/25' : 'bg-white shadow-[0_2px_6px_rgba(0,0,0,.12)]')} style={{ width: '17cqi', height: '17cqi', borderRadius: '3.2cqi', padding: '1.8cqi' }}>
						{bank.key === 'unknown' ? null : logo
							// eslint-disable-next-line @next/next/no-img-element
							? <img src={logo} alt={lang === 'en' ? bank.en : bank.fa} className="size-full object-contain" loading="lazy" />
							: <span className="font-bold" style={{ color: bank.colors[0], fontSize: '5cqi' }}>{shortBankName(lang === 'en' ? bank.en : bank.fa).slice(0, 2)}</span>}
					</span>
					<CardChip />
				</div>
				<div className="relative flex flex-1 items-center justify-center">
					<span
						dir="ltr"
						className="whitespace-nowrap font-mono font-semibold tabular-nums"
						// Sized so the sixteen digits keep clear of the arrow and the edges, like a printed card.
						style={{ fontSize: '6.1cqi', letterSpacing: '.08em', textShadow: '0 1px 0 rgba(255,255,255,.14), 0 1.5px 2px rgba(0,0,0,.3)' }}
					>
						{number}
					</span>
				</div>
				<div className="flex items-end justify-between gap-3" style={{ fontSize: small ? '4.4cqi' : '4cqi' }}>
					<span className="min-w-0 truncate font-bold text-white/95">{holder ?? ''}</span>
					<span className="shrink-0 font-medium text-white/85">{lang === 'en' ? 'EXP' : 'انقضا:'} <span dir="ltr" className="font-mono">**/**</span></span>
				</div>
			</div>
		</div>
	)
}

/**
 * The Shetab mark: the embossed triangle at the middle of the left edge,
 * pointing out of the card the way it goes into an ATM. Two facets (a lit
 * upper one and a shaded lower one) and a soft shadow make it read as
 * pressed into the plastic rather than printed on it.
 */
export function ShetabArrow() {
	return (
		<svg aria-hidden viewBox="0 0 14 18" className="absolute top-1/2 -translate-y-1/2 overflow-visible" style={{ left: '2.3cqi', width: '3.9cqi', height: '5cqi', filter: 'drop-shadow(0 .3cqi .35cqi rgba(0,0,0,.32))' }}>
			<path d="M13 1.5v15L1.6 9Z" fill="rgba(206,206,214,.85)" stroke="rgba(255,255,255,.7)" strokeWidth=".6" strokeLinejoin="round" />
			<path d="M13 1.5V9H1.6Z" fill="rgba(255,255,255,.96)" />
			<path d="M13 9H1.6" stroke="rgba(0,0,0,.08)" strokeWidth=".5" />
		</svg>
	)
}

/** The gold contact chip of a bank card. */
function CardChip() {
	return (
		<span
			aria-hidden
			className="relative block shrink-0"
			style={{ width: '11.5cqi', height: '9cqi', borderRadius: '2cqi', background: 'linear-gradient(140deg, #fff3a8, #d4a017 45%, #e9b10d 70%, #ffe27a)', boxShadow: 'inset 0 0 0 1px rgba(150,105,0,.35), 0 1px 2px rgba(0,0,0,.2)' }}
		>
			<span className="absolute" style={{ inset: '22% 24%', borderRadius: '1.2cqi', background: 'linear-gradient(140deg, #f7d64a, #dca90c)', boxShadow: 'inset 0 0 0 1px rgba(150,105,0,.3)' }} />
		</span>
	)
}

const BANK_PREFIXES = ['مؤسسه اعتباری ', 'بانک ']

function shortBankName(name: string): string {
	const prefix = BANK_PREFIXES.find((value) => name.startsWith(value))
	return prefix ? name.slice(prefix.length) : name
}

/** The bank's colour mark for lists and chips. */
export function BankMark({ bankKey, size = 28, className }: { bankKey: string; size?: number; className?: string }) {
	const bank = bankByKey(bankKey)
	const logo = bankLogoUrl(bank, 'color')
	if (!logo) {
		return (
			<span
				aria-hidden
				className={cn('inline-flex shrink-0 items-center justify-center rounded-full text-[12px] font-bold text-white', className)}
				style={{ width: size, height: size, background: bank.colors[1] }}
			>
				{shortBankName(bank.fa).slice(0, 1)}
			</span>
		)
	}
	// eslint-disable-next-line @next/next/no-img-element
	return <img src={logo} alt="" width={size} height={size} className={cn('shrink-0', className)} style={{ width: size, height: size }} loading="lazy" />
}
