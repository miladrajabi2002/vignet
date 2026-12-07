import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'
import { ChipLabel } from '@/components/ui/chip-label'

/**
 * One status chip for the whole product (ط۵). Tones follow the public
 * site's palette: `ok` green, `warn` amber, `danger` red, `signal` violet
 * for live / in-progress / AI states, `live` ink, `neutral` grey. Styles live
 * in app/ui-system.css (`.ui-chip*`) so tables, cards and sheets agree.
 */
export type ChipTone = 'ok' | 'warn' | 'danger' | 'signal' | 'live' | 'neutral'

export function StatusChip({
	tone,
	children,
	dot = false,
	pulse = false,
	className,
}: {
	tone: ChipTone
	children: ReactNode
	/** Leading status dot. */
	dot?: boolean
	/** The live ring around the dot — for states that need attention now. */
	pulse?: boolean
	className?: string
}) {
	return (
		<span className={cn('ui-chip', `ui-chip-${tone}`, className)}>
			{dot || pulse ? (
				<span aria-hidden className="relative inline-flex">
					{pulse ? <span className="ui-live-ring" /> : null}
					<span className="ui-chip-dot relative" />
				</span>
			) : null}
			<ChipLabel state={`${tone}:${typeof children === 'string' ? children : ''}`}>{children}</ChipLabel>
		</span>
	)
}

/** Maps legacy tone names (admin + dashboard) onto the chip tones. */
export const LEGACY_TONE: Record<string, ChipTone> = {
	success: 'ok',
	warning: 'warn',
	danger: 'danger',
	info: 'signal',
	muted: 'neutral',
	default: 'live',
}
