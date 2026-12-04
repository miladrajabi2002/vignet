import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'fs'
import path from 'path'
import { createAdminActionToken, verifyAdminActionToken } from '@/lib/admin/vigento-actions'

describe('owner-only admin security', () => {
  const previousPass = process.env.ADMIN_PASS
  const previousSecret = process.env.ADMIN_SESSION_SECRET
  const previousOwnerPhone = process.env.ADMIN_OWNER_PHONE
  const previousTotp = process.env.ADMIN_TOTP_SECRET

  beforeEach(() => {
    process.env.ADMIN_PASS = 'test-admin-password'
    process.env.ADMIN_SESSION_SECRET = 'test-admin-session-secret-with-enough-entropy'
    process.env.ADMIN_OWNER_PHONE = '09121112233'
    delete process.env.ADMIN_TOTP_SECRET
    vi.resetModules()
  })

  afterEach(() => {
    process.env.ADMIN_PASS = previousPass
    process.env.ADMIN_SESSION_SECRET = previousSecret
    if (previousOwnerPhone === undefined) delete process.env.ADMIN_OWNER_PHONE
    else process.env.ADMIN_OWNER_PHONE = previousOwnerPhone
    if (previousTotp === undefined) delete process.env.ADMIN_TOTP_SECRET
    else process.env.ADMIN_TOTP_SECRET = previousTotp
  })

  it('accepts only the environment-configured owner phone', async () => {
    const { verifyAdminCredentials } = await import('@/lib/admin/auth')
    expect(verifyAdminCredentials('09121112233', 'test-admin-password')).toBe(true)
    expect(verifyAdminCredentials('09120000000', 'test-admin-password')).toBe(false)
  })

  it('keeps platform authority separate from workspace ownership', async () => {
    const { isPlatformOwnerPhone } = await import('@/lib/admin/owner')
    expect(isPlatformOwnerPhone('+989121112233')).toBe(true)
    expect(isPlatformOwnerPhone('+989120000000')).toBe(false)
    const ownerSource = readFileSync(path.join(process.cwd(), 'lib/admin/owner.ts'), 'utf8')
    expect(ownerSource).not.toContain('09128352271')
    const migration = readFileSync(path.join(process.cwd(), 'prisma/migrations/20260713233000_separate_platform_admin_role/migration.sql'), 'utf8')
    expect(migration).toContain('"platformRole"')
    expect(migration).toContain("WHERE \"phone\" = '+989128352271'")
  })

  it('signs confirmation payloads and rejects tampering', () => {
    const token = createAdminActionToken({
      kind: 'ADJUST_CREDIT',
      workspaceId: 'workspace-1',
      workspaceName: 'نمونه',
      amountIRR: 2_000_000,
      reason: 'تست رسید ادمین',
    })
    expect(verifyAdminActionToken(token)).toMatchObject({
      kind: 'ADJUST_CREDIT',
      workspaceId: 'workspace-1',
      amountIRR: 2_000_000,
    })
    expect(() => verifyAdminActionToken(`${token.slice(0, -1)}x`)).toThrow('INVALID_ACTION_TOKEN')
  })

  it('keeps single-owner account deletion allow-listed and removes team mutations', () => {
    const token = createAdminActionToken({
      kind: 'DELETE_USER_ACCOUNT',
      userId: 'user-1',
      workspaceId: 'workspace-1',
      label: 'مالک آزمایشی',
      reason: 'تست حذف حساب',
    })
    const payload = verifyAdminActionToken(token)
    expect(payload).toMatchObject({ kind: 'DELETE_USER_ACCOUNT', userId: 'user-1' })
    expect(payload).not.toHaveProperty('role')
    expect(payload).not.toHaveProperty('platformRole')

    const actionSource = readFileSync(path.join(process.cwd(), 'lib/admin/vigento-actions.ts'), 'utf8')
    const routeSource = readFileSync(path.join(process.cwd(), 'app/api/admin/vigento/route.ts'), 'utf8')
    expect(actionSource).toContain("throw new Error('PROTECTED_USER')")
    expect(actionSource).toContain("await tx.workspace.delete")
    expect(actionSource).toContain('workspaceDataDeleted: true')
    expect(actionSource).toContain('deletedUserId: user.id')
    expect(actionSource).not.toContain('deleted: user')
    expect(actionSource).not.toContain('workspaceDataPreserved')
    expect(actionSource).not.toContain('CREATE_WORKSPACE_MEMBER')
    expect(actionSource).not.toContain('UPDATE_WORKSPACE_MEMBER')
    expect(routeSource).toContain('propose_delete_user_account')
    expect(routeSource).not.toContain('propose_create_workspace_member')
    expect(routeSource).not.toContain('propose_update_workspace_member')
    expect(routeSource).not.toContain('propose_raw_sql')
    expect(routeSource).not.toContain('execute_sql')
  })

  it('guards infrastructure health with the standalone admin session', () => {
    const healthSource = readFileSync(path.join(process.cwd(), 'app/api/admin/health/route.ts'), 'utf8')
    expect(healthSource).toContain('isAdminAuthed')
    expect(healthSource).toContain("{ error: 'UNAUTHORIZED' }")
  })
})

describe('platform settings migration coverage', () => {
  it('ships every runtime setting and the admin audit table in a deployable migration', () => {
    const schema = readFileSync(path.join(process.cwd(), 'prisma/schema.prisma'), 'utf8')
    const migration = readFileSync(
      path.join(process.cwd(), 'prisma/migrations/20260713223000_platform_commercial_settings_admin_audit/migration.sql'),
      'utf8',
    )
    for (const field of ['sttModel', 'ttsModel', 'providerSort', 'zeroDataRetention', 'replyPricesIRR', 'planConfig', 'financeUsdToIRR']) {
      expect(schema).toContain(field)
      expect(migration).toContain(`"${field}"`)
    }
    expect(schema).toContain('model AdminAuditLog')
    expect(migration).toContain('CREATE TABLE IF NOT EXISTS "AdminAuditLog"')
  })

  it('persists admin Vigento history and keeps its model independently configurable', () => {
    const schema = readFileSync(path.join(process.cwd(), 'prisma/schema.prisma'), 'utf8')
    const migration = readFileSync(
      path.join(process.cwd(), 'prisma/migrations/20260716143000_admin_vigento_chat_and_model/migration.sql'),
      'utf8',
    )
    const route = readFileSync(path.join(process.cwd(), 'app/api/admin/vigento/route.ts'), 'utf8')

    expect(schema).toContain('model AdminVigentoMessage')
    expect(schema).toContain('vigentoModel')
    expect(migration).toContain('CREATE TABLE "AdminVigentoMessage"')
    expect(migration).toContain('ADD COLUMN "vigentoModel"')
    expect(route).toContain('config.vigentoModel')
    expect(route).toContain('always use find_user')
  })
})

describe('admin control-center regressions', () => {
  it('matches the user dashboard shell while keeping tab content narrower than the global header', () => {
    const layout = readFileSync(path.join(process.cwd(), 'app/(app)/admin/(dash)/layout.tsx'), 'utf8')
    const nav = readFileSync(path.join(process.cwd(), 'app/(app)/admin/(dash)/admin-nav.tsx'), 'utf8')
    const ui = readFileSync(path.join(process.cwd(), 'app/(app)/admin/(dash)/ui.tsx'), 'utf8')

    // The user panel's rail, in ink (app/panel.css .rail / .rail-ink).
    expect(nav).toContain('className="rail rail-ink hidden md:flex"')
    expect(nav).toContain('className="rail-link"')
    expect(nav).toContain('Vigento AI')
    expect(layout).toContain('<AdminRail')
    // The user panel's top bar and phone header, and its content inset.
    const header = readFileSync(path.join(process.cwd(), 'app/(app)/admin/(dash)/admin-header.tsx'), 'utf8')
    expect(layout).toContain('<AdminHeader')
    expect(header).toContain('topbar dashboard-shell-content hidden md:flex')
    expect(header).toContain('mhead md:hidden')
    expect(layout).toContain('dashboard-shell-content')
    expect(layout).toContain('<div className="dashboard-main">')
    // The panel's design system is on (light only) for the console.
    expect(layout).toContain('<ThemeScope theme="light" force />')
    // Admin and dashboard share one page header (title bar + inline back).
    expect(ui).toContain('<DashboardPageHeader')
  })

  it('opens a read-only allow-listed Prisma explorer', () => {
    const explorer = readFileSync(path.join(process.cwd(), 'lib/admin/database-explorer.ts'), 'utf8')
    const page = readFileSync(path.join(process.cwd(), 'app/(app)/admin/(dash)/database/page.tsx'), 'utf8')

    expect(explorer).toContain('DATABASE_MODELS')
    expect(explorer).toContain('SENSITIVE_FIELD')
    expect(explorer).toContain('SELECT * FROM')
    expect(explorer).not.toContain('$executeRaw')
    expect(page).toContain('فقط‌خواندنی')
    expect(page).not.toContain('<textarea')
  })

  it('connects Redis before BullMQ creates the queue', () => {
    const health = readFileSync(path.join(process.cwd(), 'app/api/admin/health/route.ts'), 'utf8')
    const post = health.slice(health.indexOf('export async function POST'))

    expect(post.indexOf('connection.connect()')).toBeGreaterThan(-1)
    expect(post.indexOf('new Queue(queueName')).toBeGreaterThan(post.indexOf('connection.connect()'))
  })

  it('keeps the Vigento conversation aligned and removes the report cards', () => {
    const page = readFileSync(path.join(process.cwd(), 'app/(app)/admin/(dash)/vigento/page.tsx'), 'utf8')
    const chatSource = readFileSync(path.join(process.cwd(), 'components/vigento/vigento-chat.tsx'), 'utf8')

    expect(page).not.toContain('<PageHeader')
    expect(page).not.toContain('<StatCard')
    expect(page).toContain('<VigentoAdminChat')
    // The owner's messages sit on the right (the start side in RTL), answers full width.
    expect(chatSource).toContain("const userSide = fa ? 'justify-start' : 'justify-end'")
    expect(chatSource).toContain('overflow-y-auto')
  })
})
