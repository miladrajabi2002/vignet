import { AgentKnowledgeSection } from '@/components/knowledge/agent-knowledge-section'
import { dashboardTitle } from '@/lib/dashboard/page-title'

export const generateMetadata = dashboardTitle('دانش ایجنت', 'Agent knowledge')

export default async function AgentKnowledgePage({ params }: { params: Promise<{ agentId: string }> }) {
  const { agentId } = await params
  return <AgentKnowledgeSection agentId={agentId} />
}
