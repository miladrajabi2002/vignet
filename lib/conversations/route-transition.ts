/**
 * The soft hand-off from a conversation list to a conversation: the page
 * cross-fades and, from a desktop row, the row grows into the conversation's
 * header. Uses the browser's own View Transitions (no framework flag); where
 * they are missing, or motion is reduced, navigation stays as it was.
 * Styles: `html[data-conv-vt]` in app/ui-system.css; the destination marks its
 * header with `data-conv-head`.
 */

/** The old screen stays frozen while we wait, so give up quickly. */
const WAIT_MS = 600

/** The most recent transition; only it may clear `data-conv-vt`. */
let latest = 0

function headerArrived() {
	return new Promise<void>((resolve) => {
		const done = () => {
			observer.disconnect()
			window.clearTimeout(timer)
			resolve()
		}
		const observer = new MutationObserver(() => {
			if (document.querySelector('[data-conv-head]')) done()
		})
		observer.observe(document.body, { childList: true, subtree: true })
		const timer = window.setTimeout(done, WAIT_MS)
	})
}

interface LinkClick {
	button: number
	metaKey: boolean
	ctrlKey: boolean
	shiftKey: boolean
	altKey: boolean
	defaultPrevented: boolean
}

/**
 * Runs `navigate` inside a view transition. Returns false, having done
 * nothing, when the click should be left to the link itself.
 * `row` is the element that turns into the header, if there is one.
 */
export function openConversationWithTransition(click: LinkClick, navigate: () => void, row: HTMLElement | null): boolean {
	if (click.defaultPrevented || click.button !== 0 || click.metaKey || click.ctrlKey || click.shiftKey || click.altKey) return false
	if (typeof document.startViewTransition !== 'function' || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return false

	const root = document.documentElement
	const id = ++latest
	root.setAttribute('data-conv-vt', row ? 'morph' : 'fade')
	if (row) row.style.viewTransitionName = 'conv-head'
	const transition = document.startViewTransition(() => {
		// The row keeps the name only in the old picture.
		const arrived = headerArrived()
		navigate()
		return arrived.then(() => {
			if (row) row.style.viewTransitionName = ''
		})
	})
	// A skipped transition (a second click, a hidden tab) still navigates.
	transition.ready.catch(() => undefined)
	void transition.finished.finally(() => {
		if (row) row.style.viewTransitionName = ''
		// A newer transition (a second click) owns the attribute now.
		if (id === latest) root.removeAttribute('data-conv-vt')
	}).catch(() => undefined)
	return true
}
