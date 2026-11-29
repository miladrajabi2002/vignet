import { jsx } from 'react/jsx-runtime'
import { renderToStaticMarkup } from 'react-dom/server'
import { NextIntlClientProvider } from 'next-intl'
import { describe, expect, it, vi } from 'vitest'
import { InstagramReconnectCard } from '@/components/instagram/reconnect-card'
import { MessengerChannel } from '@/components/channels/messenger-channel'
import messages from '@/messages/fa.json'

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }))

const account = {
  agentId: 'agent-1',
  channelId: 'instagram-1',
}

function renderPersian(children: React.ReactNode) {
  return renderToStaticMarkup(jsx(NextIntlClientProvider, {
    locale: 'fa',
    messages: { channels: messages.channels },
    timeZone: 'Asia/Tehran',
    children,
  }))
}

describe('Instagram connection controls', () => {
  it('shows the last message next to the warning, followed by both actions in the Instagram tab', () => {
    const html = renderPersian(jsx(InstagramReconnectCard, {
      ...account,
      username: 'example',
      returnTo: '/instagram',
      lastMessage: { dateTime: '2026-11-27T09:00:00.000Z', label: '۱ ساعت پیش' },
      canDisconnect: true,
      fa: true,
    }))

    expect(html).toContain('آخرین پیام: <time')
    expect(html.indexOf('آخرین پیام:')).toBeGreaterThan(html.indexOf('اتصال این پیج قطع شده است'))
    expect(html.indexOf('اتصال مجدد')).toBeGreaterThan(html.indexOf('آخرین پیام:'))
    expect(html.indexOf('قطع اتصال</button>')).toBeGreaterThan(html.indexOf('اتصال مجدد'))
    expect(html).not.toContain('آخرین پیام دریافتی')
  })

  it('places reconnect below the warning and before the statistics for a stopped account in the connections sheet', () => {
    const html = renderPersian(jsx(MessengerChannel, {
      ...account,
      agentName: 'دستیار',
      type: 'INSTAGRAM',
      label: 'اینستاگرام',
      enabled: true,
      connectionActive: false,
      botUsername: 'example',
      healthStatus: 'down',
      instagramFeedback: 'نتیجهٔ اتصال',
      lastInboundAt: new Date(Date.now() - 3_600_000).toISOString(),
    }))

    expect(html).toContain('نتیجهٔ اتصال')
    expect(html).toContain('این اتصال قطع شده است')
    expect(html).toContain('آخرین پیام دریافتی')
    expect(html.match(/اتصال مجدد<\/button>/g)).toHaveLength(1)
    const reconnectPosition = html.indexOf('اتصال مجدد</button>')
    expect(reconnectPosition).toBeGreaterThan(html.indexOf(messages.channels.igSelectSameAccount))
    expect(reconnectPosition).toBeLessThan(html.indexOf(messages.channels.statWeek))
    expect(html).not.toContain('قطع اتصال</button>')
    expect(html).not.toContain('بررسی شرایط و اتصال')
  })

  it.each(['tester', 'standard'] as const)('shows the %s guide and direct connect action in the connections sheet', (guide) => {
    const html = renderPersian(jsx(MessengerChannel, {
      agentId: account.agentId,
      agentName: 'دستیار',
      type: 'INSTAGRAM',
      label: 'اینستاگرام',
      enabled: false,
      channelId: null,
      botUsername: null,
      instagramAccess: { status: 'approved', username: 'example' },
      instagramConnectionGuide: guide,
    }))

    const actions = html.match(/<section\b[^>]*>[\s\S]*?<\/section>/g)
      ?.find((section) => section.includes('حساب اینستاگرامتان را حرفه‌ای کنید')) ?? ''
    expect(actions).toContain('Chrome')
    expect(actions).toContain('VPN را روشن کنید')
    expect(actions.includes('Tester invites')).toBe(guide === 'tester')
    expect(actions).toContain('>اتصال</button>')
    expect(html).not.toContain('بررسی شرایط و اتصال')
  })
})
