import { getTranslations } from 'next-intl/server'
import { requireUser } from '@/lib/session'
import { prisma } from '@/lib/prisma'
import { CategoryTree } from '@/components/products/category-tree'
import { FolderTree } from '@/components/ui/icons'
import { PageHeader } from '@/components/dashboard/page-header'
import { dashboardTitle } from '@/lib/dashboard/page-title'

export const generateMetadata = dashboardTitle('دسته‌های محصول', 'Product categories')

export default async function CategoriesPage() {
  const user = await requireUser()
  const t = await getTranslations('products')

  const categories = await prisma.productCategory.findMany({
    where: { workspaceId: user.workspaceId },
    orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
    include: { _count: { select: { products: { where: { deletedAt: null } } } } },
  })

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <PageHeader
        icon={FolderTree}
        title={t('categories.title')}
        subtitle="محصولات را دسته‌بندی کنید تا ایجنت در گفتگو دقیق‌تر پیدا و پیشنهادشان کند."
        back={{ href: '/products', label: t('title') }}
      />
      <CategoryTree
        categories={categories.map((c) => ({
          id: c.id,
          name: c.name,
          parentId: c.parentId,
          products: c._count.products,
        }))}
      />
    </div>
  )
}
