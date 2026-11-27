import { z } from 'zod'
import { MODEL_ALIASES } from '@/lib/ai/models'
import {
  PROMPT_SCOPE_RULE_LIMIT,
  PROMPT_SCOPE_RULE_MAX_CHARS,
} from '@/lib/agents/prompt-config-limits'

// ── 6-LAYER PROMPT CONFIG (F1) ──────────────────────────────────────
export const promptFormatSchema = z.object({
  bold: z.boolean().default(true),
  emoji: z.boolean().default(false),
  links: z.boolean().default(true),
  bullets: z.boolean().default(true),
  length: z.enum(['short', 'medium', 'long']).default('medium'),
})

export const promptQAPairSchema = z.object({
  question: z.string().max(500),
  answer: z.string().max(2000),
  // Absent means on: examples saved before the switch existed stay active.
  enabled: z.boolean().optional(),
})

export const promptConversationSchema = z.object({
  formality: z.enum(['formal', 'balanced', 'casual']).default('balanced'),
  initiative: z.enum(['answer_only', 'guided', 'proactive']).default('guided'),
  empathy: z.enum(['neutral', 'balanced', 'warm']).default('balanced'),
  followUp: z.enum(['rare', 'when_needed', 'often']).default('when_needed'),
  mirrorCustomerTone: z.boolean().default(true),
  useCustomerName: z.boolean().default(true),
  avoidRepeatedGreetings: z.boolean().default(true),
})

export const promptConfigSchema = z.object({
  requireHandoffContact: z.boolean().optional(),
  personality: z.string().max(2000).default(''),
  tone: z.string().max(2000).default(''),
  doSay: z
    .array(z.string().max(PROMPT_SCOPE_RULE_MAX_CHARS))
    .max(PROMPT_SCOPE_RULE_LIMIT)
    .default([]),
  dontSay: z
    .array(z.string().max(PROMPT_SCOPE_RULE_MAX_CHARS))
    .max(PROMPT_SCOPE_RULE_LIMIT)
    .default([]),
  fallbackBehavior: z.string().max(2000).default(''),
  format: promptFormatSchema.default({
    bold: true,
    emoji: false,
    links: true,
    bullets: true,
    length: 'medium',
  }),
  qaPairs: z.array(promptQAPairSchema).max(20).default([]),
  conversation: promptConversationSchema.default({
    formality: 'balanced',
    initiative: 'guided',
    empathy: 'balanced',
    followUp: 'when_needed',
    mirrorCustomerTone: true,
    useCustomerName: true,
    avoidRepeatedGreetings: true,
  }),
})

export const roleTemplateKeys = [
  // One complete recommended template per business type
  'commerce_recommended',
  'food_recommended',
  'appointments_recommended',
  'services_recommended',
  'education_recommended',
  'support_recommended',
  'social_recommended',
  'general_recommended',
  // Previous business-specific keys remain accepted for existing agents
  'commerce_sales',
  'commerce_after_sales',
  'commerce_product_support',
  'food_order_guide',
  'food_booking_host',
  'food_order_support',
  'appointments_reception',
  'appointments_service_guide',
  'appointments_follow_up',
  'services_consultant',
  'services_request_capture',
  'services_delivery_support',
  'education_course_advisor',
  'education_enrollment',
  'education_student_support',
  'support_frontline',
  'support_troubleshooter',
  'support_ticket_follow_up',
  'social_dm_sales',
  'social_engagement',
  'social_order_follow_up',
  'custom_full_service',
  'custom_sales',
  'custom_support',
  // Current need-based templates
  'full_service',
  'sales_consultant',
  'support_specialist',
  'after_sales',
  'lead_capture',
  'custom',
  // Legacy keys — still accepted so existing agents keep validating
  'pre_sales',
  'sales_consult',
  'follow_up',
  'post_sale_support',
  'general_support',
] as const

export const agentCreateSchema = z.object({
  name: z.string().min(1).max(80),
  description: z.string().max(280).optional(),
  systemPrompt: z
    .string()
    .max(8000)
    .optional()
    .default('تو یک دستیار هوشمند و مفید برای این کسب‌وکار هستی.'),
  model: z.enum(MODEL_ALIASES).nullable().optional(),
  language: z.enum(['fa', 'en']).optional(),
  voiceInputEnabled: z.boolean().optional(),
  voiceHandoffEnabled: z.boolean().optional(),
  imageInputEnabled: z.boolean().optional(),
  welcomeMessage: z.string().max(500).optional(),
  fallbackMessage: z.string().max(500).optional(),
  handoffMessage: z.string().max(500).optional(),
  handoffKeywords: z.array(z.string().max(50)).max(50).optional(),
  // ─ F1: layered prompt
  promptConfig: promptConfigSchema.nullable().optional(),
  roleTemplate: z.enum(roleTemplateKeys).optional(),
  // ─ F3: customer identification
  requireCustomerInfo: z.boolean().optional(),
  customerInfoPrompt: z.string().max(1000).nullable().optional(),
  productAccessEnabled: z.boolean().optional(),
  orderTrackingEnabled: z.boolean().optional(),
  orderCaptureEnabled: z.boolean().optional(),
  restockAlertsEnabled: z.boolean().optional(),
  payLinkEnabled: z.boolean().optional(),
  payLinkTtlHours: z.number().int().min(1).max(168).optional(),
  orderUpdatesEnabled: z.boolean().optional(),
  cartHoldEnabled: z.boolean().optional(),
})

export const agentUpdateSchema = agentCreateSchema.partial().extend({
  // No default here: zod 4 still applies the create default inside
  // .partial(), so a PATCH without systemPrompt (a rename, a toggle) used to
  // overwrite the agent's instruction with the generic starter sentence.
  systemPrompt: z.string().max(8000).optional(),
  active: z.boolean().optional(),
  // null clears the text: an emptied field must reach the database, not be
  // dropped from the request while the form says "saved".
  description: z.string().max(280).nullable().optional(),
  welcomeMessage: z.string().max(500).nullable().optional(),
  fallbackMessage: z.string().max(500).nullable().optional(),
  handoffMessage: z.string().max(500).nullable().optional(),
})
