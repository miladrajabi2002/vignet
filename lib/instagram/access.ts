import { prisma } from '@/lib/prisma'
import { notifyOps } from '@/lib/email/resend'
import { notifyWorkspace } from '@/lib/notifications/create'
import { captureError } from '@/lib/errors/capture'
import { ADMIN_OWNER_PHONE } from '@/lib/admin/owner'
import { normalizeBusinessProfile, readBusinessProfile } from '@/lib/verticals/profile'
import type { InstagramAccess, InstagramAccessReviewAction } from '@/lib/instagram/access-shared'

export type { InstagramAccess, InstagramAccessStatus } from '@/lib/instagram/access-shared'

/**
 * Instagram tester access while Meta's app review is pending.
 *
 * Only pages added to the Meta app's Instagram testers can log in through
 * it. The owner sends the page's username (setup or the Instagram tab), the
 * platform owner is told (email + their own panel's bell + the admin nav
 * badge), adds the page in App Roles and presses «ثبت شد» in
 * /admin/instagram. The owner is then told to accept the invite, and only
 * then does the connect button open (enforced in /api/instagram/oauth/start).
 *
 * A workspace that already has an Instagram channel always passes: it is
 * connected (or reconnecting), so its page is in the app already.
 * `INSTAGRAM_ACCESS_APPROVAL=off` lifts the gate once the app review is through.
 */
export function instagramApprovalRequired(): boolean {
  return process.env.INSTAGRAM_ACCESS_APPROVAL?.trim().toLowerCase() !== 'off'
}

export async function readInstagramAccess(workspaceId: string): Promise<InstagramAccess> {
  const [request, channel] = await Promise.all([
    prisma.instagramAccessRequest.findUnique({ where: { workspaceId }, select: { username: true, status: true } }),
    prisma.agentChannel.findFirst({ where: { type: 'INSTAGRAM', agent: { workspaceId } }, select: { id: true } }),
  ])
  const username = request?.username ?? null
  if (!channel && request?.status === 'NEEDS_CORRECTION') return { status: 'needs_correction', username }
  if (!instagramApprovalRequired() || channel || request?.status === 'APPROVED') return { status: 'approved', username }
  return { status: request ? 'pending' : 'none', username }
}

export async function instagramConnectAllowed(workspaceId: string): Promise<boolean> {
  if (!instagramApprovalRequired()) return true
  return (await readInstagramAccess(workspaceId)).status === 'approved'
}

export interface SubmitResult {
  access: InstagramAccess
  /** A new or changed username: the platform owner was told. */
  changed: boolean
}

/**
 * Records the page username. The same name again changes nothing (no second
 * alert, an approval stays); a different name goes back to pending.
 */
export async function submitInstagramAccessRequest(input: {
  workspaceId: string
  username: string
  owner: { name?: string | null; phone?: string | null; email?: string | null }
}): Promise<SubmitResult> {
  const username = input.username.toLowerCase()
  const { changed, business } = await prisma.$transaction(async (tx) => {
    const requestedAt = new Date()
    const { count: created } = await tx.instagramAccessRequest.createMany({
      data: { workspaceId: input.workspaceId, username, requestedAt },
      skipDuplicates: true,
    })
    const changed = created > 0 || (await tx.instagramAccessRequest.updateMany({
      where: { workspaceId: input.workspaceId, username: { not: username } },
      data: { username, status: 'PENDING', requestedAt, approvedAt: null },
    })).count > 0

    // Setup resumes from businessProfile.setup; keep it in step when there is one.
    const workspace = await tx.workspace.findUnique({
      where: { id: input.workspaceId },
      select: { name: true, businessType: true, businessProfile: true },
    })
    const profile = readBusinessProfile(workspace?.businessProfile, workspace?.businessType)
    if (profile && (profile.setup?.instagram !== 'requested' || profile.setup?.instagramHandle !== username)) {
      await tx.workspace.update({
        where: { id: input.workspaceId },
        data: { businessProfile: normalizeBusinessProfile({ ...profile, locale: 'fa', setup: { ...profile.setup, instagram: 'requested', instagramHandle: username } }) },
      })
    }
    return { changed, business: profile?.businessName || workspace?.name || '—' }
  })

  if (changed) {
    await alertPlatformOwner({
      workspaceId: input.workspaceId,
      username,
      business,
      owner: input.owner,
    })
  }
  return { access: await readInstagramAccess(input.workspaceId), changed }
}

async function alertPlatformOwner(input: {
  workspaceId: string
  username: string
  business: string
  owner: { name?: string | null; phone?: string | null; email?: string | null }
}) {
  const ownerLine = `${input.owner.name ?? '—'} · ${input.owner.phone ?? input.owner.email ?? '—'}`
  await notifyOps(
    `Instagram tester request: @${input.username}`,
    [
      `Page: https://instagram.com/${input.username}`,
      `Business: ${input.business}`,
      `Owner: ${ownerLine}`,
      `Workspace: ${input.workspaceId}`,
      '',
      'Add the page under Meta app → App Roles → Instagram Testers, then press «ثبت شد» in /admin/instagram.',
    ].join('\n'),
  ).catch((error) => captureError('instagram-access:ops-email', error, { workspaceId: input.workspaceId }))

  // The platform owner's own panel: its bell and the installed app's push.
  if (!ADMIN_OWNER_PHONE) return
  try {
    const admin = await prisma.user.findUnique({ where: { phone: ADMIN_OWNER_PHONE }, select: { workspaceId: true } })
    if (!admin) return
    await notifyWorkspace({
      workspaceId: admin.workspaceId,
      type: 'SYSTEM',
      title: `پیج جدید برای ثبت در اینستاگرام: @${input.username}`,
      body: `${input.business} · در App Roles اضافه کنید و در پنل مدیریت «ثبت شد» را بزنید.`,
      link: '/admin/instagram',
    })
  } catch (error) {
    captureError('instagram-access:owner-bell', error, { workspaceId: input.workspaceId })
  }
}

export async function reviewInstagramAccessRequest({ id, username, requestedAt, action }: {
  id: string
  username: string
  requestedAt?: Date
  action: InstagramAccessReviewAction
}): Promise<{ outcome: 'changed' | 'unchanged' | 'stale'; workspaceId: string; username: string } | null> {
  const request = await prisma.instagramAccessRequest.findUnique({
    where: { id },
    select: {
      workspaceId: true,
      username: true,
      status: true,
      requestedAt: true,
      workspace: { select: { onboardingCompleted: true } },
    },
  })
  if (!request) return null
  const target = { workspaceId: request.workspaceId, username: request.username }
  if (request.username !== username || (requestedAt && requestedAt.getTime() !== request.requestedAt.getTime())) {
    return { outcome: 'stale', ...target }
  }

  const approving = action === 'approve'
  const status = approving ? 'APPROVED' : 'NEEDS_CORRECTION'
  if (request.status === status) return { outcome: 'unchanged', ...target }
  if (request.status !== 'PENDING') return { outcome: 'stale', ...target }

  const submission = { id, username, requestedAt: request.requestedAt }
  const { count } = await prisma.instagramAccessRequest.updateMany({
    where: { ...submission, status: 'PENDING' },
    data: { status, approvedAt: approving ? new Date() : null },
  })
  if (count === 0) {
    const alreadyReviewed = await prisma.instagramAccessRequest.findUnique({
      where: { ...submission, status },
      select: { id: true },
    })
    return { outcome: alreadyReviewed ? 'unchanged' : 'stale', ...target }
  }

  await notifyWorkspace({
    workspaceId: request.workspaceId,
    type: 'SYSTEM',
    title: approving ? `پیج @${username} به ویجنت اضافه شد` : 'نام کاربری پیج اینستاگرام را اصلاح کنید',
    body: approving
      ? 'با کامپیوتر در اینستاگرام دعوت ویجنت را بپذیرید و «اتصال» را بزنید؛ راهنما کنار دکمهٔ اتصال است.'
      : `پیج @${username} نیاز به اصلاح دارد. آیدی درست پیج را در بخش اینستاگرام پنل وارد کنید تا دوباره بررسی شود.`,
    link: approving && !request.workspace.onboardingCompleted ? '/onboarding' : '/instagram',
  })
  return { outcome: 'changed', ...target }
}
