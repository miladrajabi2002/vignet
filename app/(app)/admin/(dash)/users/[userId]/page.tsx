import Link from 'next/link'
import { notFound } from 'next/navigation'
import type { ChannelType, ConvStatus } from '@prisma/client'
import {
  MessageSquare,
  CreditCard,
  Activity,
  Settings,
  Bot,
  Cable,
  Check,
  Database,
  Sparkles,
  UserRoundCheck,
  Package,
  ShoppingCart,
  Users,
  Boxes,
  FileText,
  LogIn,
  Smartphone,
  PlugZap,
  Webhook,
  UserRound,
} from '@/components/ui/icons'
import { prisma } from '@/lib/prisma'
import { CUSTOMER_WHERE } from '@/lib/crm/customer'
import { ADMIN_VISIBLE_USER_WHERE } from '@/lib/admin/reporting-scope'
import { cn } from '@/lib/utils'
import { getEffectivePlanDefs, isUnlimitedPlanLimit } from '@/lib/billing/plans'
import { getActiveChannelConnectionCount } from '@/lib/billing/entitlements'
import { formatPhone } from '@/lib/phone'
import { readBusinessProfile } from '@/lib/verticals/profile'
import { getVerticalPack } from '@/lib/verticals/registry'
import { getOnboardingProgress } from '@/lib/onboarding-progress'
import { INTAKE_KNOWLEDGE_NAME, intakeDoneFor } from '@/lib/onboarding/business-intake-server'
import { intakeAnswerText, intakeQuestionByKey, intakeQuestionsFor } from '@/lib/onboarding/business-intake'
import { PLATFORM_LABEL } from '@/lib/onboarding/platforms'
import { TrendChart, type DailyPoint } from '@/components/admin/trend-chart'
import { CHART_ACCENT } from '@/components/admin/chart-palette'
import { conversationsDailyByWorkspace, paymentsDailyByWorkspace } from '@/lib/admin/charts'
import { PERSIAN_DATE_LOCALE } from '@/lib/localized-date'
import { ContactAvatar } from '@/components/crm/contact-avatar'
import { ChannelBadge } from '@/components/crm/channel-badge'
import { ConversationStatusBadge } from '@/components/crm/conversation-status-badge'
import { contactDisplayName, channelHandleFor, channelAvatarFor } from '@/lib/crm/display'
import { contactAvatarSrc } from '@/lib/crm/avatar'
import { relativeTime } from '@/lib/format'
import { stripProductTokens } from '@/lib/widget/config'
import {
  PageHeader,
  Panel,
  SectionLabel,
  KV,
  StatCard,
  Badge,
  EmptyState,
  Th,
  Td,
  TableShell,
  fa,
  fmtDay,
  fmtDate,
  fmtIRR,
  fmtUSD,
} from '../../ui'
import { buttonClass } from '@/components/ui/button-styles'
import { SegmentIndicator } from '@/components/ui/segment-indicator'

export const dynamic = 'force-dynamic'

type BadgeTone = 'default' | 'info' | 'muted' | 'success' | 'warning' | 'danger'

const PLAN_LABEL: Record<string, { label: string; tone: BadgeTone }> = {
  TRIAL: { label: 'آزمایشی', tone: 'muted' },
  STARTER: { label: 'استارتر', tone: 'info' },
  PRO: { label: 'حرفه‌ای', tone: 'success' },
  BUSINESS: { label: 'سازمانی', tone: 'default' },
}

const CONV_STATUS_LABEL: Record<string, string> = {
  OPEN: 'باز',
  RESOLVED: 'بسته‌شده',
  HANDED_OFF: 'تحویل اپراتور',
}

const PAY_STATUS: Record<string, { label: string; tone: BadgeTone }> = {
  PAID: { label: 'پرداخت‌شده', tone: 'success' },
  PENDING: { label: 'در انتظار', tone: 'warning' },
  FAILED: { label: 'ناموفق', tone: 'danger' },
  EXPIRED: { label: 'منقضی', tone: 'muted' },
}

const CHANNEL_LABEL: Record<string, string> = {
  TELEGRAM: 'تلگرام',
  WHATSAPP: 'واتساپ',
  INSTAGRAM: 'اینستاگرام',
  RUBIKA: 'روبیکا',
  BALE: 'بله',
  WEB_WIDGET: 'ویجت وب',
  API: 'API',
  CHAT_LINK: 'لینک چت',
}

const SALES_CHANNEL_LABEL: Record<string, string> = {
  site: 'سایت',
  instagram: 'پیج اینستاگرام',
  both: 'سایت و اینستاگرام',
  none: 'هیچ‌کدام (نه سایت، نه پیج)',
}

const KB_STATUS_LABEL: Record<string, { label: string; tone: BadgeTone }> = {
  READY: { label: 'آماده', tone: 'success' },
  PROCESSING: { label: 'در حال پردازش', tone: 'info' },
  PENDING: { label: 'در صف', tone: 'info' },
  FAILED: { label: 'خطا', tone: 'danger' },
}

const GATEWAY_LABEL: Record<string, string> = {
  ZARINPAY: 'زرین‌پال',
  VIGENTPAY: 'کارت‌به‌کارت ویجنت',
  NOWPAYMENTS: 'کریپتو',
}

const KB_TYPE_LABEL: Record<string, string> = {
  PDF: 'فایل PDF',
  CSV: 'فایل CSV',
  URL: 'صفحه وب',
  TEXT: 'متن',
  FAQ: 'سوالات متداول',
  PRODUCT_CATALOG: 'کاتالوگ محصولات',
}

const KB_STATUS: Record<string, { label: string; tone: BadgeTone }> = {
  READY: { label: 'آماده', tone: 'success' },
  PENDING: { label: 'در انتظار', tone: 'warning' },
  PROCESSING: { label: 'در حال پردازش', tone: 'info' },
  ERROR: { label: 'خطا', tone: 'danger' },
}

/** WooCommerce-style statuses stored verbatim on StoreOrder.status. */
const ORDER_STATUS: Record<string, { label: string; tone: BadgeTone }> = {
  completed: { label: 'تکمیل‌شده', tone: 'success' },
  processing: { label: 'در حال پردازش', tone: 'info' },
  pending: { label: 'در انتظار پرداخت', tone: 'warning' },
  'on-hold': { label: 'معلق', tone: 'muted' },
  cancelled: { label: 'لغوشده', tone: 'danger' },
  refunded: { label: 'مرجوع‌شده', tone: 'danger' },
  failed: { label: 'ناموفق', tone: 'danger' },
}

/** Persian label for every SMS kind recorded in SmsDelivery. */
const SMS_KIND_LABEL: Record<string, { label: string; tone: BadgeTone }> = {
  OTP: { label: 'کد ورود', tone: 'info' },
  WELCOME: { label: 'خوش‌آمدگویی', tone: 'default' },
  SUBSCRIPTION_PURCHASED: { label: 'تأیید خرید اشتراک', tone: 'success' },
  SUBSCRIPTION_EXPIRING: { label: 'یادآوری انقضای اشتراک', tone: 'warning' },
  TRIAL_EXPIRING: { label: 'یادآوری پایان آزمایشی', tone: 'warning' },
  ACTIVATION_REMINDER: { label: 'یادآوری راه‌اندازی', tone: 'muted' },
  ACTIVATION_COMPLETE: { label: 'تکمیل راه‌اندازی', tone: 'success' },
  ADMIN_SUBSCRIPTION_PURCHASED: { label: 'اطلاع خرید (مدیریت)', tone: 'muted' },
  ADMIN_SUBSCRIPTION_RENEWED: { label: 'اطلاع تمدید (مدیریت)', tone: 'muted' },
  ADMIN_CREDIT_TOPPED_UP: { label: 'اطلاع شارژ (مدیریت)', tone: 'muted' },
}

/** Store money is synced from WooCommerce in the store's own currency.
 * 'IRT'/'TMN' rows are already Toman; 'IRR' rows are Rial and divide by 10. */
function fmtStoreMoney(total: number, currency: string): string {
  const normalized = currency.toUpperCase()
  if (normalized === 'IRR') {
    return `${Math.round(total / 10).toLocaleString('fa-IR')} تومان`
  }
  return `${Math.round(total).toLocaleString('fa-IR')} تومان`
}

/** Compact human-readable device/browser summary from a raw User-Agent. */
function describeDevice(ua: string | null | undefined): string {
  if (!ua) return 'دستگاه ناشناس'
  const isMobile = /Android|iPhone|iPad|Mobile/i.test(ua)
  let browser = 'مرورگر ناشناخته'
  if (/Edg\//.test(ua)) browser = 'اِج'
  else if (/OPR\//.test(ua)) browser = 'اپرا'
  else if (/SamsungBrowser/.test(ua)) browser = 'مرورگر سامسونگ'
  else if (/Chrome\//.test(ua)) browser = 'کروم'
  else if (/Firefox\//.test(ua)) browser = 'فایرفاکس'
  else if (/Safari\//.test(ua)) browser = 'سافاری'
  const os = /Android/i.test(ua)
    ? 'اندروید'
    : /iPhone|iPad/i.test(ua)
      ? 'آیفون'
      : /Windows/i.test(ua)
        ? 'ویندوز'
        : /Mac OS X/i.test(ua)
          ? 'مک'
          : /Linux/i.test(ua)
            ? 'لینوکس'
            : ''
  const deviceType = isMobile ? 'موبایل' : 'دسکتاپ'
  return os ? `${deviceType} · ${browser} · ${os}` : `${deviceType} · ${browser}`
}

const TABS = [
  { key: 'overview', label: 'خلاصه' },
  { key: 'channels', label: 'کانال‌ها' },
  { key: 'knowledge', label: 'دانش' },
  { key: 'products', label: 'محصولات' },
  { key: 'orders', label: 'سفارش‌ها' },
] as const

type TabKey = (typeof TABS)[number]['key']
const VALID_TABS: readonly TabKey[] = TABS.map((t) => t.key)

export default async function AdminUserDetailPage(
  props: {
    params: Promise<{ userId: string }>
    searchParams: Promise<{ tab?: string }>
  },
) {
  const params = await props.params
  const searchParams = await props.searchParams
  const tab: TabKey = VALID_TABS.includes(searchParams.tab as TabKey)
    ? (searchParams.tab as TabKey)
    : 'overview'

  const user = await prisma.user.findFirst({
    where: { ...ADMIN_VISIBLE_USER_WHERE, id: params.userId },
    include: {
      workspace: {
        select: {
          id: true,
          name: true,
          slug: true,
          plan: true,
          reportEmail: true,
          trialEndsAt: true,
          onboardingCompleted: true,
          onboardingKnowledgeSkipped: true,
          onboardingChannelSkipped: true,
          businessType: true,
          businessProfile: true,
          createdAt: true,
          services: {
            orderBy: [{ active: 'desc' }, { createdAt: 'asc' }],
            select: {
              id: true,
              name: true,
              active: true,
              durationMinutes: true,
              location: true,
            },
          },
          _count: {
            select: {
              agents: true,
              conversations: { where: { deletedAt: null } },
              payments: true,
              products: { where: { deletedAt: null } },
              contacts: { where: { deletedAt: null } },
            },
          },
        },
      },
    },
  })

  if (!user) notFound()

  const ws = user.workspace
  const workspaceId = user.workspaceId
  const since30 = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000)

  // ── shared queries (all tabs) ──
  const [usage, activeChannelCount, convSpark, paySpark, journeySignals, contactStats, orderStats, loginCount, smsCount, storeIntegration] = await Promise.all([
    prisma.usageLog.aggregate({
      where: { workspaceId, date: { gte: since30 } },
      _sum: { promptTokens: true, completionTokens: true, chargedIRR: true, cost: true },
      _count: { _all: true },
    }),
    getActiveChannelConnectionCount(workspaceId),
    conversationsDailyByWorkspace(7),
    paymentsDailyByWorkspace(7),
    Promise.all([
      prisma.agent.findFirst({ where: { workspaceId }, orderBy: { createdAt: 'asc' }, select: { id: true, name: true, createdAt: true, updatedAt: true, active: true } }),
      prisma.knowledgeBase.findFirst({ where: { workspaceId }, orderBy: { createdAt: 'asc' }, select: { id: true, name: true, status: true, createdAt: true, updatedAt: true } }),
      prisma.agentChannel.findFirst({ where: { agent: { workspaceId } }, orderBy: { createdAt: 'asc' }, select: { id: true, type: true, active: true, createdAt: true, lastInboundAt: true } }),
      prisma.conversation.findFirst({ where: { workspaceId }, orderBy: { createdAt: 'asc' }, select: { id: true, createdAt: true, lastMessageAt: true } }),
      prisma.payment.findFirst({ where: { workspaceId, status: 'PAID' }, orderBy: { paidAt: 'asc' }, select: { id: true, paidAt: true, createdAt: true, amount: true, currency: true } }),
      prisma.usageLog.findFirst({ where: { workspaceId, status: 'CAPTURED' }, orderBy: { date: 'asc' }, select: { id: true, date: true, type: true, chargedIRR: true } }),
      user.phone ? prisma.oTPLog.findFirst({ where: { phone: user.phone, verified: true }, orderBy: { sentAt: 'desc' }, select: { sentAt: true } }) : null,
    ]).then(([agent, knowledge, channel, conversation, payment, firstUsage, lastLogin]) => ({ agent, knowledge, channel, conversation, payment, firstUsage, lastLogin })),
    // customer (CRM contact) health: total + active in the last 30 days
    Promise.all([
      prisma.contact.count({ where: { workspaceId, ...CUSTOMER_WHERE } }),
      prisma.contact.count({ where: { workspaceId, ...CUSTOMER_WHERE, lastActivityAt: { gte: since30 } } }),
    ]).then(([total, active30]) => ({ total, active30 })),
    // store orders: total + status distribution (WooCommerce statuses)
    prisma.storeOrder
      .groupBy({ by: ['status'], where: { workspaceId }, _count: { _all: true } })
      .then((rows) => {
        const byStatus = new Map(rows.map((r) => [r.status, r._count._all]))
        return {
          total: rows.reduce((s, r) => s + r._count._all, 0),
          completed: byStatus.get('completed') ?? 0,
          pending: (byStatus.get('pending') ?? 0) + (byStatus.get('on-hold') ?? 0),
          processing: byStatus.get('processing') ?? 0,
          refunded: (byStatus.get('refunded') ?? 0) + (byStatus.get('cancelled') ?? 0) + (byStatus.get('failed') ?? 0),
        }
      }),
    // panel sign-ins recorded for this account (login report)
    prisma.loginEvent.count({ where: { userId: user.id } }),
    // SMS messages the platform has sent to this phone number
    user.phone ? prisma.smsDelivery.count({ where: { phone: user.phone } }) : 0,
    // WordPress/WooCommerce plugin connection details (StoreIntegration).
    // A workspace can hold more than one integration row (e.g. an old URL plus
    // the live plugin); prefer the row that actually reports a plugin version.
    prisma.storeIntegration
      .findMany({
        where: { workspaceId },
        take: 2,
        select: {
          id: true,
          type: true,
          storeUrl: true,
          pluginVersion: true,
          active: true,
          connectedAt: true,
          lastWebhookAt: true,
          lastSyncAt: true,
          lastSyncStatus: true,
          lastSyncError: true,
          pollIntervalMinutes: true,
          webhookSecret: true,
          createdAt: true,
        },
      })
      .then((rows) => rows.find((row) => row.pluginVersion) ?? rows[0] ?? null),
  ])

  // ── setup answers: what the owner told the setup screen ──
  const [setupInstagram, intakeKnowledge, knowledgeCount, firstAgentConfig, instagramRequest] = await Promise.all([
    prisma.agentChannel.findFirst({ where: { type: 'INSTAGRAM', agent: { workspaceId } }, select: { id: true, active: true } }),
    prisma.knowledgeBase.findFirst({ where: { workspaceId, name: INTAKE_KNOWLEDGE_NAME }, select: { status: true, chunkCount: true, updatedAt: true } }),
    prisma.knowledgeBase.count({ where: { workspaceId } }),
    prisma.agent.findFirst({ where: { workspaceId }, orderBy: { createdAt: 'asc' }, select: { promptConfig: true } }),
    prisma.instagramAccessRequest.findUnique({ where: { workspaceId }, select: { username: true, status: true } }),
  ])

  // ── overview-only queries ──
  const [overviewPayments, overviewConversations, overviewLogins, overviewSms] =
    tab === 'overview'
      ? await Promise.all([
          prisma.payment.findMany({
            where: { workspaceId },
            orderBy: { createdAt: 'desc' },
            take: 8,
            select: {
              id: true,
              gateway: true,
              plan: true,
              kind: true,
              amount: true,
              currency: true,
              status: true,
              createdAt: true,
              paidAt: true,
            },
          }),
          // Inbox-style recent conversations (matches the customer dashboard
          // conversations tab: avatar, handle, last message, status, channel).
          prisma.conversation.findMany({
            where: { workspaceId },
            orderBy: [{ lastMessageAt: 'desc' }, { createdAt: 'desc' }],
            take: 10,
            select: {
              id: true,
              channel: true,
              status: true,
              handedOff: true,
              messageCount: true,
              lastMessageAt: true,
              createdAt: true,
              agent: { select: { name: true } },
              contact: {
                select: {
                  id: true,
                  name: true,
                  phone: true,
                  telegramUsername: true,
                  baleUsername: true,
                  rubikaUsername: true,
                  whatsappName: true,
                  instagramUsername: true,
                  instagramAvatarUrl: true,
                  telegramAvatarUrl: true,
                  baleAvatarUrl: true,
                  rubikaAvatarUrl: true,
                  whatsappAvatarUrl: true,
                },
              },
              messages: {
                orderBy: { createdAt: 'desc' },
                take: 1,
                select: { id: true, role: true, content: true, createdAt: true },
              },
            },
          }),
          // login report: newest sign-ins with IP + device
          prisma.loginEvent.findMany({
            where: { userId: user.id },
            orderBy: { createdAt: 'desc' },
            take: 12,
            select: { id: true, ip: true, userAgent: true, isNewUser: true, createdAt: true },
          }),
          // every SMS the platform sent to this user's phone number
          !user.phone ? [] : prisma.smsDelivery.findMany({
            where: { phone: user.phone },
            orderBy: { createdAt: 'desc' },
            take: 12,
            select: { id: true, kind: true, status: true, ip: true, createdAt: true },
          }),
        ])
      : [[], [], [], []]

  // ── channels tab ──
  const channelsTab =
    tab === 'channels'
      ? await prisma.agentChannel
          .findMany({
            where: { agent: { workspaceId } },
            orderBy: [{ active: 'desc' }, { createdAt: 'asc' }],
            select: {
              id: true,
              type: true,
              active: true,
              lastInboundAt: true,
              createdAt: true,
              agent: { select: { name: true } },
            },
          })
          .then((rows) => ({
            rows,
            total: rows.length,
            activeCount: rows.filter((r) => r.active).length,
            recentInbound: rows.filter((r) => r.lastInboundAt && r.lastInboundAt.getTime() > Date.now() - 7 * 24 * 60 * 60 * 1000).length,
          }))
      : null

  // ── knowledge tab ──
  const knowledgeTab =
    tab === 'knowledge'
      ? await prisma.knowledgeBase
          .findMany({
            where: { workspaceId },
            orderBy: { createdAt: 'desc' },
            select: {
              id: true,
              name: true,
              type: true,
              status: true,
              chunkCount: true,
              lastIngestedAt: true,
              createdAt: true,
              agent: { select: { name: true } },
            },
          })
          .then((rows) => ({
            rows,
            total: rows.length,
            ready: rows.filter((r) => r.status === 'READY').length,
            chunks: rows.reduce((s, r) => s + r.chunkCount, 0),
          }))
      : null

  // ── products tab ──
  const productsTab =
    tab === 'products'
      ? await Promise.all([
          prisma.product.findMany({
            where: { workspaceId },
            orderBy: [{ active: 'desc' }, { createdAt: 'desc' }],
            take: 30,
            select: {
              id: true,
              name: true,
              price: true,
              comparePrice: true,
              stock: true,
              active: true,
              queryCount: true,
              createdAt: true,
              category: { select: { name: true } },
            },
          }),
          prisma.product.aggregate({
            where: { workspaceId },
            _count: { _all: true },
          }),
          prisma.product.count({ where: { workspaceId, active: true } }),
          prisma.product.count({ where: { workspaceId, active: true, stock: 0 } }),
        ]).then(([rows, totalAgg, activeCount, outOfStock]) => ({
          rows,
          total: totalAgg._count._all,
          activeCount,
          outOfStock,
        }))
      : null

  // ── orders tab ──
  const ordersTab =
    tab === 'orders'
      ? await prisma.storeOrder
          .findMany({
            where: { workspaceId },
            orderBy: [{ orderDate: 'desc' }, { createdAt: 'desc' }],
            take: 30,
            select: {
              id: true,
              externalOrderId: true,
              status: true,
              total: true,
              currency: true,
              itemCount: true,
              itemsSummary: true,
              customerName: true,
              customerPhone: true,
              orderDate: true,
              createdAt: true,
            },
          })
          .then((rows) => ({ rows }))
      : null

  const plan = PLAN_LABEL[ws.plan] ?? { label: ws.plan, tone: 'muted' as BadgeTone }
  const planDef = (await getEffectivePlanDefs())[ws.plan]
  // -1 marks the unlimited-connection plan (flagship): show the label, never a raw -1.
  const channelCeilingLabel = isUnlimitedPlanLimit(planDef.maxChannels) ? 'نامحدود' : fa(planDef.maxChannels)
  const businessProfile = readBusinessProfile(ws.businessProfile)
  const vertical = getVerticalPack(ws.businessType)
  const hasProfile = Boolean(businessProfile)
  const hasAgent = Boolean(journeySignals.agent)
  const hasKnowledge = Boolean(journeySignals.knowledge)
    || ws._count.products > 0
    || ws.onboardingKnowledgeSkipped
  const hasChannel = Boolean(journeySignals.channel)
    || ws.onboardingChannelSkipped
  const setup = businessProfile?.setup
  const intake = businessProfile?.intake
  const aboutDone = intakeDoneFor(businessProfile, ws.businessType)
  const onboardingProgress = getOnboardingProgress({
    completed: ws.onboardingCompleted,
    hasProfile,
    hasAgent,
    hasKnowledge,
    hasChannel,
    setup,
    instagramConnected: Boolean(setupInstagram),
    hasSourceKnowledge: knowledgeCount > 0 || ws._count.products > 0,
    aboutDone,
  })
  const aboutStepShown = onboardingProgress.steps.some((step) => step.key === 'about')
  // Answers in the order the setup asked them; keys no longer asked last.
  const intakeRows = intake
    ? [
        ...intakeQuestionsFor(intake.type).filter((question) => intake.answers[question.key] !== undefined).map((question) => question.key),
        ...Object.keys(intake.answers).filter((key) => !intakeQuestionsFor(intake.type).some((question) => question.key === key)),
      ].map((key) => {
        const question = intakeQuestionByKey(intake.type, key)
        return { key, label: question?.fa ?? key, value: intakeAnswerText(question, intake.answers[key]), long: question?.kind === 'long' }
      })
    : []
  const formality = (firstAgentConfig?.promptConfig as { conversation?: { formality?: string } } | null)?.conversation?.formality
  const siteStatus = !setup?.salesChannel || setup.salesChannel === 'instagram' || setup.salesChannel === 'none'
    ? null
    : setup.site === 'done'
      ? { label: 'خوانده شد', tone: 'success' as BadgeTone }
      : setup.site === 'skipped'
        ? { label: 'بدون سایت ادامه داد', tone: 'warning' as BadgeTone }
        : { label: 'هنوز تمام نشده', tone: 'muted' as BadgeTone }
  const instagramStatus = !instagramRequest && (!setup?.salesChannel || setup.salesChannel === 'site' || setup.salesChannel === 'none')
    ? null
    : setupInstagram
      ? { label: setupInstagram.active ? 'متصل' : 'متصل · غیرفعال', tone: 'success' as BadgeTone }
      : instagramRequest?.status === 'APPROVED'
        ? { label: 'به اپ متا اضافه شد · هنوز وصل نکرده', tone: 'info' as BadgeTone }
      : instagramRequest?.status === 'NEEDS_CORRECTION'
        ? { label: 'منتظر اصلاح آیدی پیج', tone: 'warning' as BadgeTone }
      : instagramRequest || setup?.instagram === 'requested'
        ? { label: 'منتظر افزودن به اپ متا', tone: 'warning' as BadgeTone }
        : setup?.instagram === 'skipped'
          ? { label: 'برای بعد گذاشت', tone: 'warning' as BadgeTone }
          : { label: 'هنوز تمام نشده', tone: 'muted' as BadgeTone }
  const serviceNames = Array.from(new Set([
    ...(businessProfile?.services ?? []),
    ...ws.services.map((service) => service.name),
  ]))
  const totalChargedIRR = usage._sum.chargedIRR ?? 0
  const totalCost = usage._sum.cost ?? 0

  // 7-day sparkline data for this user's workspace.
  const convSeries = user.workspaceId ? convSpark.get(user.workspaceId)?.series ?? [] : []
  const paySeries = user.workspaceId ? paySpark.get(user.workspaceId)?.series ?? [] : []

  // Build DailyPoint[] for TrendChart (7 days, oldest → newest).
  const dayFmt = new Intl.DateTimeFormat(PERSIAN_DATE_LOCALE, { month: 'short', day: 'numeric' })
  const convTrendData: DailyPoint[] = convSeries.map((value, i) => {
    const d = new Date(Date.now() - (convSeries.length - 1 - i) * 86_400_000)
    return { day: dayFmt.format(d), value }
  })
  const payTrendData: DailyPoint[] = paySeries.map((value, i) => {
    const d = new Date(Date.now() - (paySeries.length - 1 - i) * 86_400_000)
    return { day: dayFmt.format(d), value }
  })

  const userName = user.name ?? formatPhone(user.phone, 'fa') ?? user.phone
  const memberSince = fmtDay(user.createdAt)
  const knowledgeDetail = journeySignals.knowledge
    ? `${journeySignals.knowledge.name} · ${journeySignals.knowledge.status}`
    : ws._count.products > 0
      ? `${fa(ws._count.products)} محصول ثبت شده`
      : ws.onboardingKnowledgeSkipped
        ? 'برای بعد گذاشته شده'
        : 'منبع دانشی یا محصولی ثبت نشده'
  const channelDetail = journeySignals.channel
    ? `${CHANNEL_LABEL[journeySignals.channel.type] ?? journeySignals.channel.type}${journeySignals.channel.active ? ' · فعال' : ' · غیرفعال'}`
    : ws.onboardingChannelSkipped
      ? 'اتصال کانال برای بعد گذاشته شده'
      : 'کانالی ثبت نشده'
  const journeySteps = [
    { label: 'ساخت حساب', detail: 'ثبت‌نام و ایجاد فضای کاری', done: true, at: user.createdAt, icon: UserRoundCheck },
    { label: 'اطلاعات کسب‌وکار', detail: businessProfile ? `${businessProfile.businessName} · ${vertical.titleFa}` : 'پروفایل کسب‌وکار ثبت نشده', done: hasProfile, at: null, icon: Settings },
    { label: 'ساخت ایجنت', detail: journeySignals.agent ? journeySignals.agent.name : 'هنوز ایجنتی ساخته نشده', done: Boolean(journeySignals.agent), at: journeySignals.agent?.createdAt ?? null, icon: Bot },
    { label: 'دانش و محصولات', detail: aboutDone && intakeKnowledge ? `معرفی کسب‌وکار · ${fa(intakeRows.length)} جواب` : knowledgeDetail, done: hasKnowledge, at: journeySignals.knowledge?.createdAt ?? null, icon: Database },
    { label: 'اتصال کانال', detail: channelDetail, done: hasChannel, at: journeySignals.channel?.createdAt ?? null, icon: Cable },
    { label: 'تأیید راه‌اندازی', detail: ws.onboardingCompleted ? 'راه‌اندازی نهایی شده' : onboardingProgress.readyToFinish ? 'فقط تأیید نهایی کاربر باقی مانده' : 'پیش‌نیازهای راه‌اندازی هنوز کامل نیست', done: ws.onboardingCompleted, at: null, icon: Check },
    { label: 'اولین گفتگو', detail: journeySignals.conversation ? 'ورود به فاز استفاده واقعی' : 'هنوز گفتگویی دریافت نشده', done: Boolean(journeySignals.conversation), at: journeySignals.conversation?.createdAt ?? null, icon: MessageSquare },
    { label: 'مصرف موفق AI', detail: journeySignals.firstUsage ? `${fmtIRR(journeySignals.firstUsage.chargedIRR)} کسر اعتبار` : 'درخواست موفق ثبت نشده', done: Boolean(journeySignals.firstUsage), at: journeySignals.firstUsage?.date ?? null, icon: Sparkles },
    { label: 'تبدیل به مشتری', detail: journeySignals.payment ? (journeySignals.payment.currency === 'IRR' ? fmtIRR(journeySignals.payment.amount) : fmtUSD(journeySignals.payment.amount)) : 'پرداخت موفق ثبت نشده', done: Boolean(journeySignals.payment), at: journeySignals.payment?.paidAt ?? journeySignals.payment?.createdAt ?? null, icon: CreditCard },
  ]
  const finishStepIndex = journeySteps.findIndex((step) => step.label === 'تأیید راه‌اندازی')
  const currentStepIndex = ws.onboardingCompleted
    ? journeySteps.findIndex((step, index) => index > finishStepIndex && !step.done)
    : journeySteps.findIndex((step) => !step.done)
  const completedSteps = journeySteps.filter((step) => step.done).length
  const journeyProgress = Math.round((completedSteps / journeySteps.length) * 100)
  const currentStage = currentStepIndex === -1 ? 'کاربر فعال و پرداختی' : journeySteps[currentStepIndex].label
  const lastLoginAt = user.lastLoginAt ?? journeySignals.lastLogin?.sentAt ?? null
  const lastLoginDisplay = lastLoginAt ? `${fmtDate(lastLoginAt)} · ${relativeTime(lastLoginAt, 'fa')}` : '—'
  const latestActivityAt = [
    user.createdAt,
    user.lastLoginAt,
    journeySignals.agent?.updatedAt,
    journeySignals.knowledge?.updatedAt,
    journeySignals.channel?.lastInboundAt,
    journeySignals.conversation?.lastMessageAt,
    journeySignals.payment?.paidAt,
    journeySignals.firstUsage?.date,
    journeySignals.lastLogin?.sentAt,
  ].filter((value): value is Date => Boolean(value)).sort((a, b) => b.getTime() - a.getTime())[0]

  const tabHref = (key: TabKey) => (key === 'overview' ? `/admin/users/${user.id}` : `/admin/users/${user.id}?tab=${key}`)
  // Full conversation list for this user, filtered by their phone in the admin conversations page.
  const conversationsListHref = `/admin/conversations?q=${encodeURIComponent(user.phone ?? user.email ?? user.name ?? '')}`

  // Inbox-style presentation rows for the overview "آخرین گفتگوها" panel —
  // mirrors the customer dashboard conversations tab structure.
  const inboxItems = overviewConversations.map((c) => {
    const last = c.messages[0] ?? null
    const handle = channelHandleFor({
      channel: c.channel,
      telegramUsername: c.contact?.telegramUsername,
      baleUsername: c.contact?.baleUsername,
      rubikaUsername: c.contact?.rubikaUsername,
      whatsappName: c.contact?.whatsappName,
      instagramUsername: c.contact?.instagramUsername,
    })
    const avatarSrc = contactAvatarSrc({
      contactId: c.contact?.id,
      channel: c.channel,
      rawUrl: channelAvatarFor({
        channel: c.channel,
        telegramAvatarUrl: c.contact?.telegramAvatarUrl,
        baleAvatarUrl: c.contact?.baleAvatarUrl,
        rubikaAvatarUrl: c.contact?.rubikaAvatarUrl,
        whatsappAvatarUrl: c.contact?.whatsappAvatarUrl,
        instagramAvatarUrl: c.contact?.instagramAvatarUrl,
      }),
    })
    const who = contactDisplayName({
      name: c.contact?.name,
      phone: c.contact?.phone,
      handle,
      channel: c.channel,
      channelId: c.contact ? c.channel : null,
      anonymousLabel: 'مخاطب ناشناس',
      locale: 'fa',
    })
    const rawPreview = last?.content ? stripProductTokens(last.content).trim() : null
    const preview = rawPreview
      ? `${rawPreview}${last?.role === 'ASSISTANT' ? ' ↩' : ''}`
      : c.agent.name
    const attention = c.handedOff && c.status !== 'RESOLVED'
    const displayStatus: ConvStatus = attention ? 'HANDED_OFF' : c.status
    return {
      id: c.id,
      channel: c.channel as ChannelType,
      who,
      handle,
      avatarSrc,
      agentName: c.agent.name,
      preview,
      when: c.lastMessageAt ?? c.createdAt,
      displayStatus,
      statusLabel: CONV_STATUS_LABEL[displayStatus] ?? displayStatus,
      attention,
      messageCount: c.messageCount,
    }
  })

  return (
    <div className="space-y-6">
      <PageHeader
        title={`${userName} · ${businessProfile?.businessName ?? ws.name}`}
        subtitle={`نمای یکپارچه کاربر و کسب‌وکار · ${vertical.titleFa} · عضو از ${memberSince}`}
        back={{ href: '/admin/users', label: 'کاربران' }}
        icon={UserRound}
      />

      {/* ─── tab bar (works on mobile: horizontal scroll) ─── */}
      {/* The strip sticks (and frosts once stuck); the segmented track rides in it. */}
      <div className="sticky-under-header z-20 py-1.5">
      <nav
        aria-label="بخش‌های پرونده کاربر"
        className="ui-seg ui-seg-solid grid-flow-col auto-cols-max justify-start overflow-x-auto [scrollbar-width:none] md:w-fit md:max-w-full md:shadow-none [&::-webkit-scrollbar]:hidden"
      >
        {TABS.map(({ key, label }) => (
          <Link
            key={key}
            href={tabHref(key)}
            aria-current={tab === key ? 'page' : undefined}
            className="ui-seg-tab min-h-10 gap-1.5 px-3.5 text-[13px]"
          >
            {label}
            <span className={cn(
              'rounded-full px-1.5 py-0.5 text-[12px] tabular-nums empty:hidden',
              tab === key ? 'bg-[var(--signal-tint)] text-[var(--signal-strong)]' : 'bg-black/[0.06] text-[var(--text-muted)]',
            )}>
              {key === 'channels' && fa(activeChannelCount)}
              {key === 'knowledge' && (knowledgeTab ? fa(knowledgeTab.total) : '—')}
              {key === 'products' && fa(ws._count.products)}
              {key === 'orders' && fa(orderStats.total)}
            </span>
          </Link>
        ))}
        <SegmentIndicator />
      </nav>
      </div>

      {/* ═══ TAB: OVERVIEW ═══ */}
      {tab === 'overview' && (
        <>
          <section className="spatial-surface overflow-hidden rounded-card" aria-labelledby="user-journey-title">
            <div className="grid lg:grid-cols-[.34fr_.66fr]">
              <div className="bg-[#111] p-4 text-white sm:p-6">
                <p className="text-[12px] text-white/60">مسیر فعالیت کاربر</p>
                <h2 id="user-journey-title" className="mt-1.5 text-lg font-bold">گزارش مسیر کاربر</h2>
                <p className="mt-2 text-xs leading-6 text-white/60">مرحله فعلی، نقاط توقف و رویدادهای مهم از داده واقعی همین کسب‌وکار استخراج شده‌اند.</p>
                <div className="mt-5 rounded-control bg-white/[0.07] p-4">
                  <div className="flex items-end justify-between gap-3"><div><p className="text-[12px] text-white/60">اقدام بعدی پیشنهادی</p><p className="mt-1 text-sm font-bold">{currentStage}</p></div><span className="text-2xl font-bold tabular-nums">{fa(journeyProgress)}٪</span></div>
                  <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/10"><div className="h-full rounded-full bg-[#f2c85b]" style={{ width: `${journeyProgress}%` }} /></div>
                  <div className="mt-4 flex items-center justify-between text-[12px] text-white/60"><span>{fa(completedSteps)} از {fa(journeySteps.length)} مرحله</span><span>{latestActivityAt ? `آخرین فعالیت ${fmtDate(latestActivityAt)}` : 'بدون فعالیت'}</span></div>
                </div>
                {currentStepIndex !== -1 && (
                  <div className="mt-3 rounded-control bg-amber-300/[0.1] p-3.5">
                    <p className="text-[12px] font-bold text-amber-200">نیازمند پیگیری</p>
                    <p className="mt-1 text-xs leading-5 text-white/60">اولین مرحله ناقص «{journeySteps[currentStepIndex].label}» است: {journeySteps[currentStepIndex].detail}</p>
                  </div>
                )}
              </div>
              <div className="grid gap-2 p-3 sm:grid-cols-2 sm:p-4">
                {journeySteps.map((step, index) => {
                  const Icon = step.icon
                  return (
                    <div key={step.label} className={cn('flex items-start gap-3 rounded-control border p-3', step.done ? 'border-transparent bg-[var(--bg-surface)]' : index === currentStepIndex ? 'border-amber-200 bg-amber-50' : 'border-dashed border-[var(--border-default)]')}>
                      <span className={cn('grid h-8 w-8 shrink-0 place-items-center rounded-chip', step.done ? 'bg-[var(--ok-soft)] text-[var(--ok-ink)]' : index === currentStepIndex ? 'bg-amber-100 text-amber-700' : 'bg-[var(--bg-muted)] text-[var(--text-muted)]')}>{step.done ? <Check className="h-4 w-4" /> : <Icon className="h-4 w-4" />}</span>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                          <p className="text-[13px] font-bold text-[var(--text-primary)]">{fa(index + 1)}. {step.label}</p>
                          {!step.done && index === currentStepIndex && <span className="ui-chip ui-chip-warn">اقدام بعدی</span>}
                          {step.at && <span className="ms-auto text-[12px] tabular-nums text-[var(--text-muted)]">{fmtDate(step.at)}</span>}
                        </div>
                        <p className="mt-0.5 line-clamp-2 text-[12px] leading-5 text-[var(--text-muted)]">{step.detail}</p>
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          </section>

          {/* ─── 7-day activity trend charts ─── */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <TrendChart
              title="مکالمات ۷ روز اخیر"
              subtitle={`کل: ${fa(ws._count.conversations)} گفتگو`}
              data={convTrendData}
              color={CHART_ACCENT}
              variant="area"
              format="number"
              height={200}
            />
            <TrendChart
              title="پرداخت‌های ۷ روز اخیر"
              subtitle={`کل: ${fa(ws._count.payments)} پرداخت`}
              data={payTrendData}
              color="#15803d"
              variant="area"
              format="compact-irr"
              height={200}
            />
          </div>

          <div className="grid gap-5 lg:grid-cols-3">
            {/* ─── MAIN COLUMN ─── */}
            <div className="space-y-5 lg:col-span-2">
              <Panel title="کاربر و کسب‌وکار" subtitle="تمام اطلاعات هویتی و عملیاتی در یک نمای واحد">
                <div className="grid gap-6 xl:grid-cols-2 xl:gap-8">
                  <div>
                    <SectionLabel>اطلاعات کاربر</SectionLabel>
                    <div className="divide-y divide-[var(--border-subtle)]">
                      <KV label="نام">{user.name ?? '—'}</KV>
                      <KV label="تلفن" mono><span dir="ltr">{formatPhone(user.phone, 'fa')}</span></KV>
                      <KV label="آخرین ورود به پنل">{lastLoginDisplay}</KV>
                      <KV label="دسترسی">
                        <Badge tone={user.platformRole === 'ADMIN' ? 'danger' : 'muted'}>
                          {user.platformRole === 'ADMIN' ? 'مدیر اصلی ویجنتو' : 'کاربر'}
                        </Badge>
                      </KV>
                      <KV label="زبان">{user.language}</KV>
                      <KV label="تاریخ عضویت">{memberSince}</KV>
                      <KV label="شناسه" mono><span dir="ltr" className="block max-w-[220px] truncate">{user.id}</span></KV>
                    </div>
                  </div>

                  <div>
                    <SectionLabel>اطلاعات کسب‌وکار</SectionLabel>
                    <div className="divide-y divide-[var(--border-subtle)]">
                      <KV label="نام کسب‌وکار">{businessProfile?.businessName ?? ws.name}</KV>
                      <KV label="نوع کسب‌وکار"><Badge tone="info">{vertical.titleFa}</Badge></KV>
                      <KV label="اسلاگ" mono><span dir="ltr">{ws.slug}</span></KV>
                      <KV label="پلن"><Badge tone={plan.tone}>{plan.label}</Badge></KV>
                      <KV label="ایمیل گزارش">{ws.reportEmail ? <span dir="ltr">{ws.reportEmail}</span> : <span className="text-[var(--text-muted)]">—</span>}</KV>
                      <KV label="وضعیت راه‌اندازی">
                        {ws.onboardingCompleted
                          ? <Badge tone="success">فعال‌شده</Badge>
                          : <Badge tone={onboardingProgress.readyToFinish ? 'info' : 'warning'}>{onboardingProgress.steps.length && !onboardingProgress.readyToFinish ? `قدم ${fa(onboardingProgress.completedMilestones + 1)} از ${fa(onboardingProgress.totalMilestones)} · ${onboardingProgress.labelFa}` : onboardingProgress.labelFa}</Badge>}
                      </KV>
                    </div>
                  </div>
                </div>

                <div className="mt-6 border-t border-[var(--border-subtle)] pt-5">
                  <SectionLabel>خدمات کسب‌وکار</SectionLabel>
                  {serviceNames.length > 0 ? (
                    <div className="flex flex-wrap gap-2">
                      {serviceNames.map((serviceName) => {
                        const operationalService = ws.services.find((service) => service.name === serviceName)
                        return (
                          <span key={serviceName} className="inline-flex min-h-9 items-center gap-2 rounded-xl border border-black/[0.07] bg-[var(--bg-surface)] px-3 text-xs font-semibold text-[var(--text-secondary)]">
                            {serviceName}
                            {operationalService && (
                              <span className="text-[12px] font-normal text-[var(--text-muted)]">
                                {fa(operationalService.durationMinutes)} دقیقه{operationalService.location ? ` · ${operationalService.location}` : ''}{!operationalService.active ? ' · غیرفعال' : ''}
                              </span>
                            )}
                          </span>
                        )
                      })}
                    </div>
                  ) : (
                    <p className="rounded-xl border border-dashed border-[var(--border-default)] px-4 py-5 text-center text-xs text-[var(--text-muted)]">هنوز خدمتی برای این کسب‌وکار ثبت نشده است</p>
                  )}
                </div>
              </Panel>

              {/* What the owner entered in the setup screen, step by step */}
              <Panel title="مشخصات راه‌اندازی" subtitle="هر چیزی که کاربر در مراحل راه‌اندازی وارد کرده، به ترتیب همان مراحل">
                {onboardingProgress.steps.length > 0 ? (
                  <ol className="flex flex-wrap gap-2" aria-label="مراحل راه‌اندازی این کاربر">
                    {onboardingProgress.steps.map((step, index) => (
                      <li
                        key={step.key}
                        className={cn(
                          'inline-flex min-h-9 items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold',
                          step.status === 'done'
                            ? 'border-transparent bg-[var(--ok-soft)] text-[var(--ok-ink)]'
                            : step.status === 'current'
                              ? 'border-amber-200 bg-amber-50 text-amber-800'
                              : 'border-dashed border-[var(--border-default)] text-[var(--text-muted)]',
                        )}
                      >
                        {step.status === 'done' ? <Check className="h-3.5 w-3.5" aria-hidden /> : <span className="tabular-nums">{fa(index + 1)}.</span>}
                        {step.labelFa}
                        {step.status === 'current' && <span className="sr-only">(مرحلهٔ فعلی)</span>}
                      </li>
                    ))}
                  </ol>
                ) : (
                  <p className="text-xs leading-6 text-[var(--text-muted)]">این کاربر پیش از راه‌اندازی مرحله‌ای جدید ثبت‌نام کرده؛ وضعیت از روی ایجنت، دانش و کانال تعیین می‌شود.</p>
                )}

                <div className="mt-5 grid gap-6 xl:grid-cols-2 xl:gap-8">
                  <div>
                    <SectionLabel>سایت، پیج و ایجنت</SectionLabel>
                    <div className="divide-y divide-[var(--border-subtle)]">
                      <KV label="سایت یا پیج دارد؟">{setup?.salesChannel ? SALES_CHANNEL_LABEL[setup.salesChannel] : <span className="text-[var(--text-muted)]">—</span>}</KV>
                      {siteStatus && (
                        <KV label="سایت">
                          <span className="inline-flex flex-wrap items-center justify-end gap-1.5">
                            {businessProfile?.website ? <bdi dir="ltr" className="text-[13px]">{businessProfile.website.replace(/^https?:\/\//i, '')}</bdi> : null}
                            {setup?.platform && setup.platform !== 'unknown' ? <Badge tone="muted">{PLATFORM_LABEL[setup.platform].fa}</Badge> : null}
                            <Badge tone={siteStatus.tone}>{siteStatus.label}</Badge>
                            {setup?.siteChange === 'used' ? <Badge tone="muted">آدرس یک بار عوض شد</Badge> : null}
                          </span>
                        </KV>
                      )}
                      {instagramStatus && (
                        <KV label="اینستاگرام">
                          <span className="inline-flex flex-wrap items-center justify-end gap-1.5">
                            {instagramRequest?.username || setup?.instagramHandle ? <bdi dir="ltr" className="text-[13px]">@{instagramRequest?.username || setup?.instagramHandle}</bdi> : null}
                            <Badge tone={instagramStatus.tone}>{instagramStatus.label}</Badge>
                            {instagramRequest?.status === 'PENDING' && !setupInstagram ? <Link href="/admin/instagram" className="ui-link text-[12px]">ثبت در پنل</Link> : null}
                          </span>
                        </KV>
                      )}
                      <KV label="گفتگوی آزمایشی">{setup?.test === 'seen' ? <Badge tone="success">انجام داد</Badge> : <span className="text-[var(--text-muted)]">هنوز نه</span>}</KV>
                      <KV label="لحن ایجنت">{formality === 'formal' ? 'رسمی' : formality === 'casual' ? 'خودمانی' : <span className="text-[var(--text-muted)]">—</span>}</KV>
                    </div>
                  </div>

                  <div>
                    <SectionLabel>معرفی کسب‌وکار</SectionLabel>
                    {intake ? (
                      <>
                        <div className="mb-3 flex flex-wrap items-center gap-1.5">
                          <Badge tone="info">{getVerticalPack(intake.type).titleFa}</Badge>
                          {!aboutDone && <Badge tone="warning">برای نوع قبلی کسب‌وکار؛ باید دوباره پاسخ دهد</Badge>}
                          {intakeKnowledge ? (
                            <Badge tone={KB_STATUS_LABEL[intakeKnowledge.status]?.tone ?? 'muted'}>
                              دانش ایجنت: {KB_STATUS_LABEL[intakeKnowledge.status]?.label ?? intakeKnowledge.status}{intakeKnowledge.chunkCount ? ` · ${fa(intakeKnowledge.chunkCount)} بخش` : ''}
                            </Badge>
                          ) : (
                            <Badge tone="danger">دانش ساخته نشد</Badge>
                          )}
                          <span className="ms-auto text-[12px] tabular-nums text-[var(--text-muted)]">{fmtDate(new Date(intake.at))}</span>
                        </div>
                        <dl className="divide-y divide-[var(--border-subtle)] rounded-xl border border-[var(--border-subtle)]">
                          {intakeRows.map((row) => (
                            <div key={row.key} className="px-3.5 py-3">
                              <dt className="text-[12px] text-[var(--text-muted)]">{row.label}</dt>
                              <dd className={cn('mt-1 text-[13px] font-medium leading-6 text-[var(--text-primary)] [overflow-wrap:anywhere]', row.long && 'whitespace-pre-line')}>{row.value}</dd>
                            </div>
                          ))}
                        </dl>
                      </>
                    ) : (
                      <p className="rounded-xl border border-dashed border-[var(--border-default)] px-4 py-5 text-center text-xs leading-6 text-[var(--text-muted)]">
                        {aboutStepShown ? 'هنوز به سؤال‌های معرفی کسب‌وکار پاسخ نداده است' : 'این قدم برای این کاربر لازم نشد؛ دانش ایجنت از سایت یا پیج آمده است'}
                      </p>
                    )}
                  </div>
                </div>
              </Panel>

              {/* Business KPI grid — the "plugin" numbers the operator asked for */}
              <Panel title="آمار کسب‌وکار" subtitle="تصویر لحظه‌ای از دارایی‌های این کاربر روی پلتفرم">
                <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
                  <StatCard
                    label="مشتریان"
                    value={contactStats.total}
                    sub={`${fa(contactStats.active30)} فعال در ۳۰ روز`}
                    icon={<Users className="h-4 w-4" />}
                  />
                  <StatCard
                    label="گفتگوها"
                    value={ws._count.conversations}
                    icon={<MessageSquare className="h-4 w-4" />}
                    tone="info"
                  />
                  <StatCard
                    label="سفارش‌ها"
                    value={orderStats.total}
                    sub={`${fa(orderStats.completed)} تکمیل‌شده`}
                    icon={<ShoppingCart className="h-4 w-4" />}
                    tone="success"
                  />
                  <StatCard
                    label="محصولات"
                    value={ws._count.products}
                    icon={<Package className="h-4 w-4" />}
                    tone="warning"
                  />
                  <StatCard
                    label="ایجنت‌ها"
                    value={ws._count.agents}
                    icon={<Bot className="h-4 w-4" />}
                    tone="info"
                  />
                  <StatCard
                    label="اتصال کانال فعال"
                    value={`${fa(activeChannelCount)} / ${channelCeilingLabel}`}
                    icon={<Cable className="h-4 w-4" />}
                  />
                </div>
                <div className="mt-4 grid grid-cols-2 gap-2 text-[12px] sm:grid-cols-4">
                  <Link href={conversationsListHref} className={buttonClass('secondary', 'sm', 'min-h-11 px-2')}>گفتگوهای این کاربر</Link>
                  <Link href={tabHref('channels')} className={buttonClass('secondary', 'sm', 'min-h-11 px-2')}>کانال‌های فعال</Link>
                  <Link href={tabHref('knowledge')} className={buttonClass('secondary', 'sm', 'min-h-11 px-2')}>دانش‌نامه‌ها</Link>
                  <Link href={tabHref('orders')} className={buttonClass('secondary', 'sm', 'min-h-11 px-2')}>سفارش‌های فروشگاه</Link>
                </div>
              </Panel>

              {/* ─── WordPress/WooCommerce plugin connection ─── */}
              {storeIntegration ? (
              <Panel
                title="فروشگاه و افزونه وردپرس"
                subtitle="وضعیت اتصال افزونه نصب‌شده روی سایت کاربر"
              >
                <div className="grid gap-6 xl:grid-cols-2 xl:gap-8">
                  <div>
                    <SectionLabel>وضعیت افزونه</SectionLabel>
                    <div className="divide-y divide-[var(--border-subtle)]">
                      <KV label="وضعیت اتصال">
                        <Badge tone={storeIntegration.active ? 'success' : 'muted'}>
                          {storeIntegration.active ? 'فعال' : 'غیرفعال'}
                        </Badge>
                      </KV>
                      <KV label="نوع فروشگاه">
                        <Badge tone="info">{storeIntegration.type === 'WOOCOMMERCE' ? 'ووکامرس' : storeIntegration.type === 'SHOPIFY' ? 'شاپی‌فای' : 'URL اختصاصی'}</Badge>
                      </KV>
                      <KV label="نسخه افزونه" mono>
                        <span dir="ltr">{storeIntegration.pluginVersion ?? 'ثبت نشده'}</span>
                      </KV>
                      <KV label="آدرس فروشگاه" mono>
                        <a
                          href={storeIntegration.storeUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          dir="ltr"
                          className="ui-link block max-w-[260px] truncate"
                          title={storeIntegration.storeUrl}
                        >
                          {storeIntegration.storeUrl}
                        </a>
                      </KV>
                      <KV label="webhook امنیتی">
                        {storeIntegration.webhookSecret ? <Badge tone="success">تنظیم‌شده</Badge> : <Badge tone="warning">بدون امضای دیجیتال</Badge>}
                      </KV>
                    </div>
                  </div>
                  <div>
                    <SectionLabel>آخرین فعالیت‌ها</SectionLabel>
                    <div className="divide-y divide-[var(--border-subtle)]">
                      <KV label="اتصال اولیه">{storeIntegration.connectedAt ? fmtDate(storeIntegration.connectedAt) : '—'}</KV>
                      <KV label="آخرین webhook">{storeIntegration.lastWebhookAt ? fmtDate(storeIntegration.lastWebhookAt) : <span className="text-[var(--text-muted)]">—</span>}</KV>
                      <KV label="آخرین همگام‌سازی">{storeIntegration.lastSyncAt ? fmtDate(storeIntegration.lastSyncAt) : <span className="text-[var(--text-muted)]">—</span>}</KV>
                      <KV label="نتیجه همگام‌سازی">
                        {storeIntegration.lastSyncStatus === 'ok' ? (
                          <Badge tone="success">موفق</Badge>
                        ) : storeIntegration.lastSyncStatus === 'error' ? (
                          <Badge tone="danger">خطا</Badge>
                        ) : (
                          <span className="text-[var(--text-muted)]">—</span>
                        )}
                      </KV>
                      <KV label="بازه همگام‌سازی">{storeIntegration.pollIntervalMinutes === 0 ? 'فقط webhook' : `${fa(storeIntegration.pollIntervalMinutes)} دقیقه`}</KV>
                    </div>
                  </div>
                </div>
                {storeIntegration.lastSyncError && (
                  <div className="mt-4 rounded-xl border border-red-200 bg-red-50/70 px-4 py-3">
                    <p className="text-[12px] font-bold text-red-800">خطای آخرین همگام‌سازی</p>
                    <p dir="ltr" className="mt-1 break-words text-left text-[12px] leading-5 text-red-700">{storeIntegration.lastSyncError}</p>
                  </div>
                )}
                <div className="mt-4 grid grid-cols-2 gap-2 text-[12px] sm:grid-cols-3">
                  <Link href={tabHref('products')} className={buttonClass('secondary', 'sm', 'min-h-11 px-2')}><Package className="h-3.5 w-3.5" /> محصولات فروشگاه</Link>
                  <Link href={tabHref('orders')} className={buttonClass('secondary', 'sm', 'min-h-11 px-2')}><ShoppingCart className="h-3.5 w-3.5" /> سفارش‌های همگام‌شده</Link>
                  <span className="flex min-h-11 items-center justify-center gap-1.5 rounded-control bg-[var(--bg-surface)] px-2 text-[var(--text-muted)]"><Webhook className="h-3.5 w-3.5" /> آخرین push: {storeIntegration.lastWebhookAt ? relativeTime(storeIntegration.lastWebhookAt, 'fa') : '—'}</span>
                </div>
              </Panel>
              ) : (
              <Panel title="فروشگاه و افزونه وردپرس" subtitle="وضعیت اتصال افزونه نصب‌شده روی سایت کاربر">
                <div className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-[var(--border-default)] py-8 text-center">
                  <span className="grid h-10 w-10 place-items-center rounded-full bg-[var(--bg-muted)] text-[var(--text-muted)]"><PlugZap className="h-5 w-5" /></span>
                  <p className="text-sm font-semibold text-[var(--text-secondary)]">افزونه‌ای نصب نشده است</p>
                  <p className="text-[12px] text-[var(--text-muted)]">این کاربر هنوز فروشگاه ووکامرسی به ویجنت متصل نکرده است.</p>
                </div>
              </Panel>
              )}

              {/* 30-day usage stats */}
              <Panel title="مصرف ۳۰ روز اخیر">
                <div className="grid grid-cols-2 gap-3">
                  <StatCard
                    label="درخواست‌های AI"
                    value={usage._count._all}
                    icon={<Activity className="h-4 w-4" />}
                    tone="warning"
                  />
                  <StatCard
                    label="توکن مصرفی"
                    value={(usage._sum.promptTokens ?? 0) + (usage._sum.completionTokens ?? 0)}
                    sub={`ورودی ${fa(usage._sum.promptTokens ?? 0)} · خروجی ${fa(usage._sum.completionTokens ?? 0)}`}
                    icon={<Sparkles className="h-4 w-4" />}
                    tone="info"
                  />
                </div>
              </Panel>

              {/* Recent conversations — inbox-style, mirrors the customer dashboard */}
              <Panel
                title="آخرین گفتگوها"
                subtitle={`${fa(ws._count.conversations)} گفتگوی این کاربر · با آواتار، آخرین پیام و وضعیت هر پرونده`}
                href={conversationsListHref}
                linkLabel="همه گفتگوهای این کاربر"
              >
                {inboxItems.length === 0 ? (
                  <EmptyState icon={<MessageSquare className="h-7 w-7" />}>
                    گفتگویی ثبت نشده
                  </EmptyState>
                ) : (
                  <>
                    {/* mobile cards */}
                    <div className="grid gap-2 md:hidden">
                      {inboxItems.map((item) => (
                        <Link
                          key={item.id}
                          href={`/admin/conversations/${item.id}`}
                          className={cn('rounded-2xl border p-3.5 transition-colors active:bg-[var(--bg-surface)]', item.attention ? 'border-amber-200 bg-amber-50/40' : 'border-black/[0.07] bg-white hover:border-black/15')}
                        >
                          <div className="flex items-start gap-3">
                            <ContactAvatar src={item.avatarSrc} alt={item.who} size="sm" />
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between gap-2">
                                <span dir="auto" className="ui-name truncate text-sm font-bold text-[var(--text-primary)]">{item.who}</span>
                                <span className="shrink-0 text-[12px] text-[var(--text-muted)]">{relativeTime(item.when, 'fa')}</span>
                              </div>
                              <p dir="rtl" className="mt-1 truncate text-xs leading-5 text-[var(--text-muted)] [overflow-wrap:anywhere]">{item.preview}</p>
                              <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                                <ConversationStatusBadge status={item.displayStatus} label={item.statusLabel} attention={item.attention} />
                                <ChannelBadge type={item.channel} />
                                <span className="text-[12px] text-[var(--text-muted)]">{fa(item.messageCount)} پیام · {item.agentName}</span>
                              </div>
                            </div>
                          </div>
                        </Link>
                      ))}
                    </div>
                    {/* desktop inbox rows */}
                    <div className="hidden divide-y divide-[var(--border-subtle)] md:block">
                      {inboxItems.map((item) => (
                        <Link
                          key={item.id}
                          href={`/admin/conversations/${item.id}`}
                          className={cn('grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 rounded-xl px-2 py-3 transition-colors hover:bg-[var(--bg-surface)]', item.attention && 'bg-amber-50/50')}
                        >
                          <ContactAvatar src={item.avatarSrc} alt={item.who} size="sm" />
                          <div className="min-w-0">
                            <div className="flex min-w-0 items-center gap-2 overflow-hidden">
                              <span dir="auto" className="ui-name min-w-0 truncate text-sm font-semibold text-[var(--text-primary)]">{item.who}</span>
                              {item.handle && item.who !== item.handle && <span dir="ltr" className="max-w-28 shrink truncate rounded-full bg-[var(--bg-muted)] px-1.5 py-0.5 text-[12px] text-[var(--text-muted)]">@{item.handle}</span>}
                              <span className="hidden shrink-0 text-[12px] text-[var(--text-muted)] lg:inline">ایجنت: {item.agentName}</span>
                            </div>
                            <p dir="rtl" className="mt-1 truncate text-xs leading-5 text-[var(--text-muted)] [overflow-wrap:anywhere]">{item.preview}</p>
                          </div>
                          <span className="flex max-w-sm shrink-0 flex-row flex-wrap items-center justify-end gap-1.5 text-[12px] leading-5 text-[var(--text-muted)]">
                            <ConversationStatusBadge status={item.displayStatus} label={item.statusLabel} attention={item.attention} />
                            <ChannelBadge type={item.channel} />
                            <span className="tabular-nums">{fa(item.messageCount)} پیام</span>
                            <span>{relativeTime(item.when, 'fa')}</span>
                          </span>
                        </Link>
                      ))}
                    </div>
                    {ws._count.conversations > inboxItems.length && (
                      <p className="mt-3 border-t border-[var(--border-subtle)] pt-3 text-center text-[12px] text-[var(--text-muted)]">{fa(inboxItems.length)} گفتگوی آخر — <Link href={conversationsListHref} className="ui-link">مشاهده همه</Link></p>
                    )}
                  </>
                )}
              </Panel>

              {/* Login report — newest sign-ins with IP and device */}
              <Panel
                title="گزارش ورود به پنل"
                subtitle={`${fa(loginCount)} ورود ثبت‌شده — با زمان، IP و دستگاه`}
              >
                {overviewLogins.length === 0 ? (
                  <EmptyState icon={<LogIn className="h-7 w-7" />}>
                    {journeySignals.lastLogin ? 'ورودهای قدیمی‌تر از زمان فعال‌شدن گزارش ثبت نشده' : 'ورودی برای این کاربر ثبت نشده'}
                  </EmptyState>
                ) : (
                  <ul className="divide-y divide-[var(--border-subtle)]">
                    {overviewLogins.map((e) => (
                      <li key={e.id} className="flex flex-wrap items-center gap-3 py-3">
                        <span className={cn('grid h-9 w-9 shrink-0 place-items-center rounded-xl', e.isNewUser ? 'bg-emerald-100 text-emerald-700' : 'bg-[var(--bg-muted)] text-[var(--text-muted)]')}>
                          {e.isNewUser ? <UserRoundCheck className="h-4 w-4" /> : <LogIn className="h-4 w-4" />}
                        </span>
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-[var(--text-primary)]">{e.isNewUser ? 'ثبت‌نام و اولین ورود' : 'ورود موفق به پنل'}</p>
                          <p className="mt-0.5 text-[12px] text-[var(--text-muted)]">{describeDevice(e.userAgent)}</p>
                        </div>
                        <div className="ms-auto text-end">
                          <p className="text-[12px] font-medium text-[var(--text-secondary)]">{fmtDate(e.createdAt)}</p>
                          <p className="mt-0.5 text-[12px] text-[var(--text-muted)]">
                            {e.ip ? <span dir="ltr" className="font-mono">{e.ip}</span> : 'بدون IP'} · {relativeTime(e.createdAt, 'fa')}
                          </p>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
                {loginCount > overviewLogins.length && (
                  <p className="mt-3 border-t border-[var(--border-subtle)] pt-3 text-center text-[12px] text-[var(--text-muted)]">{fa(overviewLogins.length)} ورود از {fa(loginCount)} — ۱۲ مورد آخر</p>
                )}
              </Panel>

              {/* Recent payments */}
              <Panel
                title="پرداخت‌های اخیر"
                href="/admin/payments"
                linkLabel="همه پرداخت‌ها"
              >
                {(overviewPayments.length) === 0 ? (
                  <EmptyState icon={<CreditCard className="h-7 w-7" />}>
                    پرداختی ثبت نشده
                  </EmptyState>
                ) : (
                  <ul className="divide-y divide-[var(--border-subtle)]">
                    {overviewPayments.map((p) => {
                      const st = PAY_STATUS[p.status] ?? { label: p.status, tone: 'muted' as BadgeTone }
                      const pl = p.kind === 'AI_CREDIT' || !p.plan
                        ? { label: 'اعتبار هوش مصنوعی', tone: 'info' as BadgeTone }
                        : (PLAN_LABEL[p.plan] ?? { label: p.plan, tone: 'muted' as BadgeTone })
                      const amount = p.currency === 'IRR' ? fmtIRR(p.amount) : fmtUSD(p.amount)
                      return (
                        <li
                          key={p.id}
                          className="flex flex-wrap items-center gap-2 py-2.5"
                        >
                          <Badge tone="default">{GATEWAY_LABEL[p.gateway] ?? p.gateway}</Badge>
                          <Badge tone={pl.tone}>{pl.label}</Badge>
                          <span dir="ltr" className="font-mono text-xs text-[var(--text-primary)]">
                            {amount}
                          </span>
                          <Badge tone={st.tone}>{st.label}</Badge>
                          <span className="ms-auto text-xs text-[var(--text-muted)]">{fmtDate(p.createdAt)}</span>
                        </li>
                      )
                    })}
                  </ul>
                )}
              </Panel>

              {/* SMS sent to this number — full delivery report */}
              <Panel
                title="پیامک‌های ارسال‌شده به این شماره"
                subtitle={`گزارش تحویل پیامک‌های سیستم به ${formatPhone(user.phone, 'fa')}`}
              >
                {overviewSms.length === 0 ? (
                  <EmptyState icon={<Smartphone className="h-7 w-7" />}>
                    پیامکی برای این شماره ارسال نشده
                  </EmptyState>
                ) : (
                  <ul className="divide-y divide-[var(--border-subtle)]">
                    {overviewSms.map((s) => {
                      const kind = SMS_KIND_LABEL[s.kind] ?? { label: s.kind, tone: 'muted' as BadgeTone }
                      const sent = s.status === 'SENT'
                      return (
                        <li key={s.id} className="flex flex-wrap items-center gap-2 py-2.5">
                          <span className={cn('grid h-8 w-8 shrink-0 place-items-center rounded-xl', sent ? 'bg-emerald-50 text-emerald-600' : 'bg-red-50 text-red-600')}>
                            <Smartphone className="h-4 w-4" />
                          </span>
                          <Badge tone={kind.tone}>{kind.label}</Badge>
                          <Badge tone={sent ? 'success' : 'danger'}>{sent ? 'ارسال‌شده' : 'ناموفق'}</Badge>
                          {s.ip && <span dir="ltr" className="rounded-md bg-[var(--bg-muted)] px-1.5 py-0.5 font-mono text-[12px] text-[var(--text-muted)]">{s.ip}</span>}
                          <span className="ms-auto text-xs text-[var(--text-muted)]">{fmtDate(s.createdAt)} · {relativeTime(s.createdAt, 'fa')}</span>
                        </li>
                      )
                    })}
                  </ul>
                )}
                {smsCount > overviewSms.length && (
                  <p className="mt-3 border-t border-[var(--border-subtle)] pt-3 text-center text-[12px] text-[var(--text-muted)]">{fa(overviewSms.length)} پیامک از {fa(smsCount)} — ۱۲ مورد آخر</p>
                )}
              </Panel>
            </div>

            {/* ─── SIDEBAR ─── */}
            <div className="space-y-5">
              {/* Activity summary */}
              <Panel title="خلاصه فعالیت">
                <div className="divide-y divide-[var(--border-subtle)]">
                  <KV label="کل مکالمات">{fa(ws._count.conversations)}</KV>
                  <KV label="کل مشتریان">{fa(contactStats.total)}</KV>
                  <KV label="کل سفارش‌ها">{fa(orderStats.total)}</KV>
                  <KV label="کل محصولات">{fa(ws._count.products)}</KV>
                  <KV label="کل پرداخت‌ها">{fa(ws._count.payments)}</KV>
                  <KV label="ورودهای ثبت‌شده">{fa(loginCount)}</KV>
                  <KV label="پیامک‌های این شماره">{fa(smsCount)}</KV>
                  <KV label="مبلغ مصرف‌شده (۳۰ روز)">{fa(Math.round(totalChargedIRR / 10))} تومان</KV>
                  <KV label="هزینه (۳۰ روز)">
                    <span dir="ltr">${fa(totalCost)}</span>
                  </KV>
                </div>
              </Panel>

              {/* Plan info */}
              <Panel title="ترکیب پلن">
                <div className="mb-4">
                  <Badge tone={plan.tone}>{plan.label}</Badge>
                </div>
                <div className="divide-y divide-[var(--border-subtle)]">
                  <KV label="قیمت ماهانه (تومان)">
                    {planDef.priceIRR > 0 ? fmtIRR(planDef.priceIRR) : 'رایگان'}
                  </KV>
                  <KV label="قیمت ماهانه (دلار)">
                    {planDef.priceUSD > 0 ? fmtUSD(planDef.priceUSD) : 'رایگان'}
                  </KV>
                  <KV label="اتصال کانال فعال">{fa(activeChannelCount)} از {channelCeilingLabel}</KV>
                  <KV label="محدودیت ایجنت">ندارد</KV>
                </div>
              </Panel>

              {/* Quick links */}
              <Panel title="دسترسی سریع">
                <nav className="flex flex-col gap-1">
                  <Link
                    href={conversationsListHref}
                    className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)]"
                  >
                    <MessageSquare className="h-4 w-4" />
                    گفتگوهای این کاربر
                  </Link>
                  <Link
                    href={tabHref('channels')}
                    className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)]"
                  >
                    <Cable className="h-4 w-4" />
                    کانال‌های این کاربر
                  </Link>
                  <Link
                    href={tabHref('orders')}
                    className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)]"
                  >
                    <ShoppingCart className="h-4 w-4" />
                    سفارش‌های این کاربر
                  </Link>
                  <Link
                    href="/admin/payments"
                    className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)]"
                  >
                    <CreditCard className="h-4 w-4" />
                    مشاهده پرداخت‌ها
                  </Link>
                </nav>
              </Panel>
            </div>
          </div>
        </>
      )}

      {/* ═══ TAB: CHANNELS ═══ */}
      {tab === 'channels' && channelsTab && (
        <>
          <div className="grid grid-cols-2 gap-3 min-[1380px]:grid-cols-4">
            <StatCard label="کل اتصال‌ها" value={channelsTab.total} icon={<Cable className="h-4 w-4" />} />
            <StatCard label="فعال" value={channelsTab.activeCount} tone="success" icon={<Check className="h-4 w-4" />} />
            <StatCard label="ورودی در ۷ روز اخیر" value={channelsTab.recentInbound} tone="info" icon={<Activity className="h-4 w-4" />} sub="کانال‌هایی که پیام دریافت کرده‌اند" />
            <StatCard label="سقف پلن" value={`${fa(activeChannelCount)} / ${channelCeilingLabel}`} tone="info" icon={<Settings className="h-4 w-4" />} />
          </div>

          {channelsTab.rows.length === 0 ? (
            <EmptyState icon={<Cable className="h-8 w-8" />}>این کاربر هنوز کانالی وصل نکرده است</EmptyState>
          ) : (
            <>
              <div className="grid gap-3 md:hidden">
                {channelsTab.rows.map((ch) => (
                  <article key={ch.id} className="admin-record">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-[var(--text-primary)]">{CHANNEL_LABEL[ch.type] ?? ch.type}</p>
                        <p className="mt-1 truncate text-xs text-[var(--text-muted)]">ایجنت: {ch.agent.name}</p>
                      </div>
                      <Badge tone={ch.active ? 'success' : 'muted'}>{ch.active ? 'فعال' : 'غیرفعال'}</Badge>
                    </div>
                    <dl className="admin-record-facts">
                      <div><dt className="text-[var(--text-muted)]">آخرین پیام دریافتی</dt><dd className="mt-1 font-medium text-[var(--text-secondary)]">{ch.lastInboundAt ? fmtDate(ch.lastInboundAt) : '—'}</dd></div>
                      <div><dt className="text-[var(--text-muted)]">تاریخ اتصال</dt><dd className="mt-1 font-medium text-[var(--text-secondary)]">{fmtDate(ch.createdAt)}</dd></div>
                    </dl>
                  </article>
                ))}
              </div>
              <div className="hidden md:block">
                <TableShell>
                  <thead>
                    <tr>
                      <Th>کانال</Th>
                      <Th>ایجنت</Th>
                      <Th>وضعیت</Th>
                      <Th>آخرین پیام دریافتی</Th>
                      <Th>تاریخ اتصال</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {channelsTab.rows.map((ch) => (
                      <tr key={ch.id}>
                        <Td><Badge tone="muted">{CHANNEL_LABEL[ch.type] ?? ch.type}</Badge></Td>
                        <Td className="text-[var(--text-secondary)]">{ch.agent.name}</Td>
                        <Td><Badge tone={ch.active ? 'success' : 'muted'}>{ch.active ? 'فعال' : 'غیرفعال'}</Badge></Td>
                        <Td className="text-[var(--text-muted)]">{ch.lastInboundAt ? fmtDate(ch.lastInboundAt) : '—'}</Td>
                        <Td className="text-[var(--text-muted)]">{fmtDate(ch.createdAt)}</Td>
                      </tr>
                    ))}
                  </tbody>
                </TableShell>
              </div>
            </>
          )}
        </>
      )}

      {/* ═══ TAB: KNOWLEDGE ═══ */}
      {tab === 'knowledge' && knowledgeTab && (
        <>
          <div className="grid grid-cols-2 gap-3 min-[1380px]:grid-cols-4">
            <StatCard label="منابع دانش" value={knowledgeTab.total} icon={<Database className="h-4 w-4" />} />
            <StatCard label="آماده استفاده" value={knowledgeTab.ready} tone="success" icon={<Check className="h-4 w-4" />} />
            <StatCard label="قطعه‌های دانش" value={knowledgeTab.chunks} tone="info" icon={<FileText className="h-4 w-4" />} sub="قطعه‌های قابل بازیابی توسط AI" />
            <StatCard label="محصولات ثبت‌شده" value={ws._count.products} tone="warning" icon={<Package className="h-4 w-4" />} sub="کاتالوگ محصول هم منبع دانش است" />
          </div>

          {knowledgeTab.rows.length === 0 ? (
            <EmptyState icon={<Database className="h-8 w-8" />}>
              {ws.onboardingKnowledgeSkipped ? 'این کاربر مرحله دانش را رد کرده است' : 'منبع دانشی برای این کاربر ثبت نشده است'}
            </EmptyState>
          ) : (
            <>
              <div className="grid gap-3 md:hidden">
                {knowledgeTab.rows.map((kb) => {
                  const st = KB_STATUS[kb.status] ?? { label: kb.status, tone: 'muted' as BadgeTone }
                  return (
                    <article key={kb.id} className="admin-record">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-bold text-[var(--text-primary)]">{kb.name}</p>
                          <p className="mt-1 truncate text-xs text-[var(--text-muted)]">ایجنت: {kb.agent.name}</p>
                        </div>
                        <Badge tone={st.tone}>{st.label}</Badge>
                      </div>
                      <dl className="admin-record-facts">
                        <div><dt className="text-[var(--text-muted)]">نوع</dt><dd className="mt-1 font-medium text-[var(--text-secondary)]">{KB_TYPE_LABEL[kb.type] ?? kb.type}</dd></div>
                        <div><dt className="text-[var(--text-muted)]">قطعه‌ها</dt><dd className="mt-1 font-bold tabular-nums text-[var(--text-primary)]">{fa(kb.chunkCount)}</dd></div>
                        <div className="col-span-2"><dt className="text-[var(--text-muted)]">آخرین به‌روزرسانی</dt><dd className="mt-1 font-medium text-[var(--text-secondary)]">{fmtDate(kb.lastIngestedAt ?? kb.createdAt)}</dd></div>
                      </dl>
                    </article>
                  )
                })}
              </div>
              <div className="hidden md:block">
                <TableShell>
                  <thead>
                    <tr>
                      <Th>منبع دانش</Th>
                      <Th>نوع</Th>
                      <Th>ایجنت</Th>
                      <Th>وضعیت</Th>
                      <Th>قطعه‌ها</Th>
                      <Th>آخرین به‌روزرسانی</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {knowledgeTab.rows.map((kb) => {
                      const st = KB_STATUS[kb.status] ?? { label: kb.status, tone: 'muted' as BadgeTone }
                      return (
                        <tr key={kb.id}>
                          <Td className="font-medium text-[var(--text-primary)]">{kb.name}</Td>
                          <Td><Badge tone="muted">{KB_TYPE_LABEL[kb.type] ?? kb.type}</Badge></Td>
                          <Td className="text-[var(--text-secondary)]">{kb.agent.name}</Td>
                          <Td><Badge tone={st.tone}>{st.label}</Badge></Td>
                          <Td className="tabular-nums text-[var(--text-secondary)]">{fa(kb.chunkCount)}</Td>
                          <Td className="text-[var(--text-muted)]">{fmtDate(kb.lastIngestedAt ?? kb.createdAt)}</Td>
                        </tr>
                      )
                    })}
                  </tbody>
                </TableShell>
              </div>
            </>
          )}
        </>
      )}

      {/* ═══ TAB: PRODUCTS ═══ */}
      {tab === 'products' && productsTab && (
        <>
          <div className="grid grid-cols-2 gap-3 min-[1380px]:grid-cols-4">
            <StatCard label="کل محصولات" value={productsTab.total} icon={<Package className="h-4 w-4" />} />
            <StatCard label="فعال" value={productsTab.activeCount} tone="success" icon={<Check className="h-4 w-4" />} />
            <StatCard label="ناموجود" value={productsTab.outOfStock} tone={productsTab.outOfStock > 0 ? 'warning' : 'default'} icon={<Boxes className="h-4 w-4" />} sub="موجودی صفر" />
            <StatCard label="مجاز پلن" value={`${fa(productsTab.total)} / ${fa(planDef.maxProducts)}`} tone="info" icon={<Settings className="h-4 w-4" />} sub="سقف محصول پلن فعلی" />
          </div>

          {productsTab.rows.length === 0 ? (
            <EmptyState icon={<Package className="h-8 w-8" />}>محصولی برای این کاربر ثبت نشده است</EmptyState>
          ) : (
            <>
              <div className="grid gap-3 md:hidden">
                {productsTab.rows.map((p) => (
                  <article key={p.id} className="admin-record">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold text-[var(--text-primary)]">{p.name}</p>
                        {p.category && <p className="mt-1 truncate text-xs text-[var(--text-muted)]">{p.category.name}</p>}
                      </div>
                      <Badge tone={p.active ? 'success' : 'muted'}>{p.active ? 'فعال' : 'غیرفعال'}</Badge>
                    </div>
                    <dl className="admin-record-facts">
                      <div><dt className="text-[var(--text-muted)]">قیمت</dt><dd className="mt-1 font-bold tabular-nums text-[var(--text-primary)]">{p.price != null ? fmtStoreMoney(p.price, 'IRT') : '—'}</dd></div>
                      <div><dt className="text-[var(--text-muted)]">موجودی</dt><dd className="mt-1 font-medium text-[var(--text-secondary)]">{p.stock == null ? 'نامحدود' : fa(p.stock)}</dd></div>
                      <div className="col-span-2"><dt className="text-[var(--text-muted)]">دفعات نمایش توسط AI</dt><dd className="mt-1 font-medium text-[var(--text-secondary)]">{fa(p.queryCount)}</dd></div>
                    </dl>
                  </article>
                ))}
              </div>
              <div className="hidden md:block">
                <TableShell>
                  <thead>
                    <tr>
                      <Th>محصول</Th>
                      <Th>دسته</Th>
                      <Th>قیمت (تومان)</Th>
                      <Th>موجودی</Th>
                      <Th>نمایش AI</Th>
                      <Th>وضعیت</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {productsTab.rows.map((p) => (
                      <tr key={p.id}>
                        <Td className="max-w-[280px] truncate font-medium text-[var(--text-primary)]">{p.name}</Td>
                        <Td className="text-[var(--text-muted)]">{p.category?.name ?? '—'}</Td>
                        <Td className="tabular-nums text-[var(--text-secondary)]">{p.price != null ? fa(p.price) : '—'}</Td>
                        <Td className="text-[var(--text-secondary)]">
                          {p.stock == null ? <span className="text-[var(--text-muted)]">نامحدود</span> : <span className={p.stock === 0 ? 'font-bold text-red-600' : ''}>{fa(p.stock)}</span>}
                        </Td>
                        <Td className="tabular-nums text-[var(--text-secondary)]">{fa(p.queryCount)}</Td>
                        <Td><Badge tone={p.active ? 'success' : 'muted'}>{p.active ? 'فعال' : 'غیرفعال'}</Badge></Td>
                      </tr>
                    ))}
                  </tbody>
                </TableShell>
              </div>
              {productsTab.total > productsTab.rows.length && (
                <p className="text-center text-[12px] text-[var(--text-muted)]">{fa(productsTab.rows.length)} محصول از {fa(productsTab.total)} — ۳۰ مورد آخر</p>
              )}
            </>
          )}
        </>
      )}

      {/* ═══ TAB: ORDERS ═══ */}
      {tab === 'orders' && ordersTab && (
        <>
          <div className="grid grid-cols-2 gap-3 min-[1380px]:grid-cols-4">
            <StatCard label="کل سفارش‌ها" value={orderStats.total} icon={<ShoppingCart className="h-4 w-4" />} />
            <StatCard label="تکمیل‌شده" value={orderStats.completed} tone="success" icon={<Check className="h-4 w-4" />} />
            <StatCard label="در جریان" value={orderStats.processing + orderStats.pending} tone="warning" icon={<Activity className="h-4 w-4" />} sub="در حال پردازش یا در انتظار پرداخت" />
            <StatCard label="مجاز پلن" value={`${fa(orderStats.total)} / ${fa(planDef.maxOrders)}`} tone="info" icon={<Settings className="h-4 w-4" />} sub="سقف سفارش پلن فعلی" />
          </div>

          {ordersTab.rows.length === 0 ? (
            <EmptyState icon={<ShoppingCart className="h-8 w-8" />}>سفارشی برای فروشگاه این کاربر ثبت نشده است</EmptyState>
          ) : (
            <>
              <div className="grid gap-3 md:hidden">
                {ordersTab.rows.map((o) => {
                  const st = ORDER_STATUS[o.status] ?? { label: o.status, tone: 'muted' as BadgeTone }
                  return (
                    <article key={o.id} className="admin-record">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-bold text-[var(--text-primary)]">سفارش #{o.externalOrderId}</p>
                          <p className="mt-1 truncate text-xs text-[var(--text-muted)]">{o.customerName || formatPhone(o.customerPhone, 'fa') || 'مشتری ناشناس'}</p>
                        </div>
                        <Badge tone={st.tone}>{st.label}</Badge>
                      </div>
                      {o.itemsSummary && <p className="mt-2 line-clamp-2 rounded-xl bg-[var(--bg-surface)] p-3 text-[12px] leading-5 text-[var(--text-secondary)]">{o.itemsSummary}</p>}
                      <dl className="mt-3 grid grid-cols-2 gap-3 rounded-xl bg-[var(--bg-surface)] p-3 text-xs">
                        <div><dt className="text-[var(--text-muted)]">مبلغ</dt><dd className="mt-1 font-bold tabular-nums text-[var(--text-primary)]">{fmtStoreMoney(o.total, o.currency)}</dd></div>
                        <div><dt className="text-[var(--text-muted)]">اقلام</dt><dd className="mt-1 font-medium text-[var(--text-secondary)]">{fa(o.itemCount)}</dd></div>
                        <div className="col-span-2"><dt className="text-[var(--text-muted)]">تاریخ سفارش</dt><dd className="mt-1 font-medium text-[var(--text-secondary)]">{fmtDate(o.orderDate ?? o.createdAt)}</dd></div>
                      </dl>
                    </article>
                  )
                })}
              </div>
              <div className="hidden md:block">
                <TableShell>
                  <thead>
                    <tr>
                      <Th>سفارش</Th>
                      <Th>مشتری</Th>
                      <Th>اقلام</Th>
                      <Th>مبلغ (تومان)</Th>
                      <Th>وضعیت</Th>
                      <Th>تاریخ</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {ordersTab.rows.map((o) => {
                      const st = ORDER_STATUS[o.status] ?? { label: o.status, tone: 'muted' as BadgeTone }
                      return (
                        <tr key={o.id}>
                          <Td className="font-mono text-[var(--text-primary)]"><span dir="ltr">#{o.externalOrderId}</span></Td>
                          <Td className="max-w-[200px] truncate text-[var(--text-secondary)]">{o.customerName || formatPhone(o.customerPhone, 'fa') || 'مشتری ناشناس'}</Td>
                          <Td className="max-w-[300px] truncate text-[var(--text-muted)]">{o.itemsSummary ?? '—'}</Td>
                          <Td className="tabular-nums font-semibold text-[var(--text-primary)]">{fmtStoreMoney(o.total, o.currency)}</Td>
                          <Td><Badge tone={st.tone}>{st.label}</Badge></Td>
                          <Td className="text-[var(--text-muted)]">{fmtDate(o.orderDate ?? o.createdAt)}</Td>
                        </tr>
                      )
                    })}
                  </tbody>
                </TableShell>
              </div>
              {orderStats.total > ordersTab.rows.length && (
                <p className="text-center text-[12px] text-[var(--text-muted)]">{fa(ordersTab.rows.length)} سفارش از {fa(orderStats.total)} — ۳۰ مورد آخر</p>
              )}
            </>
          )}
        </>
      )}
    </div>
  )
}
