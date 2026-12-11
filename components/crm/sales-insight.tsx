import {
  AlertTriangle,
  Frown,
  Package,
  Smile,
  Target,
} from '@/components/ui/icons'
import { relativeTime } from '@/lib/format'
import { cn } from '@/lib/utils'
import { satisfactionBucket } from '@/lib/ai/turn-signal'
import { topicLabel } from '@/lib/conversations/topic-labels'

export interface SalesInsightView {
  leadType: 'UNCLEAR' | 'INFORMATION_SEEKER' | 'BUYER' | 'EXISTING_CUSTOMER' | 'SUPPORT_SEEKER'
  stage:
    | 'UNKNOWN'
    | 'DISCOVERY'
    | 'INFORMATION_GATHERING'
    | 'CONSIDERATION'
    | 'NEGOTIATION'
    | 'PURCHASE_INTENT'
    | 'POST_PURCHASE'
  buyerReadiness: 'COLD' | 'EXPLORING' | 'WARM' | 'HOT' | 'CUSTOMER'
  buyerProbability: number
  sentiment: 'NEGATIVE' | 'NEUTRAL' | 'POSITIVE' | 'MIXED' | 'DISTRESSED'
  urgency: 'LOW' | 'MEDIUM' | 'HIGH'
  confidence: number
  objections: string[]
  riskFlags: string[]
  signalCodes: string[]
  explanation: string | null
  analyzedAt: Date | string
  /** 0–100; null or absent when the thread shows no evidence either way. */
  satisfaction?: number | null
  topics?: string[]
}

type Locale = 'fa' | 'en'

const LABELS = {
  leadType: {
    fa: {
      UNCLEAR: 'نیاز به داده بیشتر',
      INFORMATION_SEEKER: 'در حال پرس‌وجو',
      BUYER: 'خریدار احتمالی',
      EXISTING_CUSTOMER: 'مشتری فعلی',
      SUPPORT_SEEKER: 'درخواست پشتیبانی',
    },
    en: {
      UNCLEAR: 'Needs more data',
      INFORMATION_SEEKER: 'Information seeker',
      BUYER: 'Potential buyer',
      EXISTING_CUSTOMER: 'Existing customer',
      SUPPORT_SEEKER: 'Support request',
    },
  },
  stage: {
    fa: {
      UNKNOWN: 'نامشخص',
      DISCOVERY: 'کشف نیاز',
      INFORMATION_GATHERING: 'جمع‌آوری اطلاعات',
      CONSIDERATION: 'بررسی گزینه‌ها',
      NEGOTIATION: 'مذاکره',
      PURCHASE_INTENT: 'آمادهٔ خرید',
      POST_PURCHASE: 'پس از خرید',
    },
    en: {
      UNKNOWN: 'Unknown',
      DISCOVERY: 'Discovery',
      INFORMATION_GATHERING: 'Information gathering',
      CONSIDERATION: 'Considering',
      NEGOTIATION: 'Negotiating',
      PURCHASE_INTENT: 'Ready to act',
      POST_PURCHASE: 'Post-purchase',
    },
  },
  readiness: {
    fa: { COLD: 'سرد', EXPLORING: 'در حال بررسی', WARM: 'گرم', HOT: 'داغ', CUSTOMER: 'مشتری' },
    en: { COLD: 'Cold', EXPLORING: 'Exploring', WARM: 'Warm', HOT: 'Hot', CUSTOMER: 'Customer' },
  },
  sentiment: {
    fa: { NEGATIVE: 'منفی', NEUTRAL: 'خنثی', POSITIVE: 'مثبت', MIXED: 'ترکیبی', DISTRESSED: 'ناراضی یا کلافه' },
    en: { NEGATIVE: 'Negative', NEUTRAL: 'Neutral', POSITIVE: 'Positive', MIXED: 'Mixed', DISTRESSED: 'Distressed' },
  },
  urgency: {
    fa: { LOW: 'کم', MEDIUM: 'متوسط', HIGH: 'زیاد' },
    en: { LOW: 'Low', MEDIUM: 'Medium', HIGH: 'High' },
  },
  satisfaction: {
    fa: { satisfied: 'راضی', neutral: 'خنثی', dissatisfied: 'ناراضی' },
    en: { satisfied: 'Satisfied', neutral: 'Neutral', dissatisfied: 'Dissatisfied' },
  },
} as const

const SIGNAL_LABELS: Record<string, readonly [string, string]> = {
  BUY_COMMITMENT: ['درخواست صریح خرید یا رزرو', 'Explicit purchase or booking request'],
  TRANSACTIONAL_QUESTION: ['سؤال عملی قبل از خرید', 'Transactional pre-purchase question'],
  NEGOTIATION: ['چانه‌زنی', 'Negotiating terms'],
  CONSIDERATION: ['مقایسه و ارزیابی گزینه‌ها', 'Comparing and evaluating options'],
  NEED_DISCOVERY: ['بیان نیاز یا درخواست پیشنهاد', 'Stated need or recommendation request'],
  INFORMATION: ['درخواست اطلاعات', 'Information request'],
  INFORMATION_ONLY: ['فقط اطلاعات کلی می‌خواهد', 'General information focus'],
  POST_PURCHASE: ['موضوع پس از خرید', 'Post-purchase topic'],
  SUPPORT: ['درخواست پشتیبانی', 'Support request'],
  POSITIVE_SENTIMENT: ['بازخورد مثبت', 'Positive feedback'],
  NEGATIVE_SENTIMENT: ['نارضایتی یا دلخوری', 'Dissatisfaction or friction'],
  SEVERE_DISTRESS: ['نارضایتی شدید', 'Severe distress'],
  HIGH_URGENCY: ['فوریت بالا', 'High urgency'],
  MEDIUM_URGENCY: ['محدودیت زمانی', 'Time constraint'],
  HUMAN_REQUEST: ['خواست با شما حرف بزند', 'Requested a human operator'],
  AUTHORITY_REQUIRED: ['تصمیمش با شماست', 'Human authority may be required'],
  REPEATED_REQUEST: ['تکرار درخواست حل‌نشده', 'Repeated unresolved request'],
  OBJECTION_PRICE: ['مانع قیمت یا بودجه', 'Price or budget objection'],
  OBJECTION_TRUST: ['هنوز اعتماد نکرده', 'Trust objection'],
  OBJECTION_FIT: ['مطمئن نیست به کارش بیاید', 'Fit objection'],
  OBJECTION_TIMING: ['هنوز وقت تصمیمش نرسیده', 'Timing objection'],
  OBJECTION_AUTHORITY: ['نیاز به تأیید تصمیم‌گیرنده', 'Decision-authority objection'],
  OBJECTION_COMPETITOR: ['بررسی رقیب یا جایگزین', 'Considering a competitor'],
  OBJECTION_RISK: ['نگرانی درباره ریسک', 'Risk objection'],
}

const RISK_LABELS: Record<string, readonly [string, string]> = {
  SELF_HARM: ['خطر آسیب به خود', 'Self-harm risk'],
  IMMEDIATE_DANGER: ['خطر فوری', 'Immediate danger'],
  LEGAL_THREAT: ['موضوع یا تهدید حقوقی', 'Legal escalation'],
  PAYMENT_DISPUTE: ['اختلاف حساس پرداخت', 'Sensitive payment dispute'],
  ALLERGY: ['حساسیت غذایی/سلامتی', 'Allergy concern'],
  FOOD_SAFETY: ['ایمنی یا مسمومیت غذایی', 'Food safety concern'],
  MEDICAL_URGENCY: ['فوریت پزشکی', 'Medical urgency'],
  ACCOUNT_SECURITY: ['امنیت حساب یا داده', 'Account security concern'],
  COMMERCE_FRAUD: ['احتمال تقلب مالی', 'Potential commerce fraud'],
}

const OBJECTION_LABELS: Record<string, readonly [string, string]> = {
  PRICE: ['قیمت یا بودجه', 'Price or budget'],
  TRUST: ['اعتماد و اطمینان', 'Trust'],
  FIT: ['تناسب با نیاز', 'Fit'],
  TIMING: ['زمان تصمیم', 'Timing'],
  AUTHORITY: ['تأیید تصمیم‌گیرنده', 'Decision authority'],
  COMPETITOR: ['رقیب یا گزینه جایگزین', 'Competitor or alternative'],
  RISK: ['ریسک نتیجه', 'Outcome risk'],
}

function clampPercent(value: number): number {
  if (!Number.isFinite(value)) return 0
  return Math.min(100, Math.max(0, Math.round(value)))
}

function humanizeCode(code: string): string {
  return code
    .toLowerCase()
    .split('_')
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ')
}

function signalLabel(code: string, locale: Locale): string {
  const value = SIGNAL_LABELS[code]
  return value ? value[locale === 'fa' ? 0 : 1] : humanizeCode(code)
}

function riskLabel(code: string, locale: Locale): string {
  const value = RISK_LABELS[code]
  return value ? value[locale === 'fa' ? 0 : 1] : humanizeCode(code)
}

function objectionLabel(code: string, locale: Locale): string {
  const value = OBJECTION_LABELS[code]
  return value ? value[locale === 'fa' ? 0 : 1] : humanizeCode(code)
}

function probabilityTone(probability: number): string {
  if (probability >= 75) return 'border-emerald-500/25 bg-emerald-500/10 text-emerald-700'
  return 'border-black/10 bg-black/[0.04] text-[var(--text-secondary)]'
}

export function SalesInsightBadge({
  insight,
  locale,
  className,
  compactOnMobile = false,
}: {
  insight: Pick<SalesInsightView, 'leadType' | 'buyerProbability'>
  locale: Locale
  className?: string
  compactOnMobile?: boolean
}) {
  const probability = clampPercent(insight.buyerProbability)
  const converted = insight.leadType === 'EXISTING_CUSTOMER'
  const nf = new Intl.NumberFormat(locale === 'fa' ? 'fa-IR' : 'en-US')
  return (
    <span
      className={cn(
        'inline-flex min-h-7 shrink-0 items-center gap-1 rounded-full border px-2 py-1 text-[12px] font-semibold tabular-nums',
        probabilityTone(probability),
        className,
      )}
      title={locale === 'fa' ? 'احتمال خرید (تخمین هوش مصنوعی)' : 'Estimated purchase probability'}
    >
      <Target className="h-3 w-3" aria-hidden="true" />
      <span className={cn(compactOnMobile && 'hidden sm:inline')}>{LABELS.leadType[locale][insight.leadType]}</span>
      {!converted && <span className={cn(compactOnMobile && 'hidden sm:inline')} aria-hidden="true">·</span>}
      <span>{converted ? (locale === 'fa' ? 'خرید کرده' : 'Converted') : `${nf.format(probability)}٪`}</span>
    </span>
  )
}

/** Same geometry as the app badge, so a row's tags line up as one set. */
const TAG_BASE = 'inline-flex h-5 items-center gap-1 rounded-md border px-1.5 leading-none'
const TAG_TONES = {
  good: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  bad: 'border-red-200 bg-red-50 text-red-700',
  neutral: 'border-[var(--border-default)] bg-white text-[var(--text-secondary)]',
} as const

/**
 * Purchase likelihood: green only when the lead is hot. `text` is a quiet
 * inline word; `tag` is a chip beside the app badge in list rows.
 */
export function SalesInsightText({
  insight,
  locale,
  className,
  variant = 'text',
}: {
  insight: Pick<SalesInsightView, 'leadType' | 'buyerProbability'>
  locale: Locale
  className?: string
  variant?: 'text' | 'tag'
}) {
  const probability = clampPercent(insight.buyerProbability)
  const converted = insight.leadType === 'EXISTING_CUSTOMER'
  const nf = new Intl.NumberFormat(locale === 'fa' ? 'fa-IR' : 'en-US')
  return (
    <span
      className={cn(
        'shrink-0 whitespace-nowrap text-[12px] font-medium tabular-nums',
        variant === 'tag'
          ? cn(TAG_BASE, converted || probability >= 75 ? TAG_TONES.good : TAG_TONES.neutral)
          : converted || probability >= 75 ? 'text-emerald-700' : 'text-[var(--text-muted)]',
        className,
      )}
      title={locale === 'fa' ? 'احتمال خرید (تخمین هوش مصنوعی)' : 'Estimated purchase probability'}
    >
      {converted
        ? (locale === 'fa' ? 'مشتری فعلی' : 'Existing customer')
        : locale === 'fa' ? `${nf.format(probability)}٪ احتمال خرید` : `${probability}% likely to buy`}
    </span>
  )
}

/** A paid order in this conversation waits for the owner to deliver it. */
export function PaidOrderTag({ locale, className }: { locale: Locale; className?: string }) {
  // Artifact «پنل طلایی» · note 15: a small tag beside the row's time, so the preview keeps its width.
  return (
    <span
      className={cn('inline-flex h-[18px] shrink-0 items-center gap-[3px] whitespace-nowrap rounded-[6px] bg-[var(--ok-soft)] px-1.5 text-[12px] font-medium text-[var(--ok-ink)]', className)}
      title={locale === 'fa' ? 'مشتری پرداخت کرده؛ سفارش منتظر ارسال یا رسیدگی شماست' : 'The customer paid; the order waits for you to deliver it'}
    >
      <Package className="h-[11px] w-[11px]" aria-hidden="true" />
      {locale === 'fa' ? 'خرید موفق' : 'Paid order'}
    </span>
  )
}

/**
 * The automatic satisfaction read of a conversation as one quiet word with a
 * face. Only a verdict is shown: nothing when the thread holds no evidence
 * either way, and nothing for a neutral reading — «خنثی» on most rows tells
 * the owner nothing and buries the few rows that need a look.
 */
export function SatisfactionText({
  satisfaction,
  locale,
  className,
  showScore = false,
  variant = 'text',
}: {
  satisfaction?: number | null
  locale: Locale
  className?: string
  showScore?: boolean
  variant?: 'text' | 'tag'
}) {
  if (typeof satisfaction !== 'number') return null
  const score = clampPercent(satisfaction)
  const bucket = satisfactionBucket(score)
  if (bucket === 'neutral') return null
  const Icon = bucket === 'satisfied' ? Smile : Frown
  const nf = new Intl.NumberFormat(locale === 'fa' ? 'fa-IR' : 'en-US')
  const label = LABELS.satisfaction[locale][bucket]
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-[12px] font-medium tabular-nums',
        variant === 'tag'
          ? cn(TAG_BASE, bucket === 'satisfied' ? TAG_TONES.good : TAG_TONES.bad)
          : bucket === 'satisfied' ? 'text-emerald-700' : 'text-red-700',
        className,
      )}
      title={`${locale === 'fa' ? 'رضایت مشتری (خودکار)' : 'Customer satisfaction (automatic)'}: ${nf.format(score)}٪`}
    >
      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
      {label}
      {showScore && <span className="text-[var(--text-muted)]">· {nf.format(score)}٪</span>}
    </span>
  )
}

/**
 * «فروش» in the conversation's details column (D1-A): the purchase
 * likelihood as one large number with its bar, readiness and stage beside it,
 * then satisfaction, urgency and tone in three quiet cells, and only then the
 * signals and objections that explain the number.
 */
export function SalesInsightCard({
  insight,
  locale,
}: {
  insight: SalesInsightView
  locale: Locale
}) {
  const fa = locale === 'fa'
  const probability = clampPercent(insight.buyerProbability)
  const converted = insight.leadType === 'EXISTING_CUSTOMER'
  const confidence = clampPercent(insight.confidence * 100)
  const nf = new Intl.NumberFormat(fa ? 'fa-IR' : 'en-US')
  const signals = insight.signalCodes.slice(0, 3)
  const objections = insight.objections.filter(Boolean).slice(0, 2)
  const risks = insight.riskFlags.slice(0, 2)
  const satisfaction = typeof insight.satisfaction === 'number' ? LABELS.satisfaction[locale][satisfactionBucket(clampPercent(insight.satisfaction))] : (fa ? 'نامشخص' : 'Unclear')
  const topics = (insight.topics ?? []).slice(0, 3)
  const cells = [
    { label: fa ? 'رضایت' : 'Satisfaction', value: satisfaction },
    { label: fa ? 'فوریت' : 'Urgency', value: LABELS.urgency[locale][insight.urgency] },
    { label: fa ? 'لحن' : 'Tone', value: LABELS.sentiment[locale][insight.sentiment] },
  ]
  const tag = 'inline-flex h-6 items-center whitespace-nowrap rounded-full bg-[rgba(var(--ink-rgb),0.06)] px-2.5 text-[12px] font-medium text-[var(--text-secondary)]'

  return (
    <section className="rounded-card border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4 shadow-[var(--elev-1)]" aria-label={fa ? 'تحلیل فروش این گفتگو' : 'Conversation sales intelligence'}>
      <div className="flex items-end justify-between gap-2.5">
        <div className="shrink-0">
          <p className="text-[12px] text-[var(--text-muted)]">{converted ? (fa ? 'وضعیت خرید' : 'Purchase status') : (fa ? 'احتمال خرید' : 'Purchase likelihood')}</p>
          <p className="text-[28px] font-bold leading-10 tabular-nums text-[var(--text-primary)]">{converted ? (fa ? 'خرید کرده' : 'Converted') : `${nf.format(probability)}٪`}</p>
        </div>
        <div className="flex min-w-0 flex-wrap justify-end gap-1.5 pb-1.5">
          <span className={tag}>{LABELS.readiness[locale][insight.buyerReadiness]}</span>
          <span className={tag}>{LABELS.stage[locale][insight.stage]}</span>
        </div>
      </div>
      {!converted && (
        <div
          className="mt-2 h-1.5 overflow-hidden rounded-full bg-[var(--bg-muted)]"
          role="progressbar"
          aria-label={fa ? 'احتمال خرید' : 'Purchase probability'}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={probability}
        >
          <div className={cn('h-full rounded-full', probability >= 75 ? 'bg-[var(--ok)]' : 'bg-[var(--text-primary)]')} style={{ width: `${probability}%` }} />
        </div>
      )}

      <dl className="mt-3.5 grid grid-cols-3 border-t border-[var(--border-subtle)] pt-3">
        {cells.map((cell, index) => (
          <div key={cell.label} className={cn('min-w-0 px-1 text-center', index > 0 && 'border-s border-[var(--border-subtle)]')}>
            <dt className="text-[12px] text-[var(--text-muted)]">{cell.label}</dt>
            <dd className="mt-0.5 truncate text-[13px] font-medium text-[var(--text-primary)]">{cell.value}</dd>
          </div>
        ))}
      </dl>

      {(insight.explanation || signals.length > 0 || topics.length > 0) && (
        <div className="mt-3.5 border-t border-[var(--border-subtle)] pt-3">
          <p className="text-[12px] text-[var(--text-muted)]">{fa ? 'نشانه‌های تصمیم' : 'Decision signals'}</p>
          {insight.explanation && <p className="mt-1 text-[13px] leading-[22px] text-[var(--text-secondary)]">{insight.explanation}</p>}
          {signals.length > 0 && (
            <ul className="mt-1.5 space-y-1">
              {signals.map((code) => (
                <li key={code} className="flex items-center gap-2 text-[13px] leading-[22px] text-[var(--text-secondary)]">
                  <span className="h-[5px] w-[5px] shrink-0 rounded-full bg-[var(--text-muted)]" aria-hidden="true" />
                  {signalLabel(code, locale)}
                </li>
              ))}
            </ul>
          )}
          {topics.length > 0 && (
            <p className="mt-1.5 text-[12px] leading-5 text-[var(--text-secondary)]">
              {fa ? 'موضوع: ' : 'Topics: '}
              {topics.map((topic) => topicLabel(topic, locale)).join(fa ? '، ' : ', ')}
            </p>
          )}
        </div>
      )}

      {(objections.length > 0 || risks.length > 0) && (
        <ul className="mt-3 space-y-1">
          {objections.map((objection) => (
            <li key={objection} className="flex items-center gap-1.5 text-[13px] text-[var(--text-secondary)]">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" aria-hidden="true" />
              <span>{fa ? 'نکتهٔ حساس: ' : 'Sensitive point: '}<b className="font-medium text-[var(--text-primary)]">{objectionLabel(objection, locale)}</b></span>
            </li>
          ))}
          {risks.map((risk) => (
            <li key={risk} className="flex items-center gap-1.5 text-[13px] font-medium text-[var(--danger-ink)]">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              {riskLabel(risk, locale)}
            </li>
          ))}
        </ul>
      )}

      <p className="mt-3 text-[12px] leading-5 text-[var(--text-muted)]">
        {fa
          ? `تحلیل ${relativeTime(new Date(insight.analyzedAt), locale)} · اطمینان ${nf.format(confidence)}٪ · تخمین است، نه قول خرید`
          : `Analyzed ${relativeTime(new Date(insight.analyzedAt), locale)} · ${nf.format(confidence)}% confidence · an estimate, not a promise`}
      </p>
    </section>
  )
}
