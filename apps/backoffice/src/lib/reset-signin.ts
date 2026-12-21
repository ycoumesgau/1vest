import type { Say } from './formats'

/** BO-94's three checkpoints (`core`'s keys), in the order of the design. */
export const CHECKPOINTS = [
  'retail_to_check',
  'retail_funded',
  'institutional_in_progress',
] as const

type Words = { title: string; text: string }

/**
 * BO-01 after a reset (D3 v237, state 5): D0 v160's information banner, its words by the reset,
 * `demo`, `full` or a checkpoint's key; and the one the address asks for, if it names one of them.
 */
export function resetSignIn(
  say: Say,
  query: { remise?: string; reprise?: string },
): { variants: Record<string, Words>; asked: Words | undefined } {
  const variants: Record<string, Words> = {
    demo: { title: say('ui.reset.signin.title'), text: say('ui.reset.signin.demo') },
    full: { title: say('bo.demo.signin.full.title'), text: say('bo.demo.signin.full') },
  }
  for (const key of CHECKPOINTS)
    variants[key] = {
      title: say('bo.demo.signin.point.title', { point: say(`bo.demo.point.${key}`) }),
      text: say('bo.demo.signin.point'),
    }
  // Only a reset's own words: the address names no other text.
  const point = CHECKPOINTS.find((key) => key === query.reprise)
  const asked = query.remise === 'demo' || query.remise === 'full' ? query.remise : point
  return { variants, asked: asked ? variants[asked] : undefined }
}
