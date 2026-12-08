'use client'

import { usePathname } from 'next/navigation'
import type { ReactNode } from 'react'

/**
 * One loading.tsx for a group of tab pages (artifact «جابه‌جایی بین تب‌ها»).
 *
 * Tab pages sit one level under a shared segment, so switching tabs keeps
 * the old page on screen (no Suspense boundary in between) instead of
 * swapping it for a skeleton. The skeleton that still shows when you arrive
 * from elsewhere lives above that segment and picks the page's own mirror
 * by the URL: the first prefix that matches (`*` stands for one segment,
 * such as an id), or `fallback`.
 */
export function LoadingByPath({ routes, fallback }: { routes: Array<[prefix: string, skeleton: ReactNode]>; fallback: ReactNode }) {
	const pathname = usePathname()
	const hit = routes.find(([prefix]) => matchesPrefix(pathname, prefix))
	return <>{hit ? hit[1] : fallback}</>
}

function matchesPrefix(pathname: string, prefix: string) {
	const pattern = prefix
		.split('*')
		.map((part) => part.replace(/[.+?^${}()|[\]\\]/g, '\\$&'))
		.join('[^/]+')
	return new RegExp(`^${pattern}(?:/|$)`).test(pathname)
}
