import crypto from 'node:crypto'
import { DOCS, type DocBlock } from '@/lib/docs/content'
import faMessages from '@/messages/fa.json'

/**
 * G-1 «دانش ویجنت»: one pack about Vigent itself, built from the docs, the
 * live plans and the homepage FAQ. The same pack
 *   - is the site agent's knowledge (homepage chat and Vigent's Instagram), and
 *   - answers «چطور اینستاگرام را وصل کنم؟» inside panel Vigento (G-3).
 * It is rebuilt from source on every worker start, so each release carries it.
 */

export type PackSection = { id: string; title: string; text: string }

const PLAN_NAMES: Record<string, string> = { TRIAL: 'آزمایشی', STARTER: 'استارتر', PRO: 'حرفه‌ای', BUSINESS: 'بیزینس' }

function blockText(block: DocBlock): string {
  switch (block.type) {
    case 'p':
    case 'callout':
      return block.fa
    case 'h2':
      return `\n${block.fa}:`
    case 'list':
      return block.items.map((item) => `- ${item.fa}`).join('\n')
    case 'steps':
      return block.items.map((item, index) => `${index + 1}. ${item.fa}`).join('\n')
    default:
      return ''
  }
}

function toman(irr: number): string {
  return Math.round(irr / 10).toLocaleString('en-US').replace(/,/g, '٬')
}

type PlanRow = { plan: string; priceIRR: number; maxChannels: number; maxProducts: number; maxOrders: number; maxCustomers: number }

/** Every section of the pack; plans come from the live admin settings. */
export function buildVigentKnowledgeSections(plans: PlanRow[] = []): PackSection[] {
  const sections: PackSection[] = DOCS.map((doc) => ({
    id: `doc:${doc.slug}`,
    title: doc.title.fa,
    text: [doc.description.fa, ...doc.blocks.map(blockText)].filter(Boolean).join('\n').trim(),
  }))

  sections.push(
    {
      id: 'ai-reply-credit',
      title: 'هزینه هوش مصنوعی جداست یا همراه اشتراک ماهانه حساب می‌شود؟',
      text: 'هزینه پاسخ‌های هوش مصنوعی از اعتبار پاسخ‌گویی پیش‌پرداخت کم می‌شود و جدا از مبلغ اشتراک ماهانه است. مبلغ هر پاسخ موفق به تعرفه مدل و تخفیف پلن بستگی دارد. بنابراین مصرف کل اعتبار به تعداد پاسخ‌های موفق و مدل انتخابی بستگی دارد. از بخش اشتراک و اعتبار پنل می‌توانید اعتبار را شارژ کنید و مصرف را ببینید. تعداد توکن‌ها برای ثبت مصرف و هزینه سرویس استفاده می‌شوند.',
    },
    {
      id: 'meli-payamak-order-confirmation',
      title: 'اتصال به ملی‌پیامک برای پیامک تأیید ثبت سفارش',
      text: 'فعلاً اتصال مستقیم ویجنت به ملی‌پیامک (ملی پیامک / MeliPayamak) برای ارسال پیامک تأیید سفارش پس از ثبت سفارش در دسترس نیست. وقتی مشتری درباره این قابلیت می‌پرسد، همین وضعیت فعلی را مستقیم بگویید.',
    },
    {
      id: 'restaurant',
      title: 'منوی دیجیتال و رزرو میز رستوران',
      text: 'ویجنت منوی دیجیتال و رزرو میز رستوران را متوقف کرده است. نوبت‌دهی خدمات برای کسب‌وکارهایی مثل کلینیک و سالن در دسترس است.',
    },
    {
      id: 'operator-notifications',
      title: 'ربات مدیر تلگرام و اعلان‌های پنل',
      text: 'ربات مدیر تلگرام بازنشسته شده است. اعلان‌های مدیریت در پنل ویجنت می‌آیند. برای گرفتن اعلان روی گوشی، پنل را نصب کنید و اعلان‌ها را از تنظیمات روشن کنید. از صندوق پیام پنل به مشتری جواب دهید. ربات تلگرام برای پاسخ‌گویی به مشتریان همچنان از بخش اتصال‌ها وصل می‌شود.',
    },
  )

  if (plans.length) {
    sections.push({
      id: 'plans',
      title: 'پلن‌ها، قیمت و محدودیت‌ها',
      text: plans
        .map((row) => {
          const name = PLAN_NAMES[row.plan] ?? row.plan
          const price = row.priceIRR > 0 ? `${toman(row.priceIRR)} تومان در ماه` : 'رایگان (دورهٔ آزمایشی)'
          const channels = row.maxChannels < 0 ? 'اتصال کانال نامحدود' : `تا ${row.maxChannels} اتصال کانال`
          return `پلن ${name}: ${price}؛ ${channels}، ${row.maxProducts} محصول، ${row.maxOrders} سفارش و ${row.maxCustomers} مشتری. هزینهٔ هر جواب هوش مصنوعی جدا از اعتبار کیف پول کم می‌شود.`
        })
        .join('\n'),
    })
  }

  const faq = (faMessages as unknown as { marketing?: { faq?: { items?: { q: string; a: string }[] } } }).marketing?.faq?.items ?? []
  faq.forEach((item, index) => {
    sections.push({ id: `faq:${index}`, title: item.q, text: `سؤال: ${item.q}\nپاسخ: ${item.a}` })
  })
  return sections.filter((section) => section.text.length > 20)
}

export function packText(sections: PackSection[]): string {
  return sections.map((section) => `## ${section.title}\n${section.text}`).join('\n\n')
}

export function packHash(sections: PackSection[]): string {
  return crypto.createHash('sha256').update(packText(sections)).digest('hex').slice(0, 32)
}

// Zero-width non-joiner and Arabic short-vowel marks split or vanish.
const IGNORED = new Set(['‌', 'ً', 'ٌ', 'ٍ', 'َ', 'ُ', 'ِ', 'ّ', 'ْ'])

function tokens(text: string): string[] {
  let clean = ''
  for (const char of text.toLocaleLowerCase('fa')) clean += IGNORED.has(char) ? ' ' : char
  return clean.split(/[^\p{L}\p{N}]+/u).filter((token) => token.length > 1)
}

const STOP = new Set(['از', 'به', 'در', 'که', 'را', 'با', 'این', 'آن', 'برای', 'است', 'می', 'هم', 'یا', 'تا', 'چطور', 'چگونه', 'چه', 'کنم', 'کنیم', 'the', 'and', 'how', 'to', 'is'])

/** G-3: the few sections that best match a question (plain term overlap). */
export function searchVigentKnowledge(sections: PackSection[], query: string, limit = 3): PackSection[] {
  const wanted = [...new Set(tokens(query).filter((token) => !STOP.has(token)))]
  if (!wanted.length) return []
  return sections
    .map((section) => {
      const title = tokens(section.title)
      const body = tokens(section.text)
      let score = 0
      for (const term of wanted) {
        if (title.some((token) => token.startsWith(term) || term.startsWith(token))) score += 3
        score += Math.min(3, body.filter((token) => token.startsWith(term)).length)
      }
      return { section, score }
    })
    .filter((row) => row.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((row) => ({ ...row.section, text: row.section.text.slice(0, 1800) }))
}
