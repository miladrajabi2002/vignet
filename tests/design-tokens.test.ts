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
// Form fields are the one exception: 16px on touch screens (globals.css),
// because iOS zooms the page into any focused field under 16px.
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

  it('keeps every form field at 16px on touch screens (iOS focus zoom)', () => {
    const css = readFileSync(path.join(root, 'app/globals.css'), 'utf8')
    const guard = css.match(/@media \(hover: none\) and \(pointer: coarse\) \{\s*input:not\([^{]+\{\s*font-size: ([^;]+);/)
    expect(guard?.[1]).toBe('16px !important')
    expect(css).toMatch(/@media \(max-width: 639px\) \{ \.ui-num input \{ font-size: 16px; \} \}/)
    const widget = readFileSync(path.join(root, 'public/widget/loader.src.js'), 'utf8')
    for (const field of ['.vgt-lead-input{', '.vgt-input{']) {
      const at = widget.indexOf(field)
      expect(at, field).toBeGreaterThan(-1)
      expect(widget.slice(at, widget.indexOf('}', at)), field).toContain('font-size:16px')
    }
  })

  it('scrolls elements only through lib/scroll-box (old engines lack Element.scrollTo)', () => {
    const off = [...files, ...sources(path.join(root, 'lib')).map((full) => path.relative(root, full))]
      .filter((rel) => rel !== 'lib/scroll-box.ts')
      .flatMap((rel) =>
        readFileSync(path.join(root, rel), 'utf8')
          .split('\n')
          .filter((line) => /\.(scrollTo|scrollBy|scroll)\(/.test(line) && !/\bwindow\.(scrollTo|scrollBy|scroll)\(/.test(line))
          .map((line) => `${rel}: ${line.trim()}`),
      )
    expect(off).toEqual([])
  })

  it('keeps the web widget on the same type scale (16px only for its fields)', () => {
    const off = ['public/widget/loader.src.js', 'public/widget/lite.src.js'].flatMap((rel) =>
      [...readFileSync(path.join(root, rel), 'utf8').matchAll(/font(?:-size)?:(?:\d{3} )?(\d+(?:\.\d+)?)px/g)]
        .filter((m) => !TYPE_SCALE.has(Number(m[1])) && Number(m[1]) !== 16)
        .map((m) => `${rel}: ${m[0]}`),
    )
    expect(off).toEqual([])
  })

  it('follows the phone keyboard only through lib/hooks/use-keyboard-fit', () => {
    // A shell that sizes itself from visualViewport on its own gets pushed
    // off screen by iOS (the chat link did). Use useKeyboardFit instead.
    const off = [...files, ...sources(path.join(root, 'lib')).map((full) => path.relative(root, full))]
      .filter((rel) => rel !== 'lib/hooks/use-keyboard-fit.ts')
      .filter((rel) => /\bvisualViewport\b/.test(readFileSync(path.join(root, rel), 'utf8').replace(/\/\/.*$/gm, '')))
    expect(off).toEqual([])
  })

  it('uses useKeyboardFit only on shells that are the whole page', () => {
    // On a sheet over a scrolling page it pushed the sheet behind the iOS
    // keyboard (payment sheet, Dec 2026): iOS already keeps those above it.
    const PAGE_SHELLS = ['app/(app)/c/[slug]/chat-client.tsx', 'components/vigento/vigento-chat.tsx']
    const users = files.filter((rel) => /\buseKeyboardFit\(/.test(readFileSync(path.join(root, rel), 'utf8')))
    expect(users.sort()).toEqual(PAGE_SHELLS.sort())
  })
})
