'use client'

import { useSyncExternalStore } from 'react'

/**
 * Which conversations' customers are typing right now, shared by everything on
 * the dashboard that shows «در حال نوشتن…»: the inbox rows (fed by the inbox's
 * live probe) and the open conversation's header (fed by its thread poll).
 * Each source owns its own set; a conversation is typing when any source says so.
 */
/** Clients ping «typing» no more often than this while someone keeps typing. */
export const TYPING_PING_MS = 3_000

const sources = new Map<string, ReadonlySet<string>>()
const listeners = new Set<() => void>()
let snapshot: ReadonlySet<string> = new Set()

function rebuild() {
  const next = new Set<string>()
  sources.forEach((ids) => ids.forEach((id) => next.add(id)))
  const same = next.size === snapshot.size && [...next].every((id) => snapshot.has(id))
  if (same) return
  snapshot = next
  listeners.forEach((listener) => listener())
}

/** Replace what one source knows (e.g. 'inbox', or 'thread:<id>'). */
export function setTypingSource(source: string, ids: Iterable<string>): void {
  sources.set(source, new Set(ids))
  rebuild()
}

export function clearTypingSource(source: string): void {
  if (!sources.delete(source)) return
  rebuild()
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

const EMPTY: ReadonlySet<string> = new Set()

/** True while this conversation's customer is typing. */
export function useCustomerTyping(conversationId: string | null | undefined): boolean {
  const ids = useSyncExternalStore(subscribe, () => snapshot, () => EMPTY)
  return Boolean(conversationId && ids.has(conversationId))
}
