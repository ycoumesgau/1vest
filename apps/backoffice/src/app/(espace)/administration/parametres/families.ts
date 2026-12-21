import { complianceHeld } from '../../../../lib/compliance-params'
import { TASK_DELAYS } from '../../../../lib/delays'
import type { Words } from '../../../../lib/say'
import { SPOT_SETTINGS, spotSettingsOf } from '../../../../lib/spot-check-settings'

/**
 * The families of BO-94 « Paramètres » built so far, in the canvas's order (D3 v172: the list of
 * sections, alphabetical, opening on « Conformité »), each with its own address.
 */
const FAMILIES = [
  { key: 'compliance', href: '/administration/parametres/conformite' },
  { key: 'work', href: '/administration/parametres/file-de-travail' },
  // D3 v202 `BO-94-remuneration`: its « Contrôle par sondage » form (#850).
  { key: 'remuneration', href: '/administration/parametres/remuneration' },
] as const

export type Family = (typeof FAMILIES)[number]['key']

/**
 * The families `core` holds values for, each as its page reads them: a family missing one is not
 * offered, so neither the tab nor a section leads to a page that cannot show it.
 */
export function familiesHeld(params: readonly { key: string; value: unknown }[]) {
  const value = (key: string) => params.find((p) => p.key === key)?.value
  const held: Record<Family, boolean> = {
    compliance: complianceHeld(value) !== null,
    work: params.some((p) => p.key === TASK_DELAYS),
    remuneration: spotSettingsOf(value(SPOT_SETTINGS)) !== null,
  }
  return FAMILIES.filter((f) => held[f.key])
}

export const familyLinks = (
  w: Words,
  current: Family,
  params: readonly { key: string; value: unknown }[],
) =>
  familiesHeld(params).map((f) => ({
    key: f.key,
    href: f.href,
    label: w.say(`bo.params.family.${f.key}`),
    current: f.key === current,
  }))
