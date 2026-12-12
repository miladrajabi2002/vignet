import { getLocale, getTranslations } from 'next-intl/server'
import { Pager } from '@/components/ui/pager'

/**
 * Server-rendered pagination for list pages that read a `page` search param.
 *
 * Draws the shared rail ([`Pager`](./pager.tsx), owner's pick PG-A). `makeHref(page)`
 * is called during render, so the caller decides which other search params to
 * keep. Without `totalPages` the rail shows only «صفحهٔ ۳» and `hasNext` decides
 * the next step. `summary` is the range line («نمایش ۱–۲۰ از ۱٬۲۷۲ مشتری»).
 */
export async function Pagination({
  page,
  hasNext,
  totalPages,
  makeHref,
  summary,
}: {
  page: number
  hasNext: boolean
  totalPages?: number
  makeHref: (page: number) => string
  summary?: React.ReactNode
}) {
  const t = await getTranslations('common')
  const numberLocale = (await getLocale()) === 'en' ? 'en-US' : 'fa-IR'
  return (
    <Pager
      page={page}
      totalPages={totalPages}
      hasNext={hasNext}
      href={makeHref}
      summary={summary}
      numberLocale={numberLocale}
      labels={{
        nav: t('pagination'),
        previous: t('previousPage'),
        next: t('nextPage'),
        page: (value) => t('page', { page: value }),
        of: (total) => t('pageOf', { total }),
      }}
    />
  )
}
