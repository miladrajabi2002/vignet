'use client'

import { useEffect, useRef } from 'react'

export function useSettingsFragment<T extends HTMLElement = HTMLDivElement>() {
  const root = useRef<T>(null)

  useEffect(() => {
    // The settings can arrive after the route's loading skeleton.
    const target = document.getElementById(window.location.hash.slice(1))
    if (!target || !root.current?.contains(target)) return

    target.scrollIntoView({ block: 'start', behavior: 'instant' })
    target.focus({ preventScroll: true })
  }, [])

  return root
}
