/**
 * H-9: «کسب‌وکارهایی که با ویجنت جواب می‌دهند» under the hero. Plain
 * markup with arbitrary-value classes so the admin preview (main Tailwind
 * build) and the homepage (marketing build) draw it the same way.
 */
export type CustomerCard = {
  id: string
  name: string
  handle: string | null
  url: string | null
  imageUrl: string | null
  metricValue: string | null
  metricLabel: string | null
}

export const CUSTOMER_ROW_MIN = 3

export function CustomerRowView({ customers, locale, compact = false }: { customers: CustomerCard[]; locale: 'fa' | 'en'; compact?: boolean }) {
  if (customers.length < CUSTOMER_ROW_MIN) return null
  const fa = locale === 'fa'
  return (
    <section aria-labelledby="customers-title" className={compact ? 'px-4 py-6' : 'px-4 pb-4 pt-10 md:pt-14'}>
      <div className="mx-auto max-w-[1120px]">
        <h2 id="customers-title" className="text-center text-[13px] font-semibold text-[#6f6a64]">
          {fa ? 'کسب‌وکارهایی که جواب مشتری را به ویجنت سپرده‌اند' : 'Businesses that let Vigent answer their customers'}
        </h2>
        <ul className={compact ? 'mt-4 grid grid-cols-1 gap-2' : 'mt-5 flex flex-wrap justify-center gap-2.5 md:gap-3'}>
          {customers.slice(0, 8).map((customer) => {
            const href = customer.url || (customer.handle ? `https://instagram.com/${customer.handle}` : null)
            const body = (
              <>
                {customer.imageUrl ? (
                  // Uploaded logos live on our own /api/uploads path.
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={customer.imageUrl} alt="" width={36} height={36} loading="lazy" className="size-9 shrink-0 rounded-full border border-black/[0.06] object-cover" />
                ) : (
                  <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-full bg-[#f3f1ee] text-[13px] font-bold text-[#47423d]">{customer.name.trim().charAt(0)}</span>
                )}
                <span className="min-w-0">
                  <span className="block truncate text-[14px] font-bold text-[#111]">{customer.name}</span>
                  {customer.metricValue ? (
                    <span className="block truncate text-[12px] text-[#6f6a64]"><bdi className="font-bold text-[#111]">{customer.metricValue}</bdi> {customer.metricLabel}</span>
                  ) : customer.handle ? (
                    <span dir="ltr" className="block truncate text-start text-[12px] text-[#6f6a64]">@{customer.handle}</span>
                  ) : null}
                </span>
              </>
            )
            const cls = 'flex min-h-14 items-center gap-2.5 rounded-full border border-black/[0.07] bg-white py-1.5 pe-4 ps-1.5 shadow-[0_1px_2px_rgba(17,17,17,0.04)]'
            return (
              <li key={customer.id} className={compact ? '' : 'max-w-[16rem]'}>
                {href ? (
                  <a href={href} target="_blank" rel="noopener noreferrer nofollow" className={`${cls} transition-[border-color] hover:border-black/20`}>{body}</a>
                ) : (
                  <div className={cls}>{body}</div>
                )}
              </li>
            )
          })}
        </ul>
      </div>
    </section>
  )
}
