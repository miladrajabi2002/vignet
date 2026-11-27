import type { ChatTool } from '@/lib/ai/openrouter'

export const VIGENTO_USER_SKILL_VERSION = 'workspace-1.1.0'
export const VIGENTO_ADMIN_SKILL_VERSION = 'admin-1.0.0'

export const USER_VIGENTO_TOOL_NAMES = [
  'get_workspace_overview',
  'get_agent_health',
  'analyze_own_conversations',
  'get_own_customer_activity',
  'get_own_booking_summary',
  'get_own_store_health',
  'search_own_products',
  'get_own_usage',
  'get_knowledge_status',
  'inspect_own_knowledge',
  'inspect_own_conversation',
  'search_vigent_help',
  'list_own_instagram_scenarios',
  'prepare_instagram_scenario',
  'prepare_scenario_toggle',
  'prepare_agent_settings',
] as const

/**
 * Tools that draft a change for the owner's confirmation card. They never
 * write: the change runs only from POST /api/vigento/assistant/actions.
 */
export const USER_VIGENTO_PREPARE_TOOLS = [
  'prepare_instagram_scenario',
  'prepare_scenario_toggle',
  'prepare_agent_settings',
] as const satisfies readonly UserVigentoToolName[]

export type UserVigentoToolName = typeof USER_VIGENTO_TOOL_NAMES[number]

export const ADMIN_VIGENTO_TOOL_NAMES = [
  'get_platform_summary',
  'find_workspace',
  'inspect_conversation',
  'find_user',
  'find_agent',
  'read_project_file',
  'search_vigent_docs',
  'propose_credit_adjustment',
  'propose_resolve_conversation',
  'propose_update_workspace',
  'propose_set_agent_active',
  'propose_delete_user_account',
] as const

export const USER_VIGENTO_TOOLS: readonly ChatTool[] = Object.freeze([
  { type: 'function', function: { name: 'get_workspace_overview', description: 'Read an overview of this authenticated workspace only, including conversations, messages, contacts, appointments and AI cost.', parameters: { type: 'object', additionalProperties: false, properties: { days: { type: 'integer', minimum: 1, maximum: 90 } }, required: ['days'] } } },
  { type: 'function', function: { name: 'get_agent_health', description: 'Inspect agents belonging to this authenticated workspace only, including activity and assigned knowledge/catalog counts.', parameters: { type: 'object', additionalProperties: false, properties: { days: { type: 'integer', minimum: 1, maximum: 90 } }, required: ['days'] } } },
  { type: 'function', function: { name: 'analyze_own_conversations', description: 'Analyze recent conversation status, handoffs and bounded summaries in this authenticated workspace only.', parameters: { type: 'object', additionalProperties: false, properties: { days: { type: 'integer', minimum: 1, maximum: 90 } }, required: ['days'] } } },
  { type: 'function', function: { name: 'get_own_customer_activity', description: 'Read the most recently active customers in this authenticated workspace only.', parameters: { type: 'object', additionalProperties: false, properties: { days: { type: 'integer', minimum: 1, maximum: 90 } }, required: ['days'] } } },
  { type: 'function', function: { name: 'get_own_booking_summary', description: 'Read upcoming appointments and service counts in this authenticated workspace only.', parameters: { type: 'object', additionalProperties: false, properties: { daysAhead: { type: 'integer', minimum: 1, maximum: 90 } }, required: ['daysAhead'] } } },
  { type: 'function', function: { name: 'get_own_store_health', description: 'Read catalog, order and store integration health for this authenticated workspace only. Credentials are never returned.', parameters: { type: 'object', additionalProperties: false, properties: {}, required: [] } } },
  { type: 'function', function: { name: 'search_own_products', description: 'Search bounded product details in this authenticated workspace only by name, SKU or text, with an optional stock filter.', parameters: { type: 'object', additionalProperties: false, properties: { query: { type: 'string', maxLength: 120 }, inventory: { type: 'string', enum: ['ANY', 'AVAILABLE', 'OUT_OF_STOCK'] }, limit: { type: 'integer', minimum: 1, maximum: 20 } }, required: ['query', 'inventory', 'limit'] } } },
  { type: 'function', function: { name: 'get_own_usage', description: 'Read AI usage and charged amount for this authenticated workspace only.', parameters: { type: 'object', additionalProperties: false, properties: { days: { type: 'integer', minimum: 1, maximum: 90 } }, required: ['days'] } } },
  { type: 'function', function: { name: 'get_knowledge_status', description: 'Read knowledge-base ingestion status for agents in this authenticated workspace only.', parameters: { type: 'object', additionalProperties: false, properties: {}, required: [] } } },
  { type: 'function', function: { name: 'inspect_own_knowledge', description: 'Inspect a bounded excerpt of one exact knowledge-base id only if it belongs to this authenticated workspace.', parameters: { type: 'object', additionalProperties: false, properties: { knowledgeBaseId: { type: 'string', minLength: 8, maxLength: 80 } }, required: ['knowledgeBaseId'] } } },
  { type: 'function', function: { name: 'inspect_own_conversation', description: 'Inspect one exact conversation id only if it belongs to this authenticated workspace. A foreign or missing id returns the same NOT_FOUND result.', parameters: { type: 'object', additionalProperties: false, properties: { conversationId: { type: 'string', minLength: 8, maxLength: 80 } }, required: ['conversationId'] } } },
  { type: 'function', function: { name: 'search_vigent_help', description: 'Search the Vigent product guide (how to connect channels, plans and limits, features, billing, FAQ). Use for questions about how Vigent itself works, not about this business data.', parameters: { type: 'object', additionalProperties: false, properties: { query: { type: 'string', minLength: 2, maxLength: 160 } }, required: ['query'] } } },
  { type: 'function', function: { name: 'list_own_instagram_scenarios', description: 'List this workspace\'s agents with whether Instagram is connected, and each agent\'s existing Instagram scenarios (type, keywords, reply preview, on/off, times run). Call before drafting or toggling a scenario so keywords do not collide.', parameters: { type: 'object', additionalProperties: false, properties: {}, required: [] } } },
  { type: 'function', function: { name: 'prepare_instagram_scenario', description: 'Draft a new Instagram automation scenario for the owner to confirm. Does NOT save anything: it returns readyForOwnerConfirmation and the owner sees a confirmation card. Design it well: short natural trigger keywords (with common spelling variants, Persian and Finglish), a warm reply in the brand voice, a link button or product cards when they help the customer act.', parameters: { type: 'object', additionalProperties: false, properties: {
    agentId: { type: 'string', description: 'Agent id from list_own_instagram_scenarios. Omit only when the workspace has exactly one Instagram agent.' },
    type: { type: 'string', enum: ['DIRECT_MESSAGE', 'COMMENT', 'STORY'], description: 'DIRECT_MESSAGE = someone DMs; COMMENT = someone comments on a post/reel; STORY = someone replies to or mentions a story.' },
    name: { type: 'string', maxLength: 120, description: 'Short scenario name the owner will recognise.' },
    keywords: { type: 'array', maxItems: 15, items: { type: 'string', maxLength: 60 }, description: 'Trigger words. Empty = every message of this type.' },
    matchMode: { type: 'string', enum: ['EXACT', 'CONTAINS', 'STARTS_WITH'] },
    replyMode: { type: 'string', enum: ['STATIC', 'AI'], description: 'STATIC sends the messages in order; AI lets the agent answer (DIRECT_MESSAGE and STORY only).' },
    messages: { type: 'array', maxItems: 3, items: { type: 'string', maxLength: 900 }, description: 'Reply text(s), sent in order. For a COMMENT with sendInDirect false these are 1-3 public reply variants (max 300 chars each), one picked at random. Required unless replyMode is AI or productIds is set.' },
    linkButton: { type: 'object', additionalProperties: false, properties: { title: { type: 'string', maxLength: 20 }, url: { type: 'string', maxLength: 500 } }, required: ['title', 'url'], description: 'Optional link button under the last message (that message max 640 chars). Only use a URL the owner gave or one from their data.' },
    productIds: { type: 'array', maxItems: 5, items: { type: 'string' }, description: 'Optional product ids from search_own_products to send as product cards (STATIC only).' },
    sendInDirect: { type: 'boolean', description: 'COMMENT only: true (default) sends the messages privately to the commenter\'s DM (buttons, products and follow-up allowed); false posts one public text reply under the comment.' },
    commentReplies: { type: 'array', maxItems: 3, items: { type: 'string', maxLength: 300 }, description: 'COMMENT with sendInDirect true: short public replies posted under the comment (one picked at random), e.g. "sent you a DM".' },
    followUpMessage: { type: 'string', maxLength: 900, description: 'Optional nudge sent if the person does not reply (not for AI or public comment replies).' },
    followUpDelayMin: { type: 'integer', minimum: 5, maximum: 1440 },
    active: { type: 'boolean', description: 'Default true.' },
  }, required: ['type', 'name', 'keywords', 'matchMode', 'replyMode', 'messages'] } } },
  { type: 'function', function: { name: 'prepare_scenario_toggle', description: 'Draft turning one existing Instagram scenario on or off, for the owner to confirm. Does NOT change anything by itself.', parameters: { type: 'object', additionalProperties: false, properties: { scenarioId: { type: 'string', minLength: 8, maxLength: 80 }, active: { type: 'boolean' } }, required: ['scenarioId', 'active'] } } },
  { type: 'function', function: { name: 'prepare_agent_settings', description: 'Draft changes to one agent\'s settings for the owner to confirm. Does NOT save anything. Send only the fields that should change.', parameters: { type: 'object', additionalProperties: false, properties: {
    agentId: { type: 'string', description: 'Agent id from get_agent_health. Omit only when the workspace has exactly one agent.' },
    name: { type: 'string', maxLength: 80 },
    active: { type: 'boolean', description: 'Turn the whole agent on/off.' },
    welcomeMessage: { type: 'string', maxLength: 500 },
    fallbackMessage: { type: 'string', maxLength: 500, description: 'What it says when it does not know the answer.' },
    handoffMessage: { type: 'string', maxLength: 500, description: 'What it says when handing over to a human operator.' },
    addHandoffKeywords: { type: 'array', maxItems: 10, items: { type: 'string', maxLength: 50 } },
    removeHandoffKeywords: { type: 'array', maxItems: 10, items: { type: 'string', maxLength: 50 } },
    requireCustomerInfo: { type: 'boolean', description: 'Ask name and phone at the start of a conversation.' },
    voiceInputEnabled: { type: 'boolean' },
    imageInputEnabled: { type: 'boolean', description: 'Understand customer photos (billed per photo).' },
    restockAlertsEnabled: { type: 'boolean' },
    orderUpdatesEnabled: { type: 'boolean' },
    formality: { type: 'string', enum: ['formal', 'balanced', 'casual'] },
    emoji: { type: 'boolean' },
    replyLength: { type: 'string', enum: ['short', 'medium', 'long'] },
    addDoSay: { type: 'array', maxItems: 5, items: { type: 'string', maxLength: 500 }, description: 'New behaviour rules to follow.' },
    addDontSay: { type: 'array', maxItems: 5, items: { type: 'string', maxLength: 500 }, description: 'New things it must never say or do.' },
    addExamples: { type: 'array', maxItems: 5, items: { type: 'object', additionalProperties: false, properties: { question: { type: 'string', maxLength: 500 }, answer: { type: 'string', maxLength: 2000 } }, required: ['question', 'answer'] }, description: 'Example customer questions with the ideal answer (e.g. from questions it could not answer).' },
  }, required: [] } } },
])

const userNames = new Set<string>(USER_VIGENTO_TOOL_NAMES)
for (const adminName of ADMIN_VIGENTO_TOOL_NAMES) {
  if (userNames.has(adminName)) throw new Error(`VIGENTO_CAPABILITY_COLLISION:${adminName}`)
}

/** What each tool read, for the «بر اساس …» line under an answer. */
export const VIGENTO_TOOL_LABELS: Record<string, { fa: string; en: string }> = {
  get_workspace_overview: { fa: 'خلاصهٔ کسب‌وکار', en: 'business overview' },
  get_agent_health: { fa: 'وضعیت ایجنت‌ها', en: 'agent health' },
  analyze_own_conversations: { fa: 'گفتگوها', en: 'conversations' },
  get_own_customer_activity: { fa: 'فعالیت مشتری‌ها', en: 'customer activity' },
  get_own_booking_summary: { fa: 'نوبت‌ها', en: 'bookings' },
  get_own_store_health: { fa: 'فروشگاه', en: 'store' },
  search_own_products: { fa: 'محصولات', en: 'products' },
  get_own_usage: { fa: 'مصرف و هزینه', en: 'usage' },
  get_knowledge_status: { fa: 'پایگاه دانش', en: 'knowledge base' },
  inspect_own_knowledge: { fa: 'یک منبع دانش', en: 'a knowledge source' },
  inspect_own_conversation: { fa: 'یک گفتگو', en: 'a conversation' },
  search_vigent_help: { fa: 'راهنمای ویجنت', en: 'Vigent guide' },
  list_own_instagram_scenarios: { fa: 'سناریوهای اینستاگرام', en: 'Instagram scenarios' },
  prepare_instagram_scenario: { fa: 'پیش‌نویس سناریو', en: 'scenario draft' },
  prepare_scenario_toggle: { fa: 'پیش‌نویس سناریو', en: 'scenario draft' },
  prepare_agent_settings: { fa: 'تنظیمات ایجنت', en: 'agent settings' },
  get_platform_summary: { fa: 'آمار پلتفرم', en: 'platform stats' },
  find_workspace: { fa: 'کسب‌وکارها', en: 'workspaces' },
  inspect_conversation: { fa: 'یک گفتگو', en: 'a conversation' },
  find_user: { fa: 'کاربران', en: 'users' },
  find_agent: { fa: 'ایجنت‌ها', en: 'agents' },
  read_project_file: { fa: 'فایل پروژه', en: 'a project file' },
  search_vigent_docs: { fa: 'راهنمای ویجنت', en: 'Vigent guide' },
}

export function vigentoToolLabels(names: readonly string[], language: 'fa' | 'en' = 'fa'): string[] {
  return Array.from(new Set(names.flatMap((name) => {
    const label = VIGENTO_TOOL_LABELS[name]
    return label ? [label[language]] : []
  })))
}
