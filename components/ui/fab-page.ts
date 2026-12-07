/**
 * Phones: a create button (CreateFab) that leads to a new page opens it like
 * a container: the ink pill grows from its spot to the whole screen, its +
 * turns and its words blur away, and the ink melts into the page canvas.
 * When the new page has arrived, the canvas lifts off and the page settles
 * up into place. Sheets do not use this: they rise from the bottom edge
 * (SideSheet).
 *
 * The cover lives on <body>, outside React, so it outlives the page that
 * owned the button. It never waits on the page: the grow starts on the tap,
 * the navigation runs at the same time, and a slow network shows a quiet
 * pulse instead of a frozen screen. Styles: `.fab-page-*` in app/globals.css.
 */

const GROW_MS = 520
const REVEAL_MS = 300
const SETTLE_MS = 460
/** After this, the cover lifts whether the page came or not. */
const GIVE_UP_MS = 6000
// iOS-like sheet curve: fast out of the button, long settle into place.
const EASE_SHEET = 'cubic-bezier(0.32, 0.72, 0, 1)'
const EASE_OUT = 'cubic-bezier(0.23, 1, 0.32, 1)'

let active: (() => void) | null = null

function here() {
  return location.pathname + location.search
}

/**
 * Grows `surface` over the screen and calls `navigate`. Returns false, having
 * done nothing, when the browser should handle the click itself.
 */
export function openPageFromFab(surface: HTMLElement, navigate: () => void): boolean {
  if (typeof surface.animate !== 'function' || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return false
  active?.()

  // Folded (scrolling down), only the mark's square shows: the clip-path hides
  // the rest of the pill, which getBoundingClientRect still counts.
  const markBox = (surface.querySelector('.create-fab-btn') as HTMLElement | null)?.getBoundingClientRect()
  const folded = document.documentElement.hasAttribute('data-shell-hidden')
  const from = folded && markBox ? markBox : surface.getBoundingClientRect()
  const style = getComputedStyle(surface)
  const radius = style.borderTopLeftRadius || '18px'

  const cover = document.createElement('div')
  cover.className = 'fab-page-cover'
  cover.setAttribute('aria-hidden', 'true')
  const ink = document.createElement('div')
  ink.className = 'fab-page-ink'
  ink.style.backgroundColor = style.backgroundColor
  const face = document.createElement('div')
  face.className = 'fab-page-face'
  face.style.color = style.color
  for (const child of Array.from(surface.children)) face.appendChild(child.cloneNode(true))
  const pulse = document.createElement('div')
  pulse.className = 'fab-page-pulse'
  pulse.append(document.createElement('i'), document.createElement('i'), document.createElement('i'))
  cover.append(ink, face, pulse)
  document.body.appendChild(cover)
  document.documentElement.setAttribute('data-fab-page', '')

  const w = window.innerWidth
  const h = window.innerHeight
  const box = (left: number, top: number, width: number, height: number) => ({
    left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px`,
  })
  cover.animate(
    [
      { ...box(from.left, from.top, from.width, from.height), borderRadius: radius, boxShadow: '0 12px 28px rgba(17,17,17,0.28)' },
      { ...box(0, 0, w, h), borderRadius: '0px', boxShadow: '0 0 0 rgba(17,17,17,0)' },
    ],
    { duration: GROW_MS, easing: EASE_SHEET, fill: 'forwards' },
  )
  // Ink holds while the pill leaves the button, then melts into the canvas.
  ink.animate([{ opacity: 1 }, { opacity: 1, offset: 0.28 }, { opacity: 0 }], { duration: GROW_MS, easing: 'ease-in-out', fill: 'forwards' })
  face.querySelector('.create-fab-label')?.animate(
    [{ opacity: 1, filter: 'blur(0px)', transform: 'none' }, { opacity: 0, filter: 'blur(4px)', transform: 'translateX(-12px)' }],
    { duration: 170, easing: 'ease-out', fill: 'forwards' },
  )
  face.querySelector('.create-fab-btn svg')?.animate(
    [{ transform: folded ? 'rotate(90deg)' : 'none' }, { transform: 'rotate(180deg) scale(0.6)' }],
    { duration: 300, easing: EASE_OUT, fill: 'forwards' },
  )
  face.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, delay: 120, easing: 'ease-out', fill: 'forwards' })

  const start = performance.now()
  const origin = here()
  let frame = 0
  let done = false

  const finish = () => {
    if (done) return
    done = true
    cancelAnimationFrame(frame)
    if (active === finish) active = null
    // Two frames: the new page has painted under the cover before it lifts.
    requestAnimationFrame(() => requestAnimationFrame(() => {
      const main = document.getElementById('dashboard-main')
      main?.animate(
        [{ opacity: 0, transform: 'translate3d(0, 22px, 0) scale(0.985)' }, { opacity: 1, transform: 'none' }],
        { duration: SETTLE_MS, easing: EASE_OUT },
      )
      const out = cover.animate([{ opacity: 1 }, { opacity: 0 }], { duration: REVEAL_MS, easing: 'ease-out', fill: 'forwards' })
      const remove = () => {
        cover.remove()
        if (!active) document.documentElement.removeAttribute('data-fab-page')
      }
      out.finished.then(remove, remove)
    }))
  }
  active = finish

  const watch = () => {
    const elapsed = performance.now() - start
    if (elapsed > GIVE_UP_MS || (elapsed >= GROW_MS && here() !== origin)) return finish()
    // Still on the old URL once the cover is full: the network is slow.
    if (elapsed > GROW_MS + 220) pulse.classList.add('is-on')
    frame = requestAnimationFrame(watch)
  }
  frame = requestAnimationFrame(watch)

  navigate()
  return true
}
