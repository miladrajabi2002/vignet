import { VigentoAdminChat } from '@/components/vigento/vigento-admin-chat'
import { ADMIN_OWNER_NAME } from '@/lib/admin/auth'
import { getPlatformAiConfig } from '@/lib/ai/platform-config'
import { findModel, resolveModelId } from '@/lib/ai/models'
import { latestAdminConversationId, loadAdminMessages } from '@/lib/vigento/admin-history'
import { tehranHour, vigentoGreeting } from '@/lib/vigento/greeting'

export const dynamic = 'force-dynamic'

/** A visit within this window continues the last conversation; later ones start fresh. */
const CONTINUE_MS = 6 * 3600_000

export default async function AdminVigentoPage() {
  const [policy, latest] = await Promise.all([
    getPlatformAiConfig(),
    latestAdminConversationId().catch(() => null),
  ])
  const vigentoModel = findModel(policy.vigentoModel)
  const providerId = resolveModelId(policy.vigentoModel, policy.providerModels)
  const recent = latest && Date.now() - latest.updatedAt.getTime() < CONTINUE_MS ? latest : null
  const messages = recent ? await loadAdminMessages(recent.id).catch(() => []) : []
  const hour = tehranHour()
  const first = ADMIN_OWNER_NAME?.trim().split(/\s+/)[0]

  return (
    <VigentoAdminChat
      modelLabel={vigentoModel.name}
      providerId={providerId}
      greeting={`${vigentoGreeting(hour, true)}${first ? `، ${first}` : ''}`}
      initial={recent && messages.length ? { conversationId: recent.id, messages } : null}
    />
  )
}
