import { SectionTabStripSkeleton } from '@/components/dashboard/dashboard-skeletons'
import { Skeleton } from '@/components/ui/skeleton'

/**
 * Route-level skeleton for /contacts/[contactId] — an exact mirror of the
 * page's default (summary) tab: the head card (round back control, delete,
 * edit and «open chat» pills, then the 56px picture beside the name and the
 * channel / phone line), the summary · purchases · conversations · notes
 * tabs, the summary card's label/value rows, then the purchases card.
 */
export default function ContactDetailLoading() {
  return (
    <div role="status" aria-busy="true" className="mx-auto max-w-none">
      <span className="sr-only">در حال بارگذاری مشتری…</span>

      <div className="spatial-surface mb-1 rounded-card p-3.5 sm:p-5" aria-hidden="true">
        <div className="flex items-center justify-between gap-2">
          <Skeleton className="h-10 w-10 shrink-0 rounded-full" />
          <div className="flex items-center gap-2">
            <Skeleton delay={-40} className="h-10 w-10 rounded-full" />
            <Skeleton delay={-80} className="h-10 w-20 rounded-full" />
            <Skeleton delay={-120} className="h-10 w-28 rounded-full" />
          </div>
        </div>
        <div className="mt-3 flex items-center gap-3">
          <Skeleton delay={-60} className="h-14 w-14 shrink-0 rounded-full" />
          <div className="min-w-0 flex-1">
            <div className="flex h-8 items-center sm:h-9">
              <Skeleton delay={-80} className="h-6 w-40 max-w-full rounded-lg" />
            </div>
            <div className="flex h-5 items-center gap-2">
              <Skeleton delay={-110} className="h-4 w-16 rounded-full" />
              <Skeleton delay={-130} className="h-3 w-24 rounded-full" />
            </div>
          </div>
        </div>
      </div>

      <SectionTabStripSkeleton delay={-140} tabs={4} icons={false} />

      <div className="mt-4 space-y-4">
        <div className="spatial-surface min-w-0 rounded-card p-5 sm:p-6">
          <Skeleton delay={-160} className="h-4 w-16 rounded-md" />
          <div className="mt-3 grid grid-cols-[auto_1fr] items-center gap-x-5 gap-y-3">
            {[16, 20, 12, 18].map((width, index) => (
              <div key={index} className="contents">
                <Skeleton delay={-180 - index * 40} className="h-3 w-16 rounded-full" />
                <Skeleton delay={-200 - index * 40} className="h-3.5 rounded-full" style={{ width: `${width * 4}px` }} />
              </div>
            ))}
          </div>
        </div>
        <div className="spatial-surface min-w-0 rounded-card p-5 sm:p-6">
          <Skeleton delay={-260} className="h-4 w-24 rounded-md" />
          <div className="mt-4 space-y-3">
            {[0, 1].map((index) => (
              <div key={index} className="flex items-center gap-3">
                <Skeleton delay={-280 - index * 60} className="h-10 w-10 shrink-0 rounded-xl" />
                <div className="min-w-0 flex-1 space-y-2">
                  <Skeleton delay={-280 - index * 60} className="h-3.5 w-2/5 rounded-md" />
                  <Skeleton delay={-300 - index * 60} className="h-3 w-3/5 rounded-md" />
                </div>
                <Skeleton delay={-320 - index * 60} className="h-4 w-16 shrink-0 rounded-md" />
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
