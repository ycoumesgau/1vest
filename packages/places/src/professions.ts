import english from '../data/professions-en.json'
import french from '../data/professions-fr.json'
import type { Profession } from './index'

/**
 * The professions a portal offers for an occupation (`scripts/lists.mjs`): Insee's labels of the
 * PCS 2020, masculine and feminine, and the example occupations of ISCO-08 in English.
 */
export const PROFESSIONS_FR: readonly Profession[] = (french.professions as string[][]).map(
  ([masculine, feminine]) => ({
    masculine: masculine as string,
    feminine: feminine ?? (masculine as string),
  }),
)

export const PROFESSIONS_EN: readonly string[] = english.professions

/** Where each list comes from, for the record and the screens that cite it. */
export const PROFESSIONS_SOURCE = { fr: french.source, en: english.source } as const
