import { Users } from '@/components/ui/icons'
import { compactFollowers } from '@/lib/format'
import { cn } from '@/lib/utils'

/**
 * An Instagram sender's follower count, short and quiet: «12.4k» with a small
 * people mark in the inbox row, «12.4k فالوور» where there is room for the
 * word. The exact number is in the tooltip and for screen readers.
 */
export function FollowerCount({
	value,
	locale,
	label = false,
	className,
}: {
	value: number
	locale: 'fa' | 'en'
	/** Write «فالوور» after the number instead of the people mark. */
	label?: boolean
	className?: string
}) {
	const fa = locale === 'fa'
	const word = fa ? 'فالوور' : 'followers'
	const exact = `${value.toLocaleString(fa ? 'fa-IR' : 'en-US')} ${word}`
	return (
		<span title={exact} className={cn('inline-flex shrink-0 items-center gap-1 whitespace-nowrap tabular-nums', className)}>
			{!label && <Users aria-hidden="true" className="h-[11px] w-[11px] shrink-0 opacity-80" strokeWidth={2.2} />}
			<span dir="ltr" aria-hidden="true">{compactFollowers(value)}</span>
			{label && <span aria-hidden="true">{word}</span>}
			<span className="sr-only">{exact}</span>
		</span>
	)
}
