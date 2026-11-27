/**
 * An operator reply hands the conversation to the operator (the reply route
 * marks it HANDED_OFF). The composer and the reply-control card live in
 * different subtrees, so the composer announces the takeover on `window` and
 * the card flips its switch at once instead of waiting for router.refresh().
 */
export const OPERATOR_TAKEOVER_EVENT = 'vigent:operator-takeover'

export type OperatorTakeoverDetail = { conversationId: string }

export function announceOperatorTakeover(conversationId: string) {
  if (typeof window === 'undefined') return
  window.dispatchEvent(new CustomEvent<OperatorTakeoverDetail>(OPERATOR_TAKEOVER_EVENT, { detail: { conversationId } }))
}
