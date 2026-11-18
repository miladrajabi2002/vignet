import { Skeleton } from '@/components/ui/skeleton'

/**
 * Skeleton for /admin/mail — mirrors components/admin/admin-mailbox.tsx: the
 * list pane (title + write, folder tabs, mailbox chips, search, rows) and,
 * from md, the reader beside it.
 */
export default function AdminMailLoading() {
  return (
    <div className="md:flex md:h-[calc(100dvh-8.75rem)] md:min-h-[34rem] md:overflow-hidden md:rounded-sheet md:border md:border-black/[0.07] md:bg-white" aria-busy="true">
      <span className="sr-only" role="status">در حال بارگذاری ایمیل‌ها…</span>
      <div className="overflow-hidden rounded-card border border-black/[0.07] bg-white md:w-[22rem] md:shrink-0 md:rounded-none md:border-0 md:border-e md:border-[var(--border-subtle)] lg:w-[25rem]">
        <div className="flex items-center gap-2 px-4 pb-2 pt-4">
          <div className="flex-1 space-y-1.5">
            <Skeleton className="h-5 w-16 rounded-md" />
            <Skeleton className="h-3 w-28 rounded-md" />
          </div>
          <Skeleton className="h-10 w-24 rounded-xl" />
        </div>
        <div className="space-y-2 px-4 pb-3">
          <Skeleton className="h-10 w-full rounded-xl" />
          <div className="flex gap-1.5">
            <Skeleton className="h-8 w-14 rounded-full" />
            <Skeleton className="h-8 w-28 rounded-full" />
            <Skeleton className="h-8 w-28 rounded-full" />
          </div>
          <Skeleton className="h-10 w-full rounded-xl" />
        </div>
        <div className="divide-y divide-[var(--border-subtle)] border-t border-[var(--border-subtle)]">
          {Array.from({ length: 6 }).map((_, index) => (
            <div key={index} className="flex items-start gap-3 px-4 py-3">
              <Skeleton delay={-index * 90} className="h-10 w-10 shrink-0 rounded-full" />
              <div className="min-w-0 flex-1 space-y-1.5">
                <Skeleton delay={-index * 90} className="h-3.5 w-2/5 rounded-md" />
                <Skeleton delay={-index * 90} className="h-3.5 w-4/5 rounded-md" />
                <Skeleton delay={-index * 90} className="h-3 w-3/5 rounded-md" />
              </div>
            </div>
          ))}
        </div>
      </div>
      <div className="hidden min-w-0 flex-1 flex-col md:flex">
        <div className="border-b border-[var(--border-subtle)] px-4 py-3"><Skeleton className="h-8 w-24 rounded-xl" /></div>
        <div className="mx-auto w-full max-w-3xl space-y-3 px-8 py-7">
          <Skeleton className="h-7 w-2/3 rounded-lg" />
          <div className="flex items-center gap-3 pt-2">
            <Skeleton className="h-10 w-10 rounded-full" />
            <div className="flex-1 space-y-1.5"><Skeleton className="h-4 w-40 rounded-md" /><Skeleton className="h-3 w-28 rounded-md" /></div>
          </div>
          <Skeleton className="mt-4 h-4 w-full rounded-md" />
          <Skeleton className="h-4 w-11/12 rounded-md" />
          <Skeleton className="h-4 w-3/4 rounded-md" />
        </div>
      </div>
    </div>
  )
}
