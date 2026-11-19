'use client'

import { useEffect } from 'react'
import { notify } from '@/lib/notify'

const SIGN_IN_NOTICE = 'vigent:sign-in-notice'

// Sign-in loads a fresh document so the server can read the session cookie.
export function announceSignIn(message: string) {
  notify.success(message, { id: SIGN_IN_NOTICE })
  try {
    sessionStorage.setItem(SIGN_IN_NOTICE, String(Date.now()))
  } catch {
    // The notice is already visible on the sign-in page if storage is unavailable.
  }
}

/** Re-shows the sign-in notice on the first page after the reload. */
export function AuthFeedback({ signedIn }: { signedIn: string }) {
  useEffect(() => {
    try {
      const timestamp = sessionStorage.getItem(SIGN_IN_NOTICE)
      sessionStorage.removeItem(SIGN_IN_NOTICE)
      if (timestamp && Date.now() - Number(timestamp) < 30_000) {
        notify.success(signedIn, { id: SIGN_IN_NOTICE })
      }
    } catch {
      // Storage is optional.
    }
  }, [signedIn])

  return null
}
