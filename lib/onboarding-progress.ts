import { aboutStepApplies, setupResumePhase, setupStepsFor, type SetupPhase } from '@/lib/onboarding/setup-steps'
import type { SetupState } from '@/lib/verticals/profile'

export interface OnboardingProgressSignals {
  completed: boolean
  hasProfile: boolean
  hasAgent: boolean
  hasKnowledge: boolean
  hasChannel: boolean
  /**
   * The setup answers (Workspace.businessProfile.setup). With a sales channel
   * the status follows the setup screen's own steps; without one (set up
   * before those steps existed) the four legacy milestones are used.
   */
  setup?: SetupState
  instagramConnected?: boolean
  /** A knowledge source or product exists (the agent template adds none). */
  hasSourceKnowledge?: boolean
  /** «معرفی کسب‌وکار» is answered for the current business type. */
  aboutDone?: boolean
}

const SETUP_STAGES = [
  { key: 'PROFILE', labelFa: 'اطلاعات کسب‌وکار' },
  { key: 'AGENT', labelFa: 'ساخت ایجنت' },
  { key: 'KNOWLEDGE', labelFa: 'دانش و محصولات' },
  { key: 'CHANNEL', labelFa: 'اتصال کانال' },
] as const

/** The setup screen's steps, as the admin panel names them. */
export const SETUP_PHASE_LABEL: Record<SetupPhase, string> = {
  business: 'اطلاعات کسب‌وکار',
  intro: 'با ویجنت آشنا شوید',
  site: 'خواندن سایت',
  instagram: 'پیج اینستاگرام',
  about: 'معرفی کسب‌وکار',
  test: 'گفتگوی آزمایشی',
  channel: 'اتصال کانال',
}

export type SetupStepStatus = 'done' | 'current' | 'waiting'

export interface SetupStepProgress {
  key: SetupPhase
  labelFa: string
  status: SetupStepStatus
}

export type OnboardingStageKey =
  | (typeof SETUP_STAGES)[number]['key']
  | Uppercase<SetupPhase>
  | 'FINISH'
  | 'COMPLETED'

export interface OnboardingProgress {
  stageKey: OnboardingStageKey
  labelFa: string
  completedMilestones: number
  totalMilestones: number
  readyToFinish: boolean
  /** The setup screen's steps for this owner; empty for legacy setups. */
  steps: SetupStepProgress[]
}

/**
 * Turns live or persisted onboarding signals into one admin-facing status.
 * This is intentionally pure so existing users can be classified without a
 * migration or rewriting their workspace rows.
 */
export function getOnboardingProgress(signals: OnboardingProgressSignals): OnboardingProgress {
  const channel = signals.setup?.salesChannel
  if (channel) return setupProgress(signals)

  if (signals.completed) {
    return {
      stageKey: 'COMPLETED',
      labelFa: 'فعال‌شده',
      completedMilestones: SETUP_STAGES.length,
      totalMilestones: SETUP_STAGES.length,
      readyToFinish: false,
      steps: [],
    }
  }

  const completedByKey = {
    PROFILE: signals.hasProfile,
    AGENT: signals.hasAgent,
    KNOWLEDGE: signals.hasKnowledge,
    CHANNEL: signals.hasChannel,
  } satisfies Record<(typeof SETUP_STAGES)[number]['key'], boolean>

  const completedMilestones = SETUP_STAGES.filter(
    (stage) => completedByKey[stage.key],
  ).length
  const nextStage = SETUP_STAGES.find((stage) => !completedByKey[stage.key])

  if (nextStage) {
    return {
      stageKey: nextStage.key,
      labelFa: nextStage.labelFa,
      completedMilestones,
      totalMilestones: SETUP_STAGES.length,
      readyToFinish: false,
      steps: [],
    }
  }

  return {
    stageKey: 'FINISH',
    labelFa: 'تأیید نهایی راه‌اندازی',
    completedMilestones,
    totalMilestones: SETUP_STAGES.length,
    readyToFinish: true,
    steps: [],
  }
}

/** The status in the setup screen's own steps (business → … → channel). */
function setupProgress(signals: OnboardingProgressSignals): OnboardingProgress {
  const setup = signals.setup
  const channel = setup?.salesChannel
  const aboutDone = Boolean(signals.aboutDone)
  const instagramConnected = Boolean(signals.instagramConnected)
  const aboutStep = aboutStepApplies({
    channel,
    setup,
    aboutDone,
    hasSourceKnowledge: signals.hasSourceKnowledge ?? signals.hasKnowledge,
    // A read in progress lives a few minutes in Redis; the admin view does
    // not wait on it.
    readRunning: false,
    instagramConnected,
  })
  const phases = setupStepsFor(channel, aboutStep)
  const total = phases.length
  const allDone = (status: SetupStepStatus = 'done') => phases.map((key) => ({ key, labelFa: SETUP_PHASE_LABEL[key], status }))

  if (signals.completed) {
    return { stageKey: 'COMPLETED', labelFa: 'فعال‌شده', completedMilestones: total, totalMilestones: total, readyToFinish: false, steps: allDone() }
  }

  const phase = setupResumePhase({
    hasProfile: signals.hasProfile,
    hasAgent: signals.hasAgent,
    hasKnowledge: signals.hasKnowledge,
    hasChannel: signals.hasChannel,
    instagramConnected,
    setup,
    aboutStep,
    aboutDone,
  })
  const at = Math.max(0, phases.indexOf(phase))
  // The last step with a live channel: only the owner's final «ورود به پنل» is left.
  const finish = phase === 'channel' && signals.hasChannel
  const steps = phases.map((key, index) => ({
    key,
    labelFa: SETUP_PHASE_LABEL[key],
    status: (finish || index < at ? 'done' : index === at ? 'current' : 'waiting') as SetupStepStatus,
  }))
  if (finish) {
    return { stageKey: 'FINISH', labelFa: 'تأیید نهایی راه‌اندازی', completedMilestones: total, totalMilestones: total, readyToFinish: true, steps }
  }
  return {
    stageKey: phase.toUpperCase() as Uppercase<SetupPhase>,
    labelFa: SETUP_PHASE_LABEL[phase],
    completedMilestones: at,
    totalMilestones: total,
    readyToFinish: false,
    steps,
  }
}
