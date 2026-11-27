import { cookies } from 'next/headers'
import { InstagramRouteSkeleton } from '@/components/dashboard/pages-skeletons'
import { IG_STATE_COOKIE, readInstagramHint } from '@/lib/instagram/state-hint'

/**
 * Route-level skeleton for /agents/[agentId]/instagram (below the agent
 * tabs). The page is either the connect card or the scenarios manager; the
 * last state this browser saw picks which one to draw, and a first visit
 * gets a spinner rather than a guess.
 */
export default async function AgentInstagramLoading() {
  const state = readInstagramHint((await cookies()).get(IG_STATE_COOKIE)?.value)
  return <InstagramRouteSkeleton state={state} />
}
