'use client'

import { useId, useState } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { cn } from '@/lib/utils'
import { formatDateTime } from '@/lib/format'
import type { ConversationReaction } from '@/lib/conversations/reactions'

// A reaction that arrived this recently pops in; older ones (on load, on
// scroll-back) simply sit there, the way a chat app shows them.
const FRESH_MS = 20_000

const HEART_EMOJI = /^(❤️?|♥️?|🩷|❣️?)$/u

function isHeart(emoji: string) {
        return HEART_EMOJI.test(emoji.trim())
}

/** The Instagram-style heart: a deep red body with a soft top light, not the flat system glyph. */
function GlossyHeart({ className }: { className?: string }) {
        const id = useId().replace(/:/g, '')
        return (
                <svg viewBox="0 0 24 24" aria-hidden="true" className={className}>
                        <defs>
                                <linearGradient id={`${id}-body`} x1="0.2" y1="0" x2="0.8" y2="1">
                                        <stop offset="0" stopColor="#ff6b81" />
                                        <stop offset="0.5" stopColor="#f5254a" />
                                        <stop offset="1" stopColor="#c8102e" />
                                </linearGradient>
                                <radialGradient id={`${id}-shine`} cx="0.32" cy="0.28" r="0.42">
                                        <stop offset="0" stopColor="#fff" stopOpacity="0.85" />
                                        <stop offset="1" stopColor="#fff" stopOpacity="0" />
                                </radialGradient>
                        </defs>
                        <path
                                d="M12 21.1c-.33 0-.66-.11-.93-.33C7.5 17.9 2.5 14 2.5 8.9 2.5 5.9 4.84 3.5 7.75 3.5c1.73 0 3.3.86 4.25 2.2.95-1.34 2.52-2.2 4.25-2.2 2.91 0 5.25 2.4 5.25 5.4 0 5.1-5 9-8.57 11.87-.27.22-.6.33-.93.33Z"
                                fill={`url(#${id}-body)`}
                        />
                        <ellipse cx="7.6" cy="8" rx="3.1" ry="2.1" transform="rotate(-28 7.6 8)" fill={`url(#${id}-shine)`} />
                </svg>
        )
}

type Group = { emoji: string; count: number; latest: ConversationReaction }

function groupReactions(reactions: ConversationReaction[]): Group[] {
        const groups = new Map<string, Group>()
        for (const reaction of reactions) {
                const key = isHeart(reaction.emoji) ? '❤️' : reaction.emoji
                const group = groups.get(key)
                if (group) {
                        group.count += 1
                        group.latest = reaction
                } else {
                        groups.set(key, { emoji: key, count: 1, latest: reaction })
                }
        }
        return [...groups.values()].slice(-3)
}

/**
 * Customer reactions to one message, drawn as a small raised badge that
 * overlaps the bubble's bottom edge (`overlap`) with a ring of the thread
 * background cut around it, so it reads as stuck onto the bubble.
 */
export function MessageReactions({
        reactions,
        side,
        locale,
        overlap,
}: {
        reactions: ConversationReaction[]
        side: 'start' | 'end'
        locale: 'fa' | 'en'
        overlap: boolean
}) {
        const reduceMotion = useReducedMotion()
        // Decided once on mount: a re-render must not replay the pop.
        const [fresh] = useState(() => {
                const newest = reactions.reduce((max, r) => Math.max(max, Date.parse(r.createdAt) || 0), 0)
                return Date.now() - newest < FRESH_MS
        })
        const groups = groupReactions(reactions)
        if (groups.length === 0) return null

        const fa = locale === 'fa'
        const total = reactions.length
        const label = fa ? 'واکنش مشتری به این پیام' : 'Customer reaction to this message'
        const latest = groups[groups.length - 1].latest
        const title = `${label} · ${formatDateTime(latest.createdAt, locale)}`

        const animate = fresh && !reduceMotion

        return (
                <div
                        className={cn(
                                'relative z-[2] flex max-w-full px-3',
                                overlap ? '-mt-2.5' : 'mt-1',
                                side === 'start' ? 'justify-start' : 'justify-end',
                        )}
                >
                        <motion.span
                                dir="ltr"
                                role="img"
                                aria-label={label}
                                title={title}
                                className="inline-flex h-[26px] select-none items-center gap-[3px] rounded-full bg-white px-[7px] shadow-[0_1px_2px_rgba(17,17,17,0.10),0_3px_8px_-2px_rgba(17,17,17,0.16)] ring-[2.5px] ring-white"
                                initial={animate ? { opacity: 0, transform: 'scale(0.3) translateY(4px)' } : false}
                                animate={{ opacity: 1, transform: 'scale(1) translateY(0px)' }}
                                transition={animate ? { type: 'spring', stiffness: 520, damping: 17, mass: 0.7 } : { duration: 0 }}
                                style={{ transformOrigin: side === 'start' ? 'left center' : 'right center' }}
                        >
                                {groups.map((group, index) => (
                                        <motion.span
                                                key={group.emoji}
                                                className="grid h-[18px] w-[18px] place-items-center"
                                                initial={animate ? { transform: 'scale(0)' } : false}
                                                animate={{ transform: 'scale(1)' }}
                                                transition={
                                                        animate
                                                                ? { type: 'spring', stiffness: 640, damping: 13, delay: 0.06 + index * 0.05 }
                                                                : { duration: 0 }
                                                }
                                        >
                                                {isHeart(group.emoji) ? (
                                                        <GlossyHeart className="h-[17px] w-[17px] drop-shadow-[0_1px_1px_rgba(200,16,46,0.30)]" />
                                                ) : (
                                                        <span className="emoji-glyph text-[15px] leading-none">{group.emoji}</span>
                                                )}
                                        </motion.span>
                                ))}
                                {total > 1 && (
                                        <span className="ps-0.5 pe-[1px] text-[11.5px] font-semibold tabular-nums text-[var(--text-secondary)]">
                                                {total.toLocaleString(fa ? 'fa-IR' : 'en-US')}
                                        </span>
                                )}
                        </motion.span>
                </div>
        )
}
