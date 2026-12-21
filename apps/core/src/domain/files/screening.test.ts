import { describe, expect, it } from 'vitest'
import { DEMO_PROVIDER } from './screening'

const person = (name: string) => ({ kind: 'person' as const, id: 'p', name })

describe('the demonstration’s screening provider', () => {
  it('finds the namesake of S-B’s persona, whatever the case or the accents', async () => {
    for (const name of ['Étienne Rouvière', 'etienne  ROUVIERE']) {
      const [hit, ...rest] = await DEMO_PROVIDER.match(person(name))
      expect([hit?.providerEntityId, rest.length]).toEqual(['DEMO-NAMESAKE-2', 0])
    }
  })

  it('gives a namesake spelled otherwise, born elsewhere and earlier, for compliance to clear', async () => {
    const [hit] = await DEMO_PROVIDER.match(person('Étienne Rouvière'))
    expect([hit?.name, hit?.details?.birthDate, hit?.details?.birthPlace]).toEqual([
      'Etienne ROUVIER',
      '1951-06-02',
      'Saint-Étienne',
    ])
  })

  it('finds no one else, nor an organisation of that name', async () => {
    expect(await DEMO_PROVIDER.match(person('Camille Vasseur'))).toEqual([])
    expect(await DEMO_PROVIDER.match(person('Étienne Rouvières'))).toEqual([])
    expect(
      await DEMO_PROVIDER.match({ kind: 'organisation', id: 'o', name: 'Étienne Rouvière' }),
    ).toEqual([])
  })
})
