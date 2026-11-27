import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { Connections } from '@/components/dashboard/overview/connections'
import { loadLatestWidgetMessageAt, type OverviewChannel } from '@/lib/dashboard/overview'

const { findFirst } = vi.hoisted(() => ({ findFirst: vi.fn() }))
vi.mock('@/lib/prisma', () => ({ prisma: { message: { findFirst } } }))

const widget: OverviewChannel = {
  id: 'widget',
  type: 'WEB_WIDGET',
  agentId: 'agent',
  health: 'unknown',
  error: null,
  checkedAt: null,
  lastInboundAt: null,
  createdAt: '2026-11-01T10:00:00.000Z',
}

function renderConnections(lastWidgetMessageAt: string | null, channels = [widget]) {
  return renderToStaticMarkup(createElement(Connections, {
    lang: 'fa',
    now: new Date('2026-11-25T10:00:00.000Z'),
    channels,
    lastWidgetMessageAt,
    chatLinks: 0,
    store: null,
    devices: null,
    connectHref: '/agents/agent/channels',
  }))
}

describe('overview connections', () => {
  it('shows the last saved visitor message even when the widget has no inbound timestamp', async () => {
    findFirst.mockResolvedValueOnce({ createdAt: new Date('2026-11-25T09:55:00.000Z') })

    const lastMessageAt = await loadLatestWidgetMessageAt('workspace', ['agent'])

    expect(findFirst).toHaveBeenCalledWith({
      where: {
        role: 'USER',
        conversation: { workspaceId: 'workspace', agentId: { in: ['agent'] }, channel: 'WEB_WIDGET', isPlayground: false, deletedAt: null },
      },
      orderBy: { createdAt: 'desc' },
      select: { createdAt: true },
    })
    expect(renderConnections(lastMessageAt)).toContain('آخرین پیام ۵ دقیقه پیش')
  })

  it('shows that an active widget is connected before its first visitor message', () => {
    expect(renderConnections(null)).toContain('>وصل است<')
    expect(renderConnections(null, [])).not.toContain('>وصل است<')
  })

  it('links WooCommerce to its own page and the All link to integrations', () => {
    const links = renderConnections(null).match(/<a\b[^>]*>[\s\S]*?<\/a>/g) ?? []
    expect(links.find((link) => link.includes('>ووکامرس<'))).toContain('href="/store"')
    expect(links.find((link) => link.includes('>همه<'))).toContain('href="/integrations"')
  })
})
