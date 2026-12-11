import { describe, expect, it } from 'vitest'
import { LATIN_DIGIT_RE, PERSIAN_DIGIT_RE, latinDigitToPersian, panelName, persianDigitToLatin } from '@/lib/agent/parsers/digits'

describe('shared digit conversion', () => {
  it('converts Persian digits to Latin and back', () => {
    expect('قیمت ۱۲۰۰۰ تومان'.replace(PERSIAN_DIGIT_RE, persianDigitToLatin)).toBe('قیمت 12000 تومان')
    expect('میز 17 · 09:30'.replace(LATIN_DIGIT_RE, latinDigitToPersian)).toBe('میز ۱۷ · ۰۹:۳۰')
  })

  it('leaves Arabic-Indic digits alone and is safe to reuse', () => {
    expect('٣ و ۳'.replace(PERSIAN_DIGIT_RE, persianDigitToLatin)).toBe('٣ و 3')
    // Shared /g patterns: repeated replace calls must not carry lastIndex over.
    for (let i = 0; i < 3; i++) expect('۴۵'.replace(PERSIAN_DIGIT_RE, persianDigitToLatin)).toBe('45')
  })
})

describe('panelName', () => {
	it('shows Latin digits in an English panel', () => {
		expect(panelName('شارژ اعتبار پاسخ ۱,۰۰۰,۰۰۰ تومانی', 'en')).toBe('شارژ اعتبار پاسخ 1,000,000 تومانی')
		expect(panelName('پلن ۳ ماهه', 'en')).toBe('پلن 3 ماهه')
	})

	it('turns Persian separators between digits into Latin ones', () => {
		expect(panelName('بسته ۱٬۲۵۰٬۰۰۰ تومانی', 'en')).toBe('بسته 1,250,000 تومانی')
		expect(panelName('نسخه ۲٫۵', 'en')).toBe('نسخه 2.5')
		expect(panelName('کد ٠١٢', 'en')).toBe('کد 012')
	})

	it('leaves other separators and the Persian panel alone', () => {
		expect(panelName('سایز ۴۲، مشکی', 'en')).toBe('سایز 42، مشکی')
		expect(panelName('شارژ ۱,۰۰۰ تومانی', 'fa')).toBe('شارژ ۱,۰۰۰ تومانی')
		expect(panelName('Plan 3', 'en')).toBe('Plan 3')
	})
})
