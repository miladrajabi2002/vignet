'use client'

import { useEffect } from 'react'
import { notify } from '@/lib/notify'

const SIGN_IN_NOTICE = 'vigent:sign-in-notice'

// Sign-in loads a fresh document so the server can read the session cookie.
// The form shows its own success state until then, so the toast waits for the
// page after the reload instead of flashing on both sides of it.
export function announceSignIn() {
  try {
    sessionStorage.setItem(SIGN_IN_NOTICE, String(Date.now()))
  } catch {
    // Storage is optional; the form's success state still confirms the sign-in.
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
