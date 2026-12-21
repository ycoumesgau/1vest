// « Écrire à mon conseiller » of a retail client who represents a company her adviser follows (D1
// suite v69 3 a, #1307): « Au nom de » offers herself first, then the company, herself chosen from
// « Mon conseiller », the company from the company; what leaves goes for the holder chosen.
import { beforeEach, describe, expect, it, vi } from 'vitest'

const ME = '6f1c0d2e-3a4b-4c5d-8e6f-7a8b9c0d1e2f'
const COMPANY = '0f1e2d3c-4b5a-4968-8776-655443322110'
const OTHER = '9e8d7c6b-5a4f-4e3d-8c2b-1a0f9e8d7c6b'
const ADVISER = { id: '1a2b3c4d-5e6f-4a1b-8c2d-3e4f5a6b7c8d', name: 'Julien Abadie' }
const FIRM = { id: 'f1', name: 'Hélianthe Patrimoine', city: 'Lyon' }

let me: Record<string, unknown> | null = null
const sent: unknown[] = []
const team = vi.hoisted(() => vi.fn(async () => null))
vi.mock('@/lib/core', () => ({
  holderId: async () => ME,
  api: {
    holder: async (id: string) => (id === ME ? me : null),
    subscriptions: async () => [
      {
        id: 's-me',
        holderId: ME,
        status: 'awaiting_signature',
        reference: 'A',
        createdAt: '2026-11-24T10:00:00Z',
        signedAt: null,
        fund: { name: '1vest Capital Europe 3' },
        shareClass: { code: 'A' },
      },
      {
        id: 's-co',
        holderId: COMPANY,
        status: 'awaiting_signature',
        reference: 'B',
        createdAt: '2026-11-28T10:00:00Z',
        signedAt: null,
        fund: { name: '1vest Capital Europe 3' },
        shareClass: { code: 'A' },
      },
    ],
  },
}))
vi.mock('next/navigation', () => ({
  redirect: (to: string) => {
    throw new Error(`redirect ${to}`)
  },
}))
vi.mock('../../aide/actions', () => ({ prepareAttachment: vi.fn() }))
vi.mock('../team', () => ({ teamOf: team }))
vi.mock('./actions', () => ({
  sendToAdviser: async (...args: unknown[]) => {
    sent.push(['own', ...args])
    return { ok: false, error: 'down' }
  },
  sendForEntity: async (...args: unknown[]) => {
    sent.push(['for', ...args])
    return { ok: false, error: 'down' }
  },
}))
vi.mock('./write-form', () => ({ WriteForm: () => null }))
vi.mock('@1vest/portal/server', () => ({ locale: async () => 'fr' }))

const { default: Page } = await import('./page')

/** The form's props, as the page hands them to `WriteForm`. */
async function form(asked: Record<string, string> = {}) {
  const page = await Page({ searchParams: Promise.resolve(asked) })
  const main = (page.props as { main: { props: { children: { props: unknown }[] } } }).main
  return main.props.children[0]?.props as {
    onBehalf?: { id: string; name: string; description?: string; self?: boolean }[]
    onBehalfOnArrival?: string
    about: { subscription: { entries: { value: string; for?: string }[] } }
    send: (input: unknown) => Promise<unknown>
  }
}

beforeEach(() => {
  sent.length = 0
  team.mockClear()
  me = {
    id: ME,
    type: 'person',
    person: { civility: 'M.', firstNames: 'Étienne', lastName: 'Rouvière' },
    referent: ADVISER,
    adviserFirm: FIRM,
    writesFor: [{ holderId: COMPANY, name: 'Rouvière Participations SAS', legalForm: 'SAS' }],
  }
})

describe('« Au nom de » in a representative’s own form (D1 suite v69 3 a, #1307)', () => {
  it('offers « Vous » first, then the company with her office, « Vous » chosen', async () => {
    const f = await form()
    expect(f.onBehalf).toEqual([
      {
        id: ME,
        name: 'Vous, Étienne Rouvière',
        description: 'Votre dossier et vos souscriptions',
        self: true,
      },
      {
        id: COMPANY,
        name: 'Rouvière Participations SAS',
        description: 'Vous la représentez : au titre de la présidence',
      },
    ])
    expect(f.onBehalfOnArrival).toBe(ME)
    // « Une souscription » follows the holder chosen.
    expect(f.about.subscription.entries.map((e) => [e.value, e.for])).toEqual([
      ['s-me', ME],
      ['s-co', COMPANY],
    ])
    expect(team).not.toHaveBeenCalled()
  })

  it('chooses the company when opened from it, and sends for the holder chosen only', async () => {
    const f = await form({ entite: COMPANY })
    expect(f.onBehalfOnArrival).toBe(COMPANY)
    await f.send({ onBehalfOf: COMPANY, subject: 'other', message: 'Bonjour' })
    expect(sent).toEqual([
      ['for', [ME, COMPANY], { onBehalfOf: COMPANY, subject: 'other', message: 'Bonjour' }],
    ])
  })

  it('keeps v66’s form, without « Au nom de », when she represents no company', async () => {
    me = { ...me, writesFor: [] }
    const f = await form()
    expect(f.onBehalf).toBe(undefined)
    expect(f.about.subscription.entries.map((e) => e.for)).toEqual([undefined])
    await f.send({ subject: 'other', message: 'Bonjour' })
    expect(sent[0]).toEqual(['own', ME, { subject: 'other', message: 'Bonjour' }])
  })

  it('refuses a company she does not represent (`?entite=` of another)', async () => {
    await expect(form({ entite: OTHER })).rejects.toThrow('redirect /profil/conseiller')
  })
})
