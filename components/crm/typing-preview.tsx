'use client'

import type { ReactNode } from 'react'
import { useCustomerTyping } from '@/lib/live/typing-store'

/** «در حال نوشتن…» in gold, with its breathing dot (T2: inbox rows and the conversation header). */
export function TypingNow({ locale, className }: { locale: 'fa' | 'en'; className?: string }) {
	return (
		<span className={`typing-now ${className ?? ''}`} role="status">
			<span className="typing-now-dot" aria-hidden="true" />
			{locale === 'fa' ? 'در حال نوشتن…' : 'typing…'}
		</span>
	)
}

/** An inbox row's preview line, swapped for «در حال نوشتن…» while the web visitor types. */
export function TypingPreview({
	conversationId,
	locale,
	children,
}: {
	conversationId: string
	locale: 'fa' | 'en'
	children: ReactNode
}) {
	const typing = useCustomerTyping(conversationId)
	return typing ? <TypingNow locale={locale} className="min-w-0 flex-1 truncate" /> : <>{children}</>
}
