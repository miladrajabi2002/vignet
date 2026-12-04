type VersionRow = {
  id: string
  updatedAt: Date
}

type ContactSnapshot = {
  count: number
  latest: VersionRow | null
  /** Buyer scores live on ConversationSalesInsight and touch neither row above. */
  latestInsight: VersionRow | null
}

type ConversationSnapshot = {
  count: number
  latestConversation: VersionRow | null
  latestContact: VersionRow | null
  /** Lead type, buyer score and satisfaction badges change without a message. */
  latestInsight: VersionRow | null
}

export function contactLiveVersion(snapshot: ContactSnapshot): string {
  return [
    snapshot.count,
    snapshot.latest?.updatedAt.toISOString() ?? 'empty',
    snapshot.latest?.id ?? 'empty',
    insightPart(snapshot.latestInsight),
  ].join('|')
}

export function conversationLiveVersion(snapshot: ConversationSnapshot): string {
  return [
    snapshot.count,
    snapshot.latestConversation?.updatedAt.toISOString() ?? 'empty',
    snapshot.latestConversation?.id ?? 'empty',
    snapshot.latestContact?.updatedAt.toISOString() ?? 'no-contact',
    snapshot.latestContact?.id ?? 'no-contact',
    insightPart(snapshot.latestInsight),
  ].join('|')
}

function insightPart(row: VersionRow | null): string {
  return row ? `${row.updatedAt.toISOString()}~${row.id}` : 'no-insight'
}

/** The query both the page and /api/crm/live run for `latestInsight`. */
export const LATEST_INSIGHT_ORDER = [{ updatedAt: 'desc' as const }, { id: 'desc' as const }]
