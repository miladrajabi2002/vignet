/**
 * G-5: ask Vigent's own site agent the reference questions in
 * evals/vigent-capabilities.json and check each answer. Runs as a playground
 * conversation (kept out of the inbox and stats); each answer costs one
 * normal AI reply on the owner's workspace.
 *
 *   npx tsx scripts/vigent-knowledge-eval.ts            # all questions
 *   npx tsx scripts/vigent-knowledge-eval.ts plan-pro   # one id
 *
 * Exits 1 when fewer than VIGENT_EVAL_MIN_PASS (default 0.9) pass, so a
 * release script can stop on a wrong price or a wrong feature answer.
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import path from 'node:path'
import { prisma } from '@/lib/prisma'
import { generateReply } from '@/lib/ai/chat-engine'
import { getEffectivePlanDefs } from '@/lib/billing/plans'
import { resolveSiteAgentId } from '@/lib/marketing/site-agent'

type Question = { id: string; q: string; mustInclude: string[][]; mustNotInclude?: string[]; kind?: 'plan-price'; plan?: string }

const PERSIAN_DIGITS = '۰۱۲۳۴۵۶۷۸۹'
function normalize(text: string): string {
  let out = ''
  for (const char of text) {
    const digit = PERSIAN_DIGITS.indexOf(char)
    out += digit >= 0 ? String(digit) : char === '٬' || char === ',' || char === '‌' ? (char === '‌' ? ' ' : '') : char
  }
  return out.replace(/ي/g, 'ی').replace(/ك/g, 'ک').toLocaleLowerCase('fa')
}

async function main() {
  const only = process.argv[2]
  const file = JSON.parse(readFileSync(path.join(process.cwd(), 'evals/vigent-capabilities.json'), 'utf8')) as { questions: Question[] }
  const questions = file.questions.filter((item) => !only || item.id === only)
  const agentId = await resolveSiteAgentId()
  if (!agentId) throw new Error('NO_SITE_AGENT (set VIGENT_SITE_AGENT_ID)')
  const agent = await prisma.agent.findUniqueOrThrow({
    where: { id: agentId },
    select: {
      id: true, workspaceId: true, systemPrompt: true, language: true, model: true, temperature: true, maxTokens: true,
      fallbackMessage: true, handoffEnabled: true, handoffMessage: true, handoffKeywords: true, promptConfig: true,
      roleTemplate: true, requireCustomerInfo: true, customerInfoPrompt: true, productAccessEnabled: true, orderTrackingEnabled: true,
    },
  })
  const plans = await getEffectivePlanDefs()

  const results: { id: string; pass: boolean; missing: string[]; reply: string }[] = []
  for (const item of questions) {
    let reply = ''
    try {
      const result = await generateReply({
        workspaceId: agent.workspaceId,
        agent: { ...agent, productAccessEnabled: false, orderTrackingEnabled: false, promptConfig: (agent.promptConfig ?? null) as never },
        message: item.q,
        channel: 'WEB_WIDGET',
        playground: true,
      })
      reply = 'error' in result ? `ERROR:${result.error}` : result.reply
    } catch (error) {
      reply = `ERROR:${error instanceof Error ? error.message : String(error)}`
    }
    const text = normalize(reply)
    const groups = [...item.mustInclude]
    if (item.kind === 'plan-price' && item.plan) {
      const def = plans[item.plan as keyof typeof plans]
      if (def) groups.push([String(Math.round(def.priceIRR / 10)), String(Math.round(def.priceIRR / 10 / 1000)) + ' هزار', String(def.priceIRR / 10_000_000) + ' میلیون'])
    }
    const missing = groups.filter((group) => !group.some((phrase) => text.includes(normalize(phrase)))).map((group) => group.join('|'))
    const forbidden = (item.mustNotInclude ?? []).filter((phrase) => text.includes(normalize(phrase)))
    const pass = !reply.startsWith('ERROR:') && missing.length === 0 && forbidden.length === 0
    results.push({ id: item.id, pass, missing: [...missing, ...forbidden.map((f) => `!${f}`)], reply })
    console.log(`${pass ? 'PASS' : 'FAIL'} ${item.id}${pass ? '' : `  missing: ${missing.join(' ; ')} ${forbidden.join(' ')}`}`)
  }

  const passed = results.filter((row) => row.pass).length
  const rate = results.length ? passed / results.length : 0
  console.log(`\n${passed}/${results.length} passed (${Math.round(rate * 100)}%)`)
  mkdirSync(path.join(process.cwd(), 'scripts/results'), { recursive: true })
  const out = path.join(process.cwd(), 'scripts/results', `vigent-knowledge-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}.json`)
  writeFileSync(out, JSON.stringify(results, null, 2))
  console.log(`report: ${out}`)
  await prisma.$disconnect()
  process.exit(rate >= Number(process.env.VIGENT_EVAL_MIN_PASS || 0.9) ? 0 : 1)
}

main().catch(async (error) => {
  console.error(error)
  await prisma.$disconnect()
  process.exit(1)
})
