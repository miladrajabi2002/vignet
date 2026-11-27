/**
 * Setup's Instagram step sends the page's username here; the Instagram tab
 * uses /api/instagram/access. Both are the same request (lib/instagram/access.ts).
 */
export const dynamic = 'force-dynamic'
export { POST } from '@/app/api/instagram/access/route'
