import { cookies } from 'next/headers'
import { InstagramRouteSkeleton } from '@/components/dashboard/pages-skeletons'
import { IG_STATE_COOKIE, readInstagramHint } from '@/lib/instagram/state-hint'

/**
 * Route-level skeleton for the workspace /instagram page: the connect
 * card or the scenarios manager by the last state
 * this browser saw (a first visit gets a spinner rather than a guess).
 */
export default async function InstagramWorkspaceLoading() {
  const state = readInstagramHint((await cookies()).get(IG_STATE_COOKIE)?.value)
  return <InstagramRouteSkeleton state={state} />
}
