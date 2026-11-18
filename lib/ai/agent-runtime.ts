/**
 * Customer-facing agent generation is intentionally managed by the platform.
 * Keeping these values out of agent forms prevents confusing per-agent knobs
 * and gives every web/messenger surface the same predictable reply profile.
 */
// Customer-facing business answers benefit from lower variance: it keeps
// policy boundaries, one-question flow and catalog wording stable while the
// prompt still carries the brand's conversational tone.
export const AGENT_RESPONSE_TEMPERATURE = 0.3
export const AGENT_MAX_RESPONSE_TOKENS = 600

/**
 * Turns that state a price, stock or an order's status get a lower
 * temperature (C-4): a number or a status must come out the same every time.
 * Decided from the turn's skill plan, so no wording heuristics are involved.
 */
export const AGENT_FACT_TEMPERATURE = 0.1

export function agentResponseTemperature(plan: { active: ReadonlyArray<{ key: string }> }): number {
  const factual = plan.active.some((skill) => skill.key === 'order-tracking' || skill.key === 'product-consultation')
  return factual ? AGENT_FACT_TEMPERATURE : AGENT_RESPONSE_TEMPERATURE
}
