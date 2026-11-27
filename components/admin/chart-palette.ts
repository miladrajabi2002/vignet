/**
 * The one chart palette, for the user dashboard and the owner console alike.
 * A plain module (no 'use client') so server pages can pass these to the
 * client charts as ordinary strings.
 *
 * Use dark gold for the main series and neutral shades for comparisons.
 * The amber handoff and red error series keep their status colours.
 */

/** Ink: the second series. */
export const CHART_INK = '#111111'
/** The accent (--signal): the first series. */
export const CHART_ACCENT = '#8a6300'
/** Light grey for a secondary fill, such as incoming volume. */
export const CHART_LIGHT_GREY = '#d6d3d1'
/** Warm grey: the third series. */
export const CHART_GREY = '#8c8780'
/** Status, never decoration: a conversation handed to a human. */
export const CHART_HANDOFF = '#d97706'
/** Status, never decoration: errors and failures. */
export const CHART_ERROR = '#dc2626'

/** Donut/pie series: the accent first, then ink, grey and their quieter steps. */
export const CHART_COLORS = [
  CHART_ACCENT,
  CHART_INK,
  CHART_GREY,
  '#3f3f46',
  CHART_LIGHT_GREY,
  '#55524c',
  '#a8a29e',
  '#f5f5f3',
]

/**
 * One colour per plan, wherever a plan is drawn (the plan mix, the ring around
 * an account's avatar). Pro uses the accent and the other plans use
 * distinct neutral shades.
 */
export const PLAN_COLOR: Record<string, string> = {
  BUSINESS: CHART_INK,
  PRO: CHART_ACCENT,
  STARTER: '#55524c',
  TRIAL: CHART_GREY,
}
