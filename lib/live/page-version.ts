import { prisma } from '@/lib/prisma'

/**
 * Change detectors for the dashboard pages that refresh themselves (no
 * pull-to-refresh): orders, payments, appointments and the overview. Each
 * returns a short string built from row counts and the newest change stamp;
 * the browser polls /api/crm/live?resource=… and refreshes the server page
 * only when the string differs. Every query is workspace-scoped and reads one
 * row or one count, so an idle poll stays cheap.
 */
export type PageLiveResource = 'orders' | 'payments' | 'appointments' | 'overview'

export const PAGE_LIVE_RESOURCES: readonly PageLiveResource[] = ['orders', 'payments', 'appointments', 'overview']

const stamp = (row: { id: string; at: Date | null } | null) => (row ? `${row.at?.toISOString() ?? 'n'}~${row.id}` : 'empty')

async function ordersPart(workspaceId: string) {
  const [orderCount, newestOrder, changedOrder] = await Promise.all([
    prisma.storeOrder.count({ where: { workspaceId } }),
    prisma.storeOrder.findFirst({ where: { workspaceId }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], select: { id: true, createdAt: true } }),
    prisma.storeOrder.findFirst({ where: { workspaceId, updatedAt: { not: null } }, orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }], select: { id: true, updatedAt: true } }),
  ])
  return [
    orderCount,
    stamp(newestOrder && { id: newestOrder.id, at: newestOrder.createdAt }),
    stamp(changedOrder && { id: changedOrder.id, at: changedOrder.updatedAt }),
  ].join('|')
}

async function paymentsPart(workspaceId: string) {
  const [count, latest] = await Promise.all([
    prisma.cardPayment.count({ where: { workspaceId } }),
    prisma.cardPayment.findFirst({ where: { workspaceId }, orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }], select: { id: true, updatedAt: true } }),
  ])
  return `${count}|${stamp(latest && { id: latest.id, at: latest.updatedAt })}`
}

async function appointmentsPart(workspaceId: string) {
  const [count, latest] = await Promise.all([
    prisma.appointment.count({ where: { workspaceId } }),
    prisma.appointment.findFirst({ where: { workspaceId }, orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }], select: { id: true, updatedAt: true } }),
  ])
  return `${count}|${stamp(latest && { id: latest.id, at: latest.updatedAt })}`
}

async function conversationsPart(workspaceId: string) {
  const [count, latest] = await Promise.all([
    prisma.conversation.count({ where: { workspaceId } }),
    prisma.conversation.findFirst({ where: { workspaceId }, orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }], select: { id: true, updatedAt: true } }),
  ])
  return `${count}|${stamp(latest && { id: latest.id, at: latest.updatedAt })}`
}

export async function pageLiveVersion(resource: PageLiveResource, workspaceId: string): Promise<string> {
  switch (resource) {
    case 'orders': {
      // Gateway orders are paid card payments, listed beside store orders.
      const [orders, payments] = await Promise.all([ordersPart(workspaceId), paymentsPart(workspaceId)])
      return `${orders}#${payments}`
    }
    case 'payments':
      return paymentsPart(workspaceId)
    case 'appointments':
      return appointmentsPart(workspaceId)
    case 'overview': {
      const parts = await Promise.all([
        conversationsPart(workspaceId),
        ordersPart(workspaceId),
        paymentsPart(workspaceId),
        appointmentsPart(workspaceId),
      ])
      return parts.join('#')
    }
  }
}
