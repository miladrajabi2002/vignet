/**
 * Last known Instagram connection state, kept in a cookie so the route's
 * loading.tsx (which cannot query the database without delaying the first
 * frame) can draw the right skeleton: the connect card or the scenarios
 * manager. The page writes it on every visit; before the first visit it is
 * unknown and the loading view shows a spinner instead of guessing.
 */
export const IG_STATE_COOKIE = 'vg-ig-state'

export type InstagramStateHint = 'connected' | 'none' | 'unknown'

export function readInstagramHint(value: string | undefined): InstagramStateHint {
  return value === 'connected' || value === 'none' ? value : 'unknown'
}
