/**
 * Persian ↔ Latin digit conversion, shared by server code and UI.
 *
 * Use them with String.prototype.replace, which restarts a global regex on
 * every call, so the shared /g patterns are safe there (never pass them to
 * .test() or .exec(), which keep lastIndex between calls):
 *
 *   text.replace(PERSIAN_DIGIT_RE, persianDigitToLatin)   // '۱۲۳' → '123'
 *   text.replace(LATIN_DIGIT_RE, latinDigitToPersian)     // '123' → '۱۲۳'
 *
 * Arabic-Indic digits (٠-٩) are not touched; callers that accept them keep
 * their own wider patterns.
 */
const PERSIAN_DIGITS = '۰۱۲۳۴۵۶۷۸۹'

export const PERSIAN_DIGIT_RE = /[۰-۹]/g
export const LATIN_DIGIT_RE = /\d/g

export function persianDigitToLatin(digit: string): string {
	return String(PERSIAN_DIGITS.indexOf(digit))
}

export function latinDigitToPersian(digit: string): string {
	return PERSIAN_DIGITS[Number(digit)]
}

/**
 * A name the owner typed (product, category) as the panel shows it. In the
 * English panel its Persian or Arabic-Indic digits, and the Persian thousands
 * and decimal separators between them, read as Latin:
 * «شارژ ۱٬۰۰۰٬۰۰۰ تومانی» → «شارژ 1,000,000 تومانی». The Persian panel shows
 * the name as typed. Display only: the stored name, the edit form and what
 * customers see keep the original.
 */
export function panelName(text: string, locale: string): string {
	if (locale !== 'en' || !/[۰-۹٠-٩]/.test(text)) return text
	return text
		.replace(/[۰-۹]/g, (digit) => String(digit.charCodeAt(0) - 0x06f0))
		.replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x0660))
		.replace(/(\d)٬(?=\d)/g, '$1,')
		.replace(/(\d)٫(?=\d)/g, '$1.')
}
