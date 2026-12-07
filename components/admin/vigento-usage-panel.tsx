import Link from 'next/link'
import { Globe, LayoutDashboard, Mic, Sparkles } from '@/components/ui/icons'
import type { VigentoUsageReport } from '@/lib/admin/vigento-usage'
import { vigentoToolLabels } from '@/lib/vigento/profiles'
import { VigentoUsageChart } from './vigento-usage-chart'
import { cn } from '@/lib/utils'

const nf = (value: number) => value.toLocaleString('fa-IR')
const pct = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 100) : 0)
const usd = (value: number) => `$${value.toLocaleString('en-US', { maximumFractionDigits: value < 1 ? 3 : 2 })}`
const relTime = new Intl.RelativeTimeFormat('fa-IR', { numeric: 'auto' })

function ago(date: Date): string {
  const minutes = Math.round((Date.now() - date.getTime()) / 60_000)
  if (minutes < 60) return relTime.format(-Math.max(1, minutes), 'minute')
  const hours = Math.round(minutes / 60)
  if (hours < 24) return relTime.format(-hours, 'hour')
  return relTime.format(-Math.round(hours / 24), 'day')
}

function Metric({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="min-w-0 rounded-2xl bg-[var(--bg-surface)] px-3 py-2.5">
      <p className="text-[12px] text-[var(--text-muted)]">{label}</p>
      <p className="mt-0.5 text-[18px] font-bold tabular-nums leading-7 text-[var(--text-primary)]">{value}</p>
      {hint ? <p className="text-[12px] text-[var(--text-hint)]">{hint}</p> : null}
    </div>
  )
}

function Side({ icon: Icon, title, dot, children }: { icon: typeof Globe; title: string; dot: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0 [container-type:inline-size]">
      <h3 className="mb-2.5 flex items-center gap-2 text-[15px] font-bold text-[var(--text-primary)]">
        <span aria-hidden className={cn('size-2.5 rounded-full', dot)} />
        <Icon className="size-4 text-[var(--text-muted)]" aria-hidden />
        {title}
      </h3>
      <div className="grid grid-cols-2 gap-2 [@container_(min-width:22rem)]:grid-cols-3">{children}</div>
    </div>
  )
}

/**
 * «ویجنتو و گفتگوی سایت» on the owner dashboard: how many people asked Vigent
 * something on the homepage and inside the business panel, by voice or text,
 * what it cost, and what they asked most recently.
 */
export function VigentoUsagePanel({ report }: { report: VigentoUsageReport }) {
  const { homepage, panel } = report
  const total = homepage.questions + panel.questions
  const success = pct(panel.runs - panel.failed, panel.runs)

  return (
    <section aria-labelledby="vigento-usage-title" className="admin-card spatial-surface min-w-0 rounded-card p-4 sm:p-6">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 id="vigento-usage-title" className="ui-h3 flex items-center gap-2">
            <Sparkles className="size-4 text-[var(--signal-strong)]" aria-hidden />
            استفاده از ویجنتو
          </h2>
          <p className="ui-caption mt-0.5">
            گفتگوی «از ویجنت بپرس» در صفحهٔ اصلی و ویجنتو در پنل کاربران · {nf(report.days)} روز اخیر
          </p>
        </div>
        <p className="text-[13px] text-[var(--text-muted)]">
          <strong className="text-[22px] font-bold tabular-nums text-[var(--text-primary)]">{nf(total)}</strong> سؤال
        </p>
      </div>

      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,15rem),1fr))] gap-5">
        <Side icon={Globe} title="صفحهٔ اصلی سایت" dot="bg-[var(--signal)]">
          <Metric label="بازدیدکنندهٔ پرسنده" value={nf(homepage.conversations)} hint={`${nf(homepage.engaged)} نفر بیش از یک سؤال`} />
          <Metric label="سؤال" value={nf(homepage.questions)} hint={homepage.conversations ? `${(homepage.questions / homepage.conversations).toLocaleString('fa-IR', { maximumFractionDigits: 1 })} در هر گفتگو` : undefined} />
          <Metric label="با ویس" value={nf(homepage.voice)} hint={`${nf(pct(homepage.voice, homepage.questions))}٪ سؤال‌ها`} />
          <Metric label="سپرده به پشتیبانی" value={nf(homepage.handedOff)} hint={`${nf(pct(homepage.handedOff, homepage.conversations))}٪ گفتگوها`} />
          <Metric label="هزینهٔ AI" value={usd(homepage.costUSD)} />
          {!homepage.available ? <p className="col-span-full text-[12px] text-[var(--warn-ink,#92400e)]">ایجنت سایت پیدا نشد؛ VIGENT_SITE_AGENT_ID را تنظیم کنید.</p> : null}
        </Side>

        <Side icon={LayoutDashboard} title="ویجنتو در پنل کاربر" dot="bg-[#111]">
          <Metric label="سؤال" value={nf(panel.questions)} hint={`${nf(panel.conversations)} گفتگوی تازه`} />
          <Metric label="کسب‌وکار فعال" value={nf(panel.workspaces)} />
          <Metric label="با ویس" value={nf(panel.voice)} hint={`${nf(pct(panel.voice, panel.questions))}٪ سؤال‌ها`} />
          <Metric label="جواب موفق" value={`${nf(success)}٪`} hint={panel.failed ? `${nf(panel.failed)} جواب جایگزین` : 'بدون خطا'} />
          <Metric label="میانگین زمان جواب" value={`${panel.avgSeconds.toLocaleString('fa-IR', { maximumFractionDigits: 1 })} ثانیه`} />
          <Metric label="هزینهٔ AI" value={usd(panel.costUSD)} />
        </Side>
      </div>

      <div className="mt-5">
        <div className="mb-2 flex items-center gap-4 text-[12px] text-[var(--text-muted)]">
          <span className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-[var(--signal)]" />صفحهٔ اصلی</span>
          <span className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-[#111]" />پنل کاربر</span>
        </div>
        <VigentoUsageChart data={report.series} />
      </div>

      <div className="mt-5 grid grid-cols-[repeat(auto-fit,minmax(min(100%,15rem),1fr))] gap-5 border-t border-[var(--border-subtle)] pt-5">
        <div className="min-w-0">
          <h3 className="mb-2 text-[13px] font-bold text-[var(--text-secondary)]">تازه‌ترین سؤال‌های صفحهٔ اصلی</h3>
          {homepage.recent.length ? (
            <ul className="divide-y divide-[var(--border-subtle)]">
              {homepage.recent.map((item) => (
                <li key={item.conversationId}>
                  <Link href={`/admin/conversations/${item.conversationId}`} className="flex min-h-11 items-center gap-3 rounded-control px-1 py-2 hover:bg-[var(--bg-surface)]">
                    <span dir="auto" className="min-w-0 flex-1 truncate text-[13px] text-[var(--text-primary)]">{item.question}</span>
                    <span className="shrink-0 text-[12px] text-[var(--text-hint)]">{ago(item.at)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="py-4 text-[13px] text-[var(--text-muted)]">هنوز کسی در صفحهٔ اصلی سؤالی نپرسیده است.</p>
          )}
        </div>

        <div className="min-w-0 space-y-4">
          <div>
            <h3 className="mb-2 text-[13px] font-bold text-[var(--text-secondary)]">پرکاربردترین کسب‌وکارها</h3>
            {panel.top.length ? (
              <ul className="space-y-1">
                {panel.top.map((row) => (
                  <li key={row.workspaceId}>
                    <Link href={`/admin/workspaces/${row.workspaceId}`} className="flex min-h-9 items-center gap-2 rounded-control px-1 text-[13px] hover:bg-[var(--bg-surface)]">
                      <span className="min-w-0 flex-1 truncate text-[var(--text-primary)]">{row.name}</span>
                      <span className="shrink-0 tabular-nums text-[var(--text-muted)]">{nf(row.questions)} سؤال</span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-[13px] text-[var(--text-muted)]">در این بازه کسی از ویجنتو نپرسیده است.</p>
            )}
          </div>
          {panel.tools.length ? (
            <div>
              <h3 className="mb-2 text-[13px] font-bold text-[var(--text-secondary)]">داده‌هایی که ویجنتو بیشتر خواند</h3>
              <div className="flex flex-wrap gap-1.5">
                {panel.tools.map((tool) => (
                  <span key={tool.name} className="ui-chip">
                    {vigentoToolLabels([tool.name], 'fa')[0] ?? tool.name}
                    <span className="tabular-nums text-[var(--text-muted)]">{nf(tool.count)}</span>
                  </span>
                ))}
              </div>
            </div>
          ) : null}
          <p className="flex items-start gap-1.5 text-[12px] leading-5 text-[var(--text-hint)]">
            <Mic className="mt-0.5 size-3.5 shrink-0" aria-hidden />
            ویس‌ها از امروز جدا شمرده می‌شوند؛ ویس‌های قبل از این گزارش در عدد «با ویس» صفحهٔ اصلی نیستند.
          </p>
        </div>
      </div>
    </section>
  )
}
