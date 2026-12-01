'use client'

import { createContext, useTransition, type ComponentProps } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { openConversationWithTransition } from '@/lib/conversations/route-transition'

/** True while this link's conversation loads; `useLinkStatus` only sees the link's own navigation. */
export const ConversationPending = createContext(false)

/** A link into a conversation, with the soft hand-off (lib/conversations/route-transition.ts). */
export function ConversationLink({ href, morph = false, onClick, children, ...props }: Omit<ComponentProps<typeof Link>, 'href'> & {
	href: string
	/** This link is the list row that turns into the conversation's header. */
	morph?: boolean
}) {
	const router = useRouter()
	const [pending, startTransition] = useTransition()
	return (
		<Link
			{...props}
			href={href}
			onClick={(event) => {
				onClick?.(event)
				const navigate = () => startTransition(() => router.push(href))
				if (openConversationWithTransition(event, navigate, morph ? event.currentTarget : null)) event.preventDefault()
			}}
		>
			<ConversationPending.Provider value={pending}>{children}</ConversationPending.Provider>
		</Link>
	)
}
