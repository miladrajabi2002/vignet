import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { getCurrentUser } from '@/lib/session'
import { sampleWorkspace, sections, todayInTehran, type ConversationFilter, type PreviewSection } from '@/components/dashboard/design-preview/model'
import { loadWorkspacePreview } from '@/components/dashboard/design-preview/workspace-data'
import { WorkspacePreview } from '@/components/dashboard/design-preview/workspace-preview'

export const metadata: Metadata = {
  title: 'پیش‌نمایش پنل ویجنت',
  robots: { index: false, follow: false },
}

export default async function DesignPreviewPage({ params, searchParams }: {
  params: Promise<{ section?: string[] }>
  searchParams: Promise<{ status?: string }>
}) {
  if (process.env.NODE_ENV !== 'development') notFound()

  const [{ section = [] }, { status }, user] = await Promise.all([params, searchParams, getCurrentUser()])
  const page = (section[0] ?? 'overview') as PreviewSection
  if (section.length > 1 || !sections.includes(page)) notFound()

  const initialStatus: ConversationFilter = status === 'HANDED_OFF' ? 'HANDED_OFF' : 'all'
  const now = new Date()
  const data = user ? await loadWorkspacePreview(user, todayInTehran(now)) : sampleWorkspace(now)

  return <WorkspacePreview key={`${page}-${initialStatus}`} data={data} page={page} initialStatus={initialStatus} />
}
