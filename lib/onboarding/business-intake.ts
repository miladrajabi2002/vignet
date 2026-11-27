import { z } from 'zod'
import type { BusinessTypeValue } from '@/lib/verticals/registry'

/**
 * «معرفی کسب‌وکار» — the setup step for an owner with nothing for the agent
 * to read: no site and no Instagram page, or a site/page that gave no
 * knowledge. A few questions shaped by the business type; every one is
 * required (the step has no skip), so each must be answerable by every
 * business of that type — chips carry the honest «نداریم» answers.
 *
 * Client-safe: the setup screen draws the form from it, the API validates
 * with it, the knowledge text falls back to it, and the admin panel labels
 * the stored answers with it.
 */

export type IntakeKind = 'long' | 'text' | 'chips' | 'choice'

export interface IntakeOption {
  key: string
  fa: string
  en: string
}

export interface IntakeQuestion {
  key: string
  /** long: a few lines; text: one line; chips: one or more; choice: exactly one. */
  kind: IntakeKind
  fa: string
  en: string
  placeholderFa?: string
  placeholderEn?: string
  options?: readonly IntakeOption[]
  /** Asked only when an earlier chips/choice answer holds one of these keys. */
  showIf?: { key: string; anyOf: readonly string[] }
}

export const INTAKE_LIMITS = {
  long: { min: 15, max: 1500 },
  text: { min: 3, max: 300 },
} as const

export const INTAKE_VERSION = 1

const PAYMENT: IntakeQuestion = {
  key: 'payment',
  kind: 'chips',
  fa: 'مشتری چطور پرداخت می‌کند؟',
  en: 'How do customers pay?',
  options: [
    { key: 'card', fa: 'کارت‌به‌کارت', en: 'Card transfer' },
    { key: 'gateway', fa: 'درگاه پرداخت آنلاین', en: 'Online gateway' },
    { key: 'cod', fa: 'پرداخت در محل', en: 'Pay on delivery' },
    { key: 'installments', fa: 'اقساطی', en: 'Installments' },
  ],
}

const COMMERCE: readonly IntakeQuestion[] = [
  {
    key: 'offer',
    kind: 'long',
    fa: 'چه محصولاتی می‌فروشید؟',
    en: 'What do you sell?',
    placeholderFa: 'مثلاً مانتو و شومیز زنانه، سایز ۳۶ تا ۵۴، دوخت ایران با پارچهٔ ترک',
    placeholderEn: 'e.g. women’s tops and coats, sizes 36 to 54, made locally',
  },
  {
    key: 'prices',
    kind: 'text',
    fa: 'قیمت‌ها حدوداً در چه بازه‌ای است؟',
    en: 'Roughly what do things cost?',
    placeholderFa: 'مثلاً از ۶۵۰ هزار تا ۲ میلیون و ۸۰۰ هزار تومان',
    placeholderEn: 'e.g. from 650k to 2.8m toman',
  },
  {
    key: 'delivery',
    kind: 'chips',
    fa: 'سفارش چطور به دست مشتری می‌رسد؟',
    en: 'How do orders reach the customer?',
    options: [
      { key: 'post', fa: 'پست', en: 'Post' },
      { key: 'tipax', fa: 'تیپاکس', en: 'Tipax' },
      { key: 'courier', fa: 'پیک شهری', en: 'City courier' },
      { key: 'pickup', fa: 'تحویل حضوری', en: 'Pick-up' },
      { key: 'digital', fa: 'دانلودی و دیجیتال', en: 'Digital download' },
    ],
  },
  {
    key: 'deliveryTerms',
    kind: 'text',
    fa: 'زمان و هزینهٔ ارسال',
    en: 'Delivery time and cost',
    placeholderFa: 'مثلاً تهران ۱ روزه، شهرستان ۲ تا ۴ روز؛ بالای ۳ میلیون ارسال رایگان',
    placeholderEn: 'e.g. 1 day in the city, 2–4 days elsewhere; free over 3m',
    showIf: { key: 'delivery', anyOf: ['post', 'tipax', 'courier'] },
  },
  {
    key: 'pickupAddress',
    kind: 'text',
    fa: 'آدرس تحویل حضوری',
    en: 'Pick-up address',
    placeholderFa: 'مثلاً تهران، جمهوری، پاساژ نور، طبقهٔ دوم، واحد ۱۲',
    placeholderEn: 'e.g. Noor mall, 2nd floor, unit 12',
    showIf: { key: 'delivery', anyOf: ['pickup'] },
  },
  PAYMENT,
  {
    key: 'returns',
    kind: 'choice',
    fa: 'شرایط مرجوعی و تعویض',
    en: 'Returns and exchanges',
    options: [
      { key: 'seven', fa: 'تا ۷ روز بعد از تحویل', en: 'Within 7 days of delivery' },
      { key: 'defect', fa: 'فقط اگر ایراد داشته باشد', en: 'Only if faulty' },
      { key: 'exchange', fa: 'فقط تعویض، بدون برگشت پول', en: 'Exchange only, no refund' },
      { key: 'none', fa: 'مرجوعی نداریم', en: 'No returns' },
    ],
  },
  {
    key: 'faq',
    kind: 'long',
    fa: 'مشتری‌ها بیشتر چه می‌پرسند و جوابتان چیست؟',
    en: 'What do customers ask most, and what do you answer?',
    placeholderFa: 'مثلاً: جنس پارچه چیه؟ نخ‌پنبه، آب نمی‌ره. سایز بزرگ دارید؟ تا ۵۴.',
    placeholderEn: 'e.g. What fabric? Cotton, no shrinking. Big sizes? Up to 54.',
  },
]

const APPOINTMENTS: readonly IntakeQuestion[] = [
  {
    key: 'offer',
    kind: 'long',
    fa: 'برای چه خدماتی نوبت می‌دهید؟',
    en: 'What do people book with you?',
    placeholderFa: 'مثلاً کوتاهی و براشینگ، رنگ و لایت، کراتین؛ هر نوبت ۴۵ دقیقه تا ۳ ساعت',
    placeholderEn: 'e.g. cuts, colour, keratin; 45 minutes to 3 hours each',
  },
  {
    key: 'prices',
    kind: 'text',
    fa: 'قیمت خدمات حدوداً چقدر است؟',
    en: 'Roughly what do the services cost?',
    placeholderFa: 'مثلاً کوتاهی ۳۵۰ هزار، رنگ از ۱٫۸ میلیون تومان',
    placeholderEn: 'e.g. cut 350k, colour from 1.8m toman',
  },
  {
    key: 'place',
    kind: 'chips',
    fa: 'خدمت کجا انجام می‌شود؟',
    en: 'Where does it happen?',
    options: [
      { key: 'venue', fa: 'در محل ما', en: 'At our place' },
      { key: 'home', fa: 'در منزل مشتری', en: 'At the customer’s home' },
      { key: 'online', fa: 'آنلاین یا تلفنی', en: 'Online or by phone' },
    ],
  },
  {
    key: 'address',
    kind: 'text',
    fa: 'آدرس یا محدودهٔ محل',
    en: 'Address or area',
    placeholderFa: 'مثلاً تهران، سعادت‌آباد، نبش کوچهٔ دهم',
    placeholderEn: 'e.g. Saadat Abad, corner of 10th street',
    showIf: { key: 'place', anyOf: ['venue'] },
  },
  {
    key: 'hours',
    kind: 'text',
    fa: 'روزها و ساعت کاری',
    en: 'Working days and hours',
    placeholderFa: 'مثلاً شنبه تا پنجشنبه ۱۰ صبح تا ۸ شب، جمعه تعطیل',
    placeholderEn: 'e.g. Sat–Thu 10am to 8pm, closed Fridays',
  },
  {
    key: 'booking',
    kind: 'choice',
    fa: 'بیعانه و لغو نوبت',
    en: 'Deposit and cancelling',
    options: [
      { key: 'free', fa: 'بیعانه نمی‌گیریم', en: 'No deposit' },
      { key: 'refundable', fa: 'بیعانه؛ تا ۲۴ ساعت قبل برمی‌گردد', en: 'Deposit, refundable up to 24h before' },
      { key: 'kept', fa: 'بیعانه؛ با لغو برنمی‌گردد', en: 'Deposit, kept on cancelling' },
      { key: 'phone', fa: 'لغو و تغییر فقط با تماس تلفنی', en: 'Changes by phone only' },
    ],
  },
  {
    key: 'faq',
    kind: 'long',
    fa: 'مشتری‌ها بیشتر چه می‌پرسند و جوابتان چیست؟',
    en: 'What do customers ask most, and what do you answer?',
    placeholderFa: 'مثلاً: پارکینگ دارید؟ بله، جلوی در. با بچه می‌شه اومد؟ بله.',
    placeholderEn: 'e.g. Parking? Yes, out front. Can I bring a child? Yes.',
  },
]

const SERVICES: readonly IntakeQuestion[] = [
  {
    key: 'offer',
    kind: 'long',
    fa: 'چه خدمتی ارائه می‌دهید؟',
    en: 'What service do you offer?',
    placeholderFa: 'مثلاً بازسازی و نقاشی ساختمان، کابینت و کف‌سازی',
    placeholderEn: 'e.g. renovation and painting, cabinets and flooring',
  },
  {
    key: 'area',
    kind: 'text',
    fa: 'در چه شهر یا محدوده‌ای کار می‌کنید؟',
    en: 'Where do you work?',
    placeholderFa: 'مثلاً تهران و کرج، یا سراسر ایران به‌صورت آنلاین',
    placeholderEn: 'e.g. the capital and around, or online nationwide',
  },
  {
    key: 'pricing',
    kind: 'choice',
    fa: 'قیمت را چطور اعلام می‌کنید؟',
    en: 'How do you price?',
    options: [
      { key: 'fixed', fa: 'قیمت ثابت دارد', en: 'Fixed prices' },
      { key: 'after', fa: 'بعد از بازدید یا بررسی', en: 'After a visit or review' },
      { key: 'hourly', fa: 'ساعتی یا روزانه', en: 'Hourly or daily' },
      { key: 'project', fa: 'پروژه‌ای و توافقی', en: 'Per project, agreed' },
    ],
  },
  {
    key: 'priceHint',
    kind: 'text',
    fa: 'حدود قیمت یا هزینهٔ شروع',
    en: 'Price range or starting cost',
    placeholderFa: 'مثلاً بازدید رایگان، نقاشی هر متر از ۱۸۰ هزار تومان',
    placeholderEn: 'e.g. free visit, painting from 180k per m²',
  },
  {
    key: 'leadInfo',
    kind: 'chips',
    fa: 'ایجنت از مشتری چه چیزهایی بپرسد؟',
    en: 'What should the agent ask the customer?',
    options: [
      { key: 'phone', fa: 'شماره تماس', en: 'Phone number' },
      { key: 'location', fa: 'آدرس یا محله', en: 'Address or area' },
      { key: 'size', fa: 'متراژ یا ابعاد کار', en: 'Size of the job' },
      { key: 'photo', fa: 'عکس یا شرح مشکل', en: 'Photo or description' },
      { key: 'time', fa: 'زمان مناسب', en: 'A good time' },
      { key: 'budget', fa: 'بودجه', en: 'Budget' },
    ],
  },
  {
    key: 'nextStep',
    kind: 'choice',
    fa: 'بعد از ثبت درخواست چه می‌شود؟',
    en: 'What happens after a request?',
    options: [
      { key: 'call', fa: 'کارشناس تماس می‌گیرد', en: 'An expert calls back' },
      { key: 'visit', fa: 'بازدید حضوری هماهنگ می‌شود', en: 'A visit is arranged' },
      { key: 'meeting', fa: 'جلسهٔ مشاوره رزرو می‌شود', en: 'A consultation is booked' },
      { key: 'quote', fa: 'پیش‌فاکتور فرستاده می‌شود', en: 'A quote is sent' },
    ],
  },
  {
    key: 'faq',
    kind: 'long',
    fa: 'مشتری‌ها بیشتر چه می‌پرسند و جوابتان چیست؟',
    en: 'What do customers ask most, and what do you answer?',
    placeholderFa: 'مثلاً: ضمانت دارید؟ یک سال ضمانت اجرا. مصالح با کیه؟ با انتخاب مشتری.',
    placeholderEn: 'e.g. Warranty? One year on the work. Materials? Your choice.',
  },
]

const EDUCATION: readonly IntakeQuestion[] = [
  {
    key: 'offer',
    kind: 'long',
    fa: 'چه دوره‌هایی برگزار می‌کنید و برای چه کسانی؟',
    en: 'Which courses do you run, and for whom?',
    placeholderFa: 'مثلاً زبان انگلیسی بزرگسالان از مبتدی تا آیلتس؛ ۱۵ سال به بالا',
    placeholderEn: 'e.g. English for adults, beginner to IELTS; 15 and up',
  },
  {
    key: 'format',
    kind: 'chips',
    fa: 'کلاس‌ها چطور برگزار می‌شوند؟',
    en: 'How are classes held?',
    options: [
      { key: 'inperson', fa: 'حضوری', en: 'In person' },
      { key: 'live', fa: 'آنلاین زنده', en: 'Live online' },
      { key: 'recorded', fa: 'ویدیویی و ضبط‌شده', en: 'Recorded video' },
      { key: 'private', fa: 'خصوصی', en: 'Private' },
    ],
  },
  {
    key: 'address',
    kind: 'text',
    fa: 'آدرس آموزشگاه',
    en: 'Where the classes are',
    placeholderFa: 'مثلاً اصفهان، چهارباغ بالا، کوچهٔ ۱۴',
    placeholderEn: 'e.g. Upper Chaharbagh, lane 14',
    showIf: { key: 'format', anyOf: ['inperson'] },
  },
  {
    key: 'tuition',
    kind: 'text',
    fa: 'شهریه و مدت دوره‌ها',
    en: 'Fees and length',
    placeholderFa: 'مثلاً هر ترم ۲۰ جلسه، ۴٫۵ میلیون تومان؛ قسطی هم دارد',
    placeholderEn: 'e.g. 20 sessions a term, 4.5m toman; instalments possible',
  },
  {
    key: 'enroll',
    kind: 'choice',
    fa: 'ثبت‌نام چطور انجام می‌شود؟',
    en: 'How do people enrol?',
    options: [
      { key: 'chat', fa: 'در همین گفتگو', en: 'Right in the chat' },
      { key: 'consult', fa: 'بعد از مشاوره یا تعیین سطح', en: 'After advice or a level test' },
      { key: 'call', fa: 'با تماس کارشناس', en: 'By a call from us' },
      { key: 'visit', fa: 'حضوری در آموزشگاه', en: 'In person at the school' },
    ],
  },
  {
    key: 'certificate',
    kind: 'choice',
    fa: 'بعد از دوره مدرک می‌دهید؟',
    en: 'Is there a certificate?',
    options: [
      { key: 'official', fa: 'مدرک معتبر رسمی', en: 'An official certificate' },
      { key: 'own', fa: 'گواهی پایان دورهٔ خودمان', en: 'Our own certificate' },
      { key: 'none', fa: 'مدرک نداریم', en: 'No certificate' },
    ],
  },
  {
    key: 'faq',
    kind: 'long',
    fa: 'متقاضی‌ها بیشتر چه می‌پرسند و جوابتان چیست؟',
    en: 'What do applicants ask most, and what do you answer?',
    placeholderFa: 'مثلاً: جلسهٔ آزمایشی دارید؟ بله، رایگان. غیبت جبرانی دارد؟ تا دو جلسه.',
    placeholderEn: 'e.g. Trial class? Yes, free. Make-up sessions? Up to two.',
  },
]

const SUPPORT: readonly IntakeQuestion[] = [
  {
    key: 'offer',
    kind: 'long',
    fa: 'پشتیبانیِ چه محصول یا خدمتی را انجام می‌دهید؟',
    en: 'What product or service do you support?',
    placeholderFa: 'مثلاً نرم‌افزار حسابداری فروشگاهی؛ نصب، فعال‌سازی، تمدید و آموزش',
    placeholderEn: 'e.g. shop accounting software: install, activation, renewal',
  },
  {
    key: 'issues',
    kind: 'long',
    fa: 'رایج‌ترین مشکل‌های مشتری‌ها و راه‌حلشان',
    en: 'The most common problems and their fixes',
    placeholderFa: 'مثلاً: لایسنس فعال نمی‌شه؟ اینترنت را چک کنید و از منوی راهنما «فعال‌سازی دوباره» را بزنید.',
    placeholderEn: 'e.g. Licence won’t activate? Check the connection, then Help › Re-activate.',
  },
  {
    key: 'hours',
    kind: 'text',
    fa: 'ساعت پاسخ‌گویی کارشناس انسانی',
    en: 'When a person answers',
    placeholderFa: 'مثلاً شنبه تا چهارشنبه ۹ تا ۱۷',
    placeholderEn: 'e.g. Sat–Wed 9 to 5',
  },
  {
    key: 'contact',
    kind: 'text',
    fa: 'راه تماس مستقیم با پشتیبانی',
    en: 'How to reach support directly',
    placeholderFa: 'مثلاً ۰۲۱-۹۱۰۰۰۰۰۰ داخلی ۲، یا ثبت تیکت در پنل',
    placeholderEn: 'e.g. phone ext. 2, or a ticket in the panel',
  },
  {
    key: 'escalate',
    kind: 'chips',
    fa: 'چه مواردی حتماً به کارشناس برسد؟',
    en: 'What must always go to a person?',
    options: [
      { key: 'money', fa: 'مسائل مالی و بازگشت وجه', en: 'Money and refunds' },
      { key: 'complaint', fa: 'شکایت و نارضایتی', en: 'Complaints' },
      { key: 'technical', fa: 'مشکل فنی پیچیده', en: 'Hard technical issues' },
      { key: 'account', fa: 'تغییر اطلاعات حساب', en: 'Account changes' },
      { key: 'callback', fa: 'درخواست تماس', en: 'Call-back requests' },
    ],
  },
]

const GENERAL: readonly IntakeQuestion[] = [
  {
    key: 'offer',
    kind: 'long',
    fa: 'کسب‌وکارتان چه کاری انجام می‌دهد؟',
    en: 'What does your business do?',
    placeholderFa: 'مثلاً کیک و دسر خانگی سفارشی برای تولد و مراسم',
    placeholderEn: 'e.g. home-made custom cakes for birthdays and events',
  },
  {
    key: 'prices',
    kind: 'text',
    fa: 'قیمت‌ها حدوداً چقدر است؟',
    en: 'Roughly what does it cost?',
    placeholderFa: 'مثلاً کیک یک کیلویی از ۹۰۰ هزار تومان',
    placeholderEn: 'e.g. a 1 kg cake from 900k toman',
  },
  {
    key: 'how',
    kind: 'chips',
    fa: 'مشتری چطور از شما خرید یا استفاده می‌کند؟',
    en: 'How do customers buy or use it?',
    options: [
      { key: 'message', fa: 'سفارش در پیام‌رسان', en: 'Order by message' },
      { key: 'booking', fa: 'رزرو وقت', en: 'Booking a time' },
      { key: 'visit', fa: 'مراجعهٔ حضوری', en: 'Walking in' },
      { key: 'call', fa: 'تماس تلفنی', en: 'Phone call' },
      { key: 'delivery', fa: 'ارسال به آدرس مشتری', en: 'Delivered to them' },
    ],
  },
  {
    key: 'where',
    kind: 'text',
    fa: 'محل و ساعت کاری',
    en: 'Where and when you work',
    placeholderFa: 'مثلاً شیراز، معالی‌آباد؛ هر روز ۹ تا ۲۱',
    placeholderEn: 'e.g. Shiraz, every day 9 to 9',
  },
  PAYMENT,
  {
    key: 'faq',
    kind: 'long',
    fa: 'مشتری‌ها بیشتر چه می‌پرسند و جوابتان چیست؟',
    en: 'What do customers ask most, and what do you answer?',
    placeholderFa: 'مثلاً: چند روز قبل سفارش بدم؟ حداقل ۳ روز. طرح دلخواه می‌زنید؟ بله.',
    placeholderEn: 'e.g. How early to order? 3 days. Custom designs? Yes.',
  },
]

const QUESTIONS: Record<BusinessTypeValue, readonly IntakeQuestion[]> = {
  COMMERCE,
  APPOINTMENTS,
  SERVICES,
  EDUCATION,
  SUPPORT,
  // An Instagram-first business without the page (old workspaces) and «سایر».
  SOCIAL: GENERAL,
  CUSTOM: GENERAL,
}

export type IntakeAnswers = Record<string, string | string[]>

export function intakeQuestionsFor(type: BusinessTypeValue | string | null | undefined): readonly IntakeQuestion[] {
  return QUESTIONS[(type ?? 'CUSTOM') as BusinessTypeValue] ?? GENERAL
}

/** Every question across the types, for labelling answers whose type changed. */
export function intakeQuestionByKey(type: BusinessTypeValue | string | null | undefined, key: string): IntakeQuestion | undefined {
  return intakeQuestionsFor(type).find((question) => question.key === key)
    ?? Object.values(QUESTIONS).flat().find((question) => question.key === key)
}

export function isIntakeQuestionShown(question: IntakeQuestion, answers: IntakeAnswers): boolean {
  if (!question.showIf) return true
  const value = answers[question.showIf.key]
  const picked = Array.isArray(value) ? value : typeof value === 'string' ? [value] : []
  return picked.some((key) => question.showIf!.anyOf.includes(key))
}

const clean = (value: string) => value.replace(/\s+/g, ' ').trim()
const cleanLong = (value: string) => value.replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim()

/** The first question left unanswered (or answered too briefly), if any. */
export function firstMissingIntake(type: BusinessTypeValue | string | null | undefined, answers: IntakeAnswers): IntakeQuestion | null {
  for (const question of intakeQuestionsFor(type)) {
    if (!isIntakeQuestionShown(question, answers)) continue
    if (!isIntakeAnswered(question, answers[question.key])) return question
  }
  return null
}

export function isIntakeAnswered(question: IntakeQuestion, value: unknown): boolean {
  if (question.kind === 'chips') {
    return Array.isArray(value) && value.some((key) => question.options?.some((option) => option.key === key))
  }
  if (question.kind === 'choice') {
    return typeof value === 'string' && Boolean(question.options?.some((option) => option.key === value))
  }
  if (typeof value !== 'string') return false
  const limit = INTAKE_LIMITS[question.kind]
  return clean(value).length >= limit.min
}

/**
 * Keep only answers to questions of this type that are shown, trimmed and
 * clipped; options outside the list are dropped. Null when one is missing.
 */
export function normalizeIntakeAnswers(type: BusinessTypeValue | string | null | undefined, raw: unknown): IntakeAnswers | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const input = raw as Record<string, unknown>
  const answers: IntakeAnswers = {}
  for (const question of intakeQuestionsFor(type)) {
    const value = input[question.key]
    if (question.kind === 'chips') {
      if (!Array.isArray(value)) continue
      const keys = question.options!.map((option) => option.key).filter((key) => value.includes(key))
      if (keys.length) answers[question.key] = keys
    } else if (question.kind === 'choice') {
      if (typeof value === 'string' && question.options!.some((option) => option.key === value)) answers[question.key] = value
    } else if (typeof value === 'string') {
      const text = (question.kind === 'long' ? cleanLong(value) : clean(value)).slice(0, INTAKE_LIMITS[question.kind].max)
      if (text) answers[question.key] = text
    }
  }
  for (const question of intakeQuestionsFor(type)) {
    if (!isIntakeQuestionShown(question, answers)) delete answers[question.key]
  }
  return firstMissingIntake(type, answers) ? null : answers
}

/** An answer as display text («پست، تیپاکس»). */
export function intakeAnswerText(question: IntakeQuestion | undefined, value: string | string[], fa = true): string {
  const keys = Array.isArray(value) ? value : [value]
  if (!question || (question.kind !== 'chips' && question.kind !== 'choice')) return keys.join(fa ? '، ' : ', ')
  return keys
    .map((key) => question.options?.find((option) => option.key === key))
    .map((option, index) => (option ? (fa ? option.fa : option.en) : keys[index]))
    .join(fa ? '، ' : ', ')
}

/**
 * The answers as one plain knowledge document: kept as the fallback when
 * the tidy-up by the model is unavailable, and given to the model as input.
 */
export function intakeToText(type: BusinessTypeValue | string | null | undefined, businessName: string, answers: IntakeAnswers): string {
  const lines = [`## معرفی ${businessName}`]
  for (const question of intakeQuestionsFor(type)) {
    const value = answers[question.key]
    if (value === undefined) continue
    lines.push('', `### ${question.fa}`, intakeAnswerText(question, value))
  }
  return lines.join('\n')
}

/** Stored on Workspace.businessProfile.intake. */
export const storedIntakeSchema = z.object({
  type: z.string().max(40),
  version: z.number().int().min(1).max(99).default(INTAKE_VERSION),
  answers: z.record(z.string().max(40), z.union([z.string().max(2000), z.array(z.string().max(40)).max(12)])),
  at: z.string().max(40),
}).strip()

export type StoredIntake = z.infer<typeof storedIntakeSchema>
