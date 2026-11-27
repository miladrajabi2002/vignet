'use client'

/**
 * Phone selection mode owns one history entry, so the Android back button
 * (and the back gesture) leaves selection mode instead of the page.
 *
 * The popstate listener is registered when this module loads. The dashboard
 * layout imports it through ScrollRestoration, so on a full page load it is
 * registered before Next's router and ScrollRestoration add theirs (they do
 * that in effects). It can then hide selection pops from them: Next would
 * treat the pop as a back navigation, restoring the entry's old tree and
 * discarding an in-flight router.refresh() (a bulk delete's), and
 * ScrollRestoration would queue a scroll restore for it.
 */

interface Entry {
  href: string
  onBack: () => void
}

/** The entry on top of the history stack, while it is ours. */
let current: Entry | null = null
/** The next same-URL pop is the one we started; nobody else should see it. */
let swallowHref: string | null = null

/** Events that grant a user activation (a touch counts on release). */
const ACTIVATION_EVENTS = ['pointerup', 'touchend', 'click', 'keydown'] as const

function onPopState(event: PopStateEvent) {
  const here = window.location.href
  if (swallowHref !== null) {
    const href = swallowHref
    swallowHref = null
    if (href === here) {
      event.stopImmediatePropagation()
      return
    }
  }
  // Nothing sits above our entry (pushState drops forward history), so a pop
  // that lands on the same URL is the step back off it.
  const entry = current
  if (!entry || entry.href !== here) return
  current = null
  event.stopImmediatePropagation()
  entry.onBack()
}

if (typeof window !== 'undefined') window.addEventListener('popstate', onPopState)

/**
 * Adds a history entry for selection mode; Back calls `onBack`, which can
 * return 'stay' to take the entry again (e.g. Back closed a dialog first).
 * The returned release drops the entry when selection ends some other way.
 */
export function holdSelectionEntry(onBack: () => 'stay' | void): () => void {
  const href = window.location.href
  let released = false
  const entry: Entry = {
    href,
    onBack: () => {
      if (!released && onBack() === 'stay') push()
    },
  }

  function push() {
    if (released || current === entry || window.location.href !== href) return
    // Spreading the current state keeps Next's router entry (__NA, tree).
    window.history.pushState({ ...window.history.state }, '')
    current = entry
  }

  // Chrome lets Back skip a page that added an entry without a user
  // activation. A long-press is still held when selection starts, and a touch
  // only activates on release, so the push waits for that release.
  function stopWaiting() {
    ACTIVATION_EVENTS.forEach((type) => window.removeEventListener(type, onActivation, true))
  }
  function onActivation() {
    stopWaiting()
    push()
  }
  if (navigator.userActivation?.isActive) push()
  else ACTIVATION_EVENTS.forEach((type) => window.addEventListener(type, onActivation, true))

  return () => {
    released = true
    stopWaiting()
    if (current !== entry) return
    current = null
    // After a navigation the URL differs and the top entry is not ours.
    if (window.location.href !== href) return
    swallowHref = href
    window.history.back()
  }
}
