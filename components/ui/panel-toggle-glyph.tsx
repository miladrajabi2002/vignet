import { cn } from '@/lib/utils'

/**
 * The mark on every "fold / unfold a pane" button (the rail, a conversation's
 * details). A thin rounded window with a hairline divider; the pane it opens
 * fills softly while open and empties when folded, so the button shows the
 * state at a glance instead of flipping a solid slab.
 *
 * `side` is the pane's edge in reading order: `start` for the rail, `end` for
 * a details pane. Drawn for LTR and mirrored under [dir=rtl].
 */
export function PanelToggleGlyph({ open, side, className }: { open: boolean; side: 'start' | 'end'; className?: string }) {
	const dividerX = side === 'start' ? 7.5 : 12.5
	// The pane fills the window's inner edge, its outer corners following the frame.
	const pane = side === 'start'
		? 'M7.5 4.05H6a2.95 2.95 0 0 0-2.95 2.95v6A2.95 2.95 0 0 0 6 15.95h1.5Z'
		: 'M12.5 4.05H14a2.95 2.95 0 0 1 2.95 2.95v6A2.95 2.95 0 0 1 14 15.95h-1.5Z'
	return (
		<svg
			viewBox="0 0 20 20"
			fill="none"
			aria-hidden="true"
			data-open={open ? 'true' : 'false'}
			className={cn('panel-glyph rtl:-scale-x-100', className)}
		>
			<rect x="2.25" y="3.25" width="15.5" height="13.5" rx="3.75" stroke="currentColor" strokeWidth="1.6" />
			<path className="panel-glyph-pane" d={pane} fill="currentColor" />
			<path d={`M${dividerX} 3.75v12.5`} stroke="currentColor" strokeWidth="1.6" />
			<path className="panel-glyph-tick" d={side === 'start' ? 'M4.75 7.75h1M4.75 10h1' : 'M14.25 7.75h1M14.25 10h1'} stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
		</svg>
	)
}
