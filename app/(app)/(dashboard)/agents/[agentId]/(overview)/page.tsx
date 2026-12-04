import Link from 'next/link'
import { getLocale, getTranslations } from 'next-intl/server'
import { ArrowLeft, CheckCircle2, CircleDashed, TriangleAlert } from '@/components/ui/icons'
import { requireUser } from '@/lib/session'
import { prisma } from '@/lib/prisma'
import { AgentTestPanel } from '@/components/agents/agent-test-panel'
import { AgentQuickSettings } from '@/components/agents/agent-quick-settings'
import { loadAgentSettings } from '@/components/agents/agent-configuration'
import { getDashboardModules } from '@/lib/verticals/registry'
import { workspaceCapabilities } from '@/lib/verticals/profile'
import { summarizeAgentReadiness } from '@/lib/agents/readiness'
import { dashboardTitle } from '@/lib/dashboard/page-title'
import { cn } from '@/lib/utils'

export const generateMetadata = dashboardTitle('ایجنت', 'Agent')

interface Attention {
  key: string
  text: string
  href: string
  cta: string
  tone: 'setup' | 'alert'
}

const CHANNEL_NAMES: Record<string, { fa: string; en: string }> = {
  TELEGRAM: { fa: 'تلگرام', en: 'Telegram' },
  WHATSAPP: { fa: 'واتساپ', en: 'WhatsApp' },
  INSTAGRAM: { fa: 'اینستاگرام', en: 'Instagram' },
  RUBIKA: { fa: 'روبیکا', en: 'Rubika' },
  BALE: { fa: 'بله', en: 'Bale' },
}

/**
 * «نمای کلی»: the test chat beside the settings people change while testing.
 * Above them, one strip only when something needs the owner: unfinished
 * setup, a broken connection or store sync, contradicting knowledge, or new
 * improvement suggestions. General growth ideas live on the dashboard home.
 */
export default async function AgentDetailPage(props: { params: Promise<{ agentId: string }> }) {
  const { agentId } = await props.params
  const user = await requireUser()
  const t = await getTranslations('agents')
  const fa = (await getLocale()) !== 'en'

  const settings = await loadAgentSettings(agentId)
  const agent = settings.agent

  const [workspace, failedStores, productCount, serviceCount, kbCount, channels, pendingImprovementCount, knowledgeConflicts] =
    await Promise.all([
      prisma.workspace.findUnique({ where: { id: user.workspaceId }, select: { businessType: true, businessProfile: true } }),
      prisma.storeIntegration.count({ where: { workspaceId: user.workspaceId, active: true, lastSyncStatus: 'error' } }),
      prisma.product.count({ where: { workspaceId: user.workspaceId, active: true } }),
      prisma.service.count({ where: { workspaceId: user.workspaceId, active: true } }),
      prisma.knowledgeBase.count({ where: { agentId, type: { not: 'PRODUCT_CATALOG' }, status: 'READY' } }),
      prisma.agentChannel.findMany({ where: { agentId }, select: { type: true, active: true, healthStatus: true } }),
      prisma.improvementSuggestion.count({ where: { agentId, workspaceId: user.workspaceId, status: 'PENDING' } }),
      prisma.skillFinding.count({ where: { agentId, workspaceId: user.workspaceId, skillKey: 'knowledge-conflict', status: 'OPEN' } }),
    ])

  const modules = getDashboardModules(workspaceCapabilities(workspace))
  const hasProducts = modules.includes('products')
  const hasAppointments = modules.includes('appointments')
  const hasServices = modules.includes('services')
  const hasBehavior = agent.systemPrompt.trim().length > 0 || agent.promptConfig !== null

  const steps = [
    { key: 'settings', done: hasBehavior, title: fa ? 'رفتار ایجنت' : 'Agent behavior', href: `/agents/${agentId}/settings` },
    ...(hasServices && !hasAppointments ? [{ key: 'services', done: serviceCount > 0, title: fa ? 'کاتالوگ خدمات' : 'Service catalog', href: '/services' }] : []),
    ...(hasProducts ? [{ key: 'products', done: productCount > 0, title: t('setup.productsTitle'), href: '/products' }] : []),
    ...(hasAppointments ? [{ key: 'appointments', done: serviceCount > 0, title: fa ? 'خدمات قابل رزرو' : 'Bookable services', href: '/appointments' }] : []),
    { key: 'knowledge', done: kbCount > 0, title: t('setup.knowledgeTitle'), href: `/agents/${agentId}/knowledge` },
    { key: 'channel', done: channels.some((c) => c.active), title: t('setup.channelTitle'), href: `/agents/${agentId}/channels` },
  ]
  const readiness = summarizeAgentReadiness(steps.map((step) => ({ key: step.key, done: step.done, required: true })))
  const nextStep = steps.find((step) => !step.done)
  const nf = (n: number) => n.toLocaleString(fa ? 'fa-IR' : 'en-US')

  const attention: Attention[] = []
  if (!readiness.complete && nextStep) {
    attention.push({
      key: 'setup',
      tone: 'setup',
      text: fa
        ? `${nf(readiness.totalCount - readiness.doneCount)} گام تا آماده شدن مانده؛ قدم بعدی: ${nextStep.title}`
        : `${readiness.totalCount - readiness.doneCount} steps left; next: ${nextStep.title}`,
      href: nextStep.href,
      cta: fa ? 'انجام بده' : 'Do it',
    })
  }
  for (const channel of channels.filter((c) => c.active && c.healthStatus === 'down')) {
    const name = CHANNEL_NAMES[channel.type]
    attention.push({
      key: `channel-${channel.type}`,
      tone: 'alert',
      text: fa ? `اتصال ${name?.fa ?? channel.type} جواب نمی‌دهد.` : `The ${name?.en ?? channel.type} connection is not responding.`,
      href: `/agents/${agentId}/channels`,
      cta: fa ? 'بررسی' : 'Check',
    })
  }
  if (failedStores > 0) {
    attention.push({
      key: 'store-sync',
      tone: 'alert',
      text: fa ? 'آخرین همگام‌سازی فروشگاه ناموفق بود؛ قیمت و موجودی ممکن است قدیمی باشد.' : 'The last store sync failed; prices and stock may be stale.',
      href: '/store',
      cta: fa ? 'بررسی' : 'Check',
    })
  }
  if (knowledgeConflicts > 0) {
    attention.push({
      key: 'knowledge-conflict',
      tone: 'alert',
      text: fa ? `${nf(knowledgeConflicts)} جفت مدخل دانش حرف متفاوتی می‌زنند.` : `${knowledgeConflicts} pairs of knowledge entries disagree.`,
      href: `/agents/${agentId}/knowledge`,
      cta: fa ? 'اصلاح' : 'Fix',
    })
  }
  if (pendingImprovementCount > 0) {
    attention.push({
      key: 'improvement',
      tone: 'setup',
      text: fa ? `${nf(pendingImprovementCount)} پیشنهاد بهبود از گفتگوهای واقعی آماده است.` : `${pendingImprovementCount} improvement suggestions from real chats are ready.`,
      href: `/agents/${agentId}/improve`,
      cta: fa ? 'دیدن' : 'Review',
    })
  }

  const suggestedPrompts = [
    hasProducts
      ? (fa ? 'چه محصولاتی دارید و قیمتشان چقدر است؟' : 'What products do you offer and how much are they?')
      : hasAppointments
        ? (fa ? 'برای رزرو وقت چه زمان‌هایی آزاد دارید؟' : 'What times are available for an appointment?')
        : hasServices
          ? (fa ? 'چه خدماتی ارائه می‌دهید؟' : 'What services do you offer?')
          : (fa ? 'درباره کسب‌وکارتان بیشتر توضیح بدهید.' : 'Tell me more about your business.'),
    fa ? 'اگر جواب را ندانستی چه کار می‌کنی؟' : 'What do you do when you do not know the answer?',
    fa ? 'می‌خواهم با یک اپراتور صحبت کنم.' : 'I would like to speak with a human agent.',
  ]

  return (
    <div className="space-y-4">
      {attention.length > 0 && (
        <ul className="space-y-2" aria-label={fa ? 'نیازمند توجه' : 'Needs attention'}>
          {attention.map((item) => (
            <li
              key={item.key}
              className={cn(
                'flex flex-wrap items-center gap-x-3 gap-y-1 rounded-2xl border px-4 py-2.5',
                item.tone === 'alert' ? 'border-amber-200 bg-amber-50 text-amber-950' : 'border-[var(--border-subtle)] bg-white',
              )}
            >
              {item.tone === 'alert'
                ? <TriangleAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
                : <CircleDashed className="h-4 w-4 shrink-0 text-[var(--text-secondary)]" aria-hidden="true" />}
              <p className="min-w-0 flex-1 text-[13px] leading-6">{item.text}</p>
              <Link href={item.href} className="inline-flex min-h-10 items-center gap-1 text-[13px] font-bold underline-offset-4 hover:underline">
                {item.cta}
                <ArrowLeft className="h-3.5 w-3.5 ltr:rotate-180" aria-hidden="true" />
              </Link>
            </li>
          ))}
        </ul>
      )}
      {attention.length === 0 && (
        <p className="flex items-center gap-2 px-1 text-[13px] text-[var(--text-secondary)]">
          <CheckCircle2 className="h-4 w-4 text-success" aria-hidden="true" />
          {fa ? 'ایجنت آماده است و چیزی منتظر شما نیست.' : 'The agent is ready and nothing is waiting for you.'}
        </p>
      )}

      {/* RTL puts the first column on the right: quick settings there, the chat
          wider on the left. Below xl the settings shrink to one row above the
          chat that opens them as a sheet (a dialog on tablets). */}
      <div className="grid items-start gap-4 xl:grid-cols-[minmax(20rem,0.75fr)_minmax(0,1.25fr)]">
        <div>
          <AgentQuickSettings
            agent={agent}
            modelPolicy={settings.modelPolicy}
            instagramConnected={settings.instagramConnected}
            handoff={settings.handoff}
          />
        </div>
        <div id="test" className="min-w-0 scroll-mt-20 max-md:order-first xl:self-stretch">
          <AgentTestPanel agentId={agent.id} welcomeMessage={agent.welcomeMessage} suggestedPrompts={suggestedPrompts} />
        </div>
      </div>
    </div>
  )
}
