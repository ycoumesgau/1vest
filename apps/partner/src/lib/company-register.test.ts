// PAR-22 step 2 compared with the register of beneficial owners (D2 v198 `PAR-22-societe-etats`
// 1, #1245): said when the register names the graph's beneficial owners at their share; a gap
// or an empty register is undrawn (#1290), so nothing is said.
import { describe, expect, it } from 'vitest'
import { registerCheck } from './company-register'

const owner = (personId: string, name: string, percentBp: number | null) => ({
  personId,
  name,
  percentBp,
})
const candidate = (personId: string, shareBp: number | null) => ({
  personId,
  name: null,
  shareBp,
  linkIds: [],
})
const male = () => false
const plain = (s: string | undefined) => s?.replace(/\s/g, ' ')

describe('step 2 compared with the register', () => {
  it('says the graph is the register’s, the owner alone with their share, in their gender', () => {
    const said = registerCheck(
      { owners: [owner('p1', 'Étienne Rouvière', 10_000)] },
      { candidates: [candidate('p1', 10_000)] },
      male,
      'fr',
    )
    expect(said?.title).toBe('Conforme au registre des bénéficiaires effectifs.')
    expect(plain(said?.text)).toBe(
      'Étienne Rouvière y figure seul, avec 100 % du capital. Un écart s’afficherait sur la ligne de la personne, et la conformité de 1vest le traiterait.',
    )
    const anne = registerCheck(
      { owners: [owner('p2', 'Anne Santerre', null)] },
      { candidates: [candidate('p2', 10_000)] },
      () => true,
      'fr',
    )
    expect(anne?.text).toContain('Anne Santerre y figure seule.')
  })

  it('names several owners with their shares', () => {
    const said = registerCheck(
      { owners: [owner('p1', 'Étienne Rouvière', 6_000), owner('p2', 'Iris Rouvière', 4_000)] },
      { candidates: [candidate('p2', 4_000), candidate('p1', 6_000)] },
      male,
      'fr',
    )
    expect(plain(said?.text)).toContain('Y figurent Étienne Rouvière (60 %), Iris Rouvière (40 %).')
  })

  it('never says « conforme » on an owner found on links still to validate', () => {
    const said = registerCheck(
      { owners: [owner('p1', 'Étienne Rouvière', 10_000)] },
      { candidates: [{ ...candidate('p1', 10_000), toValidate: true }] },
      male,
      'fr',
    )
    expect(said).toBeNull()
  })

  it('says nothing on a gap: another person, another share, one more or less', () => {
    const register = { owners: [owner('p1', 'Étienne Rouvière', 10_000)] }
    for (const candidates of [
      [candidate('p9', 10_000)],
      [candidate('p1', 7_500)],
      [candidate('p1', 10_000), candidate('p2', 3_000)],
      [],
    ]) {
      expect(registerCheck(register, { candidates }, male, 'fr')).toBeNull()
    }
  })

  it('says nothing when the register holds nothing or was not read', () => {
    const candidates = [candidate('p1', 10_000)]
    expect(registerCheck({ owners: null }, { candidates }, male, 'fr')).toBeNull()
    expect(registerCheck(null, { candidates }, male, 'fr')).toBeNull()
  })
})
