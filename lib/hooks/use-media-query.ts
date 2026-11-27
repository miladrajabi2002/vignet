'use client'

import { useEffect, useState } from 'react'

/** Live `matchMedia` result. Starts as `initial` on the server and first paint. */
export function useMediaQuery(query: string, initial = false) {
  const [matches, setMatches] = useState(initial)
  useEffect(() => {
    const media = window.matchMedia(query)
    const update = () => setMatches(media.matches)
    update()
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [query])
  return matches
}

/** The dashboard's phone/desktop split (Tailwind `md`), shared by every sheet. */
export const DESKTOP_QUERY = '(min-width: 768px)'
