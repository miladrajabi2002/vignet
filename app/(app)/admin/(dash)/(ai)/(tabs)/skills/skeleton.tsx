import { AdminLoadingShell, BlockSkeleton, PageHeaderSkeleton, SectionTabsSkeleton } from '@/app/(app)/admin/(dash)/admin-skeletons'

/** Skeleton for /admin/skills — header → the page's single main panel. */
export default function AdminSkillsLoading() {
  return (
    <AdminLoadingShell className="space-y-5">
      <PageHeaderSkeleton action={false} />
      <SectionTabsSkeleton count={3} />
      <BlockSkeleton className="min-h-[24rem]" />
    </AdminLoadingShell>
  )
}
