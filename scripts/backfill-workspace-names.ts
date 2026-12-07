/**
 * One-time backfill: make Workspace.name the shop's name.
 *
 * Sign-up seeds Workspace.name with the owner's own name, while the name the
 * owner gives the business in onboarding was stored only in
 * businessProfile.businessName. Admin lists, reports and notifications read
 * Workspace.name, so they showed the person where the shop belongs. Saving the
 * profile now updates both (app/api/onboarding/route.ts); this brings the
 * workspaces saved before that in line.
 *
 * Only workspaces with a non-empty businessName that differs from their name
 * are touched. Workspaces without a profile keep their current name.
 *
 * Dry run (default):  npx tsx -r dotenv/config scripts/backfill-workspace-names.ts
 * Apply:              npx tsx -r dotenv/config scripts/backfill-workspace-names.ts --apply
 *
 * With --apply the previous names are written to --backup=<file> (required) as
 * JSON [{ id, before, after }] so the change can be reversed. Idempotent.
 */
import { writeFileSync } from 'node:fs'
import { prisma } from '@/lib/prisma'

const APPLY = process.argv.includes('--apply')
const BACKUP = process.argv.find((arg) => arg.startsWith('--backup='))?.slice('--backup='.length)

function businessNameOf(profile: unknown): string {
  if (!profile || typeof profile !== 'object' || Array.isArray(profile)) return ''
  const value = (profile as Record<string, unknown>).businessName
  return typeof value === 'string' ? value.trim() : ''
}

async function main() {
  if (APPLY && !BACKUP) throw new Error('--apply needs --backup=<file> for the previous names')
  const workspaces = await prisma.workspace.findMany({ select: { id: true, name: true, businessProfile: true } })
  const changes = workspaces
    .map((workspace) => ({ id: workspace.id, before: workspace.name, after: businessNameOf(workspace.businessProfile) }))
    .filter((change) => change.after && change.after !== change.before.trim())

  console.log(`${workspaces.length} workspaces, ${changes.length} to rename${APPLY ? '' : ' (dry run)'}`)
  if (!APPLY || !changes.length) return

  writeFileSync(BACKUP!, JSON.stringify(changes, null, 1))
  let done = 0
  for (const change of changes) {
    // Guard on the name read above, so a rename made meanwhile is not overwritten.
    const result = await prisma.workspace.updateMany({ where: { id: change.id, name: change.before }, data: { name: change.after } })
    done += result.count
  }
  console.log(`renamed ${done}; previous names in ${BACKUP}`)
}

main()
  .catch((error) => {
    console.error(error)
    process.exitCode = 1
  })
  .finally(() => prisma.$disconnect())
