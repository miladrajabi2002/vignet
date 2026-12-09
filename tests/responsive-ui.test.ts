import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

function source(path: string) {
  return readFileSync(path, 'utf8')
}

describe('shared adaptive mobile UI contract', () => {
  it('activates edge-to-edge safe areas and reserves room for persistent mobile navigation', () => {
    const rootLayout = source('app/root-document.tsx')
    const dashboardLayout = source('app/(app)/(dashboard)/layout.tsx')
    const adminLayout = source('app/(app)/admin/(dash)/layout.tsx')
    const dashboardHeader = source('components/dashboard/header.tsx')
    const dashboardNav = source('components/dashboard/mobile-nav.tsx')
    const adminNav = source('app/(app)/admin/(dash)/mobile-nav.tsx')
    const bottomSheet = source('components/ui/mobile-bottom-sheet.tsx')

    expect(rootLayout).toContain("viewportFit: 'cover'")
    expect(rootLayout).toContain("width: 'device-width'")
    expect(dashboardLayout).toContain('pb-[calc(7rem+env(safe-area-inset-bottom))]')
    expect(adminLayout).toContain('pb-[calc(7rem+env(safe-area-inset-bottom))]')
    // The phone header (.mhead) and the conversation bar sit under the safe area (app/panel.css).
    expect(dashboardHeader).toContain('mhead')
    expect(source('app/panel.css')).toContain('env(safe-area-inset-top)')
    expect(source('app/(app)/admin/(dash)/admin-header.tsx')).toContain('mhead')
    expect(dashboardNav).toContain('[bottom:max(0.75rem,env(safe-area-inset-bottom))]')
    expect(adminNav).toContain('[bottom:max(0.75rem,env(safe-area-inset-bottom))]')
    expect(bottomSheet).toContain("!footer && '[padding-bottom:max(1rem,env(safe-area-inset-bottom))]'")
  })

  it('turns shared dialogs into mobile bottom sheets while preserving desktop dialogs', () => {
    const dialog = source('components/ui/dialog-shell.tsx')

    expect(dialog).toContain('flex items-end justify-center')
    expect(dialog).toContain('sm:grid sm:place-items-center')
    expect(dialog).toContain('rounded-t-sheet')
    expect(dialog).toContain('sm:rounded-card')
    expect(dialog).toContain('env(safe-area-inset-bottom)')
    expect(dialog).toContain("event.key === 'Escape'")
  })

  it('uses sticky mobile product search and sheet filters', () => {
    const products = source('components/products/product-grid.tsx')
    const productForm = source('components/products/product-form.tsx')
    const page = source('app/(app)/(dashboard)/products/(sales)/(tabs)/page.tsx')

    expect(products).toContain('sticky-under-header')
    expect(source('app/globals.css')).toMatch(/\.sticky-under-header \{[^}]*position: sticky;[^}]*top: var\(--sfx-under-header\)/)
    expect(products).toContain('<MobileBottomSheet')
    expect(products).toContain('activeFacetCount')
    expect(products).toContain('text-base sm:text-sm')
    expect(page).toContain('totalResults={totalProducts}')
    expect(productForm).toContain('grid gap-4 sm:grid-cols-2')
    expect(productForm).toContain('mt-3 grid gap-2 sm:grid-cols-3')
    expect(productForm).toContain('<SaveButton')
    // Phones: the save button takes the dock's width beside Cancel.
    expect(productForm).toContain("'shrink-0 max-md:flex-1'")
  })

  it('aligns orders with the shared commerce and customer mobile patterns', () => {
    const orders = source('components/products/orders-view.tsx')
    const mobileOrder = source('components/products/order-entry.tsx')
    const search = source('components/products/orders-search-form.tsx')
    const tabs = source('components/products/commerce-tabs.tsx')

    expect(search).toContain('sticky-under-header')
    // SL-x6 / SH-H2: the status is one segmented track with its counts on the
    // options' corners (never a sideways scroll), not a select behind a sheet.
    expect(search).toContain('<FilterChips')
    expect(search).toContain('variant="segmented"')
    expect(search).not.toContain('<MaterialSelect')
    expect(search).not.toContain('aria-live="polite"')
    expect(orders).toContain('<OrderEntry')
    expect(mobileOrder).toContain('<SideSheet')
    expect(mobileOrder).toContain("'aria-haspopup': 'dialog'")
    expect(orders).toContain('spatial-surface hidden overflow-hidden rounded-card !bg-white')
    expect(search).toContain('spatial-surface rounded-card !bg-white')
    // SL-A2: products / orders / chat requests are one «فروش» head card with
    // the shared sticky section tabs under it.
    expect(tabs).toContain('<SectionHead')
    expect(tabs).toContain('<SectionTabs')
    expect(tabs).toContain("key: 'requests'")
  })

  it('keeps fixed feedback and actions above the mobile bottom navigation', () => {
    const productGrid = source('components/products/product-grid.tsx')
    const toaster = source('components/ui/toast.tsx')
    const uiSystem = source('app/ui-system.css')
    const mobileNav = source('components/dashboard/mobile-nav.tsx')
    const automationForm = source('components/instagram/automation-form.tsx')

    // Product deletes queue the GLOBAL undo toast (dashboard layout). Every
    // toast shares one stack that floats above the mobile bottom nav with
    // safe-area padding, and sits at the top on desktop.
    expect(productGrid).toContain("queueUndo('product'")
    expect(toaster).toContain("bottom: 'var(--toast-bottom)'")
    expect(toaster).toContain("'top-center' : 'bottom-center'")
    expect(mobileNav).toContain('data-mobile-nav')
    expect(uiSystem).toContain('--toast-bottom: calc(5.75rem + env(safe-area-inset-bottom))')
    // The scenario form hides the bottom nav, so its action bar sits at the bottom edge.
    expect(automationForm).toContain('[bottom:max(0.75rem,env(safe-area-inset-bottom))]')
  })

  it('pairs every data-dense desktop table with a dedicated mobile card view', () => {
    const pairedViews = [
      'components/products/orders-view.tsx',
      'app/(app)/admin/(dash)/users/page.tsx',
      'app/(app)/admin/(dash)/(finance)/(tabs)/payments/page.tsx',
      'app/(app)/admin/(dash)/conversations/page.tsx',
      'app/(app)/admin/(dash)/(finance)/(tabs)/revenue/page.tsx',
      'app/(app)/admin/(dash)/(ai)/(tabs)/ai/page.tsx',
      'components/blog/admin-blog-manager.tsx',
      'components/admin/service-health-panel.tsx',
    ]

    for (const path of pairedViews) {
      const file = source(path)
      expect(file, `${path} must expose a mobile card view`).toContain('md:hidden')
      expect(file, `${path} must keep its dense view desktop-only`).toMatch(/hidden[^"']*md:block/)
    }

    const contacts = source('components/crm/contacts-view.tsx')
    const database = source('app/(app)/admin/(dash)/database/page.tsx')
    expect(contacts).toMatch(/cv-mlist divide-y[^"']*md:hidden/)
    expect(contacts).toMatch(/hidden[^"']*rounded-b-card[^"']*md:block/)
    expect(database).toContain('<DatabaseMobileRows')
    expect(database).toMatch(/hidden[^"']*md:block/)
  })

  it('uses the same mobile search, filter-sheet, and quick-detail hierarchy', () => {
    const contacts = source('components/crm/contacts-view.tsx')
    const contactDetail = source('components/crm/contact-detail-sheet.tsx')
    const orderSearch = source('components/products/orders-search-form.tsx')
    const orderDetail = source('components/products/order-entry.tsx')
    const adminUsers = source('app/(app)/admin/(dash)/users/page.tsx')
    const adminPayments = source('app/(app)/admin/(dash)/(finance)/(tabs)/payments/page.tsx')
    const adminConversations = source('app/(app)/admin/(dash)/conversations/page.tsx')
    const adminBlog = source('components/blog/admin-blog-manager.tsx')

    expect(contacts).toContain('type="search"')
    expect(contacts).toContain('<MobileBottomSheet')
    expect(contacts).toContain('<ContactDetailSheet')
    expect(contactDetail).toContain('motionPreset="detail"')
    expect(orderSearch).toContain('type="search"')
    expect(orderSearch).toContain('<FilterChips')
    expect(orderDetail).toContain('<SideSheet')
    for (const file of [adminUsers, adminPayments]) {
      expect(file).toContain('<AdminUsersSearchForm')
      expect(file).toContain('<AdminFilterSheet')
    }
    // Admin conversations now use the user-dashboard filter pattern:
    // inline MaterialSelects on desktop + MobileBottomSheet on mobile.
    const adminConversationFilters = source('components/admin/admin-conversation-filters.tsx')
    expect(adminConversations).toContain('<AdminConversationFilters')
    expect(adminConversationFilters).toContain('type="search"')
    expect(adminConversationFilters).toContain('<MobileBottomSheet')
    expect(adminConversationFilters).toContain('<MaterialSelect')
    expect(adminBlog).toContain('type="search"')
    // The blog status filter is a single choice: a picker ActionSheet on phones.
    expect(adminBlog).toContain('<ActionSheet')
    expect(adminBlog).toContain('md:hidden')
  })

  it('opens the thread on tap and a compact preview on a long press', () => {
    const page = source('components/crm/conversation-inbox.tsx')
    const card = source('components/crm/mobile-conversation-card.tsx')
    const filters = source('components/dashboard/conversation-filters.tsx')

    expect(page).toContain('<MobileConversationCard')
    expect(card).toContain('<MobileBottomSheet')
    expect(card).toContain('motionPreset="detail"')
    // CV-A2: a tap is the conversation; holding the row (400ms) opens the sheet.
    expect(card).toContain('href={`/conversations/${conversationId}`}')
    expect(card).toContain('}, 400)')
    expect(card).toContain('مشاهده گفتگو')
    expect(card).not.toContain("'RESOLVED' })")
    expect(card).not.toContain('agent')
    expect(card).not.toContain('message summary')
    expect((filters.match(/منتظر شما/g) ?? [])).toHaveLength(1)
  })

  it('keeps Excel export exclusive to contacts', () => {
    const contacts = source('components/crm/contacts-view.tsx')
    const orders = source('components/products/orders-view.tsx')
    const analytics = source('app/(app)/(dashboard)/analytics/page.tsx')
    const agentAnalytics = source('app/(app)/(dashboard)/agents/[agentId]/(shell)/(tabs)/analytics/page.tsx')

    expect(contacts).toContain('/api/contacts/export')
    expect(existsSync('app/api/contacts/export/route.ts')).toBe(true)
    expect(orders).not.toContain('download')
    expect(analytics).not.toContain('download')
    expect(agentAnalytics).not.toContain('download')
    expect(existsSync('app/api/products/orders/export/route.ts')).toBe(false)
    expect(existsSync('app/api/analytics/export/route.ts')).toBe(false)
  })

  it('uses deterministic mobile scroll motion and a non-wrapping action rail', () => {
    const backToTop = source('components/marketing/back-to-top.tsx')
    const pageHeader = source('components/dashboard/page-header.tsx')
    const dashboardHeader = source('components/dashboard/header.tsx')

    expect(backToTop).toContain('window.requestAnimationFrame(tick)')
    expect(backToTop).toContain("window.addEventListener('touchstart', interrupt")
    expect(backToTop).not.toContain("behavior: 'smooth'")
    expect(pageHeader).toContain('flex-nowrap')
    expect(pageHeader).toContain('overflow-x-auto')
    expect(pageHeader).toContain('sm:flex-wrap')
    expect(dashboardHeader.indexOf('href="/billing"')).toBeLessThan(
      dashboardHeader.indexOf('<NotificationBell'),
    )
  })

  it('keeps the plan beside notifications on phones and at the foot of the rail on desktop', () => {
    // Artifact «پنل طلایی» · notes 7, 8, 21: the top bar has no plan card; the
    // phone header is a plan chip and one quiet bell; the rail's foot carries
    // the plan and credit with sign-out beside it.
    const dashboardHeader = source('components/dashboard/header.tsx')
    const sidebar = source('components/dashboard/sidebar.tsx')
    const plan = source('components/dashboard/shell-plan.tsx')
    expect(dashboardHeader.indexOf('className="planchip')).toBeGreaterThan(-1)
    expect(dashboardHeader.indexOf('className="planchip')).toBeLessThan(dashboardHeader.indexOf('<NotificationBell variant="phone"'))
    expect(dashboardHeader).not.toContain('HeaderPlan')
    expect(sidebar).toContain('href="/billing" className="rail-me"')
    expect(sidebar).toContain('className="rail-out"')
    // The ring is the share of the 30-day period left, the days inside it.
    expect(plan).toContain('days / 30')
    // The Vigento shortcut lives in the sidebar and the mobile «More» sheet, not the header.
    expect(sidebar).toContain('href="/vigento"')
    // Phones: Vigento floats on the overview (it left the «بیشتر» sheet).
    expect(source('components/dashboard/mobile-nav.tsx')).not.toContain('href="/vigento"')
    expect(source('components/dashboard/overview/ask-vigento-fab.tsx')).toContain('href="/vigento"')
    expect(source('app/(app)/(dashboard)/overview/page.tsx')).toContain('<AskVigentoFab')
    expect(dashboardHeader).not.toContain('href="/vigento"')
  })

  it('keeps one calm top bar: search, theme, support and notifications', () => {
    const dashboardHeader = source('components/dashboard/header.tsx')
    expect(dashboardHeader).toContain('<GlobalSearchButton')
    expect(dashboardHeader).toContain('<ThemeToggle')
    expect(dashboardHeader).toContain('<SupportButton')
    expect(dashboardHeader).not.toContain('breadcrumbs=')
    expect(dashboardHeader).not.toContain('data-shell-title-slot')
  })

  it('keeps navigation counts inside tabs instead of overlapping their edges', () => {
    // SH-x2: every section's tabs are the shared SectionTabs, which carries
    // the count inside the tab.
    const agentTabs = source('components/agents/agent-tabs.tsx')
    const sectionTabs = source('components/ui/section-tabs.tsx')
    const countBadge = source('components/ui/navigation-count-badge.tsx')

    expect(agentTabs).toContain('<SectionTabs')
    expect(sectionTabs).toContain('<NavigationCountBadge')
    expect(source('components/payments/payments-shell.tsx')).toContain('<PaymentsTabs')
    expect(source('components/payments/payments-tabs.tsx')).toContain('<SectionTabs')
    expect(source('components/products/commerce-tabs.tsx')).toContain('<SectionTabs')
    expect(agentTabs).not.toContain('absolute -end-1 -top-1')
    expect(countBadge).toContain("count > 99 ? `${formatter.format(99)}+`")
    // Counts are neutral ink; gold is reserved for live / AI states.
    expect(countBadge).toContain("'bg-[var(--text-primary)] text-white'")
    expect(countBadge).not.toContain('signal-tint')
    expect(countBadge).not.toContain('bg-[var(--signal)] text-white')
  })
})
