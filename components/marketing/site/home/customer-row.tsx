import { prisma } from '@/lib/prisma'
import { CustomerRowView, type CustomerCard } from '@/components/marketing/site/home/customer-row-view'

/**
 * H-9: customers under the hero — only those switched on in the admin panel
 * who gave their consent, and only once there are at least three of them.
 */
export async function CustomerRow({ locale }: { locale: 'fa' | 'en' }) {
  const customers: CustomerCard[] = await prisma.showcaseEntry.findMany({
    where: { active: true, consent: { not: null } },
    orderBy: [{ featured: 'desc' }, { sortOrder: 'asc' }, { createdAt: 'asc' }],
    take: 8,
    select: { id: true, name: true, handle: true, url: true, imageUrl: true, metricValue: true, metricLabel: true },
  }).catch(() => [])
  return <CustomerRowView customers={customers} locale={locale} />
}
