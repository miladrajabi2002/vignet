/**
 * Scroll a scrollable element to a vertical offset without ever throwing.
 *
 * `Element.prototype.scrollTo` is missing in some old WebViews, in-app
 * browsers and prerender/crawler engines. Calling it from an effect there
 * throws "x.scrollTo is not a function", which escapes to the global error
 * boundary and blanks the whole page — far worse than a chat that doesn't
 * auto-scroll. Fall back to setting `scrollTop`, which every engine has.
 */
export function scrollBoxTo(
  el: Element | null | undefined,
  top: number,
  behavior: ScrollBehavior = 'auto',
): void {
  if (!el) return
  if (typeof el.scrollTo === 'function') {
    try {
      el.scrollTo({ top, behavior })
      return
    } catch {
      // Engines without the options form throw here; fall through.
    }
  }
  el.scrollTop = top
}
