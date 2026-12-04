import { getTranslations } from 'next-intl/server'
import { requireUser } from '@/lib/session'
import { prisma } from '@/lib/prisma'
import { ProductForm } from '@/components/products/product-form'
import { PageHeader } from '@/components/dashboard/page-header'
import { Package } from '@/components/ui/icons'
import { dashboardTitle } from '@/lib/dashboard/page-title'

export const generateMetadata = dashboardTitle('افزودن محصول', 'New product')

export default async function NewProductPage({
  searchParams,
}: {
  searchParams: Promise<{ onboarding?: string }>
}) {
  const user = await requireUser()
  const t = await getTranslations('products')
  const query = await searchParams
  const onboardingMode = query.onboarding === '1'

  const categories = await prisma.productCategory.findMany({
    where: { workspaceId: user.workspaceId },
    orderBy: { sortOrder: 'asc' },
    select: { id: true, name: true },
  })

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      {onboardingMode ? (
        <div className="spatial-surface flex items-center gap-3 rounded-card p-4">
          <span className="grid h-10 w-10 place-items-center rounded-2xl bg-black text-white shadow-[var(--shadow-control)]"><Package className="h-4 w-4" /></span>
          <div>
            <p className="text-[12px] font-bold text-[var(--text-muted)]">{t('onboardingStep')}</p>
            <h1 className="mt-1 text-lg font-bold text-[var(--text-primary)]">{t('onboardingTitle')}</h1>
            <p className="mt-1 text-xs text-[var(--text-muted)]">{t('onboardingHint')}</p>
          </div>
        </div>
      ) : <PageHeader icon={Package} title={t('new')} back={{ href: '/products', label: t('title') }} />}
      <ProductForm mode="create" categories={categories} returnTo={onboardingMode ? '/onboarding' : undefined} />
    </div>
  )
}
