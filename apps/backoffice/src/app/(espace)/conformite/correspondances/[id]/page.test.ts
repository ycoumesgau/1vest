import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// BO-43 as the server renders it (D3 v188 `BO-43-correspondance-reelle`, `BO-43-source-etats`,
// `BO-43-correspondance`), `core`'s reads stood in for.
const read = vi.hoisted(() => ({
  hit: vi.fn(),
  file: vi.fn(),
  fileTimeline: vi.fn(),
  holderOf: vi.fn(),
  allSubscriptions: vi.fn(),
}))
vi.mock('../../../../../lib/core', async (actual) => ({
  ...(await actual<typeof import('../../../../../lib/core')>()),
  bo: { hit: read.hit, file: read.file, fileTimeline: read.fileTimeline },
  holderOf: read.holderOf,
  allSubscriptions: read.allSubscriptions,
}))
vi.mock('../../../../../lib/say', async (actual) => {
  const { formatsOf } = await import('../../../../../lib/formats')
  return {
    ...(await actual<typeof import('../../../../../lib/say')>()),
    words: async () => ({ ...formatsOf('fr'), me: { staffRoles: ['compliance'] } }),
  }
})
vi.mock('@1vest/portal/server', () => ({
  PATHS: { signIn: '/connexion' },
  callCore: vi.fn(),
  caller: vi.fn(),
}))
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('not found')
  },
  redirect: () => undefined,
  useRouter: () => ({ push: () => undefined }),
  usePathname: () => '/conformite',
  useSearchParams: () => new URLSearchParams(),
}))
vi.mock('../../../actions', () => ({ hitAction: () => undefined }))

const { default: HitReview } = await import('./page')

const line = (over: Record<string, unknown> = {}) => ({
  runId: 'r',
  provider: 'opensanctions',
  trigger: 'manual',
  ranAt: '2026-11-12T10:00:00.000Z',
  personId: 'p',
  organisationId: null,
  hitId: 'x1',
  providerEntityId: 'Q123',
  name: 'Camille VASSEUR',
  scoreBp: 8800,
  topics: ['role.pep'],
  details: { birthDate: '1972', lists: ['fr_maires', 'wd_peps'] },
  decision: 'pending',
  reason: null,
  ...over,
})
const render = async (screening: unknown[]) => {
  read.file.mockResolvedValue({
    id: 'f',
    holderId: 'h',
    status: 'in_review',
    blocks: [
      {
        kind: 'identity',
        data: { birthDate: '1972-03-14', birthPlace: 'Lyon', nationalities: ['FR'] },
      },
    ],
    requirements: [],
    requests: [],
    screening,
  })
  const page = await HitReview({
    params: Promise.resolve({ id: 'x1' }),
    searchParams: Promise.resolve({ dossier: 'f' }),
  })
  return renderToStaticMarkup(page).replace(/[  ]/g, ' ')
}

beforeEach(() => {
  read.hit.mockResolvedValue(null)
  read.fileTimeline.mockResolvedValue([])
  read.holderOf.mockResolvedValue({
    type: 'person',
    person: { firstNames: 'Camille', lastName: 'Vasseur', civility: 'Mme' },
  })
  read.allSubscriptions.mockResolvedValue([])
})

describe('BO-43, an entry read at the live provider', () => {
  it('shows each field, « Non donné » where the entry holds none, and a year as given', async () => {
    const html = await render([line()])
    expect(html.includes('1972')).toBe(true)
    // Birth place and nationality: the entry gives neither.
    expect(html.split('Non donné').length - 1).toBe(2)
  })

  it('counts its lists, names them, links to the entry in a new tab, and says it live', async () => {
    const html = await render([line()])
    expect(html.includes('un nom proche de Camille Vasseur figure sur 2 listes')).toBe(true)
    expect(html.includes('Maires (France)')).toBe(true)
    expect(
      html.includes('href="https://www.opensanctions.org/entities/Q123/"') &&
        html.includes('target="_blank"') &&
        html.includes('rel="noopener noreferrer"'),
    ).toBe(true)
    expect(html.includes('Du 12/11/2026, en direct')).toBe(true)
    expect(html.includes('Exemple de démonstration')).toBe(false)
  })

  it('says « y figure » for an entry with no list code, never « sur 0 listes »', async () => {
    const html = await render([line({ details: { lists: [] } })])
    expect(html.includes('un nom proche de Camille Vasseur y figure.')).toBe(true)
    expect(html.includes('0 listes')).toBe(false)
  })
})

describe('BO-43, an entry of the demonstration', () => {
  it('is marked « Exemple de démonstration » and links nowhere', async () => {
    const html = await render([line({ provider: 'simulated', providerEntityId: 'demo-1' })])
    expect(html.includes('Exemple de démonstration')).toBe(true)
    expect(html.includes('opensanctions.org/entities')).toBe(false)
    expect(html.includes('Non donné')).toBe(false)
  })
})

// J1's sixth step (core's `steps.ts`) opens this page as `?dossier=:file` and points
// `button[name="action"][value="clear"]`, not the form's last button: the twelfth replay.
describe('BO-43, as J1 clears its namesake', () => {
  it('is not found without its file: the match is read from it', async () => {
    const page = HitReview({
      params: Promise.resolve({ id: 'x1' }),
      searchParams: Promise.resolve({}),
    })
    await expect(page).rejects.toThrow('not found')
  })

  it('offers « Écarter » by its action, before « Confirmer », the form’s last button', async () => {
    const html = await render([line()])
    // The form's submit buttons, in order, as `name="action"` and their `value`.
    const sends = (html.match(/<button type="submit"[^>]*>/g) ?? [])
      .filter((b) => b.includes('name="action"'))
      .map((b) => b.match(/value="([a-z]+)"/)?.[1])
    expect(sends).toEqual(['clear', 'confirm'])
    // Cleared, the page comes back with its file: without it, not found after the gesture.
    expect(html.includes('name="back" value="/conformite/correspondances/x1?dossier=f"')).toBe(true)
  })
})
