'use client'

import { useLinkStatus } from 'next/link'

/**
 * Put inside a <Link>: while its page is on the way, the link pulses
 * (app/globals.css, `a:has(> .link-pending)`). List pages inside tab groups
 * keep the old page on screen instead of a skeleton, so a pager link needs
 * its own sign that something is happening.
 */
export function LinkPending() {
	const { pending } = useLinkStatus()
	return pending ? <span className="link-pending" aria-hidden="true" /> : null
}
