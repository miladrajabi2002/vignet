import { readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

/*
 * S-1 / S-3 / S-4 guard: product UI keeps to the shared scales. Scaled-down
 * illustrations (phone and site mock-ups drawn at a fraction of real size)
 * are the only files allowed their own tiny sizes and radii.
 */
const root = process.cwd()
const ILLUSTRATIONS = new Set([
  'components/payments/setup-player.tsx',
  'components/marketing/site/solutions/scenes.tsx',
  'components/motion/explainers.tsx',
  'components/marketing/home-variants/shared/mocks.tsx',
  'components/instagram/iphone-preview.tsx',
  'components/marketing/site/home/capability-scenes.tsx',
  'components/channels/chat-link-preview.tsx',
  'components/marketing/site/home/capabilities-stage.tsx',
  'components/marketing/site/home/hero.tsx',
  'components/instagram/ios-kit.tsx',
])
const TYPE_SCALE = new Set([12, 13, 15, 18, 22, 28, 36, 48, 64])

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name)
    if (statSync(full).isDirectory()) return sources(full)
    return /\.tsx?$/.test(name) ? [full] : []
  })
}

const files = [...sources(path.join(root, 'app')), ...sources(path.join(root, 'components'))]
  .map((full) => path.relative(root, full))
  .filter((rel) => !ILLUSTRATIONS.has(rel) && !rel.includes('design-preview'))

describe('design tokens', () => {
  it('uses only the type scale for pixel font sizes', () => {
    const off = files.flatMap((rel) =>
      [...readFileSync(path.join(root, rel), 'utf8').matchAll(/text-\[(\d+(?:\.\d+)?)px\]/g)]
        .filter((m) => !TYPE_SCALE.has(Number(m[1])))
        .map((m) => `${rel}: ${m[0]}`),
    )
    expect(off).toEqual([])
  })

  it('uses the radius tokens instead of ad-hoc pixel radii above 6px', () => {
    const off = files.flatMap((rel) =>
      [...readFileSync(path.join(root, rel), 'utf8').matchAll(/rounded(?:-[a-z]{1,2})?-\[(\d+(?:\.\d+)?)(px|rem)\]/g)]
        .filter((m) => (m[2] === 'rem' ? Number(m[1]) * 16 : Number(m[1])) > 6)
        .map((m) => `${rel}: ${m[0]}`),
    )
    expect(off).toEqual([])
  })

  it('uses the three motion speeds instead of numeric durations', () => {
    const off = files.flatMap((rel) =>
      [...readFileSync(path.join(root, rel), 'utf8').matchAll(/(?:^|[\s"'`:])duration-(\d+)(?=[\s"'`])/g)].map((m) => `${rel}: duration-${m[1]}`),
    )
    expect(off).toEqual([])
  })
})
