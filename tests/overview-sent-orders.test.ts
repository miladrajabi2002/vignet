import { beforeEach, describe, expect, it, vi } from 'vitest'
import { loadHeroProducts } from '@/lib/dashboard/overview'

const db = vi.hoisted(() => ({
  cardPayment: { findMany: vi.fn(), aggregate: vi.fn(), count: vi.fn() },
  workspace: { findUnique: vi.fn() },
  storeIntegration: { count: vi.fn() },
  product: { findMany: vi.fn() },
  orderDraft: { findMany: vi.fn() },
  conversation: { findMany: vi.fn() },
  payment: { findMany: vi.fn() },
  contact: { findMany: vi.fn() },
}))
vi.mock('@/lib/prisma', () => ({ prisma: db }))

const at = new Date('2026-12-06T15:19:00.000Z')
const sent = {
  baseAmount: 500_000,
  paidAt: at,
  claimedAt: null,
  createdAt: at,
  card: { bankKey: 'mellat', last4: '1234' },
}

// Newest first, as the loader asks: Vigent's own sale, two chat orders, a bare site order.
const rows = [
  { ...sent, id: 'r1', source: 'API', reference: 'cmxbzejv9054neo4f6prpuldb', authority: 'auth-1', orderDraftId: null, conversationId: null, customerName: null, customerPhone: '09121234567', items: null, description: 'افزایش اعتبار پاسخ‌های هوش مصنوعی ویجنت' },
  { ...sent, id: 'r2', source: 'CHAT', reference: 'V-201', authority: 'auth-2', orderDraftId: 'd1', conversationId: 'c1', customerName: null, customerPhone: null, items: null, description: null },
  { ...sent, id: 'r3', source: 'CHAT', reference: 'V-202', authority: 'auth-3', orderDraftId: null, conversationId: 'c2', customerName: null, customerPhone: null, items: [{ name: 'مانتو کتان طوسی', quantity: 1 }, { name: 'کیف دوشی', quantity: 1 }], description: null },
  { ...sent, id: 'r4', source: 'API', reference: '1048', authority: 'auth-4', orderDraftId: null, conversationId: null, customerName: '5521', customerPhone: '09124404407', items: null, description: null },
]

beforeEach(() => {
  vi.clearAllMocks()
  db.cardPayment.findMany.mockImplementation(({ where }: { where: { handledAt?: unknown } }) =>
    Promise.resolve(where.handledAt && typeof where.handledAt === 'object' ? rows : []))
  db.cardPayment.aggregate.mockResolvedValue({ _sum: { baseAmount: 0 }, _count: { _all: 0 } })
  db.cardPayment.count.mockResolvedValue(0)
  db.workspace.findUnique.mockResolvedValue({ lowStockThreshold: 0 })
  // A synced store keeps its own stock, so the low-stock read is skipped.
  db.storeIntegration.count.mockResolvedValue(1)
  db.product.findMany.mockImplementation(({ where }: { where: { id?: { in: string[] } } }) =>
    Promise.resolve(where.id ? [{ id: 'p1', images: ['https://cdn.example/shawl.jpg'], category: { name: 'اکسسوری' } }] : []))
  db.orderDraft.findMany.mockResolvedValue([{ id: 'd1', items: [{ name: 'شال نخی سرمه‌ای', quantity: 2, productId: 'p1' }], customerName: 'حمید نوری' }])
  db.conversation.findMany.mockResolvedValue([
    { id: 'c1', channel: 'TELEGRAM', contact: { id: 'k1', name: 'حمید', phone: null } },
    { id: 'c2', channel: 'INSTAGRAM', contact: { id: 'k2', name: 'نگار رضایی', phone: null } },
  ])
  db.payment.findMany.mockResolvedValue([{ id: 'cmxbzejv9054neo4f6prpuldb', kind: 'AI_CREDIT', plan: null, workspace: { name: 'گالری نیلا', owner: { name: 'سارا محمدی' } } }])
  db.contact.findMany.mockResolvedValue([])
})

describe('overview sent orders', () => {
  it('leads each sent order with what it is, never a status check', async () => {
    const { recent } = await loadHeroProducts('ws', 'fa')

    expect(recent.map((row) => row.lead.kind)).toEqual(['credit', 'photo', 'person', 'site'])

    expect(recent[0]).toMatchObject({ title: 'شارژ اعتبار هوش مصنوعی', tag: 'اعتبار', who: 'سارا محمدی · گالری نیلا', code: '6prpuldb' })
    expect(recent[1]).toMatchObject({ title: 'شال نخی سرمه‌ای ×۲', tag: 'اکسسوری', who: 'حمید نوری · تلگرام', lead: { kind: 'photo', src: 'https://cdn.example/shawl.jpg' } })
    expect(recent[2]).toMatchObject({ title: 'مانتو کتان طوسی و ۱ کالای دیگر', tag: null, who: 'نگار رضایی · اینستاگرام', lead: { kind: 'person', channel: 'INSTAGRAM' } })
    // A site's user id is not a name; the number stays readable left to right inside Persian text.
    expect(recent[3]).toMatchObject({ title: 'سفارش 1048', tag: null, code: '', who: 'مشتری سایت · ⁦۰۹۱۲•••۴۴۰۷⁩' })
  })

  it('only takes a billing payment whose id and gateway authority both match the order', async () => {
    await loadHeroProducts('ws', 'fa')

    expect(db.payment.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { OR: [{ id: 'cmxbzejv9054neo4f6prpuldb', authority: 'auth-1' }, { id: '1048', authority: 'auth-4' }] },
    }))
  })

  it('names a site order by the saved contact with that number', async () => {
    db.contact.findMany.mockResolvedValue([{ name: 'رضا کاظمی', phone: '+989124404407' }])

    const { recent } = await loadHeroProducts('ws', 'en')

    expect(recent[3].who).toBe('رضا کاظمی · Website')
    expect(recent[0]).toMatchObject({ title: 'AI credit top-up', tag: 'Credit' })
  })
})
