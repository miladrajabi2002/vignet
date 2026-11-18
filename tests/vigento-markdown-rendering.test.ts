import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const source = (file: string) => readFileSync(path.join(process.cwd(), file), 'utf8')

describe('Vigento assistant Markdown rendering', () => {
  it('renders answers as Markdown and the owner’s messages as plain text', () => {
    const chat = source('components/vigento/vigento-chat.tsx')

    expect(chat).toContain("import { ConversationText } from '@/components/chat/conversation-bubble'")
    // Answers go through ConversationText with markdown on…
    expect(chat).toMatch(/<ConversationText text=\{m\.content\} markdown /)
    // …while the owner's own text is a plain paragraph.
    expect(chat).toContain('function UserText(')
  })

  it('serves the user panel and the admin console from the same shell', () => {
    expect(source('components/vigento/vigento-user-chat.tsx')).toContain('<VigentoChat')
    expect(source('components/vigento/vigento-admin-chat.tsx')).toContain('<VigentoChat')
    expect(source('components/vigento/vigento-admin-chat.tsx')).toContain('/api/admin/vigento/actions')
  })
})
