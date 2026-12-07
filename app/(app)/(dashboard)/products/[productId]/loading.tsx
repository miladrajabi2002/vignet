import { Skeleton } from '@/components/ui/skeleton'

const card = 'spatial-surface rounded-card p-4 sm:p-5'

/**
 * Route-level skeleton for /products/[productId] — mirrors the page: the
 * round back button and the «ویرایش» pill, the summary row (picture, name,
 * state pills), then the cards in two columns from 1024px (images and
 * description beside price and stock) and one column on phones.
 */
export default function ProductDetailLoading() {
  return (
    <div className="mx-auto max-w-6xl space-y-4 sm:space-y-5">
      <div className="flex items-center justify-between gap-2">
        <Skeleton className="h-10 w-10 rounded-full" />
        <Skeleton className="h-10 w-24 rounded-full" />
      </div>
      <div className="flex items-center gap-3.5">
        <Skeleton delay={-60} className="h-[76px] w-[76px] shrink-0 rounded-[18px] md:h-[60px] md:w-[60px] md:rounded-2xl" />
        <div className="min-w-0 space-y-2">
          <Skeleton delay={-60} className="h-5 w-48 max-w-full rounded-md md:h-6" />
          <div className="flex flex-wrap gap-1.5">
            <Skeleton delay={-60} className="h-[26px] w-28 rounded-full" />
            <Skeleton delay={-60} className="h-[26px] w-16 rounded-full" />
            <Skeleton delay={-60} className="h-[26px] w-20 rounded-full" />
          </div>
        </div>
      </div>
      <div className="flex flex-col gap-3 md:gap-4 lg:grid lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start lg:gap-5">
        <div className="flex flex-col gap-3 md:gap-4 lg:gap-5">
          <div className={card}>
            <Skeleton delay={-120} className="h-4 w-16 rounded-md" />
            <Skeleton delay={-120} className="mt-3 h-56 w-full rounded-2xl sm:h-[236px] sm:w-[236px]" />
          </div>
          <div className={card}>
            <Skeleton delay={-180} className="h-4 w-20 rounded-md" />
            <div className="mt-3 space-y-2">
              <Skeleton delay={-180} className="h-3 w-full rounded-md" />
              <Skeleton delay={-180} className="h-3 w-5/6 rounded-md" />
              <Skeleton delay={-180} className="h-3 w-2/3 rounded-md" />
            </div>
          </div>
        </div>
        <div className="flex flex-col gap-3 md:gap-4 lg:gap-5">
          <div className={card}>
            <Skeleton delay={-240} className="h-4 w-28 rounded-md" />
            <div className="mt-3 divide-y divide-[var(--border-subtle)]">
              {[0, 1, 2, 3].map((index) => (
                <div key={index} className="flex items-center justify-between gap-3 py-2.5">
                  <Skeleton delay={-240 + index * 40} className="h-3.5 w-16 rounded-md" />
                  <Skeleton delay={-240 + index * 40} className="h-3.5 w-20 rounded-md" />
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
