import { describe, expect, it } from 'vitest'
import { getOnboardingProgress } from '@/lib/onboarding-progress'
import { setupResumePhase, setupStepsFor } from '@/lib/onboarding/setup-steps'
import { normalizeBusinessProfile, readBusinessProfile } from '@/lib/verticals/profile'

const emptySignals = {
  completed: false,
  hasProfile: false,
  hasAgent: false,
  hasKnowledge: false,
  hasChannel: false,
}

describe('the onboarding introduction', () => {
  const resume = { ...emptySignals, hasProfile: true, hasAgent: true, instagramConnected: false }

  it.each([['site', 'site'], ['instagram', 'instagram'], ['both', 'site'], ['none', 'about']] as const)(
    'resumes at step two for %s until the owner continues to %s',
    (channel, next) => {
      const setup = { salesChannel: channel }
      const progress = getOnboardingProgress({ ...resume, setup })
      expect(setupStepsFor(channel)[1]).toBe('intro')
      expect(progress.stageKey).toBe('INTRO')
      expect(progress.steps[1]).toEqual({ key: 'intro', labelFa: 'با ویجنت آشنا شوید', status: 'current' })

      const stored = normalizeBusinessProfile({
        businessName: 'Vigent', capabilities: ['support'], extras: [], locale: 'fa', setup: { ...setup, intro: 'seen' },
      })
      expect(setupResumePhase({ ...resume, setup: readBusinessProfile(stored)?.setup })).toBe(next)
    },
  )

  it('keeps the resume position for owners who already saved work in later steps', () => {
    expect(setupResumePhase({ ...resume, setup: { salesChannel: 'site', platform: 'builder' } })).toBe('site')
    expect(setupResumePhase({ ...resume, setup: { salesChannel: 'both', site: 'done' } })).toBe('instagram')
    expect(setupResumePhase({ ...resume, aboutDone: true, setup: { salesChannel: 'none' } })).toBe('test')
    expect(setupResumePhase({ ...resume, hasKnowledge: true, setup: { salesChannel: 'none', test: 'seen' }, aboutDone: true })).toBe('channel')
  })
})

describe('admin onboarding progress', () => {
  it('reports the first live prerequisite instead of trusting a stored step number', () => {
    expect(getOnboardingProgress(emptySignals).stageKey).toBe('PROFILE')
    expect(getOnboardingProgress({
      ...emptySignals,
      hasProfile: true,
      hasAgent: true,
    }).stageKey).toBe('KNOWLEDGE')
  })

  it('keeps the first missing prerequisite for non-contiguous legacy data', () => {
    const progress = getOnboardingProgress({
      ...emptySignals,
      hasAgent: true,
      hasKnowledge: true,
    })

    expect(progress.stageKey).toBe('PROFILE')
    expect(progress.completedMilestones).toBe(2)
  })

  it('separates ready-to-finish users from users missing setup data', () => {
    const progress = getOnboardingProgress({
      completed: false,
      hasProfile: true,
      hasAgent: true,
      hasKnowledge: true,
      hasChannel: true,
    })

    expect(progress.stageKey).toBe('FINISH')
    expect(progress.readyToFinish).toBe(true)
  })

  it('keeps an already completed legacy onboarding authoritative', () => {
    const progress = getOnboardingProgress({
      ...emptySignals,
      completed: true,
    })

    expect(progress.stageKey).toBe('COMPLETED')
    expect(progress.completedMilestones).toBe(progress.totalMilestones)
  })
})
