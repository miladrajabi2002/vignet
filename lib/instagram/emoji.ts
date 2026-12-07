// A complete emoji can include a presentation selector, skin-tone modifier,
// keycap, regional-indicator pair, or a ZWJ-joined sequence. We deliberately
// require the whole non-whitespace input to consist only of such tokens.
//
// Every optional part below can be matched in exactly ONE way. An earlier
// version allowed the variation selector both inside and after the token,
// which gave the anchored `^(?:token\s*)+$` pattern 2^n ways to split n
// hearts: a comment of ~90 «❤️» followed by text froze the worker's event
// loop for hours (BullMQ job stalled, pm2 restart hard-killed it).
const VS = String.raw`[︎️]?`
const PICTO = String.raw`\p{Extended_Pictographic}(?:[︎️]?\p{Emoji_Modifier}[︎️]?|[︎️])?`
const EMOJI_TOKEN = String.raw`(?:\p{Regional_Indicator}{2}${VS}|[#*0-9]️?⃣|${PICTO}(?:‍${PICTO})*)`
const EMOJI_TOKENS = new RegExp(EMOJI_TOKEN, 'gu')

/** True only when the input contains one or more emoji and no real text. */
export function isEmojiOnly(input: string): boolean {
  const value = input.trim()
  if (!value) return false
  // Strip whole tokens (a linear global scan, no anchored backtracking), then
  // anything left besides whitespace is real text.
  const rest = value.replace(EMOJI_TOKENS, '')
  return rest.length < value.length && /^\s*$/u.test(rest)
}
