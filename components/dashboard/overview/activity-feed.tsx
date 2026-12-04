import type { FeedCategory, FeedKind } from '@/lib/dashboard/overview'

/** A feed event with its day group and clock already formatted on the server. */
export interface FeedItem {
  key: string
  cat: FeedCategory
  kind: FeedKind
  day: string
  time: string
  who: string
  text: string
  meta: string
  href: string
  action: string | null
}
