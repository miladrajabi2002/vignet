import { z } from 'zod'
import type { WorkspaceVigentoRepository } from '@/lib/vigento/workspace-repository'
import type { UserVigentoToolName } from '@/lib/vigento/profiles'
import { searchVigentHelp } from '@/lib/vigento/knowledge-pack-runtime'
import {
  listOwnInstagramScenarios,
  prepareAgentSettings,
  prepareInstagramScenario,
  prepareScenarioToggle,
} from '@/lib/vigento/user-actions'

const daysSchema = z.object({ days: z.number().int().min(1).max(90) }).strict()
const bookingSchema = z.object({ daysAhead: z.number().int().min(1).max(90) }).strict()
const emptySchema = z.object({}).strict()
const helpSchema = z.object({ query: z.string().trim().min(2).max(160) }).strict()
const productSchema = z.object({
  query: z.string().trim().max(120),
  inventory: z.enum(['ANY', 'AVAILABLE', 'OUT_OF_STOCK']),
  limit: z.number().int().min(1).max(20),
}).strict()
const knowledgeSchema = z.object({
  knowledgeBaseId: z.string().trim().min(8).max(80),
}).strict()
const conversationSchema = z.object({
  conversationId: z.string().trim().min(8).max(80),
}).strict()

export function safeVigentoToolError(error: unknown): string {
  if (error instanceof z.ZodError) return 'INVALID_ARGUMENTS'
  if (error instanceof SyntaxError) return 'INVALID_JSON_ARGUMENTS'
  return 'TOOL_FAILED'
}

function parseJson(rawArgs: string): unknown {
  return JSON.parse(rawArgs || '{}') as unknown
}

export async function executeWorkspaceVigentoTool(
  repository: WorkspaceVigentoRepository,
  name: UserVigentoToolName,
  rawArgs: string,
  language: 'fa' | 'en' = 'fa',
): Promise<unknown> {
  const args = parseJson(rawArgs)
  if (name.startsWith('prepare_') && repository.scope.impersonated) {
    return { result: { error: 'SUPPORT_SESSION_READ_ONLY', hint: 'An admin support session cannot change the owner\'s settings; the owner must ask Vigento themselves.' } }
  }
  switch (name) {
    case 'get_workspace_overview':
      return repository.getOverview(daysSchema.parse(args).days)
    case 'get_agent_health':
      return repository.getAgentHealth(daysSchema.parse(args).days)
    case 'analyze_own_conversations':
      return repository.getConversationInsights(daysSchema.parse(args).days)
    case 'get_own_customer_activity':
      return repository.getCustomerActivity(daysSchema.parse(args).days)
    case 'get_own_booking_summary':
      return repository.getBookingSummary(bookingSchema.parse(args).daysAhead)
    case 'get_own_store_health':
      emptySchema.parse(args)
      return repository.getStoreHealth()
    case 'search_own_products': {
      const input = productSchema.parse(args)
      return repository.searchProducts(input.query, input.inventory, input.limit)
    }
    case 'get_own_usage':
      return repository.getUsage(daysSchema.parse(args).days)
    case 'get_knowledge_status':
      emptySchema.parse(args)
      return repository.getKnowledgeStatus()
    case 'inspect_own_knowledge':
      return repository.inspectKnowledge(knowledgeSchema.parse(args).knowledgeBaseId)
    case 'inspect_own_conversation':
      return repository.inspectConversation(conversationSchema.parse(args).conversationId)
    case 'search_vigent_help':
      // G-3: the same Vigent guide the site agent answers from.
      return searchVigentHelp(helpSchema.parse(args).query)
    case 'list_own_instagram_scenarios':
      emptySchema.parse(args)
      return listOwnInstagramScenarios(repository.scope)
    // The prepare tools only draft: they return { result, proposal? } and
    // never write. The owner's confirmation runs the change.
    case 'prepare_instagram_scenario':
      return prepareInstagramScenario(repository.scope, rawArgs, language)
    case 'prepare_scenario_toggle':
      return prepareScenarioToggle(repository.scope, rawArgs, language)
    case 'prepare_agent_settings':
      return prepareAgentSettings(repository.scope, rawArgs, language)
  }
}
