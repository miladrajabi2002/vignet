/**
 * The payment card a customer sees — types, the [[cardpay:{…}]] marker and
 * its text. Pure and dependency-free (the twin of lib/commerce/checkout-card.ts)
 * so the server, the chat link and the dashboard thread share one shape.
 */
import { bankByKey } from '@/lib/payments/card/bins'
import { AMOUNT_ID_RANGE, groupDigits, tomanToRial } from '@/lib/payments/card/amount'

export const CARDPAY_MARKER_PREFIX = '[[cardpay:'

export type CardPayStatus = 'PENDING' | 'CLAIMED' | 'PAID' | 'EXPIRED' | 'FAILED' | 'CANCELLED'

/** Everything a channel needs to show the card, the exact amount and the state. */
export interface CardPayView {
  /** The order's reference («A7K2Q9»). */
  code: string
  authority: string
  /** Hosted payment page (live status, copy buttons). */
  url: string
  bankKey: string
  /** 16 digits. */
  pan: string
  /** Null when the business hides it. */
  holder: string | null
  /** What the customer transfers, whole tomans. */
  amount: number
  expiresAt: string
  /** Whether «پرداخت کردم» is offered. */
  claim: boolean
  status: CardPayStatus
  lang: 'fa' | 'en'
  /** What it pays for when it is not a cart («بیعانهٔ نوبت کوتاهی مو»); the heading otherwise reads «سفارش <code>». */
  title?: string | null
  /**
   * Messengers only: 'link' sends a short invoice with a button to the hosted
   * page, 'card' the card number and amount in the chat. Missing = 'card'
   * (cards issued before the setting existed).
   */
  delivery?: 'link' | 'card'
  /** Pay first: the shipping details are asked after the payment (chat or the hosted page). */
  needsDetails?: boolean
  /** For the embeddable widget, which has no bank table: name, face colours, whether a logo exists. */
  bank?: { name: string; deep: string; light: string; logo: boolean }
  /** A chat cart's lines, so the messenger invoice reads like one («مانتو صورتی × ۱ — ۳٬۴۵۰٬۰۰۰»). */
  lines?: CardPayLine[]
}

/** One line of the cart a card pays for. */
export interface CardPayLine {
  /** Product and variant, as the order summary names it. */
  name: string
  quantity: number
  /** Whole tomans for the line; null when it has no price. */
  total: number | null
}

/** Lines a marker may carry; the invoice shows fewer (CARDPAY_INVOICE_LINES). */
const MAX_LINES = 20
/** Lines the messenger invoice lists before «و n قلم دیگر» (Instagram caps it at 640 characters). */
export const CARDPAY_INVOICE_LINES = 5

export function cardPayMarker(card: CardPayView): string {
  return `${CARDPAY_MARKER_PREFIX}${JSON.stringify(card)}]]`
}

const CARDPAY_TOKEN_RE = /\[\[cardpay:(\{[\s\S]*?\})\]\](?!\])/g
const STATUSES: CardPayStatus[] = ['PENDING', 'CLAIMED', 'PAID', 'EXPIRED', 'FAILED', 'CANCELLED']

function asCardPay(value: unknown): CardPayView | null {
  if (!value || typeof value !== 'object') return null
  const row = value as Record<string, unknown>
  const pan = typeof row.pan === 'string' ? row.pan.replace(/\D/g, '') : ''
  if (pan.length !== 16 || typeof row.code !== 'string' || typeof row.authority !== 'string') return null
  if (typeof row.amount !== 'number' || !(row.amount > 0)) return null
  if (typeof row.url !== 'string' || !/^https?:\/\//.test(row.url)) return null
  return {
    code: row.code.slice(0, 40),
    authority: row.authority.slice(0, 80),
    url: row.url,
    bankKey: typeof row.bankKey === 'string' ? row.bankKey.slice(0, 24) : 'unknown',
    pan,
    holder: typeof row.holder === 'string' && row.holder.trim() ? row.holder.slice(0, 80) : null,
    amount: Math.round(row.amount),
    expiresAt: typeof row.expiresAt === 'string' ? row.expiresAt : '',
    claim: row.claim === true,
    status: STATUSES.includes(row.status as CardPayStatus) ? (row.status as CardPayStatus) : 'PENDING',
    lang: row.lang === 'en' ? 'en' : 'fa',
    ...(typeof row.title === 'string' && row.title.trim() ? { title: row.title.trim().slice(0, 80) } : {}),
    ...(row.delivery === 'link' || row.delivery === 'card' ? { delivery: row.delivery } : {}),
    ...(row.needsDetails === true ? { needsDetails: true } : {}),
    ...(() => {
      const lines = asLines(row.lines)
      return lines.length ? { lines } : {}
    })(),
  }
}

function asLines(value: unknown): CardPayLine[] {
  if (!Array.isArray(value)) return []
  return value.slice(0, MAX_LINES).flatMap((entry): CardPayLine[] => {
    if (!entry || typeof entry !== 'object') return []
    const line = entry as Record<string, unknown>
    const name = typeof line.name === 'string' ? line.name.trim().slice(0, 80) : ''
    const quantity = typeof line.quantity === 'number' && Number.isFinite(line.quantity) ? Math.max(1, Math.round(line.quantity)) : 0
    if (!name || !quantity) return []
    const total = typeof line.total === 'number' && Number.isFinite(line.total) && line.total >= 0 ? Math.round(line.total) : null
    return [{ name, quantity, total }]
  })
}

/** The card's heading: what it pays for. */
export function cardPayHeading(card: Pick<CardPayView, 'code' | 'lang' | 'title'>): string {
  if (card.title) return card.title
  return card.lang === 'en' ? `Order ${card.code}` : `سفارش ${card.code}`
}

/**
 * Split a reply into visible text + the (single) payment card it carries.
 * A malformed or truncated marker is removed, never shown as raw JSON.
 */
export function parseCardPayDirective(raw: string): { text: string; cardPay: CardPayView | null } {
  let cardPay: CardPayView | null = null
  if (!raw.includes(CARDPAY_MARKER_PREFIX)) return { text: raw, cardPay }
  const text = raw
    .replace(CARDPAY_TOKEN_RE, (_token, json: string) => {
      if (!cardPay) {
        try { cardPay = asCardPay(JSON.parse(json)) } catch { /* dropped */ }
      }
      return ''
    })
    .replace(/\[\[cardpay:(?![^\n]*?\}\]\])[^\n]*/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
  return { text, cardPay }
}

// ─── Customer-facing text ───────────────────────────────────────────────────

export function payToman(value: number, lang: 'fa' | 'en'): string {
  return lang === 'en' ? `${Math.round(value).toLocaleString('en-US')} Toman` : `${Math.round(value).toLocaleString('fa-IR')} تومان`
}

export function minutesLeft(expiresAt: string, now = new Date()): number {
  const ms = new Date(expiresAt).getTime() - now.getTime()
  return Number.isFinite(ms) ? Math.max(0, Math.ceil(ms / 60_000)) : 0
}

function bankName(card: Pick<CardPayView, 'bankKey' | 'lang'>): string {
  const bank = bankByKey(card.bankKey)
  return card.lang === 'en' ? bank.en : bank.fa
}

/**
 * The card as separate messages for channels with no copy button (Instagram,
 * Rubika): the card number and the amount each travel alone and without
 * separators, so «hold to copy» takes exactly that number. The amount travels
 * in rials: bank apps take rials, and a toman figure pasted there sends a
 * tenth of the money.
 */
export function cardPaySplitMessages(card: CardPayView, now = new Date()): string[] {
  const fa = card.lang !== 'en'
  const left = minutesLeft(card.expiresAt, now)
  const cart = cardPayCartLines(card).map((line) => `${line}\n`).join('')
  const head = fa
    ? `💳 ${cardPayHeading(card)}\n${cart}${bankName(card)}${card.holder ? ` — به نام ${card.holder}` : ''}\nشماره کارت و مبلغ دقیق رو جدا می‌فرستم که راحت کپی کنید 👇`
    : `💳 ${cardPayHeading(card)}\n${cart}${bankName(card)}${card.holder ? ` — ${card.holder}` : ''}\nThe card number and the exact amount follow as separate messages so they are easy to copy 👇`
  const tail = fa
    ? `مبلغ بالا به ریاله (${groupDigits(tomanToRial(card.amount))} ریال = ${groupDigits(card.amount)} تومان) و باید دقیقاً همین باشه؛ چند رقم آخرش شناسهٔ واریز شماست و بعد از واریز همین‌جا خودکار تأیید می‌شه.${left ? ` مهلت: ${left.toLocaleString('fa-IR')} دقیقه.` : ''}`
    : `The amount above is in Rial (${groupDigits(tomanToRial(card.amount))} Rial = ${groupDigits(card.amount)} Toman) and must be exact; it is confirmed here automatically after the transfer.${left ? ` Valid for ${left} minutes.` : ''}`
  return [head, card.pan, String(tomanToRial(card.amount)), tail]
}

/**
 * The cart under a chat order's heading: each line with its price (five at
 * most, then «و n قلم دیگر»), a rule, and what to pay. When the lines add up
 * to less than the amount, the difference is the transfer's identifier and
 * one short line says so, so the sum never looks wrong. Empty when the card
 * carries no lines (bookings, courses, cards issued before lines existed).
 */
export function cardPayCartLines(card: Pick<CardPayView, 'lines' | 'amount' | 'lang'>): string[] {
  const lines = card.lines ?? []
  if (!lines.length) return []
  const fa = card.lang !== 'en'
  const number = (value: number) => (fa ? value.toLocaleString('fa-IR') : value.toLocaleString('en-US'))
  const shown = lines.slice(0, CARDPAY_INVOICE_LINES).map((line) => `🛍 ${line.name} × ${number(line.quantity)}${line.total != null ? ` — ${number(line.total)}` : ''}`)
  const more = lines.length - shown.length
  if (more > 0) shown.push(fa ? `… و ${number(more)} قلم دیگر` : `… and ${more} more`)
  const sum = lines.every((line) => line.total != null) ? lines.reduce((total, line) => total + (line.total ?? 0), 0) : null
  const identifier = sum != null && card.amount > sum && card.amount - sum <= AMOUNT_ID_RANGE ? card.amount - sum : 0
  return [
    ...shown,
    '────────────',
    fa ? `💳 قابل پرداخت: ${payToman(card.amount, 'fa')}` : `💳 To pay: ${payToman(card.amount, 'en')}`,
    identifier ? (fa ? `(${number(identifier)} تومان آخرش شناسهٔ واریز شماست)` : `(the last ${identifier} Toman identify your transfer)`) : '',
  ].filter(Boolean)
}

/**
 * Link delivery on messengers: a short invoice whose button opens the hosted
 * payment page (card, exact amount, live status, then the address form).
 * No card number travels in the chat. A chat cart's invoice lists its lines.
 */
export function cardPayInvoiceText(card: CardPayView, now = new Date()): string {
  const fa = card.lang !== 'en'
  const left = minutesLeft(card.expiresAt, now)
  const cart = cardPayCartLines(card)
  const head = cart.length
    ? [fa ? `🧾 فاکتور ${cardPayHeading(card)}` : `🧾 Invoice — ${cardPayHeading(card)}`, ...cart]
    : [`🧾 ${cardPayHeading(card)}`, fa ? `💰 مبلغ: ${payToman(card.amount, 'fa')}` : `💰 Amount: ${payToman(card.amount, 'en')}`]
  const lines = fa
    ? [
        ...head,
        left ? `⏳ مهلت پرداخت: ${left.toLocaleString('fa-IR')} دقیقه` : '',
        card.needsDetails
          ? 'کارت و مبلغ دقیق توی صفحهٔ پرداخته؛ بعد از واریز، آدرس و مشخصات ارسال رو همون‌جا ثبت می‌کنید.'
          : 'کارت و مبلغ دقیق توی صفحهٔ پرداخته و واریز همون‌جا خودکار تأیید می‌شه.',
      ]
    : [
        ...head,
        left ? `⏳ Pay within ${left} minutes` : '',
        card.needsDetails
          ? 'The card and the exact amount are on the payment page; after the transfer you enter your shipping details right there.'
          : 'The card and the exact amount are on the payment page, and the transfer is confirmed there automatically.',
      ]
  return lines.filter(Boolean).join('\n')
}

/** The button of a link invoice (Instagram allows 20 characters). */
export function cardPayLinkLabel(card: Pick<CardPayView, 'lang' | 'title'>): string {
  if (card.lang === 'en') return card.title ? 'Pay now' : 'Complete order'
  return card.title ? 'پرداخت' : 'تکمیل سفارش'
}

/** A link invoice where the channel has no buttons. */
export function cardPayLinkFallback(card: CardPayView, now = new Date()): string {
  return `${cardPayInvoiceText(card, now)}\n${card.lang === 'en' ? 'Pay here' : '👈 پرداخت'}: ${card.url}`
}

/** The message that carries a fresh card. */
export function composeCardPayMessage(card: CardPayView): string {
  // Channel-neutral: below it comes the card itself (web, «card» delivery)
  // or an invoice with a button to the payment page («link» delivery).
  const intro = card.lang === 'en'
    ? `Order ${card.code} is ready to pay ✅ Pay exactly this amount and it is confirmed here automatically.${card.needsDetails ? ' I’ll take your address after the payment.' : ''}`
    : `سفارش ${card.code} آمادهٔ پرداخته ✅ دقیقاً همین مبلغ رو واریز کنید تا همین‌جا خودکار تأیید بشه.${card.needsDetails ? ' آدرس رو بعد از پرداخت می‌گیرم.' : ''}`
  return `${intro}\n${cardPayMarker(card)}`
}

export function cardPayStatusLabel(status: CardPayStatus, lang: 'fa' | 'en'): string {
  const fa: Record<CardPayStatus, string> = {
    PENDING: 'منتظر واریز شما',
    CLAIMED: 'در حال بررسی واریز',
    PAID: 'پرداخت تأیید شد',
    EXPIRED: 'مهلت پرداخت تمام شد',
    FAILED: 'واریزی پیدا نشد',
    CANCELLED: 'لغو شد',
  }
  const en: Record<CardPayStatus, string> = {
    PENDING: 'Waiting for your transfer',
    CLAIMED: 'Checking your transfer',
    PAID: 'Payment confirmed',
    EXPIRED: 'This payment has expired',
    FAILED: 'No transfer was found',
    CANCELLED: 'Cancelled',
  }
  return (lang === 'en' ? en : fa)[status]
}

/** What the customer is told when a payment changes state outside their own turn. */
export function composeCardPayNotice(params: {
  status: CardPayStatus
  code: string
  amount: number
  lang: 'fa' | 'en'
  /** ORDER (default) | BOOKING | COURSE */
  purpose?: string
  /** The booking or course it pays for («کوتاهی مو · شنبه ۱۷:۰۰»). */
  subject?: string | null
  /** Tomans sent beyond the amount (PAID only). */
  extra?: number | null
  /** Pay first: the shipping details are asked next, so the order is not «being prepared» yet. */
  detailsPending?: boolean
}): string | null {
  const { status, code, lang } = params
  const subject = params.subject?.trim()
  const extra = status === 'PAID' && params.extra && params.extra > 0
    ? (lang === 'en'
      ? ` You sent ${payToman(params.extra, 'en')} more than the amount; we will contact you to return it or count it toward your next purchase.`
      : ` ${payToman(params.extra, 'fa')} بیشتر از مبلغ واریز کردید؛ برای برگرداندن یا حساب کردنش در خرید بعدی باهاتون هماهنگ می‌کنیم.`)
    : ''
  if (params.purpose === 'BOOKING' || params.purpose === 'COURSE') {
    const booking = params.purpose === 'BOOKING'
    const fa = lang !== 'en'
    const what = fa
      ? booking ? `نوبت${subject ? ` «${subject}»` : ''}` : `دورهٔ${subject ? ` «${subject}»` : ''}`
      : booking ? `your booking${subject ? ` (${subject})` : ''}` : `the course${subject ? ` “${subject}”` : ''}`
    const money = payToman(params.amount, lang)
    if (status === 'PAID') {
      return (fa
        ? booking ? `پرداختتون رسید ✅ ${what} قطعی شد (${money}). منتظرتون هستیم 🌿` : `پرداختتون رسید ✅ ثبت‌نام شما در ${what} قطعی شد (${money}).`
        : booking ? `Your payment arrived ✅ ${what} is confirmed (${money}). See you then!` : `Your payment arrived ✅ your seat in ${what} is confirmed (${money}).`) + extra
    }
    if (status === 'EXPIRED') {
      return fa
        ? `مهلت پرداخت ${what} تمام شد و ${booking ? 'زمانش' : 'جای شما'} آزاد شد. اگه هنوز می‌خواید بگید تا دوباره ${booking ? 'رزرو' : 'ثبت‌نام'} کنیم.`
        : `The payment window for ${what} has ended and the ${booking ? 'time' : 'seat'} was released. Tell me if you still want it and I'll set it up again.`
    }
    if (status === 'FAILED') {
      return fa
        ? `واریزی برای ${what} پیدا نکردیم. اگه پرداخت کردید، لطفاً رسیدش رو همین‌جا بفرستید تا بررسی کنیم.`
        : `We could not find a transfer for ${what}. If you did pay, please send the receipt here so we can check it.`
    }
    if (status === 'CLAIMED') {
      return fa
        ? `ممنون 🙏 هنوز تأیید بانک برای ${what} به ما نرسیده؛ همکارم داره بررسی می‌کنه و همین‌جا خبرتون می‌کنم.`
        : `Thanks. The bank's confirmation for ${what} has not reached us yet; a colleague is checking it and I'll tell you right here.`
    }
    return null
  }
  if (status === 'PAID') {
    if (params.detailsPending) {
      return (lang === 'en'
        ? `Your payment arrived ✅ Order ${code} (${payToman(params.amount, 'en')}) is confirmed.`
        : `پرداختتون رسید ✅ سفارش ${code} (${payToman(params.amount, 'fa')}) تأیید شد.`) + extra
    }
    return (lang === 'en'
      ? `Your payment arrived ✅ Order ${code} (${payToman(params.amount, 'en')}) is confirmed and being prepared.`
      : `پرداختتون رسید ✅ سفارش ${code} (${payToman(params.amount, 'fa')}) تأیید شد و در حال آماده‌سازیه.`) + extra
  }
  if (status === 'EXPIRED') {
    return lang === 'en'
      ? `The payment window for order ${code} has ended. Tell me whenever you want and I'll send the card again.`
      : `مهلت پرداخت سفارش ${code} تمام شد. هر وقت خواستید بگید تا دوباره کارت رو بفرستم.`
  }
  if (status === 'FAILED') {
    return lang === 'en'
      ? `We could not find a transfer for order ${code}. If you did pay, please send the receipt here so we can check it.`
      : `واریزی برای سفارش ${code} پیدا نکردیم. اگه پرداخت کردید، لطفاً رسیدش رو همین‌جا بفرستید تا بررسی کنیم.`
  }
  if (status === 'CLAIMED') {
    return lang === 'en'
      ? `Thanks. The bank's confirmation for order ${code} has not reached us yet; a colleague is checking it and I'll tell you right here.`
      : `ممنون 🙏 هنوز تأیید بانک برای سفارش ${code} به ما نرسیده؛ همکارم داره بررسی می‌کنه و همین‌جا خبرتون می‌کنم.`
  }
  return null
}

/**
 * A deposit smaller than the amount arrived: what came, what is left, and the
 * card again with the exact rest (the view already carries the new amount).
 */
export function composeCardPayRemainder(card: CardPayView, received: number): string {
  const what = cardPayHeading(card)
  const intro = card.lang === 'en'
    ? `${payToman(received, 'en')} arrived, thank you 🙏 ${payToman(card.amount, 'en')} is still due for ${what}; please transfer exactly that to the same card and it is confirmed here automatically.`
    : `${payToman(received, 'fa')} رسید، ممنون 🙏 ${payToman(card.amount, 'fa')} از ${what} مونده؛ لطفاً دقیقاً همین مبلغ رو به همین کارت بزنید تا خودکار تأیید بشه.`
  return `${intro}\n${cardPayMarker(card)}`
}
