import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const read = (path: string) => readFileSync(join(process.cwd(), path), 'utf8')

describe('three-step onboarding (O-4)', () => {
  it('has exactly three steps: source and reading, test chat, channel', () => {
    const flow = read('components/onboarding/onboarding-flow.tsx')
    const shell = read('components/onboarding/onboarding-shell.tsx')
    expect(flow).toContain("type Phase = 'source' | 'test' | 'channel'")
    expect(shell).toContain("label: 'منبع و خواندن'")
    expect(shell).toContain("label: 'گفتگوی آزمایشی'")
    expect(shell).toContain("label: 'افزودن اتصال'")
    expect(shell).toContain('از ۳')
    // No separate finish page (O-6): setup closes into the dashboard.
    expect(flow).not.toContain('function DoneStep')
    expect(flow).toContain("action: 'FINISH'")
    expect(flow).toContain("router.push(instagramConnected ? '/instagram' : '/overview')")
  })

  it('takes the goal and name from the template and keeps only tone, beside the test chat (O-2, O-5)', () => {
    const flow = read('components/onboarding/onboarding-flow.tsx')
    expect(flow).toContain("JSON.stringify({ setupMode: 'recommended', formality: 'casual' })")
    expect(flow).not.toContain('<GoalPicker')
    expect(flow).toContain('<TestPlayground agentId={agentId} welcomeMessage={welcomeMessage} showSources')
    expect(flow).toContain('/api/agents/${agentId}/tone')
    expect(read('components/agent-builder/test-playground.tsx')).toContain('<MessageSources conversationId={activeConversationId}')
  })

  it('reads the site or Instagram with a live list, and sends WordPress to the plugin (O-7..O-10, N-5)', () => {
    const flow = read('components/onboarding/onboarding-flow.tsx')
    const route = read('app/api/onboarding/read/route.ts')
    const reader = read('lib/onboarding/site-reader.ts')
    expect(flow).toContain("fetch(`/api/onboarding/read?source=${reading}`")
    expect(flow).toContain('هر ۲۴ ساعت دوباره خوانده می‌شوند')
    expect(flow).toContain('<WooConnectWizard')
    expect(flow).toContain('function ReadMark')
    expect(route).toContain('detectWordPress(url)')
    expect(reader).toContain('const MAX_PAGES = 30')
    expect(reader).toContain('Do NOT write any product price')
    expect(reader).toContain("igGraphGet<{ data?: { caption?: string; timestamp?: string }[] }>(token, 'me/media?fields=caption,timestamp&limit=30')")
    expect(read('app/api/instagram/oauth/callback/route.ts')).toContain('readInstagramForAgent(')
  })

  it('keeps the business-name field explained inline and resets scroll between steps', () => {
    const flow = read('components/onboarding/onboarding-flow.tsx')
    expect(flow).toContain("initialProfile?.businessName ?? ''")
    expect(flow).toContain("field?.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'center' })")
    expect(flow).toContain('aria-invalid={nameInvalid}')
    expect(flow).toContain('نام کسب‌وکار را بنویسید.')
    expect(flow).toContain('role="alert"')
    expect(flow).toContain("window.scrollTo({ top: 0, behavior: 'auto' })")
  })

  it('keeps Instagram scenarios out of setup and brings the tab in on connect', () => {
    const manager = read('app/(app)/(dashboard)/agents/[agentId]/instagram/page.tsx')
    const callback = read('app/api/instagram/oauth/callback/route.ts')
    expect(manager).toContain("if (igChannel && !agent.workspace.onboardingCompleted) redirect('/onboarding')")
    expect(callback).toContain("enableWorkspaceCapability(state.workspaceId, 'instagram')")
  })

  it('puts the remaining setup work in one compact card at the top of the dashboard (O-6)', () => {
    const checklist = read('components/dashboard/completion-checklist.tsx')
    expect(checklist).toContain('knowledgePostponed')
    expect(checklist).toContain('channelPostponed')
    expect(checklist).toContain('...items.filter((item) => !item.done)')
    expect(checklist).toContain('کار تا راه‌اندازی کامل')
    expect(checklist).toContain('if (!visible || requiredComplete) return null')
    expect(checklist).toContain('کارهایی که در راه‌اندازی اولیه انجام دادید تیک خورده‌اند')
  })
})
