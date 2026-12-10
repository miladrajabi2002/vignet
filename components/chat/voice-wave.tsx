import type { CSSProperties } from 'react'
import { cn } from '@/lib/utils'

/**
 * The live voice meter every composer shows while recording (design option A).
 * Bars are round 3px dots in silence, breathing outward from the middle while
 * nothing is heard; useVoiceRecorder writes --l (0–1) on each
 * one through `barRef`, newest level in the middle, older ones rippling outward,
 * so the wave stays symmetric. Colour comes from `currentColor`.
 */
export function VoiceWave({
	bars,
	barRef,
	className,
}: {
	bars: number
	barRef: (i: number) => (el: HTMLElement | null) => void
	className?: string
}) {
	return (
		// data-silent starts on: until the voice is heard the dots breathe (the hook clears it).
		<span aria-hidden data-silent="" className={cn('vg-wave flex h-8 min-w-0 flex-1 items-center justify-center gap-[3px] overflow-hidden', className)}>
			{Array.from({ length: bars }, (_, i) => (
				<span key={i} ref={barRef(i)} className="vg-wave-bar" style={{ '--i': Math.abs(i - (bars - 1) / 2) } as CSSProperties} />
			))}
		</span>
	)
}

/**
 * A thin ring around the send button that fills as a recording nears its
 * limit (option A). Sits inside the button, 4px outside its edge.
 */
export function RecordingRing({ progress }: { progress: number }) {
	const p = Math.max(0, Math.min(1, progress))
	return (
		<svg aria-hidden viewBox="0 0 100 100" className="pointer-events-none absolute -inset-1 -rotate-90 overflow-visible">
			<circle cx="50" cy="50" r="49" fill="none" strokeWidth="2" vectorEffect="non-scaling-stroke" className="stroke-[color-mix(in_srgb,var(--text-primary)_10%,transparent)]" />
			<circle
				cx="50"
				cy="50"
				r="49"
				fill="none"
				strokeWidth="2"
				strokeLinecap="round"
				vectorEffect="non-scaling-stroke"
				pathLength={100}
				strokeDasharray="100"
				strokeDashoffset={100 * (1 - p)}
				className="stroke-[var(--accent-strong)] transition-[stroke-dashoffset] duration-1000 ease-linear motion-reduce:transition-none"
			/>
		</svg>
	)
}
