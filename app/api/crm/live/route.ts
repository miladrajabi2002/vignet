import { NextResponse } from 'next/server'
import { getCurrentUser } from '@/lib/session'
import { prisma } from '@/lib/prisma'
import { contactLiveVersion, conversationLiveVersion, LATEST_INSIGHT_ORDER } from '@/lib/crm/live-version'
import { contactPageLiveVersion } from '@/lib/crm/contact-live'
import { readWorkspaceCustomerTyping } from '@/lib/conversations/typing'
import { PAGE_LIVE_RESOURCES, pageLiveVersion, type PageLiveResource } from '@/lib/live/page-version'

type LiveResource = 'conversations' | 'contacts' | 'contact' | PageLiveResource

/**
 * A deliberately tiny change detector for the CRM list pages. It returns only
 * the newest workspace-owned entity version; the browser refreshes the server
 * page when this value changes and never downloads a duplicate list payload.
 */
export async function GET(request: Request) {
  const user = await getCurrentUser()
  if (!user)
    return NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401 })

  const resource = new URL(request.url).searchParams.get(
    'resource',
  ) as LiveResource | null
  if (resource && (PAGE_LIVE_RESOURCES as readonly string[]).includes(resource)) {
    return NextResponse.json(
      { version: await pageLiveVersion(resource as PageLiveResource, user.workspaceId) },
      { headers: { 'Cache-Control': 'private, no-store, max-age=0' } },
    )
  }
  if (resource === 'contact') {
    const id = new URL(request.url).searchParams.get('id')
    const version = id ? await contactPageLiveVersion(user.workspaceId, id) : null
    if (version === null) return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 })
    return NextResponse.json(
      { version },
      { headers: { 'Cache-Control': 'private, no-store, max-age=0' } },
    )
  }
  if (resource !== 'conversations' && resource !== 'contacts') {
    return NextResponse.json({ error: 'INVALID_RESOURCE' }, { status: 400 })
  }

  const latestInsight = () =>
    prisma.conversationSalesInsight.findFirst({
      where: { workspaceId: user.workspaceId },
      orderBy: LATEST_INSIGHT_ORDER,
      select: { id: true, updatedAt: true },
    })

  let version: string
  if (resource === 'conversations') {
    const [count, latestConversation, latestContact, insight] = await Promise.all([
      prisma.conversation.count({ where: { workspaceId: user.workspaceId } }),
      prisma.conversation.findFirst({
        where: { workspaceId: user.workspaceId },
        orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
        select: { id: true, updatedAt: true },
      }),
      prisma.contact.findFirst({
        where: { workspaceId: user.workspaceId },
        orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
        select: { id: true, updatedAt: true },
      }),
      latestInsight(),
    ])
    version = conversationLiveVersion({ count, latestConversation, latestContact, latestInsight: insight })
  } else {
    const [count, latest, insight] = await Promise.all([
      prisma.contact.count({ where: { workspaceId: user.workspaceId } }),
      prisma.contact.findFirst({
        where: { workspaceId: user.workspaceId },
        orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
        select: { id: true, updatedAt: true },
      }),
      latestInsight(),
    ])
    version = contactLiveVersion({ count, latest, latestInsight: insight })
  }

  // The inbox rows show «در حال نوشتن…» for web visitors typing right now.
  const typing = resource === 'conversations' ? await readWorkspaceCustomerTyping(user.workspaceId) : undefined
  return NextResponse.json(
    { version, ...(typing ? { typing } : {}) },
    { headers: { 'Cache-Control': 'private, no-store, max-age=0' } },
  )
}
