/**
 * Short vibration ticks for touch moments that deserve a physical answer:
 * a long-press that starts selection, an action sheet opening, a destructive
 * action being confirmed, and in a conversation: sending a reply, «حل شد» and
 * switching the AI on or off. Android Chrome honours them; iOS Safari has no web
 * vibration API, so the call is a silent no-op there. Browsers also ignore
 * it without a recent user gesture, which is exactly when these fire.
 */
const PATTERNS = {
  /** A row joins or leaves a selection. */
  selection: 6,
  /** A sheet or menu opens under the finger. */
  open: 8,
  /** A long-press arms (selection mode starts). */
  impact: 10,
  /** A destructive action is confirmed. */
  confirm: 12,
} as const

export type HapticKind = keyof typeof PATTERNS

export function haptic(kind: HapticKind) {
  if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return
  try {
    navigator.vibrate(PATTERNS[kind])
  } catch {
    // Vibration is decoration; a refusal must never surface.
  }
}
