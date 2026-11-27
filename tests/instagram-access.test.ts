import { createElement } from 'react'
import { jsx } from 'react/jsx-runtime'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  requestFindMany: vi.fn(),
  requestFindUnique: vi.fn(),
  requestCreateMany: vi.fn(),
  requestUpdateMany: vi.fn(),
  channelFindFirst: vi.fn(),
  workspaceFindUnique: vi.fn(),
  workspaceUpdate: vi.fn(),
  userFindUnique: vi.fn(),
  notifyOps: vi.fn(),
  notifyWorkspace: vi.fn(),
  isAdminAuthed: vi.fn(),
  auditCreate: vi.fn(),
  getCurrentUser: vi.fn(),
  rateLimit: vi.fn(),
}))

vi.mock('@/lib/prisma', () => {
  const db = {
    instagramAccessRequest: { findMany: mocks.requestFindMany, findUnique: mocks.requestFindUnique, createMany: mocks.requestCreateMany, updateMany: mocks.requestUpdateMany },
    agentChannel: { findFirst: mocks.channelFindFirst },
    workspace: { findUnique: mocks.workspaceFindUnique, update: mocks.workspaceUpdate },
    user: { findUnique: mocks.userFindUnique },
    adminAuditLog: { create: mocks.auditCreate },
  }
  return { prisma: { ...db, $transaction: (operation: (tx: typeof db) => unknown) => operation(db) } }
})
vi.mock('@/lib/email/resend', () => ({ notifyOps: mocks.notifyOps }))
vi.mock('@/lib/notifications/create', () => ({ notifyWorkspace: mocks.notifyWorkspace }))
vi.mock('@/lib/errors/capture', () => ({ captureError: vi.fn() }))
vi.mock('@/lib/admin/owner', () => ({ ADMIN_OWNER_PHONE: '+989120000000' }))
vi.mock('@/lib/admin/auth', () => ({ ADMIN_OWNER_PHONE: '+989120000000', isAdminAuthed: mocks.isAdminAuthed }))
vi.mock('@/lib/session', () => ({ getCurrentUser: mocks.getCurrentUser }))
vi.mock('@/lib/ratelimit', () => ({ rateLimit: mocks.rateLimit }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }))
vi.mock('next-intl', () => ({ useLocale: () => 'fa' }))

import { instagramConnectAllowed, readInstagramAccess, reviewInstagramAccessRequest, submitInstagramAccessRequest } from '@/lib/instagram/access'
import { cleanInstagramHandle } from '@/lib/instagram/access-shared'
import AdminInstagramPage from '@/app/(app)/admin/(dash)/instagram/page'
import { POST as adminPost } from '@/app/api/admin/instagram-access/[requestId]/route'
import { POST as userPost } from '@/app/api/instagram/access/route'
import { InstagramRequestActions } from '@/components/admin/instagram-request-actions'
import { InstagramAccessGate } from '@/components/channels/instagram-access-gate'
import { InstagramConnectFlow } from '@/components/channels/instagram-connect-wizard'

const owner = { name: 'مالک', phone: '+989121112233' }
const requestedAt = new Date('2026-11-20T09:00:00Z')
const review = { id: 'r1', username: 'shop', requestedAt }
const pendingRequest = { ...review, status: 'PENDING', workspaceId: 'ws', workspace: { onboardingCompleted: true } }

beforeEach(() => {
  vi.resetAllMocks()
  delete process.env.INSTAGRAM_ACCESS_APPROVAL
  mocks.channelFindFirst.mockResolvedValue(null)
  mocks.workspaceFindUnique.mockResolvedValue({ name: 'فروشگاه', businessType: null, businessProfile: null, onboardingCompleted: true })
  mocks.notifyOps.mockResolvedValue(undefined)
  mocks.userFindUnique.mockResolvedValue({ workspaceId: 'admin-ws' })
  mocks.requestCreateMany.mockResolvedValue({ count: 0 })
  mocks.requestUpdateMany.mockResolvedValue({ count: 1 })
  mocks.isAdminAuthed.mockResolvedValue(true)
  mocks.auditCreate.mockResolvedValue(undefined)
  mocks.getCurrentUser.mockResolvedValue({ ...owner, workspaceId: 'ws' })
  mocks.rateLimit.mockResolvedValue(true)
})

describe('readInstagramAccess', () => {
  it('is closed until a request is approved', async () => {
    mocks.requestFindUnique.mockResolvedValue(null)
    expect(await readInstagramAccess('ws')).toEqual({ status: 'none', username: null })
    mocks.requestFindUnique.mockResolvedValue({ username: 'shop', status: 'PENDING' })
    expect(await readInstagramAccess('ws')).toEqual({ status: 'pending', username: 'shop' })
    mocks.requestFindUnique.mockResolvedValue({ username: 'shop', status: 'APPROVED' })
    expect(await readInstagramAccess('ws')).toEqual({ status: 'approved', username: 'shop' })
  })

  it('lets a workspace with an Instagram channel reconnect without a request', async () => {
    mocks.requestFindUnique.mockResolvedValue(null)
    mocks.channelFindFirst.mockResolvedValue({ id: 'ch' })
    expect((await readInstagramAccess('ws')).status).toBe('approved')
  })

  it('opens for everyone when the gate is switched off', async () => {
    process.env.INSTAGRAM_ACCESS_APPROVAL = 'off'
    mocks.requestFindUnique.mockResolvedValue(null)
    expect((await readInstagramAccess('ws')).status).toBe('approved')
  })

  it('asks for correction and keeps the connection closed until review', async () => {
    mocks.requestFindUnique.mockResolvedValue({ username: 'shop', status: 'NEEDS_CORRECTION' })
    expect(await readInstagramAccess('ws')).toEqual({ status: 'needs_correction', username: 'shop' })
    expect(await instagramConnectAllowed('ws')).toBe(false)
    process.env.INSTAGRAM_ACCESS_APPROVAL = 'off'
    expect(await instagramConnectAllowed('ws')).toBe(true)
  })
})

describe('submitInstagramAccessRequest', () => {
  it('records a new page and tells the platform owner once', async () => {
    mocks.requestCreateMany.mockResolvedValue({ count: 1 })
    mocks.requestFindUnique.mockResolvedValue({ username: 'shop', status: 'PENDING' })
    const result = await submitInstagramAccessRequest({ workspaceId: 'ws', username: 'Shop', owner })
    expect(result.changed).toBe(true)
    expect(result.access).toEqual({ status: 'pending', username: 'shop' })
    expect(mocks.requestCreateMany).toHaveBeenCalledWith({
      data: { workspaceId: 'ws', username: 'shop', requestedAt: expect.any(Date) },
      skipDuplicates: true,
    })
    expect(mocks.requestUpdateMany).not.toHaveBeenCalled()
    expect(mocks.notifyOps).toHaveBeenCalledTimes(1)
    expect(mocks.notifyWorkspace).toHaveBeenCalledWith(expect.objectContaining({ workspaceId: 'admin-ws', link: '/admin/instagram' }))
  })

  it('changes nothing when the same page is sent again (an approval stays)', async () => {
    mocks.requestFindUnique.mockResolvedValue({ username: 'shop', status: 'APPROVED' })
    mocks.requestUpdateMany.mockResolvedValue({ count: 0 })
    const result = await submitInstagramAccessRequest({ workspaceId: 'ws', username: 'shop', owner })
    expect(result.changed).toBe(false)
    expect(result.access.status).toBe('approved')
    expect(mocks.notifyOps).not.toHaveBeenCalled()
    expect(mocks.notifyWorkspace).not.toHaveBeenCalled()
  })

  it('sends a changed page back to pending', async () => {
    mocks.requestFindUnique.mockResolvedValue({ username: 'new', status: 'PENDING' })
    const result = await submitInstagramAccessRequest({ workspaceId: 'ws', username: 'new', owner })
    expect(result.changed).toBe(true)
    expect(result.access.status).toBe('pending')
    expect(mocks.requestUpdateMany).toHaveBeenCalledWith({
      where: { workspaceId: 'ws', username: { not: 'new' } },
      data: { username: 'new', status: 'PENDING', requestedAt: expect.any(Date), approvedAt: null },
    })
  })
})

describe('reviewInstagramAccessRequest', () => {
  it('tells the workspace once, even on a double press', async () => {
    mocks.requestFindUnique.mockResolvedValue(pendingRequest)
    expect(await reviewInstagramAccessRequest({ ...review, action: 'approve' })).toEqual({ outcome: 'changed', workspaceId: 'ws', username: 'shop' })
    expect(mocks.notifyWorkspace).toHaveBeenCalledWith(expect.objectContaining({ workspaceId: 'ws', type: 'SYSTEM', link: '/instagram' }))

    mocks.requestUpdateMany.mockResolvedValue({ count: 0 })
    mocks.requestFindUnique.mockResolvedValueOnce(pendingRequest).mockResolvedValueOnce({ id: 'r1' })
    expect(await reviewInstagramAccessRequest({ ...review, action: 'approve' })).toEqual({ outcome: 'unchanged', workspaceId: 'ws', username: 'shop' })
    expect(mocks.notifyWorkspace).toHaveBeenCalledTimes(1)
  })

  it('approves nothing when the owner changed the page after the admin opened the list', async () => {
    mocks.requestFindUnique.mockResolvedValue({ ...pendingRequest, username: 'newpage' })
    expect(await reviewInstagramAccessRequest({ ...review, action: 'approve' })).toEqual({ outcome: 'stale', workspaceId: 'ws', username: 'newpage' })
    expect(mocks.requestUpdateMany).not.toHaveBeenCalled()
    expect(mocks.notifyWorkspace).not.toHaveBeenCalled()
  })

  it('sends an owner still in setup back to setup', async () => {
    mocks.requestFindUnique.mockResolvedValue({ ...pendingRequest, workspace: { onboardingCompleted: false } })
    await reviewInstagramAccessRequest({ ...review, action: 'approve' })
    expect(mocks.notifyWorkspace).toHaveBeenCalledWith(expect.objectContaining({ link: '/onboarding' }))
  })

  it('rejects a stale review of a new submission with the same username', async () => {
    mocks.requestFindUnique.mockResolvedValue({ ...pendingRequest, requestedAt: new Date('2026-11-22T09:00:00Z') })
    expect(await reviewInstagramAccessRequest({ ...review, action: 'request_correction' })).toMatchObject({ outcome: 'stale' })
    expect(mocks.requestUpdateMany).not.toHaveBeenCalled()
  })
})

describe('Instagram access correction through the API', () => {
  const params = Promise.resolve({ requestId: 'r1' })
  const adminRequest = (action: string, username = review.username, date = review.requestedAt) => new Request('http://localhost/api/admin/instagram-access/r1', {
    method: 'POST',
    body: JSON.stringify({ username, requestedAt: date.toISOString(), action }),
  })
  const userRequest = (username: string) => new Request('http://localhost/api/instagram/access', {
    method: 'POST',
    body: JSON.stringify({ username }),
  })

  it('notifies the owner, requires a different username, and accepts the correction for review', async () => {
    let row = { ...pendingRequest }
    mocks.requestFindUnique.mockImplementation(async () => row)
    mocks.requestUpdateMany.mockImplementation(async ({ data }) => {
      row = { ...row, ...data }
      return { count: 1 }
    })

    expect((await adminPost(adminRequest('request_correction'), { params })).status).toBe(200)
    expect(row.status).toBe('NEEDS_CORRECTION')
    expect(mocks.requestUpdateMany).toHaveBeenCalledWith({
      where: { ...review, status: 'PENDING' },
      data: { status: 'NEEDS_CORRECTION', approvedAt: null },
    })
    expect(mocks.notifyWorkspace).toHaveBeenCalledWith(expect.objectContaining({ workspaceId: 'ws', link: '/instagram' }))
    expect(mocks.auditCreate).toHaveBeenCalledWith({ data: expect.objectContaining({ action: 'INSTAGRAM_ACCESS_CORRECTION_REQUESTED', targetId: 'ws' }) })

    expect((await adminPost(adminRequest('request_correction'), { params })).status).toBe(200)
    expect((await adminPost(adminRequest('approve'), { params })).status).toBe(409)
    expect(mocks.notifyWorkspace).toHaveBeenCalledTimes(1)
    expect(mocks.auditCreate).toHaveBeenCalledTimes(1)

    const sameUsername = await userPost(userRequest('https://instagram.com/SHOP/'))
    expect(sameUsername.status).toBe(400)
    expect(await sameUsername.json()).toEqual({ error: 'SAME_USERNAME' })
    expect(mocks.rateLimit).not.toHaveBeenCalled()

    const corrected = await userPost(userRequest('@correct.shop'))
    expect(corrected.status).toBe(200)
    expect((await corrected.json()).access).toEqual({ status: 'pending', username: 'correct.shop' })
    expect(mocks.notifyWorkspace).toHaveBeenLastCalledWith(expect.objectContaining({ workspaceId: 'admin-ws', link: '/admin/instagram' }))

    expect((await adminPost(adminRequest('approve', row.username, row.requestedAt), { params })).status).toBe(200)
    expect(await readInstagramAccess('ws')).toEqual({ status: 'approved', username: 'correct.shop' })
  })

  it('requires an admin session to request a correction', async () => {
    mocks.isAdminAuthed.mockResolvedValue(false)
    expect((await adminPost(adminRequest('request_correction'), { params })).status).toBe(401)
    expect(mocks.requestUpdateMany).not.toHaveBeenCalled()
  })
})

describe('Instagram access screens', () => {
  it.each([
    { channels: [{ config: { botUsername: 'SHOP' } }], badge: 'متصل شده' },
    { channels: [{ config: { botUsername: 'other.shop' } }], badge: 'ثبت شد' },
    { channels: [], badge: 'ثبت شد' },
  ])('shows $badge for an approved page with $channels', async ({ channels, badge }) => {
    const approved = {
      ...review,
      status: 'APPROVED',
      approvedAt: requestedAt,
      workspace: { name: 'فروشگاه', onboardingCompleted: true, agents: [{ channels }] },
    }
    mocks.requestFindMany.mockResolvedValueOnce([]).mockResolvedValueOnce([]).mockResolvedValueOnce([approved])

    const html = renderToStaticMarkup(await AdminInstagramPage())
    const row = html.match(/@shop<\/bdi>.*?<\/li>/s)?.[0]
    expect(row).toContain(`>${badge}</span>`)
    expect(mocks.requestFindMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { status: 'APPROVED' },
      select: expect.objectContaining({
        workspace: { select: expect.objectContaining({
          agents: { select: { channels: { where: { type: 'INSTAGRAM', active: true }, select: { config: true } } } },
        }) },
      }),
    }))
  })

  it('offers both review actions in the admin panel', () => {
    const html = renderToStaticMarkup(createElement(InstagramRequestActions, {
      requestId: review.id,
      username: review.username,
      requestedAt: review.requestedAt.toISOString(),
    }))
    expect(html).toContain('ثبت شد')
    expect(html).toContain('پیج اشتباه است')
  })

  it('shows an empty correction form and hides the connection action', () => {
    const html = renderToStaticMarkup(jsx(InstagramAccessGate, {
      initialAccess: { status: 'needs_correction', username: 'wrong.shop' },
      children: 'Connect Instagram',
    }))
    expect(html).toContain('نام کاربری پیج را اصلاح کنید')
    expect(html).toContain('ارسال برای بررسی')
    expect(html).toMatch(/<input[^>]*value=""/)
    expect(html).not.toContain('wrong.shop')
    expect(html).not.toContain('Connect Instagram')
  })

  it.each([
    { guide: 'tester' as const, inviteShown: true },
    { guide: 'standard' as const, inviteShown: false },
  ])('shows the Instagram tab’s $guide guide and connect action together', ({ guide, inviteShown }) => {
    const html = renderToStaticMarkup(jsx(InstagramAccessGate, {
      initialAccess: { status: 'approved', username: 'shop' },
      connectionGuide: guide,
      children: createElement(InstagramConnectFlow, { agentId: 'agent-1', returnTo: '/instagram', inlineActions: true }),
    }))
    expect(html).toContain('حساب اینستاگرامتان را حرفه‌ای کنید')
    expect(html).toContain('Chrome')
    expect(html).toContain('VPN را روشن کنید')
    expect(html.includes('Tester invites')).toBe(inviteShown)
    expect(html).toContain('>اتصال</button>')
    expect(html).not.toContain('بدون ساخت اپ متا')
    expect(html).not.toContain('بررسی شرایط و اتصال')
    expect(html.match(/<section\b/g)).toHaveLength(1)
  })
})

describe('cleanInstagramHandle', () => {
  it('takes «@page» and profile links', () => {
    expect(cleanInstagramHandle(' @my.shop ')).toBe('my.shop')
    expect(cleanInstagramHandle('https://www.instagram.com/my_shop/?hl=en')).toBe('my_shop')
  })
})
