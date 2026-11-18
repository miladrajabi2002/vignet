export const BUSINESS_TYPES = [
  'COMMERCE',
  'APPOINTMENTS',
  'SERVICES',
  'EDUCATION',
  'SUPPORT',
  'SOCIAL',
  'CUSTOM',
] as const

export type BusinessTypeValue = (typeof BUSINESS_TYPES)[number]

export type DashboardModuleKey =
  | 'overview'
  | 'agents'
  | 'products'
  | 'services'
  | 'appointments'
  | 'courses'
  | 'conversations'
  | 'contacts'
  | 'analytics'
  | 'instagram'
  // Payment gateway: card-to-card confirmed by the bank's deposit SMS.
  | 'payments'
  // The connected WooCommerce store; in the navigation only while one is connected.
  | 'store'
  | 'integrations'
  | 'billing'
  | 'settings'

export type CapabilityPackKey =
  | 'managed_ai'
  | 'crm_support'
  | 'social_automation'
  | 'knowledge_rag'

export interface VerticalPack {
  key: BusinessTypeValue
  titleFa: string
  titleEn: string
  descriptionFa: string
  descriptionEn: string
  /** Short feature highlights shown on the selection card (3-4 items). */
  featuresFa: readonly string[]
  featuresEn: readonly string[]
  /** Modules every Vigent workspace receives, regardless of vertical. */
  coreModules: readonly DashboardModuleKey[]
  /**
   * Capabilities switched on when a business of this type is created. Only a
   * starting point: every one of them can be turned off later, and the type
   * never forces a section into the menu on its own.
   */
  defaultCapabilities: readonly CapabilityKey[]
  capabilities: readonly CapabilityPackKey[]
  suggestedServicesFa: readonly string[]
  suggestedServicesEn: readonly string[]
  /** Existing agent-builder preset used after onboarding. */
  agentTemplate: 'commerce' | 'appointments' | 'services' | 'education' | 'support' | 'instagram' | 'custom'
}

/** Stable capability identifiers stored on the business profile. */
export const CAPABILITY_KEYS = [
  'instagram',
  'products',
  'bookings',
  'services',
  'courses',
  'support',
] as const

export type CapabilityKey = (typeof CAPABILITY_KEYS)[number]

export interface BusinessServiceOption {
  key: CapabilityKey
  fa: string
  en: string
  /** Earlier labels of this option, still found in older stored profiles. */
  aliases?: readonly string[]
  descriptionFa: string
  descriptionEn: string
  modules: readonly DashboardModuleKey[]
  recommendedFor: readonly BusinessTypeValue[]
}

export const BUSINESS_SERVICE_OPTIONS: readonly BusinessServiceOption[] = [
  { key: 'instagram', fa: 'مدیریت اینستاگرام', en: 'Instagram management', aliases: ['مدیریت و فروش در اینستاگرام', 'Instagram sales & management'], descriptionFa: 'پاسخ دایرکت، مدیریت کامنت و استوری، و اتوماسیون بدون کسر اعتبار', descriptionEn: 'DM replies, comment and story management, and no-credit automations with an active subscription', modules: ['instagram'], recommendedFor: ['SOCIAL', 'COMMERCE', 'SERVICES', 'EDUCATION'] },
  { key: 'products', fa: 'فروش و مدیریت محصولات', en: 'Product sales & management', descriptionFa: 'کاتالوگ، قیمت، موجودی و پیشنهاد محصول در پاسخ ایجنت', descriptionEn: 'Catalog, pricing, stock and product recommendations', modules: ['products'], recommendedFor: ['COMMERCE', 'SOCIAL'] },
  { key: 'bookings', fa: 'رزرو و نوبت‌دهی', en: 'Bookings & appointments', descriptionFa: 'تقویم، ظرفیت، زمان آزاد و ثبت نوبت بدون تداخل', descriptionEn: 'Calendar, capacity, availability and conflict-free booking', modules: ['appointments', 'services'], recommendedFor: ['APPOINTMENTS', 'SERVICES', 'EDUCATION'] },
  { key: 'services', fa: 'معرفی و مدیریت خدمات', en: 'Service catalog & management', descriptionFa: 'ثبت خدمات، مدت، محل ارائه و استفاده مستقیم توسط ایجنت', descriptionEn: 'Service catalog, duration, location and direct agent usage', modules: ['services'], recommendedFor: ['SERVICES', 'APPOINTMENTS', 'EDUCATION', 'SUPPORT'] },
  { key: 'courses', fa: 'دوره و ثبت‌نام', en: 'Courses & enrollment', aliases: ['دوره، مشاوره و ثبت‌نام', 'Courses, consulting & enrollment'], descriptionFa: 'دوره با ظرفیت و جلسات، ثبت‌نام در گفتگو و فهرست ثبت‌نام‌شدگان', descriptionEn: 'Courses with capacity and sessions, in-chat enrollment and a roster', modules: ['courses'], recommendedFor: ['EDUCATION', 'SERVICES'] },
  { key: 'support', fa: 'پشتیبانی و پیگیری مشتری', en: 'Customer support & follow-up', descriptionFa: 'پاسخ دانش‌محور، ثبت درخواست و تحویل موارد حساس به اپراتور', descriptionEn: 'Knowledge-grounded support, requests and safe handoff', modules: [], recommendedFor: ['SUPPORT', 'COMMERCE', 'SERVICES'] },
] as const

export const CORE_DASHBOARD_MODULES = [
  'overview',
  'agents',
  'conversations',
  'contacts',
  'analytics',
  'payments',
  'integrations',
  'billing',
  'settings',
] as const satisfies readonly DashboardModuleKey[]

export const CORE_CAPABILITY_PACKS = [
  'managed_ai',
  'crm_support',
  'social_automation',
  'knowledge_rag',
] as const satisfies readonly CapabilityPackKey[]

const PACKS: Record<BusinessTypeValue, VerticalPack> = {
  COMMERCE: {
    key: 'COMMERCE',
    titleFa: 'فروشگاه و محصول',
    titleEn: 'Commerce & product',
    descriptionFa: 'کاتالوگ، راهنمای خرید، پیگیری سفارش و فروش در همه کانال‌ها',
    descriptionEn: 'Catalog, buying guide, order tracking and sales across all channels',
    featuresFa: ['کاتالوگ و موجودی زنده', 'مشاوره و مقایسه محصول', 'پیگیری سفارش', 'فروش در همه کانال‌ها'],
    featuresEn: ['Live catalog & stock', 'Product advice & comparison', 'Order tracking', 'Omnichannel sales'],
    coreModules: CORE_DASHBOARD_MODULES,
    defaultCapabilities: ['products'],
    capabilities: CORE_CAPABILITY_PACKS,
    suggestedServicesFa: ['فروش محصول', 'مشاوره خرید', 'پیگیری سفارش'],
    suggestedServicesEn: ['Product sales', 'Buying advice', 'Order tracking'],
    agentTemplate: 'commerce',
  },
  APPOINTMENTS: {
    key: 'APPOINTMENTS',
    titleFa: 'رزرو و نوبت‌دهی',
    titleEn: 'Booking & appointments',
    descriptionFa: 'تقویم، ظرفیت، زمان‌های آزاد و رزرو بدون تداخل برای هر خدمت',
    descriptionEn: 'Calendar, capacity, free slots and conflict-free booking per service',
    featuresFa: ['تقویم و ظرفیت زنده', 'رزرو بدون تداخل', 'اعلان فوری رزرو', 'مدیریت لغو و تغییر'],
    featuresEn: ['Live calendar & capacity', 'Conflict-free booking', 'Instant booking alerts', 'Cancel & reschedule'],
    coreModules: CORE_DASHBOARD_MODULES,
    defaultCapabilities: ['bookings'],
    capabilities: CORE_CAPABILITY_PACKS,
    suggestedServicesFa: ['مشاوره', 'ویزیت', 'خدمات زیبایی', 'رزرو جلسه'],
    suggestedServicesEn: ['Consultation', 'Visit', 'Beauty service', 'Meeting'],
    agentTemplate: 'appointments',
  },
  SERVICES: {
    key: 'SERVICES',
    titleFa: 'خدمات حرفه‌ای',
    titleEn: 'Professional services',
    descriptionFa: 'جمع‌آوری نیاز، ثبت سرنخ در CRM، پیگیری مشتری و رزرو بازدید',
    descriptionEn: 'Qualify needs, capture leads in CRM, follow up and book visits',
    featuresFa: ['جمع‌آوری نیاز و سرنخ', 'ثبت سرنخ در CRM', 'پیگیری مشتری', 'رزرو بازدید و جلسه'],
    featuresEn: ['Lead & need capture', 'CRM lead capture', 'Customer follow-up', 'Visit & meeting booking'],
    coreModules: CORE_DASHBOARD_MODULES,
    defaultCapabilities: ['services'],
    capabilities: CORE_CAPABILITY_PACKS,
    suggestedServicesFa: ['برآورد و مشاوره', 'ثبت درخواست', 'بازدید حضوری'],
    suggestedServicesEn: ['Estimate & consultation', 'Service request', 'On-site visit'],
    agentTemplate: 'services',
  },
  EDUCATION: {
    key: 'EDUCATION',
    titleFa: 'آموزش و دوره',
    titleEn: 'Education & courses',
    descriptionFa: 'راهنمای انتخاب دوره، ثبت متقاضی، پاسخ به سؤالات و پیگیری دانشجو',
    descriptionEn: 'Course guidance, applicant capture, Q&A and learner follow-up',
    featuresFa: ['راهنمای انتخاب دوره', 'ثبت متقاضی و رزرو جلسه', 'پاسخ به سؤالات', 'پیگیری دانشجو'],
    featuresEn: ['Course selection guide', 'Applicant capture & session booking', 'Q&A support', 'Learner follow-up'],
    coreModules: CORE_DASHBOARD_MODULES,
    defaultCapabilities: ['courses'],
    capabilities: CORE_CAPABILITY_PACKS,
    suggestedServicesFa: ['مشاوره دوره', 'ثبت‌نام', 'پشتیبانی دانشجو'],
    suggestedServicesEn: ['Course advice', 'Enrollment', 'Learner support'],
    agentTemplate: 'education',
  },
  SUPPORT: {
    key: 'SUPPORT',
    titleFa: 'پشتیبانی مشتری',
    titleEn: 'Customer support',
    descriptionFa: 'پاسخ دانش‌محور، تشخیص موارد حساس و تحویل به‌موقع به اپراتور',
    descriptionEn: 'Knowledge-grounded answers, sensitive-case detection and timely operator handoff',
    featuresFa: ['پاسخ دانش‌محور', 'تحویل به اپراتور', 'اعلان فوری روی گوشی', 'گزارش عملکرد'],
    featuresEn: ['Knowledge-grounded replies', 'Operator handoff', 'Instant phone alerts', 'Performance reports'],
    coreModules: CORE_DASHBOARD_MODULES,
    defaultCapabilities: ['support'],
    capabilities: CORE_CAPABILITY_PACKS,
    suggestedServicesFa: ['پشتیبانی فنی', 'پاسخ به سؤال', 'پیگیری درخواست'],
    suggestedServicesEn: ['Technical support', 'Q&A', 'Request follow-up'],
    agentTemplate: 'support',
  },
  SOCIAL: {
    key: 'SOCIAL',
    titleFa: 'مدیریت و اتوماسیون اینستاگرام',
    titleEn: 'Instagram management & automation',
    descriptionFa: 'مدیریت دایرکت، کامنت و استوری با سناریوهای خودکار در اینستاگرام',
    descriptionEn: 'DM, comment and story management with automated scenarios on Instagram',
    featuresFa: ['پاسخ خودکار دایرکت', 'مدیریت کامنت', 'پاسخ به استوری', 'سناریوهای خودکار'],
    featuresEn: ['Auto DM replies', 'Comment management', 'Story replies', 'Automated scenarios'],
    coreModules: CORE_DASHBOARD_MODULES,
    defaultCapabilities: ['instagram'],
    capabilities: CORE_CAPABILITY_PACKS,
    suggestedServicesFa: ['پاسخ دایرکت', 'پاسخ به استوری', 'مدیریت کامنت'],
    suggestedServicesEn: ['DM replies', 'Story replies', 'Comment management'],
    agentTemplate: 'instagram',
  },
  CUSTOM: {
    key: 'CUSTOM',
    titleFa: 'کسب‌وکار دیگر',
    titleEn: 'Another business',
    descriptionFa: 'ماژول‌های موردنیازتان را آزادانه انتخاب و بعداً تغییر دهید',
    descriptionEn: 'Choose the operational modules you need and change them later',
    featuresFa: ['انتخاب آزاد ماژول‌ها', 'پاسخ‌گویی هوشمند', 'قابل تغییر بعداً'],
    featuresEn: ['Free module selection', 'Smart replies', 'Changeable later'],
    coreModules: CORE_DASHBOARD_MODULES,
    defaultCapabilities: [],
    capabilities: CORE_CAPABILITY_PACKS,
    suggestedServicesFa: ['پاسخ‌گویی', 'فروش', 'رزرو', 'پیگیری مشتری'],
    suggestedServicesEn: ['Support', 'Sales', 'Booking', 'Customer follow-up'],
    agentTemplate: 'custom',
  },
}

const MODULE_ORDER: readonly DashboardModuleKey[] = [
  'overview',
  'agents',
  'products',
  'services',
  'appointments',
  'courses',
  'conversations',
  'contacts',
  'analytics',
  'instagram',
  'payments',
  'store',
  'integrations',
  'billing',
  'settings',
]

export function isBusinessType(value: unknown): value is BusinessTypeValue {
  return typeof value === 'string' && (BUSINESS_TYPES as readonly string[]).includes(value)
}

/**
 * A stored business type as a current one. The database enum still carries
 * the retired FOOD value; it reads as CUSTOM, like any unknown value.
 */
export function toBusinessType(value: unknown): BusinessTypeValue {
  return isBusinessType(value) ? value : 'CUSTOM'
}

export function getVerticalPack(value: unknown): VerticalPack {
  return PACKS[isBusinessType(value) ? value : 'CUSTOM']
}

export function isCapabilityKey(value: unknown): value is CapabilityKey {
  return typeof value === 'string' && (CAPABILITY_KEYS as readonly string[]).includes(value)
}

export function getCapabilityOption(key: CapabilityKey): BusinessServiceOption {
  return BUSINESS_SERVICE_OPTIONS.find((option) => option.key === key)!
}

/** The option a stored label belongs to, current or earlier wording. */
export function findCapabilityByLabel(label: string): BusinessServiceOption | undefined {
  const text = label.trim()
  return BUSINESS_SERVICE_OPTIONS.find(
    (option) => option.fa === text || option.en === text || option.aliases?.includes(text),
  )
}

export function capabilityLabel(key: CapabilityKey, locale: string): string {
  const option = getCapabilityOption(key)
  return locale === 'en' ? option.en : option.fa
}

/** Deduplicated, known keys in the canonical order. */
export function normalizeCapabilities(values: readonly unknown[]): CapabilityKey[] {
  const set = new Set(values.filter(isCapabilityKey))
  return CAPABILITY_KEYS.filter((key) => set.has(key))
}

export function getDefaultCapabilities(value: unknown): CapabilityKey[] {
  return [...getVerticalPack(value).defaultCapabilities]
}

// ─── Profiles saved before capabilities were stored as keys ─────────────────
// Those profiles hold display labels (and free text) only, and the menu used
// to be derived from them plus sections each business type forced on. The
// mapping below reproduces that menu exactly, so nobody's panel moves when
// the profile is read in the new shape; the next save stores real keys.

const LEGACY_TYPE_CAPABILITIES: Record<BusinessTypeValue, readonly CapabilityKey[]> = {
  COMMERCE: ['products'],
  APPOINTMENTS: ['bookings'],
  SERVICES: ['services'],
  EDUCATION: ['services'],
  SUPPORT: [],
  SOCIAL: ['instagram'],
  CUSTOM: [],
}

const PRODUCT_INTENT = /(محصول|فروش|کالا|منو|سفارش|product|store|shop|catalog|menu|order|commerce)/i
const BOOKING_INTENT = /(رزرو|نوبت|وقت|قرار|جلسه|ملاقات|booking|appointment|reservation|schedule|meeting)/i
const SERVICE_INTENT = /(خدمت|خدمات|مشاوره|دوره|ویزیت|بازدید|درخواست|service|consult|course|visit)/i
const INSTAGRAM_INTENT = /(اینستاگرام|دایرکت|کامنت|instagram|direct|\bdm\b|comment)/i

export function legacyCapabilities(type: unknown, services: readonly string[] = []): CapabilityKey[] {
  const pack = getVerticalPack(type)
  const found = new Set<CapabilityKey>(LEGACY_TYPE_CAPABILITIES[pack.key])
  for (const service of services) {
    const option = findCapabilityByLabel(service)
    if (!option) continue
    found.add(option.key)
    // The old courses option opened the bookings workspace.
    if (option.key === 'courses') found.add('bookings')
  }
  const text = services.join(' ')
  if (PRODUCT_INTENT.test(text)) found.add('products')
  if (BOOKING_INTENT.test(text)) found.add('bookings')
  if (SERVICE_INTENT.test(text)) found.add('services')
  if (INSTAGRAM_INTENT.test(text)) found.add('instagram')
  // Instagram used to bring the catalog section along with it.
  if (found.has('instagram')) found.add('products')
  return normalizeCapabilities([...found])
}

/**
 * Visible modules: the core every workspace has, plus exactly the sections
 * the enabled capabilities declare. Capabilities never replace each other: a
 * business can sell products, offer services, take bookings and use
 * Instagram at the same time. The business type plays no part here.
 */
export function getDashboardModules(capabilities: readonly CapabilityKey[] = []): DashboardModuleKey[] {
  const enabled = new Set<DashboardModuleKey>(CORE_DASHBOARD_MODULES)
  for (const key of capabilities) {
    if (isCapabilityKey(key)) getCapabilityOption(key).modules.forEach((module) => enabled.add(module))
  }
  return MODULE_ORDER.filter((module) => enabled.has(module))
}

/** Enabled capabilities other than `except` that also bring `module`. */
export function capabilitiesBringingModule(
  module: DashboardModuleKey,
  capabilities: readonly CapabilityKey[],
  except?: CapabilityKey,
): CapabilityKey[] {
  return capabilities.filter((key) => key !== except && getCapabilityOption(key).modules.includes(module))
}

/**
 * Keep capability semantics additive while removing duplicate destinations from
 * the visible navigation. The appointments workspace owns both the calendar and
 * service setup, so a separate services link would lead to the same data twice.
 */
export function collapseDashboardNavigationModules(
  modules: readonly DashboardModuleKey[],
): DashboardModuleKey[] {
  const folded = new Set<DashboardModuleKey>()
  if (modules.includes('appointments')) folded.add('services')
  return modules.filter((module) => !folded.has(module))
}

export function getDashboardNavigationModules(
  capabilities: readonly CapabilityKey[] = [],
): DashboardModuleKey[] {
  return collapseDashboardNavigationModules(getDashboardModules(capabilities))
}

/** All useful cross-business capabilities, with the relevant ones shown first. */
export function getBusinessServiceOptions(value: unknown): BusinessServiceOption[] {
  const type = getVerticalPack(value).key
  const priority: Record<BusinessTypeValue, readonly CapabilityKey[]> = {
    COMMERCE: ['products', 'instagram', 'support', 'bookings', 'services'],
    APPOINTMENTS: ['bookings', 'services', 'instagram', 'support'],
    SERVICES: ['services', 'bookings', 'instagram', 'courses', 'support'],
    EDUCATION: ['courses', 'services', 'bookings', 'instagram', 'support'],
    SUPPORT: ['support', 'services', 'instagram', 'bookings'],
    SOCIAL: ['instagram', 'products', 'support', 'services'],
    CUSTOM: ['services', 'products', 'bookings', 'instagram', 'courses', 'support'],
  }
  const order = priority[type]
  return [...BUSINESS_SERVICE_OPTIONS].sort((a, b) => {
    const ai = order.indexOf(a.key)
    const bi = order.indexOf(b.key)
    return (ai < 0 ? 999 : ai) - (bi < 0 ? 999 : bi)
  })
}

export function getDashboardModuleLabel(
  module: DashboardModuleKey,
  businessType: unknown,
  locale: string,
  fallback: string,
): string {
  const fa = locale !== 'en'
  if (module === 'services') {
    return fa ? 'خدمات' : 'Services'
  }
  if (module === 'courses') return fa ? 'دوره‌ها' : 'Courses'
  if (module === 'appointments') {
    if (businessType === 'SERVICES') return fa ? 'خدمات و زمان‌بندی' : 'Services & schedule'
    if (businessType === 'EDUCATION') return fa ? 'جلسات و خدمات' : 'Sessions & services'
    return fa ? 'رزروها و خدمات' : 'Bookings & services'
  }
  return fallback
}

/** Backwards-compatible mapping for existing onboarding/template query values. */
export function fromLegacyBusinessKey(value: string | null | undefined): BusinessTypeValue {
  switch (value?.toLowerCase()) {
    case 'instagram':
      return 'SOCIAL'
    case 'store':
    case 'commerce':
      return 'COMMERCE'
    case 'appointments':
    case 'booking':
      return 'APPOINTMENTS'
    case 'services':
      return 'SERVICES'
    case 'education':
      return 'EDUCATION'
    case 'support':
      return 'SUPPORT'
    default:
      return 'CUSTOM'
  }
}
