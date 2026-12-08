import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

function source(path: string) {
  return readFileSync(path, 'utf8')
}

describe('omnichannel CRM user-visible contract', () => {
  it('keeps customer search server-backed, debounced, and phone-normalized', () => {
    const page = source('app/(app)/(dashboard)/contacts/(list)/(view)/page.tsx')
    const view = source('components/crm/contacts-view.tsx')

    expect(page).toContain('contactPhoneLookupVariants(query)')
    expect(page).toContain('prisma.contact.findMany')
    expect(view).toContain('window.setTimeout')
    expect(view).toContain('nextQuery === serverQuery ? 0 : 280')
    expect(page).toContain("...(stage ? { stage } : {})")
    expect(page).toContain("...(tag ? { tags: { has: tag } } : {})")
    expect(view).toContain('router.replace(')
    expect(view).toContain('aria-live="polite"')
  })

  it('uses adaptive customer cards, sticky mobile filters, and accessible detail sheets', () => {
    const view = source('components/crm/contacts-view.tsx')
    const detailSheet = source('components/crm/contact-detail-sheet.tsx')
    const bottomSheet = source('components/ui/mobile-bottom-sheet.tsx')
    const quickAdd = source('components/crm/contact-quick-add.tsx')
    const mobileNav = source('components/dashboard/mobile-nav.tsx')
    const route = source('app/api/contacts/[contactId]/route.ts')
    const createRoute = source('app/api/contacts/route.ts')
    const exportRoute = source('app/api/contacts/export/route.ts')

    expect(view).toContain('sticky-under-header')
    expect(view).toContain('md:hidden')
    // Phones: the rows as their own card (cv-mlist); md+: the column table.
    expect(view).toMatch(/cv-mlist divide-y[^"']*md:hidden/)
    expect(view).toMatch(/hidden[^"']*rounded-b-card[^"']*md:block/)
    expect(view).toContain('params.set(\'contact\', id)')
    expect(view).toContain('<MobileBottomSheet')
    expect(view).toContain('<ContactDetailSheet')
    expect(detailSheet).toContain('role="tablist"')
    expect(detailSheet).toContain("type DetailTab = 'overview' | 'conversations' | 'edit'")
    expect(detailSheet).toContain('navigator.clipboard?.writeText')
    expect(detailSheet).toContain('href={`tel:${phone}`}')
    expect(detailSheet).toContain('<ContactDeleteAction')
    expect(bottomSheet).toContain("event.key === 'Escape'")
    expect(bottomSheet).toContain('FOCUSABLE_SELECTOR')
    expect(bottomSheet).toContain('env(safe-area-inset-bottom)')
    expect(quickAdd).toContain("fetch('/api/contacts'")
    // Forms open in the shared drawer: inline-end on desktop, bottom on phones.
    expect(quickAdd).toContain('<SideSheet')
    expect(createRoute).toContain('export async function POST')
    expect(exportRoute).toContain('ReadableStream<Uint8Array>')
    expect(exportRoute).toContain('Content-Disposition')
    expect(exportRoute).toContain('spreadsheet applications')
    expect(mobileNav).toContain("['overview', 'conversations', hasAgents ? 'agents' : 'contacts']")
    expect(mobileNav).toContain('env(safe-area-inset-bottom)')
    expect(mobileNav).toContain("aria-current={active ? 'page' : undefined}")
    expect(route).toContain('export async function GET')
    expect(route).toContain("'Cache-Control': 'private, no-store, max-age=0'")
  })

  it('shows and persists truthful operator delivery state', () => {
    const reply = source('components/crm/operator-reply.tsx')
    const route = source('app/api/conversations/[conversationId]/reply/route.ts')
    const activity = source('components/crm/conversation-activity.tsx')
    const apiClient = source('components/agent-builder/test-playground.tsx')

    expect(reply).toContain("delivery?.status === 'failed'")
    expect(reply).toContain("delivery?.status === 'sent'")
    expect(reply).not.toContain('پیام در گفتگو ثبت شد و مشتری آن را می‌بیند.')
    expect(reply).not.toContain('ارسال زنده برای این گفتگو در دسترس نیست')
    expect(route).toContain("delivery: { status: delivery.status, reason: delivery.reason }")
    expect(route).toContain("delivery.status === 'sent' || delivery.status === 'stored'")
    expect(activity).toContain("status === 'stored'")
    expect(activity).toContain("reason === 'not_push_channel'")
    // Sent/stored show as ticks in the bubble; the retired «پاسخ شما ارسال شد» row stays hidden.
    expect(activity).toContain('export function DeliveryTicks')
    expect(activity).toContain("if (activity.kind === 'operator_reply') return null")
    expect(route).not.toContain("kind: 'operator_reply'")
    expect(activity).not.toContain('ذخیره شد؛ تحویل نشد')
    expect(apiClient).toContain('/api/conversations/${encodeURIComponent(activeConversationId!)}/messages')
    expect(apiClient).toContain('window.setInterval(pollHistory, 5000)')
  })

  it('uses a real mobile inbox with cards, sheet filters, and detail tabs', () => {
    const list = source('components/crm/conversation-inbox.tsx')
    const filters = source('components/dashboard/conversation-filters.tsx')
    const detailLayout = source('components/crm/conversation-screen.tsx')
    const mobileNav = source('components/dashboard/mobile-nav.tsx')

    expect(list).toContain('sticky-under-header')
    expect(list).toContain('key={`mobile-${c.id}`}')
    expect(list).toContain('key={`desktop-${c.id}`}')
    // From the tablet breakpoint up it is a full-width list; each row opens the conversation page.
    expect(list).toContain('href={`/conversations/${c.id}${filterQs}`}')
    // CV-x1: the phone, desktop and rail rows share one body; a conversation
    // waiting for an operator carries the blinking amber dot.
    const rowBody = source('components/crm/conversation-row-body.tsx')
    expect(list).toContain('<ConversationRowBody')
    expect(source('components/crm/mobile-conversation-card.tsx')).toContain('<ConversationRowBody')
    expect(rowBody).toContain('<ConversationStatusDot attention open={false}')
    const dot = source('components/crm/conversation-status-dot.tsx')
    expect(dot).toContain('ui-live-ring')
    expect(dot).toContain("attention ? 'bg-amber-500' : open ? 'bg-[var(--text-primary)]'")
    expect(list).not.toContain('InboxConversationPane')
    expect(list).toContain('prisma.conversation.count({ where: mainWhere })')
    // The inbox keeps search and status chips everywhere; on phones channel and
    // sales category move into a filter sheet behind one button (like customers).
    expect(filters).toContain('<FilterChips')
    expect(filters).toContain('<MobileBottomSheet')
    expect(filters).toMatch(/aria-haspopup="dialog"[\s\S]*md:hidden/)
    expect(filters).not.toContain('SlidersHorizontal')
    expect(filters).toContain('text-base sm:text-sm')
    expect(detailLayout).toContain('role="tablist"')
    expect(detailLayout).toContain("type Tab = 'thread' | 'details'")
    // Note 10: full-width underline tabs under the conversation's bar, a 44px target.
    expect(detailLayout).toContain('className="ui-ftab"')
    expect(source('app/panel.css')).toMatch(/\.cv-tabs \.ui-ftab \{[^}]*min-height: 2\.75rem/)
    expect(detailLayout).toContain("'ArrowLeft', 'ArrowRight', 'Home', 'End'")
    expect(detailLayout).toContain('tabIndex={tab === key ? 0 : -1}')
    expect(mobileNav).toContain('the labelled "More" item')
    expect(mobileNav).not.toContain('shadow-[var(--shadow-sm)]')
  })
})

describe('CRM avatar and customer deletion contract', () => {
  it('uses the internal Instagram avatar proxy and marks the channel on the avatar', () => {
    const contacts = source('app/(app)/(dashboard)/contacts/(list)/(view)/page.tsx')
    const conversations = source('components/crm/conversation-inbox.tsx')
    const avatar = source('components/crm/contact-avatar.tsx')

    expect(contacts).toContain('contactAvatarSrc({')
    // CV-B2: the app is a small mark on the avatar.
    expect(conversations).toContain('avatarSrc={item.channelAvatarSrc}')
    expect(source('components/crm/conversation-row-body.tsx')).toContain('<ChannelAvatarMark type={channel} />')
    // Note 1: the conversation's bar marks the app on the picture's corner too.
    expect(source('components/crm/conversation-bar.tsx')).toContain('<ChannelAvatarMark type={channel} />')
    expect(avatar).toContain('setUsingFallback(true)')
    expect(avatar).toContain('setBroken(true)')
  })

  it('provides an accessible customer deletion dialog with explicit history semantics', () => {
    const action = source('components/crm/contact-delete-action.tsx')
    const dialog = source('components/ui/confirm-dialog.tsx')
    const route = source('app/api/contacts/[contactId]/route.ts')

    // The action renders the shared, accessible confirm dialog.
    expect(action).toContain('<ConfirmDialog')
    expect(action).toContain("undoNote={t('deleteUndoNote')}")
    expect(dialog).toContain('aria-modal="true"')
    expect(dialog).toContain("event.key === 'Escape'")
    expect(action).toContain("returnTo = '/contacts'")
    expect(action).toContain('router.replace(returnTo)')
    expect(route).toContain('data: { contactId: null }')
    expect(route).toContain('preservedConversations')
  })

  it('targets selected customers from the bulk-delete action', () => {
    const view = source('components/crm/contacts-view.tsx')
    const route = source('app/api/contacts/bulk/route.ts')

    expect(view).toContain('`حذف ${nfBulk.format(selection.size)} مشتری؟`')
    expect(view).toMatch(/async function bulkDelete\(\) \{\s+const ids = selection.ids/)
    expect(view).toContain("fetch('/api/contacts/bulk'")
    expect(view).toContain('body: JSON.stringify({ ids })')
    expect(route).toContain('workspaceId: user.workspaceId')
    expect(route).toContain('id: { in: parsed.data.ids }')
  })
})

describe('conversation sales intelligence UI contract', () => {
  it('surfaces classification, probability, filtering, and historical backfill', () => {
    const list = source('components/crm/conversation-inbox.tsx')
    const detail = source('app/(app)/(dashboard)/conversations/[conversationId]/page.tsx')
    const filter = source('components/dashboard/conversation-filters.tsx')
    const backfill = source('components/crm/sales-insight-backfill.tsx')

    // CV-B2: the row keeps only the paid tag; the sales read is in the held row's sheet and the thread.
    expect(source('components/crm/mobile-conversation-card.tsx')).toContain('<SalesInsightText insight={buyerProbability}')
    expect(list).toContain("'HIGH_INTENT'")
    expect(filter).toContain('activeSales')
    expect(detail).toContain('loadConversationView({')
    expect(source('components/crm/conversation-details.tsx')).toContain('<SalesInsightCard insight={insight}')
    expect(source('lib/conversations/view.ts')).toContain('analyzeSalesConversation({')
    expect(backfill).toContain("fetch('/api/conversations/sales-insights/backfill'")
    expect(backfill).toContain('router.refresh()')
  })
})
