import type { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { getRecommendedAgentPreset } from '@/lib/agents/recommended-preset'
import { normalizeBusinessProfile, readBusinessProfile } from '@/lib/verticals/profile'
import { getDefaultCapabilities, normalizeCapabilities, type BusinessTypeValue, type CapabilityKey } from '@/lib/verticals/registry'
import { forgetWorkspaceCapabilities } from '@/lib/verticals/workspace-capabilities'

/** A business with no default capability still needs one for its panel. */
export function setupCapabilities(type: BusinessTypeValue, extra: readonly CapabilityKey[] = []): CapabilityKey[] {
  const merged = normalizeCapabilities([...getDefaultCapabilities(type), ...extra])
  return merged.length ? merged : ['support']
}

/**
 * Set the business type and capabilities during setup, and give the first
 * agent the template of the new type (name, role, greeting). The tone the
 * owner picked is kept. Used when the site analysis corrects the type and
 * when the owner undoes that correction.
 */
export async function applyBusinessType(
  workspaceId: string,
  type: BusinessTypeValue,
  capabilities: readonly CapabilityKey[],
): Promise<void> {
  const workspace = await prisma.workspace.findUnique({
    where: { id: workspaceId },
    select: { name: true, businessType: true, businessProfile: true },
  })
  if (!workspace) return
  const profile = readBusinessProfile(workspace.businessProfile, workspace.businessType)
  const businessName = profile?.businessName ?? workspace.name
  await prisma.workspace.update({
    where: { id: workspaceId },
    data: {
      businessType: type,
      businessProfile: normalizeBusinessProfile({
        businessName,
        capabilities: capabilities.length ? [...capabilities] : setupCapabilities(type),
        extras: profile?.extras ?? [],
        website: profile?.website,
        setup: profile?.setup,
        intake: profile?.intake,
        locale: 'fa',
      }),
    },
  })
  forgetWorkspaceCapabilities(workspaceId)

  const agent = await prisma.agent.findFirst({
    where: { workspaceId },
    orderBy: { createdAt: 'asc' },
    select: { id: true, promptConfig: true },
  })
  if (!agent) return
  const preset = getRecommendedAgentPreset(type, businessName)
  const current = agent.promptConfig && typeof agent.promptConfig === 'object' ? agent.promptConfig as { conversation?: { formality?: unknown } } : null
  const formality = current?.conversation?.formality
  const promptConfig = formality === 'formal' || formality === 'casual'
    ? { ...preset.promptConfig, conversation: { ...preset.promptConfig.conversation, formality } }
    : preset.promptConfig
  await prisma.agent.update({
    where: { id: agent.id },
    data: {
      name: preset.name,
      roleTemplate: preset.roleTemplate,
      promptConfig: promptConfig as unknown as Prisma.InputJsonValue,
      welcomeMessage: preset.welcomeMessage,
      requireCustomerInfo: preset.requireCustomerInfo,
    },
  })
}
