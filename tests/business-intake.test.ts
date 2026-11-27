import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  firstMissingIntake,
  intakeQuestionsFor,
  intakeToText,
  isIntakeQuestionShown,
  normalizeIntakeAnswers,
} from '@/lib/onboarding/business-intake'
import { aboutStepApplies, setupResumePhase, setupStepsFor } from '@/lib/onboarding/setup-steps'
import { getOnboardingProgress } from '@/lib/onboarding-progress'
import { BUSINESS_TYPES } from '@/lib/verticals/registry'
import { normalizeBusinessProfile, readBusinessProfile } from '@/lib/verticals/profile'

const commerce = {
  offer: 'مانتو و شومیز زنانه، سایز ۳۶ تا ۵۴',
  prices: 'از ۶۵۰ هزار تا ۲ میلیون',
  delivery: ['post', 'pickup'],
  deliveryTerms: 'تهران ۱ روزه، شهرستان ۳ روز',
  pickupAddress: 'تهران، پاساژ نور، واحد ۱۲',
  payment: ['card'],
  returns: 'seven',
  faq: 'جنس پارچه چیه؟ نخ‌پنبه، آب نمی‌ره.',
}

describe('«معرفی کسب‌وکار» questions', () => {
  it('asks every business type its own questions, each with an offer and nothing left unanswerable', () => {
    for (const type of BUSINESS_TYPES) {
      const questions = intakeQuestionsFor(type)
      expect(questions[0].key).toBe('offer')
      expect(new Set(questions.map((question) => question.key)).size).toBe(questions.length)
      for (const question of questions) {
        if (question.kind === 'chips' || question.kind === 'choice') expect(question.options?.length).toBeGreaterThan(1)
        else expect(question.placeholderFa).toBeTruthy()
        if (question.showIf) expect(questions.some((other) => other.key === question.showIf!.key)).toBe(true)
      }
    }
    expect(intakeQuestionsFor('APPOINTMENTS').map((question) => question.key)).toContain('hours')
    expect(intakeQuestionsFor('SERVICES').map((question) => question.key)).toContain('leadInfo')
    expect(intakeQuestionsFor('SUPPORT').map((question) => question.key)).toContain('escalate')
  })

  it('requires every shown question and asks follow-ups only when they apply', () => {
    expect(firstMissingIntake('COMMERCE', {})?.key).toBe('offer')
    expect(firstMissingIntake('COMMERCE', { ...commerce, faq: 'کوتاه' })?.key).toBe('faq')
    expect(firstMissingIntake('COMMERCE', commerce)).toBeNull()
    const deliveryTerms = intakeQuestionsFor('COMMERCE').find((question) => question.key === 'deliveryTerms')!
    expect(isIntakeQuestionShown(deliveryTerms, { delivery: ['pickup'] })).toBe(false)
    expect(isIntakeQuestionShown(deliveryTerms, { delivery: ['tipax'] })).toBe(true)
    const { deliveryTerms: _terms, ...pickupOnly } = commerce
    expect(firstMissingIntake('COMMERCE', { ...pickupOnly, delivery: ['pickup'] })).toBeNull()
  })

  it('keeps only known options and drops answers to hidden questions', () => {
    const answers = normalizeIntakeAnswers('COMMERCE', { ...commerce, delivery: ['pickup', 'teleport'], deliveryTerms: 'left over', extra: 'x' })
    expect(answers?.delivery).toEqual(['pickup'])
    expect(answers).not.toHaveProperty('deliveryTerms')
    expect(answers).not.toHaveProperty('extra')
    expect(normalizeIntakeAnswers('COMMERCE', { ...commerce, returns: 'forever' })).toBeNull()
  })

  it('writes the answers as a plain knowledge text with option labels', () => {
    const text = intakeToText('COMMERCE', 'گلدان‌سرا', normalizeIntakeAnswers('COMMERCE', commerce)!)
    expect(text).toContain('## معرفی گلدان‌سرا')
    expect(text).toContain('پست، تحویل حضوری')
    expect(text).toContain('تا ۷ روز بعد از تحویل')
  })

  it('keeps the answers through every profile rebuild', () => {
    const intake = { type: 'COMMERCE', version: 1, answers: { offer: 'مانتو' }, at: '2026-11-20T10:00:00.000Z' }
    const stored = normalizeBusinessProfile({ businessName: 'گلدان‌سرا', capabilities: ['products'], extras: [], locale: 'fa', intake })
    const read = readBusinessProfile(stored, 'COMMERCE')
    expect(read?.intake).toEqual(intake)
    expect(readBusinessProfile(normalizeBusinessProfile({ ...read!, locale: 'fa' }), 'COMMERCE')?.intake).toEqual(intake)
  })
})

describe('when «معرفی کسب‌وکار» is a step', () => {
  const base = { setup: undefined, aboutDone: false, hasSourceKnowledge: false, readRunning: false, instagramConnected: false }

  it('is always one without a site or page, before the test chat', () => {
    expect(setupStepsFor('none')).toEqual(['business', 'intro', 'about', 'test', 'channel'])
    expect(aboutStepApplies({ ...base, channel: 'none' })).toBe(true)
  })

  it('joins a site or page path only when reading it left the agent with nothing', () => {
    expect(aboutStepApplies({ ...base, channel: 'site' })).toBe(false)
    expect(aboutStepApplies({ ...base, channel: 'site', setup: { site: 'skipped' } })).toBe(true)
    expect(aboutStepApplies({ ...base, channel: 'site', setup: { site: 'done' }, hasSourceKnowledge: true })).toBe(false)
    expect(aboutStepApplies({ ...base, channel: 'site', setup: { site: 'done' }, readRunning: true })).toBe(false)
    expect(aboutStepApplies({ ...base, channel: 'both', setup: { site: 'skipped' } })).toBe(false)
    expect(aboutStepApplies({ ...base, channel: 'both', setup: { site: 'skipped', instagram: 'requested' } })).toBe(true)
    expect(setupStepsFor('site', true)).toEqual(['business', 'intro', 'site', 'about', 'test', 'channel'])
  })

  it('cannot be skipped: an unanswered owner resumes on it', () => {
    const resume = { hasProfile: true, hasAgent: true, hasKnowledge: false, hasChannel: false, instagramConnected: false }
    expect(setupResumePhase({ ...resume, setup: { salesChannel: 'none', test: 'seen' }, aboutStep: true })).toBe('about')
    expect(setupResumePhase({ ...resume, hasKnowledge: true, setup: { salesChannel: 'none' }, aboutStep: true, aboutDone: true })).toBe('test')
  })
})

describe('admin onboarding status follows the setup steps', () => {
  it('names the step and its place among this owner’s steps', () => {
    const progress = getOnboardingProgress({
      completed: false, hasProfile: true, hasAgent: true, hasKnowledge: false, hasChannel: false,
      setup: { salesChannel: 'none', intro: 'seen' },
    })
    expect(progress.stageKey).toBe('ABOUT')
    expect(progress.labelFa).toBe('معرفی کسب‌وکار')
    expect(progress.completedMilestones).toBe(2)
    expect(progress.totalMilestones).toBe(5)
    expect(progress.steps.map((step) => step.status)).toEqual(['done', 'done', 'current', 'waiting', 'waiting'])
  })

  it('is ready to finish once a channel is live on the last step', () => {
    const progress = getOnboardingProgress({
      completed: false, hasProfile: true, hasAgent: true, hasKnowledge: true, hasChannel: true,
      setup: { salesChannel: 'site', site: 'done', test: 'seen' }, hasSourceKnowledge: true,
    })
    expect(progress.stageKey).toBe('FINISH')
    expect(progress.readyToFinish).toBe(true)
  })

  it('keeps the setup step in the admin source', () => {
    const page = readFileSync(join(process.cwd(), 'app/(app)/admin/(dash)/users/[userId]/page.tsx'), 'utf8')
    expect(page).toContain('title="مشخصات راه‌اندازی"')
    expect(page).not.toContain('index > 5')
  })
})
