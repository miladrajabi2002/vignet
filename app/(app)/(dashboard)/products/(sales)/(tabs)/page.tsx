import { LowStockCard } from '@/components/products/low-stock-card'
import { CategoriesSheetButton } from '@/components/products/categories-sheet'
import Link from 'next/link'
import { Fragment } from 'react'
import { cookies } from 'next/headers'
import { getLocale, getTranslations } from 'next-intl/server'
import { Plus, Package } from '@/components/ui/icons'
import type { Prisma } from '@prisma/client'
import { requireUser } from '@/lib/session'
import { prisma } from '@/lib/prisma'
import { ProductGrid, ProductsToolbar } from '@/components/products/product-grid'
import { ProductTable } from '@/components/products/product-table'
import { cn } from '@/lib/utils'
import { Pagination } from '@/components/ui/pagination'
import { PagerRange } from '@/components/ui/pager'
import { DashboardPanel } from '@/components/dashboard/panel'
import { DashboardBarList } from '@/components/dashboard/bar-list'
import { ConversationChart } from '@/components/dashboard/charts/lazy'
import { productsDailyByWorkspace } from '@/lib/dashboard/charts'
import { dateLocaleTag } from '@/lib/localized-date'
import type { WooIntegrationState } from '@/components/products/woo-setup-card'
import { ProductSourceCard, type ProductSource } from '@/components/products/product-source-card'
import { CommerceTabs } from '@/components/products/commerce-tabs'
import { CreateFab } from '@/components/ui/create-fab'
import { loadCommerceAttention } from '@/lib/commerce/attention'
import { BulkDeleteMenu } from '@/components/ui/bulk-delete-menu'
import { PlanLimitNotice, type PlanLimitInfo } from '@/components/billing/plan-limit-notice'
import { checkWorkspaceResourceCreateAllowed } from '@/lib/billing/entitlements'
import { getEffectivePlanDefs } from '@/lib/billing/plans'
import { productPlanLimit, storeCatalogTotal } from '@/lib/integrations/store-catalog-size'
import { searchVariants } from '@/lib/search/persian'
import { LiveEmptyState } from '@/components/ui/live-empty-state'
import { PRODUCTS_VIEW_COOKIE } from '@/lib/products/view-preference'
import { STOCK_FILTER_KEYS, stockFilterWhere, type StockFilter } from '@/lib/products/stock-filter'
import { dashboardTitle } from '@/lib/dashboard/page-title'
import { panelName } from '@/lib/agent/parsers/digits'

export const generateMetadata = dashboardTitle('محصولات', 'Products')

const PAGE_SIZE = 20

export default async function ProductsPage(
  props: {
    searchParams: Promise<{ categories?: string; q?: string; sort?: string; categoryId?: string; stock?: string; page?: string; view?: string }>
  }
) {
  const searchParams = await props.searchParams;
  const user = await requireUser()
  const t = await getTranslations('products')
  const locale = await getLocale()
  const fa = locale === 'en' ? false : true

  const q = searchParams.q?.trim() ?? ''
  const sort = searchParams.sort ?? 'newest'
  const categoryId = searchParams.categoryId ?? ''
  const stock = STOCK_FILTER_KEYS.find((key) => key === searchParams.stock) ?? ''
  // An explicit ?view= wins; otherwise the last view this browser picked.
  const savedView = (await cookies()).get(PRODUCTS_VIEW_COOKIE)?.value
  const view = searchParams.view === 'cards' || searchParams.view === 'table'
    ? searchParams.view
    : savedView === 'cards' ? 'cards' : 'table'
  const page = Math.max(1, Number(searchParams.page) || 1)

  const workspaceStock = await prisma.workspace.findUnique({
    where: { id: user.workspaceId },
    select: { lowStockThreshold: true },
  })
  const lowStockThreshold = workspaceStock?.lowStockThreshold ?? 3

  const orderBy: Prisma.ProductOrderByWithRelationInput =
    sort === 'price_asc'
      ? { price: 'asc' }
      : sort === 'price_desc'
        ? { price: 'desc' }
        : sort === 'queried'
          ? { queryCount: 'desc' }
          : { createdAt: 'desc' }

  const productWhere: Prisma.ProductWhereInput = {
    workspaceId: user.workspaceId,
    ...(categoryId ? { categoryId } : {}),
    ...stockFilterWhere(stock, lowStockThreshold),
    ...(q
      ? {
          AND: [{
            OR: searchVariants(q).flatMap((term): Prisma.ProductWhereInput[] => [
              { name: { contains: term, mode: 'insensitive' } },
              { sku: { contains: term, mode: 'insensitive' } },
            ]),
          }],
        }
      : {}),
  }

  // ── Note: we intentionally do NOT fetch syncLogs / "recent events" here.
  //    The recent-events panel was noisy and duplicated what the WooSetupCard
  //    already shows. Removing it keeps the products page focused on the
  //    catalog itself.
  // Started first so it runs beside the page's own reads.
  const attention = loadCommerceAttention(user.workspaceId)
  const [products, categories, totalProducts, topProductsByQuery, productTrend7, wooIntegrationRaw, productCapacity, planDefs, lowStockCount, trackedStockCount, allCount, inStockCount, outOfStockCount, hiddenCount, catalogTotal] = await Promise.all([
    prisma.product.findMany({
      where: productWhere,
      orderBy,
      include: { category: { select: { name: true } } },
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE + 1, // one extra row signals whether a next page exists
    }),
    prisma.productCategory.findMany({
      where: { workspaceId: user.workspaceId },
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
      select: { id: true, name: true, parentId: true, _count: { select: { products: { where: { deletedAt: null } } } } },
    }),
    prisma.product.count({ where: productWhere }),
    prisma.product.findMany({
      where: { workspaceId: user.workspaceId, queryCount: { gt: 0 } },
      orderBy: { queryCount: 'desc' },
      take: 5,
      select: { name: true, queryCount: true },
    }),
    productsDailyByWorkspace(user.workspaceId, 7),
    prisma.storeIntegration.findFirst({
      where: { workspaceId: user.workspaceId, type: 'WOOCOMMERCE' },
      orderBy: { createdAt: 'desc' },
      // Only fetch the lightweight fields needed for the setup card's status
      // row — we no longer pull the full syncLogs list (recent events are
      // dropped from this page on purpose).
      select: {
        id: true,
        storeUrl: true,
        webhookSecret: true,
        pollIntervalMinutes: true,
        active: true,
        connectedAt: true,
        lastWebhookAt: true,
        lastSyncAt: true,
        lastSyncStatus: true,
        lastSyncError: true,
        _count: { select: { orders: { where: { deletedAt: null } }, syncLogs: true } },
      },
    }),
    checkWorkspaceResourceCreateAllowed(user.workspaceId, 'products'),
    getEffectivePlanDefs(),
    prisma.product.count({ where: { workspaceId: user.workspaceId, ...stockFilterWhere('low_stock', lowStockThreshold) } }),
    prisma.product.count({ where: { workspaceId: user.workspaceId, stock: { not: null } } }),
    // Counts for the status tabs: the whole catalog, not the current search.
    prisma.product.count({ where: { workspaceId: user.workspaceId } }),
    prisma.product.count({ where: { workspaceId: user.workspaceId, ...stockFilterWhere('in_stock', lowStockThreshold) } }),
    prisma.product.count({ where: { workspaceId: user.workspaceId, ...stockFilterWhere('out_of_stock', lowStockThreshold) } }),
    prisma.product.count({ where: { workspaceId: user.workspaceId, active: false } }),
    storeCatalogTotal(user.workspaceId),
  ])

  const productLimit: PlanLimitInfo = productPlanLimit(planDefs, productCapacity, catalogTotal)

  // Map the raw Prisma row to the client component's expected shape.
  let wooIntegration: WooIntegrationState | null = null
  if (wooIntegrationRaw) {
    wooIntegration = {
      id: wooIntegrationRaw.id,
      storeUrl: wooIntegrationRaw.storeUrl,
      webhookSecret: wooIntegrationRaw.webhookSecret,
      pollIntervalMinutes: wooIntegrationRaw.pollIntervalMinutes,
      active: wooIntegrationRaw.active,
      connectedAt: wooIntegrationRaw.connectedAt?.toISOString() ?? null,
      lastWebhookAt: wooIntegrationRaw.lastWebhookAt?.toISOString() ?? null,
      lastSyncAt: wooIntegrationRaw.lastSyncAt ? wooIntegrationRaw.lastSyncAt.toISOString() : null,
      lastSyncStatus: wooIntegrationRaw.lastSyncStatus,
      lastSyncError: wooIntegrationRaw.lastSyncError,
      hasCredentials: false, // deprecated field, kept for type compat
      _count: {
        orders: wooIntegrationRaw._count.orders,
        syncLogs: wooIntegrationRaw._count.syncLogs,
      },
      // Recent events intentionally omitted — see comment above.
      syncLogs: [],
    }
  }

  const hasNext = products.length > PAGE_SIZE
  const pageProducts = hasNext ? products.slice(0, PAGE_SIZE) : products

  const makeHref = (p: number) => {
    const sp = new URLSearchParams()
    if (q) sp.set('q', q)
    if (sort !== 'newest') sp.set('sort', sort)
    if (categoryId) sp.set('categoryId', categoryId)
    if (stock) sp.set('stock', stock)
    if (view === 'cards') sp.set('view', 'cards')
    if (p > 1) sp.set('page', String(p))
    const qs = sp.toString()
    return qs ? `/products?${qs}` : '/products'
  }

  // Total pages for the numeric pager. We cap at 1 when there's nothing.
  const totalPages = Math.max(1, Math.ceil(totalProducts / PAGE_SIZE))

  const nf = (value: number) => value.toLocaleString(fa ? 'fa-IR' : 'en-US')
  const tabHref = (key: string) => {
    const sp = new URLSearchParams()
    if (q) sp.set('q', q)
    if (sort !== 'newest') sp.set('sort', sort)
    if (categoryId) sp.set('categoryId', categoryId)
    if (key) sp.set('stock', key)
    if (view === 'cards') sp.set('view', 'cards')
    const qs = sp.toString()
    return qs ? `/products?${qs}` : '/products'
  }
  const statusTabs: { key: StockFilter; label: string; count: number; dot: string | null; hint: string; separated?: boolean }[] = [
    { key: '', label: fa ? 'همه' : 'All', count: allCount, dot: null, hint: fa ? 'همه محصولات، از جمله ناموجود و پنهان' : 'Every product, including out-of-stock and hidden ones' },
    { key: 'in_stock', label: t('inStock'), count: inStockCount, dot: 'bg-success', hint: fa ? 'موجودی نامحدود یا بالاتر از حد موجودی کم' : 'Unlimited stock or above the low-stock threshold' },
    ...(trackedStockCount > 0
      ? [{
          key: 'low_stock' as const,
          label: t('lowStock'),
          count: lowStockCount,
          dot: 'bg-warning',
          hint: fa ? 'موجودی مثبت در حد موجودی کم یا کمتر' : 'Positive stock at or below the low-stock threshold',
        }]
      : []),
    { key: 'out_of_stock', label: t('outOfStock'), count: outOfStockCount, dot: 'bg-danger', hint: fa ? 'موجودی صفر' : 'Stock at zero' },
    // Visibility, not stock: a hidden product is also counted in one of the stock tabs.
    { key: 'hidden', label: fa ? 'پنهان' : 'Hidden', count: hiddenCount, dot: 'bg-[var(--text-hint)]', hint: fa ? 'در فروشگاه نمایش داده نمی‌شوند' : 'Not shown in the store', separated: true },
  ]
  const activeTab = statusTabs.find((tab) => tab.key === stock) ?? statusTabs[0]
  // Stock state is the first cut of a catalog, so the counts are the tabs. They sit on
  // the top edge of the toolbar card: a filter of this list, not another section switch.
  const statusTabsNode = (
    <>
      <nav aria-label={t('stockFilter')} className="ui-ftabs">
        {statusTabs.map((tab) => {
          const active = stock === tab.key
          // No hidden products means nothing to filter; the tab only stays while it is the open one.
          if (tab.key === 'hidden' && tab.count === 0 && !active) return null
          return (
            <Fragment key={tab.key || 'all'}>
              {tab.separated && <span aria-hidden className="mx-1.5 my-3.5 w-px shrink-0 bg-[rgba(17,17,17,0.12)]" />}
              <Link
                href={tabHref(tab.key)}
                scroll={false}
                aria-current={active ? 'page' : undefined}
                title={tab.hint}
                className="ui-ftab"
              >
                {tab.dot && <span aria-hidden className={cn('size-1.5 shrink-0 rounded-full', tab.dot)} />}
                {tab.label}
                <span className="ui-tab-count">{nf(tab.count)}</span>
              </Link>
            </Fragment>
          )
        })}
      </nav>
      {/* The hint gives way first; the tabs only start to scroll once it is gone. */}
      <p className="ms-auto hidden min-w-0 shrink-[100] truncate text-[13px] text-[var(--text-muted)] xl:block">{activeTab.hint}</p>
    </>
  )
  // O-11: a non-WordPress site whose product pages are read every 24 hours.
  const siteSource = wooIntegration ? null : await prisma.storeIntegration.findFirst({
    where: { workspaceId: user.workspaceId, type: 'CUSTOM_URL', active: true },
    select: { id: true, storeUrl: true, lastSyncAt: true, lastSyncError: true, pollIntervalMinutes: true, _count: { select: { products: { where: { active: true } } } } },
  })
  const productSource: ProductSource = wooIntegration
    ? { kind: 'woo', storeUrl: wooIntegration.storeUrl, active: wooIntegration.active, lastSyncAt: wooIntegration.lastSyncAt, error: wooIntegration.lastSyncError, pollMinutes: wooIntegration.pollIntervalMinutes }
    : siteSource
      ? { kind: 'site', storeUrl: siteSource.storeUrl, lastSyncAt: siteSource.lastSyncAt?.toISOString() ?? null, error: siteSource.lastSyncError, products: siteSource._count.products, intervalMinutes: siteSource.pollIntervalMinutes }
      : { kind: 'none' }
  const storeLabel = wooIntegration
    ? wooIntegration.active
      ? (wooIntegration.lastSyncStatus === 'error' || wooIntegration.lastSyncError ? (fa ? 'فروشگاه: خطا در همگام‌سازی' : 'Store: sync error') : (fa ? 'فروشگاه: همگام' : 'Store: synced'))
      : (fa ? 'فروشگاه: همگام‌سازی خاموش' : 'Store: sync is off')
    : siteSource
      ? (siteSource.lastSyncError ? (fa ? 'سایت: خواندن ناقص' : 'Site: read incomplete') : (fa ? 'سایت: هر ۲۴ ساعت' : 'Site: every 24h'))
      : (fa ? 'اتصال فروشگاه' : 'Connect a store')
  const storeTone: 'ok' | 'warn' | 'neutral' = wooIntegration
    ? (!wooIntegration.active ? 'neutral' : wooIntegration.lastSyncError ? 'warn' : 'ok')
    : siteSource
      ? (siteSource.lastSyncError ? 'warn' : 'ok')
      : 'neutral'
  // Where the catalog comes from and how often it is refreshed.
  const storeCard = <ProductSourceCard source={productSource} fa={fa} />
  const emptyCatalog = products.length === 0 && !q && !categoryId && !stock

  return (
    <div className="mx-auto max-w-none space-y-4 sm:space-y-5">

      <CommerceTabs
        actions={
          <>
            {/* At the limit the notice under the tabs carries the upgrade; no second button for it here. */}
            {productCapacity.allowed && (
              <>
                {/* SL-F1 / SL-x5: labelled beside the section's name from 768px; a floating button on phones. */}
                <Link
                  href="/products/new"
                  className="spatial-press inline-flex min-h-11 items-center justify-center gap-2 rounded-btn bg-[var(--text-primary)] px-4 text-sm font-bold text-[var(--bg-base)] shadow-[var(--shadow-control)] max-md:hidden"
                >
                  <Plus className="h-4 w-4" />
                  <span>{t('new')}</span>
                </Link>
                <CreateFab href="/products/new" label={t('new')} />
              </>
            )}
            <CategoriesSheetButton
              label={t('manageCategories')}
              initialOpen={searchParams.categories === '1'}
              categories={categories.map((category) => ({ id: category.id, name: category.name, parentId: category.parentId, products: category._count.products }))}
            />
            <BulkDeleteMenu
              endpoint="/api/products/bulk"
              undoKind="product"
              entityLabel={fa ? 'محصول' : 'products'}
              compactOnMobile
              options={[
                { scope: 'out_of_stock', label: fa ? 'حذف محصولات ناموجود' : 'Delete out-of-stock products', hint: fa ? 'موجودی صفر یا کمتر' : 'Stock at zero or below' },
                { scope: 'hidden', label: fa ? 'حذف محصولات پنهان' : 'Delete hidden products', hint: fa ? 'محصولاتی که غیرفعال‌اند و ایجنت معرفی‌شان نمی‌کند' : 'Turned off; the assistant does not offer them' },
                { scope: 'no_price', label: fa ? 'حذف محصولات بدون قیمت' : 'Delete products without a price', hint: fa ? 'قیمت ثبت نشده یا صفر است' : 'No price, or a price of zero' },
                { scope: 'no_image', label: fa ? 'حذف محصولات بدون عکس' : 'Delete products without a photo', hint: fa ? 'هیچ تصویری ندارند' : 'No image at all' },
                {
                  scope: 'synced',
                  label: fa ? 'حذف محصولات همگام‌شده از فروشگاه' : 'Delete products synced from the store',
                  hint: fa ? 'محصولاتی که از ووکامرس آمده‌اند؛ محصولات دستی می‌مانند' : 'Imported from WooCommerce; products added by hand stay',
                  extraWarning: fa ? 'اگر فروشگاه هنوز وصل باشد، همگام‌سازی بعدی دوباره آن‌ها را می‌آورد' : 'If the store is still connected, the next sync brings them back',
                },
                { scope: 'all', label: t('deleteAll'), hint: fa ? 'کل کاتالوگ، بدون استثنا' : 'The whole catalog, no exceptions' },
              ]}
            />
          </>
        }
        active="products"
        productsLabel={t('title')}
        ordersLabel={t('orders.title')}
        requestsLabel={t('orders.requestsTab')}
        attention={await attention}
        locale={locale}
      />

      {!productCapacity.allowed && (
        <PlanLimitNotice limit={productLimit} locale={fa ? 'fa' : 'en'} />
      )}

      {emptyCatalog ? (
        <>
          {storeCard}
          <LiveEmptyState icon={Package} preview="cards" title={t('empty')} description={t('emptyDesc')} action={{ href: '/products/new', label: t('new') }} />
        </>
      ) : (
        <>
          <ProductsToolbar
            categories={categories.map(({ id, name }) => ({ id, name }))}
            defaultQuery={q}
            defaultSort={sort}
            defaultCategory={categoryId}
            defaultStock={stock}
            totalResults={totalProducts}
            view={view}
            storeLabel={storeLabel}
            storeTone={storeTone}
            storeCard={storeCard}
            statusTabs={statusTabsNode}
          />

          {stock === 'low_stock' && (
            <LowStockCard
              fa={fa}
              lowCount={lowStockCount}
              threshold={lowStockThreshold}
            />
          )}

          {pageProducts.length === 0 ? (
            <p className="rounded-card border border-dashed border-[var(--border-default)] px-4 py-10 text-center text-[13px] text-[var(--text-muted)]">
              {fa ? 'محصولی با این فیلتر پیدا نشد.' : 'No product matches this filter.'}
            </p>
          ) : view === 'cards' ? (
            <ProductGrid products={pageProducts} />
          ) : (
            <ProductTable
              products={pageProducts}
              lowStockThreshold={lowStockThreshold}
              storeSynced={Boolean(wooIntegration?.active)}
            />
          )}
          <Pagination
            page={page}
            totalPages={totalPages}
            hasNext={hasNext}
            makeHref={makeHref}
            summary={<PagerRange page={page} pageSize={PAGE_SIZE} total={totalProducts} noun={fa ? 'محصول' : 'products'} fa={fa} />}
          />
        </>
      )}

      {/* ─── 7-day trend chart + top products: under the list, hidden when filtering/searching ─── */}
      {!q && !categoryId && !stock && (
        <div className="grid gap-4 lg:grid-cols-2">
          <DashboardPanel
            title={fa ? 'محصولات — ۷ روز' : 'Products — 7 days'}
            subtitle={fa ? `کل: ${totalProducts.toLocaleString('fa-IR')} محصول` : `Total: ${totalProducts.toLocaleString('en-US')} products`}
            action={
              <span className="text-2xl font-bold tabular-nums text-[var(--text-primary)]">
                {productTrend7.total.toLocaleString(fa ? 'fa-IR' : 'en-US')}
              </span>
            }
          >
            {productTrend7.total === 0 ? (
              <p className="grid h-40 place-items-center rounded-card border border-dashed border-[var(--border-default)] px-6 text-center text-[13px] text-[var(--text-muted)]">
                {fa ? 'در این ۷ روز محصول تازه‌ای اضافه نشده؛ نمودار با اولین محصول رسم می‌شود.' : 'No new products in the last 7 days; the chart starts with the next one.'}
              </p>
            ) : (
            <ConversationChart
              data={productTrend7.series.map((value, i) => {
                const d = new Date()
                d.setDate(d.getDate() - (productTrend7.series.length - 1 - i))
                const label = new Intl.DateTimeFormat(dateLocaleTag(fa ? 'fa' : 'en'), {
                  month: 'short',
                  day: 'numeric',
                }).format(d)
                return { label, value }
              })}
            />
            )}
          </DashboardPanel>
          <DashboardPanel title={fa ? 'پرجستجوترین محصولات' : 'Most viewed products'} subtitle={fa ? 'بر اساس دفعاتی که ایجنت دنبالشان گشته' : 'By agent query count'}>
            <DashboardBarList
              data={topProductsByQuery.map((p) => ({ label: panelName(p.name, locale), value: p.queryCount }))}
              emptyText={fa ? 'هنوز محصولی جستجو نشده است' : 'No products queried yet'}
            />
          </DashboardPanel>
        </div>
      )}
    </div>
  )
}
