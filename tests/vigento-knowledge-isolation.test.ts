import { readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { ADMIN_VIGENTO_TOOL_NAMES, USER_VIGENTO_TOOL_NAMES, USER_VIGENTO_TOOLS } from '@/lib/vigento/profiles'
import { getPlanDefs } from '@/lib/billing/plans'
import { buildVigentKnowledgeSections, searchVigentKnowledge } from '@/lib/vigento/knowledge-pack'

const root = process.cwd()
function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name.startsWith('.')) continue
    const full = path.join(dir, name)
    if (statSync(full).isDirectory()) walk(full, out)
    else if (/\.(ts|tsx)$/.test(name)) out.push(full)
  }
  return out
}

describe('G-4: admin Vigento stays inside the admin panel', () => {
  it('gives the panel assistant none of the admin tools', () => {
    const admin = new Set<string>(ADMIN_VIGENTO_TOOL_NAMES)
    expect(USER_VIGENTO_TOOL_NAMES.filter((name) => admin.has(name))).toEqual([])
    expect(USER_VIGENTO_TOOLS.some((tool) => admin.has(tool.function.name))).toBe(false)
  })

  it('wires the admin tool implementations only into the admin-session route', () => {
    const files = [...walk(path.join(root, 'app')), ...walk(path.join(root, 'lib')), ...walk(path.join(root, 'components'))]
    const implementers = files.filter((file) => {
      const source = readFileSync(file, 'utf8')
      return source.includes("name: 'propose_delete_user_account'") || source.includes("name === 'read_project_file'")
    }).map((file) => path.relative(root, file))
    expect(implementers).toEqual([path.join('app', 'api', 'admin', 'vigento', 'route.ts')])
    const route = readFileSync(path.join(root, 'app/api/admin/vigento/route.ts'), 'utf8')
    expect(route).toContain('isAdminAuthed')
  })
})

describe('G-1/G-3: the Vigent knowledge pack', () => {
  const sections = buildVigentKnowledgeSections(Object.values(getPlanDefs()))
  it('includes the confirmed billing and MeliPayamak answers in the product knowledge', () => {
    const billing = searchVigentKnowledge(sections, 'آیاهزینه هوش مصنوعی جداست یا باهمون ماهانه حساب شده')
    expect(billing.find((section) => section.id === 'ai-reply-credit')?.text).toContain('تعرفه مدل')
    const sms = searchVigentKnowledge(sections, 'میشه به ملی پیامک وصل کرد که بعد از ثبت سفارش بهش پیام بره که سفارش تایید شد')
    expect(sms[0]?.id).toBe('meli-payamak-order-confirmation')
    expect(sms[0]?.text).toContain('در دسترس نیست')
  })

  it('covers the docs, the plans and the FAQ', () => {
    expect(sections.some((section) => section.id === 'plans')).toBe(true)
    expect(sections.filter((section) => section.id.startsWith('doc:')).length).toBeGreaterThan(5)
    expect(sections.some((section) => section.id.startsWith('faq:'))).toBe(true)
  })

  it('finds the channel guide and the plan prices', () => {
    expect(searchVigentKnowledge(sections, 'چطور اینستاگرام را وصل کنم؟')[0]?.title).toContain('اینستاگرام')
    expect(searchVigentKnowledge(sections, 'قیمت پلن‌ها چقدره')[0]?.id).toBe('plans')
  })

  it('is a panel tool for the owner, not a platform tool', () => {
    expect(USER_VIGENTO_TOOL_NAMES).toContain('search_vigent_help')
    expect(ADMIN_VIGENTO_TOOL_NAMES).toContain('search_vigent_docs')
  })
})
