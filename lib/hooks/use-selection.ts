'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

/**
 * Multi-select state for a list of rows, shared by the dashboard lists.
 *
 * - `toggle(id, { range: true })` (Shift+click) selects everything between
 *   the last toggled row and this one, in list order.
 * - When the list changes (a live refresh brings new rows, a filter drops
 *   some), ids that are no longer listed fall out of the selection; new rows
 *   arrive unselected. The selection itself survives the refresh.
 */
export function useSelection(ids: readonly string[]) {
  const [selected, setSelected] = useState<ReadonlySet<string>>(() => new Set())
  const anchorRef = useRef<string | null>(null)
  const idsRef = useRef(ids)
  idsRef.current = ids
  const idsKey = ids.join('|')

  useEffect(() => {
    setSelected((current) => {
      if (current.size === 0) return current
      const listed = new Set(idsRef.current)
      const kept = new Set(Array.from(current).filter((id) => listed.has(id)))
      return kept.size === current.size ? current : kept
    })
  }, [idsKey])

  const toggle = useCallback((id: string, options?: { range?: boolean; value?: boolean }) => {
    setSelected((current) => {
      const next = new Set(current)
      const anchor = anchorRef.current
      if (options?.range && anchor && anchor !== id) {
        const list = idsRef.current
        const from = list.indexOf(anchor)
        const to = list.indexOf(id)
        if (from !== -1 && to !== -1) {
          for (const rowId of list.slice(Math.min(from, to), Math.max(from, to) + 1)) next.add(rowId)
          anchorRef.current = id
          return next
        }
      }
      const on = options?.value ?? !next.has(id)
      if (on) next.add(id)
      else next.delete(id)
      anchorRef.current = id
      return next
    })
  }, [])

  const selectAll = useCallback(() => {
    setSelected(new Set(idsRef.current))
  }, [])

  const clear = useCallback(() => {
    anchorRef.current = null
    setSelected((current) => (current.size ? new Set() : current))
  }, [])

  return useMemo(
    () => ({
      selected,
      size: selected.size,
      ids: Array.from(selected),
      allSelected: ids.length > 0 && selected.size === ids.length,
      isSelected: (id: string) => selected.has(id),
      toggle,
      selectAll,
      clear,
    }),
    // `ids.length` is all `allSelected` reads from the list.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [selected, ids.length, toggle, selectAll, clear],
  )
}

export type Selection = ReturnType<typeof useSelection>
