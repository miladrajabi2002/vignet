'use client'

import { useEffect } from 'react'
import { IG_STATE_COOKIE } from '@/lib/instagram/state-hint'

/** Remembers whether Instagram is connected, for the next visit's skeleton. */
export function InstagramStateHint({ connected }: { connected: boolean }) {
  useEffect(() => {
    try {
      document.cookie = `${IG_STATE_COOKIE}=${connected ? 'connected' : 'none'}; path=/; max-age=31536000; samesite=lax`
    } catch {
      // A blocked cookie only costs the next visit a spinner.
    }
  }, [connected])
  return null
}
