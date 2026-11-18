import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { getRoleTemplate, resolveSystemPrompt } from '@/lib/ai/prompt-builder'
import { EVIDENCE_BOUNDARY_RULES, RESPONSE_STYLE_RULES } from '@/lib/ai/agent-rules'

/**
 * C-1: the global agent rules have one source (lib/ai/agent-rules.ts). The
 * assembled prompts are pinned, so a rule cannot change by accident; update
 * the fixture on purpose (and run the agent evals) when a rule changes.
 */
const fixture = JSON.parse(readFileSync(join(process.cwd(), 'tests/fixtures/agent-system-prompts.json'), 'utf8')) as Record<string, string>

describe('agent rules: one source', () => {
  it('builds the same system prompts as the pinned fixture', () => {
    for (const language of ['fa', 'en']) {
      expect(resolveSystemPrompt({ promptConfig: null, roleTemplate: null, legacySystemPrompt: 'You sell pots.', language })).toBe(fixture[`legacy-${language}`])
      expect(resolveSystemPrompt({ promptConfig: null, roleTemplate: 'commerce_after_sales', legacySystemPrompt: '', language })).toBe(fixture[`role-${language}`])
      const tmpl = getRoleTemplate('custom_support')
      expect(resolveSystemPrompt({ promptConfig: tmpl?.config ?? null, roleTemplate: null, legacySystemPrompt: '', language })).toBe(fixture[`config-${language}`])
    }
  })

  it('keeps the global rule text only in agent-rules.ts', () => {
    const builder = readFileSync(join(process.cwd(), 'lib/ai/prompt-builder.ts'), 'utf8')
    for (const rule of [...EVIDENCE_BOUNDARY_RULES.fa, ...EVIDENCE_BOUNDARY_RULES.en, ...RESPONSE_STYLE_RULES.fa, ...RESPONSE_STYLE_RULES.en]) {
      expect(builder.includes(rule.slice(2, 60)), rule.slice(0, 60)).toBe(false)
    }
  })
})
