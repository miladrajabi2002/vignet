'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Pin, PinOff } from '@/components/ui/icons'
import { notify } from '@/lib/notify'
import type { SwipeAction } from '@/components/ui/swipe-row'

/*
 * Pin a conversation to the top of the inbox («سنجاق‌شده») or unpin it:
 * from a row's ⋯ menu, the conversation's own menu, or a swipe on phones.
 */
export function useConversationPin(conversationId: string, initialPinned: boolean, fa: boolean) {
	const router = useRouter()
	const [pinned, setPinned] = useState(initialPinned)
	const [busy, setBusy] = useState(false)

	async function toggle(): Promise<boolean> {
		if (busy) return false
		const next = !pinned
		setBusy(true)
		setPinned(next)
		const ok = await fetch(`/api/conversations/${conversationId}`, {
			method: 'PATCH',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ pinned: next }),
		}).then((response) => response.ok).catch(() => false)
		setBusy(false)
		if (!ok) {
			setPinned(!next)
			notify.error(fa ? 'سنجاق عوض نشد. دوباره تلاش کنید.' : 'Could not change the pin. Try again.')
			return false
		}
		notify.success(next ? (fa ? 'گفتگو سنجاق شد' : 'Conversation pinned') : (fa ? 'سنجاق برداشته شد' : 'Unpinned'))
		router.refresh()
		return true
	}

	const label = pinned ? (fa ? 'برداشتن سنجاق' : 'Unpin') : (fa ? 'سنجاق کردن' : 'Pin')
	const Icon = pinned ? PinOff : Pin
	const swipeAction: SwipeAction = {
		key: 'pin',
		label: pinned ? (fa ? 'برداشتن' : 'Unpin') : (fa ? 'سنجاق' : 'Pin'),
		icon: Icon,
		tone: 'neutral',
		fullSwipe: false,
		onAction: toggle,
	}
	return { pinned, busy, toggle, label, Icon, swipeAction }
}
