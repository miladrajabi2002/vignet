// Pure and import-free, so the scenario engine and Vigento's scenario drafts
// (keyword-overlap warnings) fold spellings exactly the same way.

/**
 * Fold the spellings of one Persian word into a single form before keyword
 * matching. Customers type «قيمت» with the Arabic yeh, «می خوام» / «می‌خوام» /
 * «میخوام», Persian or Latin digits and stray diacritics; the operator typed
 * the keyword once. Emoji and punctuation are kept — a keyword may be «🔥».
 */
export function normalizeMatchText(value: string): string {
  return value
    .toLowerCase()
    .replace(/[\u064A\u0649]/g, '\u06CC') // Arabic yeh / alef maksura → Persian yeh
    .replace(/\u0643/g, '\u06A9') // Arabic kaf → Persian kaf
    .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06f0)) // Persian digits
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660)) // Arabic digits
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '') // harakat + tatweel
    .replace(/[\u200c-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, '') // ZWNJ + direction marks
    .replace(/\s+/g, ' ')
    .trim()
}
