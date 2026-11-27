import type { SalesChannelValue, SetupState } from '@/lib/verticals/profile'

/**
 * Which setup steps an owner sees and where they resume. Shared by the setup
 * screen and the sign-in form, whose morph draws the setup card's top bar
 * («قدم ۲ از ۴») before the page swap: both must agree on the numbers.
 * Client-safe (no server imports).
 */

export type SetupPhase = 'business' | 'intro' | 'site' | 'instagram' | 'about' | 'test' | 'channel'


/**
 * `about` («معرفی کسب‌وکار») is always asked without a site or page; with
 * one, only when reading it gave the agent nothing (see aboutStepApplies).
 */
export function setupStepsFor(channel: SalesChannelValue | null | undefined, about = false): SetupPhase[] {
  const steps: SetupPhase[] = ['business', 'intro']
  if (!channel || channel === 'site' || channel === 'both') steps.push('site')
  if (!channel || channel === 'instagram' || channel === 'both') steps.push('instagram')
  if (channel === 'none' || (channel && about)) steps.push('about')
  steps.push('test', 'channel')
  return steps
}

export interface AboutStepInput {
  channel: SalesChannelValue | null | undefined
  setup?: SetupState
  /** Answers are saved for the current business type. */
  aboutDone: boolean
  /** The agent has a knowledge source or a product (the template adds none). */
  hasSourceKnowledge: boolean
  /** A site or Instagram read is still running. */
  readRunning: boolean
  instagramConnected: boolean
}

/**
 * Whether «معرفی کسب‌وکار» is one of this owner's steps. Without a site or
 * page it always is. With one, it joins once the site/page steps are behind
 * the owner and they left the agent with nothing: a site skipped or not read,
 * a page only sent to support, a read that found no text. Once answered it
 * stays in the list, so the way back and the step count do not change.
 */
export function aboutStepApplies(input: AboutStepInput): boolean {
  const { channel, setup } = input
  if (channel === 'none' || input.aboutDone) return true
  if (!channel || input.hasSourceKnowledge || input.readRunning) return false
  const steps = setupStepsFor(channel)
  if (steps.includes('site') && !setup?.site) return false
  if (steps.includes('instagram') && !setup?.instagram && !input.instagramConnected) return false
  return true
}

export interface SetupResumeInput {
  hasProfile: boolean
  hasAgent: boolean
  hasKnowledge: boolean
  hasChannel: boolean
  instagramConnected: boolean
  setup?: SetupState
  /** Back from Instagram's login (`?ig_connected=1`). */
  instagramReturn?: boolean
  /** Back from Instagram's login with a failure (`?ig_error=...`). */
  instagramError?: boolean
  /** «معرفی کسب‌وکار» is one of the steps (aboutStepApplies). */
  aboutStep?: boolean
  /** …and its answers are saved for the current business type. */
  aboutDone?: boolean
}

/**
 * Where setup resumes. Saved progress lets the page and the sign-in morph
 * draw the same step on first paint.
 */
export function setupResumePhase(input: SetupResumeInput): SetupPhase {
  const { setup } = input
  const testDone = setup?.test === 'seen' && input.hasKnowledge
  if (!input.hasProfile || !input.hasAgent) return 'business'
  // Instagram is connected from the last step (in place, no other tab);
  // its login comes back here, so land on that step again, with the result.
  if ((input.instagramReturn || input.instagramError) && setup?.test === 'seen') return 'channel'
  // Set up before the five steps existed: carry on where they were.
  if (!setup?.salesChannel) return input.hasChannel || testDone ? 'channel' : 'test'
  const steps = setupStepsFor(setup.salesChannel, input.aboutStep)
  if (input.instagramReturn && steps.includes('instagram')) return 'instagram'
  // Owners with saved work in a later step can resume there even if they
  // passed the introduction before it was tracked.
  const passedIntro = setup.intro || setup.site || setup.platform || setup.instagram || setup.test
    || input.aboutDone || input.instagramConnected || input.hasChannel
  if (!passedIntro) return 'intro'
  if (steps.includes('site') && !setup.site) return 'site'
  if (steps.includes('instagram') && !input.instagramConnected && !setup.instagram) return 'instagram'
  // No skip: an owner who has not answered comes back here, whatever came after.
  if (steps.includes('about') && !input.aboutDone) return 'about'
  return input.hasChannel || testDone ? 'channel' : 'test'
}
