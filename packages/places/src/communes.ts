import file from '../data/communes.json'
import type { Commune } from './index'

/**
 * The communes of the official geographic code (`scripts/generate.mjs`): today's communes, the
 * municipal districts of Paris, Lyon and Marseille, the communes of the overseas collectivities,
 * and the former communes under their last name, one entry per code.
 */
type Row = [code: string, name: string, department: number, former?: 1]

const departments = file.departments as [string, string][]

export const COMMUNES: readonly Commune[] = (file.communes as Row[]).map(
  ([code, name, at, former]) => {
    const [depCode, depName] = departments[at] as [string, string]
    const commune: Commune = { code, name, department: { code: depCode, name: depName } }
    if (former) commune.former = true
    return commune
  },
)

/** Where the list comes from, for the record and the screens that cite it. */
export const COMMUNES_SOURCE: string = file.source

const byCode = new Map(COMMUNES.map((c) => [c.code, c]))

/** The commune of an official code, or undefined. */
export const communeOf = (code: string): Commune | undefined => byCode.get(code)
