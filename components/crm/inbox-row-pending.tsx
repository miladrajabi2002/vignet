'use client'

import { useContext } from 'react'
import { useLinkStatus } from 'next/link'
import { Loader2 } from '@/components/ui/icons'
import { ConversationPending } from '@/components/crm/conversation-link'

/** Spinner inside an inbox row while its conversation is loading. */
export function InboxRowPending() {
  const { pending } = useLinkStatus()
  const opening = useContext(ConversationPending)
  if (!pending && !opening) return null
  return <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-[var(--text-muted)] motion-reduce:animate-none" aria-hidden="true" />
}
