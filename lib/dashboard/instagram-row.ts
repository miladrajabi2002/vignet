import { prisma } from '@/lib/prisma'
import { getDashboardModules } from '@/lib/verticals/registry'
import { workspaceCapabilities } from '@/lib/verticals/profile'

/**
 * SC-A2: Instagram has its own row in the menu (its own section) when the
 * workspace's capabilities bring the module. Otherwise its scenarios live
 * under «اتصال‌ها», and both pages share the same two tabs.
 */
export async function instagramHasOwnRow(workspaceId: string): Promise<boolean> {
	const workspace = await prisma.workspace.findUnique({
		where: { id: workspaceId },
		select: { businessType: true, businessProfile: true },
	})
	return getDashboardModules(workspaceCapabilities(workspace)).includes('instagram')
}
