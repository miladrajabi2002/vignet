import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

const mocks = vi.hoisted(() => ({
  getCurrentUser: vi.fn(),
  findWorkspace: vi.fn(),
  updateWorkspace: vi.fn(),
  createNotification: vi.fn(),
  dispatchNotification: vi.fn(),
  findSubscriptions: vi.fn(),
}))

vi.mock('@/lib/session', () => ({ getCurrentUser: mocks.getCurrentUser }))
vi.mock('@/lib/prisma', () => ({
  prisma: {
    workspace: { findUnique: mocks.findWorkspace, update: mocks.updateWorkspace },
    notification: { create: mocks.createNotification },
    pushSubscription: { findMany: mocks.findSubscriptions },
  },
}))
vi.mock('@/lib/queue/jobs', () => ({ dispatchNotification: mocks.dispatchNotification }))
vi.mock('web-push', () => ({ default: { setVapidDetails: vi.fn() } }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }))
vi.mock('next-intl', () => ({ useLocale: () => 'fa' }))

import { PATCH } from '@/app/api/workspace/notification-settings/route'
import { NotificationSettings } from '@/components/settings/notification-settings'
import { notifyWorkspace } from '@/lib/notifications/create'
import { notificationPreferenceSelect } from '@/lib/notifications/preferences'
import { sendWorkspacePush } from '@/lib/notifications/web-push'

const workspaceId = 'workspace-1'

function request(body: Record<string, unknown>) {
  return new Request('http://localhost/api/workspace/notification-settings', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.stubEnv('VAPID_PUBLIC_KEY', 'public')
  vi.stubEnv('VAPID_PRIVATE_KEY', 'private')
  mocks.getCurrentUser.mockResolvedValue({ workspaceId })
  mocks.findWorkspace.mockResolvedValue(notificationPreferenceSelect)
  mocks.findSubscriptions.mockResolvedValue([])
})

afterEach(() => vi.unstubAllEnvs())

describe('workspace notification preferences', () => {
  it('renders a switch for every topic with its saved state', () => {
    const markup = renderToStaticMarkup(createElement(NotificationSettings, {
      fa: true,
      devices: [],
      pushConfigured: true,
      preferences: { ...notificationPreferenceSelect, orderNotifications: false },
    }))
    const switches = markup.match(/<button[^>]*role="switch"[^>]*>.*?<\/button>/g) ?? []

    expect(switches).toHaveLength(8)
    expect(switches.filter((button) => button.includes('aria-checked="false"'))).toEqual([
      expect.stringContaining('سفارش و پیش‌سفارش'),
    ])
  })

  it('updates only the selected preference on the current workspace', async () => {
    const response = await PATCH(request({ preference: 'orderNotifications', enabled: false, workspaceId: 'another-workspace' }))

    expect(response.status).toBe(200)
    expect(mocks.updateWorkspace).toHaveBeenCalledWith({
      where: { id: workspaceId },
      data: { orderNotifications: false },
      select: { id: true },
    })
  })

  it('rejects an unknown preference and a non-boolean value', async () => {
    expect((await PATCH(request({ preference: 'name', enabled: false }))).status).toBe(400)
    expect((await PATCH(request({ preference: 'orderNotifications', enabled: 'false' }))).status).toBe(400)
    expect(mocks.updateWorkspace).not.toHaveBeenCalled()
  })

  it('keeps orders independent from handoff alerts even if they share a notification type', async () => {
    mocks.findWorkspace.mockResolvedValue({ ...notificationPreferenceSelect, handoffNotifications: false })

    await notifyWorkspace({ workspaceId, type: 'HANDOFF', title: 'Handoff' })
    await notifyWorkspace({ workspaceId, type: 'HANDOFF', preference: 'orderNotifications', title: 'Pre-order' })

    expect(mocks.createNotification).toHaveBeenCalledOnce()
    expect(mocks.createNotification).toHaveBeenCalledWith({ data: expect.objectContaining({ title: 'Pre-order' }) })
    expect(mocks.dispatchNotification).toHaveBeenCalledOnce()
    expect(mocks.dispatchNotification).toHaveBeenCalledWith(expect.objectContaining({
      kind: 'push', preference: 'orderNotifications', title: 'Pre-order',
    }))
  })

  it('mutes workspace delivery while still sending the platform monitoring email', async () => {
    mocks.findWorkspace.mockResolvedValue({ ...notificationPreferenceSelect, connectionNotifications: false })
    await notifyWorkspace({ workspaceId, type: 'CHANNEL_DOWN', title: 'Offline', opsEmail: true })

    expect(mocks.createNotification).not.toHaveBeenCalled()
    expect(mocks.dispatchNotification).toHaveBeenCalledExactlyOnceWith({ kind: 'ops', subject: 'Offline', body: 'Offline' })
  })

  it('only selects push devices whose workspace still has the queued preference enabled', async () => {
    const result = await sendWorkspacePush({ workspaceId, type: 'SYSTEM', title: 'Payment', preference: 'paymentNotifications' })

    expect(mocks.findSubscriptions).toHaveBeenCalledWith(expect.objectContaining({
      where: { workspaceId, workspace: { paymentNotifications: true } },
    }))
    expect(result).toEqual({ sent: 0, removed: 0 })
  })
})
