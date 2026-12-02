'use client'

import { useState } from 'react'

/*
 * «گفتگوها» on the analytics page (artifact «پنل طلایی»): this period as a
 * gold line over a soft fill, the period before as a dashed grey line, and a
 * tooltip with both counts for the day under the pointer (or arrow keys once
 * focused). Drawn in plain SVG so it costs nothing to load.
 */
export function TrendCompare({
	current,
	previous,
	labels,
	fa,
}: {
	current: number[]
	previous: number[]
	/** One label per point (the day). */
	labels: string[]
	fa: boolean
}) {
	const [hover, setHover] = useState<number | null>(null)
	const nf = new Intl.NumberFormat(fa ? 'fa-IR' : 'en-US')
	const W = 640
	const H = 200
	const PL = 34
	const PR = 8
	const PT = 10
	const PB = 24
	const n = Math.max(current.length, 2)
	const max = Math.max(4, ...current, ...previous)
	const top = Math.ceil(max * 1.15)
	const X = (i: number) => PL + ((W - PL - PR) * i) / (n - 1)
	const Y = (v: number) => PT + (H - PT - PB) * (1 - v / top)
	const path = (values: number[]) => values.map((v, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)},${Y(v).toFixed(1)}`).join(' ')
	const line = path(current)
	const prev = path(previous.slice(-current.length))
	const area = `${line} L${X(current.length - 1).toFixed(1)},${H - PB} L${X(0).toFixed(1)},${H - PB} Z`
	const ticks = [0, Math.round(top / 2), top]
	const labelAt = [0, Math.floor((n - 1) / 2), n - 1]
	const prevAligned = previous.slice(-current.length)

	function pick(event: React.PointerEvent<HTMLDivElement>) {
		const rect = event.currentTarget.getBoundingClientRect()
		const ratio = (event.clientX - rect.left) / rect.width
		// The SVG is drawn left to right (dir=ltr), whatever the page direction.
		const x = ratio * W
		const index = Math.round(((x - PL) / (W - PL - PR)) * (n - 1))
		setHover(Math.max(0, Math.min(current.length - 1, index)))
	}

	function step(event: React.KeyboardEvent<HTMLDivElement>) {
		if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
		event.preventDefault()
		setHover((value) => {
			const base = value ?? current.length - 1
			return Math.max(0, Math.min(current.length - 1, base + (event.key === 'ArrowRight' ? 1 : -1)))
		})
	}

	const shown = hover ?? null
	const tipLeft = shown === null ? 0 : (X(shown) / W) * 100

	return (
		<div
			dir="ltr"
			tabIndex={0}
			role="group"
			aria-label={fa ? 'نمودار گفتگوها؛ با کلیدهای جهت روزها را ببینید' : 'Conversations chart; use the arrow keys to see each day'}
			onPointerMove={pick}
			onPointerDown={pick}
			onPointerLeave={(event) => { if (event.pointerType === 'mouse') setHover(null) }}
			onKeyDown={step}
			onBlur={() => setHover(null)}
			className="relative cursor-crosshair touch-pan-y outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] focus-visible:ring-offset-4"
		>
			<svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full overflow-visible" role="img" aria-label={fa ? `${nf.format(current.reduce((a, b) => a + b, 0))} گفتگو در این بازه` : `${current.reduce((a, b) => a + b, 0)} conversations in this period`}>
				<defs>
					<linearGradient id="vg-trend-fill" x1="0" y1="0" x2="0" y2="1">
						<stop offset="0" stopColor="var(--chart)" stopOpacity="0.16" />
						<stop offset="1" stopColor="var(--chart)" stopOpacity="0" />
					</linearGradient>
				</defs>
				{ticks.map((tick) => (
					<g key={tick}>
						<line x1={PL} x2={W - PR} y1={Y(tick)} y2={Y(tick)} stroke="var(--border-subtle)" />
						<text x={0} y={Y(tick) + 4} fontSize="10.5" fill="var(--text-muted)">{nf.format(tick)}</text>
					</g>
				))}
				<path d={area} fill="url(#vg-trend-fill)" />
				{prevAligned.length ? <path d={prev} fill="none" stroke="var(--text-muted)" strokeWidth="1.5" strokeDasharray="4 4" opacity="0.7" /> : null}
				<path d={line} fill="none" stroke="var(--chart)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
				{labelAt.map((i, k) => (
					<text key={i} x={X(i)} y={H - 4} fontSize="10.5" fill="var(--text-muted)" textAnchor={k === 0 ? 'start' : k === 2 ? 'end' : 'middle'}>{labels[i] ?? ''}</text>
				))}
				{shown !== null && (
					<g>
						<line x1={X(shown)} x2={X(shown)} y1={PT} y2={H - PB} stroke="var(--border-default)" />
						{prevAligned[shown] !== undefined && <circle cx={X(shown)} cy={Y(prevAligned[shown])} r="4.5" fill="var(--bg-elevated)" stroke="var(--text-muted)" strokeWidth="2" />}
						<circle cx={X(shown)} cy={Y(current[shown])} r="5" fill="var(--bg-elevated)" stroke="var(--chart)" strokeWidth="2.4" />
					</g>
				)}
			</svg>
			{shown !== null && (
				<div
					dir={fa ? 'rtl' : 'ltr'}
					className="pointer-events-none absolute top-0 z-10 min-w-[9.5rem] rounded-[14px] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2.5 text-[12px] shadow-[var(--elev-2)]"
					style={{ left: `clamp(0%, calc(${tipLeft}% - 4.75rem), calc(100% - 9.5rem))` }}
				>
					<b className="block text-[13px] text-[var(--text-primary)]">{labels[shown]}</b>
					<div className="mt-1.5 flex items-center gap-2"><i className="h-[30px] w-[3px] rounded-[2px] bg-[var(--chart)]" /><span><span className="block text-[var(--text-muted)]">{fa ? 'این بازه' : 'This period'}</span><b className="text-[13.5px] text-[var(--text-primary)]">{nf.format(current[shown])} {fa ? 'گفتگو' : 'chats'}</b></span></div>
					{prevAligned[shown] !== undefined && (
						<div className="mt-1.5 flex items-center gap-2"><i className="h-[30px] w-[3px] rounded-[2px] bg-[var(--border-hover)]" /><span><span className="block text-[var(--text-muted)]">{fa ? 'بازهٔ قبل' : 'Period before'}</span><b className="text-[13.5px] text-[var(--text-primary)]">{nf.format(prevAligned[shown])} {fa ? 'گفتگو' : 'chats'}</b></span></div>
					)}
				</div>
			)}
		</div>
	)
}
