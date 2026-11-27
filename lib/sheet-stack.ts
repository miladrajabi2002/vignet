'use client'

/**
 * Which phone sheets are open, in the order they opened. A sheet that has
 * another one on top of it "steps back" (scales down a little), like iOS
 * stacked sheets: an ActionSheet confirm over a bottom sheet, a discard
 * prompt over a form.
 */

import { useEffect, useId, useSyncExternalStore } from 'react'

let stack: readonly string[] = []
const listeners = new Set<() => void>()

function emit() {
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

const getSnapshot = () => stack
// One frozen array: a new [] on every call makes React warn and re-render.
const NO_LAYERS: readonly string[] = Object.freeze([])
const getServerSnapshot = (): readonly string[] => NO_LAYERS

/** Registers this sheet while `open`; returns true while another sheet sits on top of it. */
export function useSheetLayer(open: boolean): boolean {
  const id = useId()
  const layers = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot)

  useEffect(() => {
    if (!open) return
    stack = [...stack, id]
    emit()
    return () => {
      stack = stack.filter((entry) => entry !== id)
      emit()
    }
  }, [open, id])

  const index = layers.indexOf(id)
  return open && index !== -1 && index < layers.length - 1
}
