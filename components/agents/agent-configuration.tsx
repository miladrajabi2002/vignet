import { notFound } from 'next/navigation'
import { requireUser } from '@/lib/session'
import { prisma } from '@/lib/prisma'
import {
  AgentSettingsForm,
  type AgentSettingsData,
  type CustomerFormMode,
  type CustomerFormState,
  type HandoffDestination,
  type ModelPolicy,
} from '@/components/agents/agent-settings-form'
import { getPlatformAiConfig } from '@/lib/ai/platform-config'
import { getEffectivePlanReplyPricesIRR } from '@/lib/billing/plans'
import { getPlatformCommercialConfig } from '@/lib/platform/commercial-config'
import { LONG_CHAT_THRESHOLD } from '@/lib/ai/handoff'
import { normalizeWidgetSettings } from '@/lib/widget/config'
import { normalizeChatLinkSettings } from '@/lib/chat-link/config'

function leadMode(settings: { leadCapture: boolean; leadCaptureRequired: boolean }): CustomerFormMode {
  return !settings.leadCapture ? 'off' : settings.leadCaptureRequired ? 'required' : 'optional'
}

/** Everything the agent's settings screens need, loaded once on the server. */
export async function loadAgentSettings(agentId: string) {
  const user = await requireUser()

  const [agent, workspace, platformPolicy, commercialPolicy, pushDevices, widget, chatLink] = await Promise.all([
    prisma.agent.findFirst({
      where: { id: agentId, workspaceId: user.workspaceId },
      include: { channels: { where: { type: 'INSTAGRAM' }, select: { id: true } } },
    }),
    prisma.workspace.findUnique({
      where: { id: user.workspaceId },
      select: { plan: true, aiCreditBalanceIRR: true },
    }),
    getPlatformAiConfig(),
    getPlatformCommercialConfig(),
    prisma.pushSubscription.count({ where: { workspaceId: user.workspaceId } }),
    prisma.agentChannel.findUnique({
      where: { agentId_type_accountKey: { agentId, type: 'WEB_WIDGET', accountKey: 'primary' } },
      select: { config: true, active: true },
    }),
    prisma.chatLink.findUnique({ where: { agentId }, select: { settings: true } }),
  ])
  if (!agent) notFound()

  const plan = workspace?.plan ?? 'TRIAL'
  const modelPolicy: ModelPolicy = {
    plan,
    enabledModels: platformPolicy.enabledModels,
    trialModel: platformPolicy.trialModel,
    creditBalanceIRR: workspace?.aiCreditBalanceIRR ?? 0,
    replyPricesIRR: await getEffectivePlanReplyPricesIRR(plan),
    sttPricePerMinuteIRR: commercialPolicy.sttPricePerMinuteIRR,
    visionPricePerImageIRR: commercialPolicy.visionPricePerImageIRR,
  }

  const data: AgentSettingsData = {
    id: agent.id,
    name: agent.name,
    systemPrompt: agent.systemPrompt,
    model: agent.model,
    welcomeMessage: agent.welcomeMessage,
    fallbackMessage: agent.fallbackMessage,
    handoffMessage: agent.handoffMessage,
    handoffKeywords: agent.handoffKeywords,
    active: agent.active,
    voiceInputEnabled: agent.voiceInputEnabled,
    voiceHandoffEnabled: agent.voiceHandoffEnabled,
    imageInputEnabled: agent.imageInputEnabled,
    promptConfig: agent.promptConfig as AgentSettingsData['promptConfig'],
    requireCustomerInfo: agent.requireCustomerInfo,
    customerInfoPrompt: agent.customerInfoPrompt,
  }

  const handoff: HandoffDestination = { pushDevices }

  // The agent's switch wins; otherwise each connection keeps what it has.
  const connections: CustomerFormState['connections'] = [
    ...(widget ? [{ key: 'widget' as const, mode: agent.requireCustomerInfo ? 'required' as const : leadMode(normalizeWidgetSettings(widget.config)) }] : []),
    ...(chatLink ? [{ key: 'chatLink' as const, mode: agent.requireCustomerInfo ? 'required' as const : leadMode(normalizeChatLinkSettings(chatLink.settings)) }] : []),
  ]
  const modes = new Set(connections.map((c) => c.mode))
  const customerForm: CustomerFormState = {
    mode: agent.requireCustomerInfo ? 'required' : modes.size === 0 ? 'off' : modes.size === 1 ? [...modes][0] : 'mixed',
    message: agent.customerInfoPrompt ?? '',
    connections,
  }

  return {
    agent: data,
    modelPolicy,
    instagramConnected: agent.channels.length > 0,
    handoff,
    customerForm,
    longChatThreshold: LONG_CHAT_THRESHOLD,
  }
}

export async function AgentConfiguration({ agentId }: { agentId: string }) {
  const props = await loadAgentSettings(agentId)
  return <AgentSettingsForm {...props} />
}
