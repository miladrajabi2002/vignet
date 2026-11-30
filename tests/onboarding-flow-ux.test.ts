import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const read = (path: string) => readFileSync(join(process.cwd(), path), 'utf8')

describe('onboarding in one card', () => {
  it('counts the introduction and shows only the steps that apply', () => {
    const flow = read('components/onboarding/onboarding-flow.tsx')
    const frame = read('components/onboarding/setup-frame.tsx')
    const steps = read('lib/onboarding/setup-steps.ts')
    expect(steps).toContain("const steps: SetupPhase[] = ['business', 'intro']")
    expect(flow).toContain("await patchSetup({ intro: 'seen' })")
    expect(steps).toContain("if (channel === 'none' || (channel && about)) steps.push('about')")
    expect(steps).toContain("if (!channel || channel === 'site' || channel === 'both') steps.push('site')")
    expect(steps).toContain("if (!channel || channel === 'instagram' || channel === 'both') steps.push('instagram')")
    // Resume is decided from server data only, so the first paint is the right step.
    expect(steps).toContain("const testDone = setup?.test === 'seen' && input.hasKnowledge")
    expect(flow).not.toContain('localStorage')
    expect(flow).toContain("void patchSetup({ test: 'seen' })")
    expect(flow).toContain('total={steps.length}')
    expect(frame).toContain('bg-[var(--signal)]')
    expect(flow).toContain('<InstagramGlyph className="h-4 w-4 shrink-0 opacity-70" />')
    // Support opens the same sheet as on the sign-in page.
    expect(frame).toContain('<LoginSupport locale={fa ? \'fa\' : \'en\'} align="end" plain />')
    expect(frame).not.toContain('tel:')
    // Primary buttons fill the footer on phones.
    expect(flow).toContain('flex-1 lg:flex-none lg:min-w-[9rem]')
    expect(frame).toContain('`قدم ${n(step)} از ${n(total)}`')
    // «مدیریت و اتوماسیون اینستاگرام» is asked as a channel, not a business type.
    expect(flow).toContain("const PICKABLE_TYPES: BusinessTypeValue[] = ['COMMERCE', 'APPOINTMENTS', 'SERVICES', 'EDUCATION', 'SUPPORT', 'CUSTOM']")
    expect(flow).toContain("'سایت یا پیج اینستاگرام دارید؟'")
    expect(flow).not.toContain('ساخت ایجنت و شروع خواندن')
    expect(flow).not.toContain('از کجا یاد بگیرد؟')
    // No separate finish page (O-6): setup closes into the dashboard.
    expect(flow).not.toContain('function DoneStep')
    expect(flow).toContain("action: 'FINISH'")
    expect(flow).toContain("router.push(instagramConnected ? '/instagram' : '/overview')")
  })

  it('never sends an empty capability list (the CUSTOM type has no default)', () => {
    const flow = read('components/onboarding/onboarding-flow.tsx')
    expect(flow).toContain("capabilities: capabilities.length ? capabilities : ['support']")
    expect(read('lib/onboarding/business-type.ts')).toContain("return merged.length ? merged : ['support']")
  })

  it('takes the goal and name from the template and keeps only tone, beside the test chat (O-2, O-5)', () => {
    const flow = read('components/onboarding/onboarding-flow.tsx')
    expect(flow).toContain("JSON.stringify({ setupMode: 'recommended', formality: 'casual' })")
    expect(flow).not.toContain('<GoalPicker')
    expect(flow).toContain('<TestPlayground agentId={agentId} welcomeMessage={welcomeMessage} showSources')
    expect(flow).toContain('/api/agents/${agentId}/tone')
    expect(read('components/agent-builder/test-playground.tsx')).toContain('<MessageSources conversationId={activeConversationId}')
  })

  it('analyses the site row by row, corrects the type, and sends WordPress to the plugin (O-7..O-10, N-5)', () => {
    const flow = read('components/onboarding/onboarding-flow.tsx')
    const route = read('app/api/onboarding/read/route.ts')
    const reader = read('lib/onboarding/site-reader.ts')
    const platforms = read('lib/onboarding/platforms.ts')
    expect(flow).toContain("fetch('/api/onboarding/read?source=site'")
    expect(flow).toContain('/api/onboarding/detect?url=')
    expect(flow).toContain('<AnalysisChecklist rows={rows} />')
    expect(flow).toContain('<WooConnectWizard')
    expect(flow).toContain("fetch('/api/onboarding/type'")
    expect(flow).toContain("'ادامه بدون سایت'")
    // No platform question: it is found while the address is typed.
    expect(flow).not.toContain('سایتتان با چه چیزی ساخته شده؟')
    expect(flow).not.toContain('name="site-platform"')
    expect(flow).toContain("detected ? { key: 'platform', status: 'done', result: platformName(detected, fa) } : { key: 'platform', status: 'running' }")
    // A WooCommerce shop cannot leave the step without the plugin.
    expect(flow).toContain("finished && woo ? (")
    expect(flow).not.toContain('بازگشت به محصولات و خدمات')
    expect(flow).not.toContain("'بعداً؛ ادامه'")
    expect(read('components/onboarding/woo-connect-wizard.tsx')).not.toContain('StoreUrlField')
    expect(reader).toContain("if (!state.wordpress) await updateSetup(workspaceId, { site: 'done' })")
    expect(route).toContain('readSiteForAgent(')
    expect(reader).toContain('const MAX_PAGES = 30')
    expect(reader).toContain('Do NOT write any product price')
    expect(reader).toContain("const SITE_ROWS: ReadRowKey[] = ['platform', 'site', 'business', 'capabilities', 'knowledge', 'products']")
    expect(reader).toContain("if (params.platformHint) setRow(state, 'platform', 'done', PLATFORM_LABEL[params.platformHint].fa)")
    expect(reader).toContain('analysis.confidence >= 0.75')
    expect(reader).toContain("const wordpress = platform === 'woocommerce' && isWooCommerceShop(home.html)")
    expect(platforms).toContain('mixin_hash_id')
    expect(platforms).toContain('content=["\']Sazito')
    expect(platforms).toContain('digifycdn')
    expect(platforms).toContain('static\\.portal\\.ir')
    // A 3 MB shop home page is read cut short instead of failing.
    expect(read('lib/security/safe-http.ts')).toContain('if (options.truncate) {')
    expect(reader).toContain('igGraphGet<{ data?: { caption?: string; timestamp?: string }[] }>(token, `${target}/media?fields=caption,timestamp&limit=30`')
    expect(read('app/api/instagram/oauth/callback/route.ts')).toContain('readInstagramForAgent(')
  })

  it('keeps how a site\'s products were read and catches up after an upgrade', () => {
    const catalog = read('lib/integrations/site-catalog.ts')
    const billing = read('lib/billing/entitlements.ts')
    expect(catalog).toContain('data: { credentials: { recipe }')
    expect(catalog).toContain('productResyncNeededAt: limited ? new Date() : null')
    expect(billing).toContain("where: { workspaceId, type: 'CUSTOM_URL', productResyncNeededAt: { not: null } }")
    expect(read('lib/security/safe-http.ts')).toContain('relayOnStatus?.includes(direct.status)')
  })

  it('keeps the business-name field explained inline and resets scroll between steps', () => {
    const flow = read('components/onboarding/onboarding-flow.tsx')
    expect(flow).toContain("initialProfile?.businessName ?? ''")
    expect(flow).toContain("field?.scrollIntoView({ behavior: 'smooth', block: 'center' })")
    expect(flow).toContain('aria-invalid={nameInvalid}')
    expect(flow).toContain('نام کسب‌وکار را بنویسید.')
    expect(flow).toContain('role="alert"')
    expect(flow).toContain("window.scrollTo({ top: 0, behavior: 'auto' })")
  })

  it('morphs the sign-in card into the setup card before the page swap', () => {
    const form = read('components/auth/phone-otp-form.tsx')
    const layout = read('app/(app)/(auth)/layout.module.css')
    expect(form).toContain("root.setAttribute('data-setup-morph', '')")
    expect(form).toContain('<SetupTopBar fa={locale !== \'en\'} step={setupStep.step} total={setupStep.total} />')
    // A returning owner with setup still open gets the same morph.
    expect(form).toContain("const setup = preferredPlan || (nextPath && !/^\\/(onboarding|overview)\\/?$/.test(nextPath)) ? null : await pendingSetupStep()")
    expect(form).toContain('<SetupContentSkeleton />')
    expect(read('app/api/onboarding/resume/route.ts')).toContain('pending: true, resume')
    // Phones: the sheet slides (transform) instead of resizing the photo.
    expect(layout).toContain("transform: translate3d(0, calc(var(--setup-header-h) + 1.5rem - clamp(15rem, 36svh, 21rem)), 0);")
    expect(layout).toContain('inline-size: var(--setup-card-w);')
    expect(layout).toContain('block-size: var(--setup-card-h);')
    expect(read('app/ui-system.css')).toContain('--setup-card-h:')
  })

  it('asks for the Instagram username while Meta review is pending', () => {
    const flow = read('components/onboarding/onboarding-flow.tsx')
    const access = read('lib/instagram/access.ts')
    const start = read('app/api/instagram/oauth/start/route.ts')
    // One request for setup and the Instagram tab; read again while pending.
    expect(read('components/channels/instagram-access-gate.tsx')).toContain("fetch('/api/instagram/access'")
    expect(flow).toContain('useInstagramAccess(instagramAccess)')
    expect(flow).not.toContain('/api/instagram/oauth/start')
    // Coming back to the step asks again; the last step waits for approval.
    expect(flow).toContain("const [sent, setSent] = useState('')")
    expect(flow).toContain("if (access.status !== 'approved' || editing)")
    expect(access).toContain("instagram: 'requested', instagramHandle: username")
    expect(access).toContain('notifyOps(')
    expect(start).toContain('instagramConnectAllowed(user.workspaceId)')
    expect(read('lib/verticals/profile.ts')).toContain("instagram: z.enum(['skipped', 'requested']).optional()")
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
