'use client'

import { useLayoutEffect, useRef, type RefObject } from 'react'
import { scrollBoxTo } from '@/lib/scroll-box'

/**
 * THE keyboard rule for every full-screen chat on a phone (chat link,
 * Vigento): the shell is `fixed inset-x-0 top-0 h-dvh` and, while the soft
 * keyboard is open, follows the *visible* viewport — height = what is left
 * above the keyboard, top = how far iOS panned the page — so the header stays
 * on screen and the composer sits right above the keyboard. Without this an
 * in-flow page is pushed up by iOS and the chat disappears off the top.
 *
 * - Inline height/top are written only while the keyboard is open; without it
 *   they are dropped and the CSS size rules. iOS often sends no last event once
 *   the keyboard has closed, so every focus change re-checks a frame later and
 *   again when the keyboard animation is over.
 * - A zoomed page (vv.scale > 1) is not a keyboard: nothing is pinned.
 * - The page itself never scrolls while mounted (html overflow hidden).
 *
 * While the keyboard is open the shell carries `data-keyboard`, so CSS can
 * cap what sits inside it to the space that is left (see .sheet-panel).
 *
 * `onKeyboard` runs each time the keyboard is (still) open after a viewport
 * change; by default the focused field is brought into view inside its own
 * scroll area (never by scrolling the page). `active: false` detaches, for a
 * shell that only exists while open (pass the open flag). `page: false` is for
 * an overlay over a scrolled page (a sheet): it leaves the page's overflow
 * and scroll position alone — the page shell owns those.
 */
export function useKeyboardFit(
  rootRef: RefObject<HTMLElement | null>,
  options: { query?: string; onKeyboard?: () => void; active?: boolean; page?: boolean } = {},
) {
  const { query = '(max-width: 767px)', active = true, page = true } = options
  const onKeyboard = useRef(options.onKeyboard)
  useLayoutEffect(() => {
    onKeyboard.current = options.onKeyboard
  })

  useLayoutEffect(() => {
    const root = rootRef.current
    if (!active || !root || typeof window.matchMedia !== 'function') return
    const media = window.matchMedia(query)
    const vv = window.visualViewport
    const html = document.documentElement
    const previous = html.style.overflow
    const release = () => {
      root.style.removeProperty('height')
      root.style.removeProperty('top')
      root.removeAttribute('data-keyboard')
    }
    const fit = () => {
      if (!media.matches) {
        release()
        if (page) html.style.overflow = previous
        return
      }
      if (page) html.style.overflow = 'hidden'
      if (!vv) return
      // The layout viewport keeps its height under the keyboard; the visual one shrinks.
      const layoutHeight = Math.max(window.innerHeight, html.clientHeight)
      const keyboard = layoutHeight - vv.height > 100 && vv.scale < 1.05
      if (keyboard) {
        root.style.height = `${vv.height}px`
        root.style.top = `${vv.offsetTop}px`
        root.setAttribute('data-keyboard', '')
        if (onKeyboard.current) onKeyboard.current()
        else keepFocusedFieldInView(root)
      } else {
        release()
        if (page && vv.scale < 1.05 && (window.scrollY !== 0 || window.scrollX !== 0)) window.scrollTo(0, 0)
      }
    }
    let frame = 0
    let late: number | undefined
    const settle = () => {
      fit()
      cancelAnimationFrame(frame)
      window.clearTimeout(late)
      frame = requestAnimationFrame(fit)
      late = window.setTimeout(fit, 400)
    }
    fit()
    media.addEventListener('change', fit)
    vv?.addEventListener('resize', settle)
    vv?.addEventListener('scroll', fit)
    window.addEventListener('resize', settle)
    window.addEventListener('orientationchange', settle)
    root.addEventListener('focusin', settle)
    root.addEventListener('focusout', settle)
    return () => {
      cancelAnimationFrame(frame)
      window.clearTimeout(late)
      media.removeEventListener('change', fit)
      vv?.removeEventListener('resize', settle)
      vv?.removeEventListener('scroll', fit)
      window.removeEventListener('resize', settle)
      window.removeEventListener('orientationchange', settle)
      root.removeEventListener('focusin', settle)
      root.removeEventListener('focusout', settle)
      if (page) html.style.overflow = previous
      release()
    }
  }, [rootRef, query, active, page])
}

/**
 * Bring the focused field inside `root` into view by scrolling its nearest
 * scrollable ancestor only. scrollIntoView() is not used: it can also scroll
 * the page, which is exactly what pushes a phone layout off screen.
 */
export function keepFocusedFieldInView(root: HTMLElement) {
  const active = document.activeElement
  if (!(active instanceof HTMLElement) || !root.contains(active) || active === root) return
  let box: HTMLElement | null = active.parentElement
  while (box && box !== root) {
    const overflow = getComputedStyle(box).overflowY
    if ((overflow === 'auto' || overflow === 'scroll') && box.scrollHeight > box.clientHeight) break
    box = box.parentElement
  }
  if (!box || box === root) return
  const area = box.getBoundingClientRect()
  const field = active.getBoundingClientRect()
  if (field.top >= area.top + 12 && field.bottom <= area.bottom - 12) return
  scrollBoxTo(box, box.scrollTop + field.top - area.top - area.height / 2 + field.height / 2)
}
