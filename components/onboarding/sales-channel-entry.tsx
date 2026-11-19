import { ChevronLeft, Store } from 'lucide-react'
import { ChannelMark } from '@/components/ui/channel-mark'

export type SalesChannel = 'instagram' | 'both' | 'site' | 'none'

const choices = [
  { value: 'instagram', fa: ['فقط اینستاگرام', 'از طریق پست‌ها و دایرکت می‌فروشم.'], en: ['Instagram only', 'I sell through posts and direct messages.'] },
  { value: 'both', fa: ['اینستاگرام و سایت', 'هم پیج دارم، هم فروشگاه اینترنتی.'], en: ['Instagram and a website', 'I have an Instagram account and an online store.'] },
  { value: 'site', fa: ['فقط سایت', 'مشتری‌ها از سایتم خرید می‌کنند.'], en: ['Website only', 'My customers shop on my website.'] },
  { value: 'none', fa: ['هنوز هیچ‌کدام', 'تازه دارم کسب‌وکارم را راه می‌اندازم.'], en: ['Neither yet', 'I’m just getting my business started.'] },
] as const

export function SalesChannelEntry({ fa, fromSignup, onChoose }: {
  fa: boolean
  fromSignup: boolean
  onChoose: (channel: SalesChannel) => void
}) {
  return (
    <section
      data-sales-channel-entry=""
      data-signup-surface={fromSignup ? '' : undefined}
      aria-labelledby="sales-channel-title"
      className="mx-auto w-full max-w-2xl rounded-sheet border border-black/[0.06] bg-white p-4 shadow-[var(--elev-1)] sm:p-8"
    >
      <h1 id="sales-channel-title" className="text-balance text-center text-2xl font-bold tracking-tight text-[var(--text-primary)] sm:text-3xl">
        {fa ? 'الان کجا می‌فروشید؟' : 'Where do you sell today?'}
      </h1>
      <p className="mt-2 text-pretty text-center text-sm leading-6 text-[var(--text-muted)]">
        {fa ? 'یکی را انتخاب کنید تا ویجنت را برای همان آماده کنیم.' : 'Choose a channel so we can set up Vigent for your business.'}
      </p>
      <div className="mt-6 grid gap-2.5">
        {choices.map(({ value, ...labels }) => {
          const [title, description] = labels[fa ? 'fa' : 'en']
          return (
            <button
              key={value}
              type="button"
              onClick={() => onChoose(value)}
              className="spatial-press flex w-full items-center gap-3 rounded-2xl border border-[var(--border-default)] bg-white p-3.5 text-start hover:border-[var(--border-hover)] hover:bg-[var(--bg-surface)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] sm:px-5 sm:py-4"
            >
              <span aria-hidden className="isolate flex shrink-0 items-center">
                {(value === 'instagram' || value === 'both') && <ChannelMark channel="INSTAGRAM" />}
                {(value === 'site' || value === 'both') && <ChannelMark channel="WEB_WIDGET" className={value === 'both' ? 'relative -ms-4 ring-2 ring-white' : undefined} />}
                {value === 'none' && <span className="grid size-10 place-items-center rounded-xl bg-[#f2eee5] text-[#645942]"><Store size={20} /></span>}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-bold text-[var(--text-primary)] sm:text-base">{title}</span>
                <span className="mt-0.5 block text-xs leading-5 text-[var(--text-muted)] sm:text-sm">{description}</span>
              </span>
              <ChevronLeft aria-hidden size={16} className="shrink-0 text-[var(--text-hint)] ltr:rotate-180" />
            </button>
          )
        })}
      </div>
    </section>
  )
}
