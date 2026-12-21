// « Corriger mon adresse » on an item asked (#934): the file's step « Coordonnées », back to the
// answer page; any other `retour` is ignored.

import { describe, expect, it, vi } from 'vitest'

vi.mock('@/components/file/steps/contact-step', () => ({ ContactStep: () => null }))

const { default: Page } = await import('./page')
const back = async (retour?: string) =>
  ((await Page({ searchParams: Promise.resolve({ retour }) })) as { props: { back: unknown } })
    .props.back

describe('/dossier/coordonnees?retour=', () => {
  it('goes back to an answer page, and nowhere else', async () => {
    expect(await back('/profil/dossier/demandes/r-1')).toBe('/profil/dossier/demandes/r-1')
    expect(await back('https://exemple.fr')).toBe(null)
    expect(await back('/profil/dossier/demandes/r-1/../../x')).toBe(null)
    expect(await back('https://evil.example/profil/dossier/demandes/r-1')).toBe(null)
    expect(await back('//evil.example/profil/dossier/demandes/r-1')).toBe(null)
    expect(await back('\\evil.example/profil/dossier/demandes/r-1')).toBe(null)
    expect(await back(['/profil/dossier/demandes/r-1'] as unknown as string)).toBe(null)
    expect(await back()).toBe(null)
  })
})
