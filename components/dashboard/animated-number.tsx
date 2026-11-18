'use client'

import { RollingNumber } from '@/components/ui/rolling-number'

/**
 * A changing number (credit dropping after a reply, a top-up landing) rolls
 * only the digits that change, up when it grows and down when it shrinks, so
 * the change is seen at a glance. It used to count every digit through React
 * state each frame; the roll moves with `transform` and renders once.
 * First paint and reduced motion show the value as is.
 *
 * `duration` is kept for callers and no longer used: the roll has one timing.
 */
export function AnimatedNumber({ value, locale }: { value: number; locale: string; duration?: number }) {
  return <RollingNumber value={value} locale={locale} />
}
