// INV-54 on an order in the name of a firm's company (D1 (suite) v64 4 c, #1247): the holder is
// the company, represented by him in his function, his powers accepted by 1vest, and the
// company's account pays. Her own order keeps « Titulaire : Madame … ».

import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const read = vi.hoisted(() => ({
  flow: 'societe',
  owner: null as unknown,
  company: null as unknown,
}))
vi.mock('@/lib/order', () => ({
  loadOrder: async () => ({
    flow: read.flow,
    owner: read.owner,
    sub: {
      id: 's-c',
      status: 'awaiting_signature',
      channel: 'advised',
      amount: 10_000_000,
      currency: 'EUR',
      entryFeeBp: 0,
      holdingForm: 'pure_registered',
      paymentMethod: { method: 'transfer' },
      declarationsAccepted: [],
      answers: {},
      dealing: null,
    },
    fund: { name: '1vest Capital Europe 3', fundType: 'closed', horizonYears: 10 },
    shareClass: { code: 'A', isin: 'FR1V63091634' },
    prepared: { name: 'Julien Abadie', at: '2026-12-18T09:00:00.000Z' },
  }),
}))
vi.mock('@/lib/core', async (load) => ({
  ...(await load<typeof import('@/lib/core')>()),
  api: { readings: async () => [], file: async () => null },
}))
vi.mock('@/lib/company-file-read', () => ({ readCompanyFile: async () => read.company }))
vi.mock('@/lib/sign-suspended', () => ({ signSuspendedFor: async () => null }))
vi.mock('@1vest/portal/native/server', () => ({ signingDevice: async () => null }))
vi.mock('../actions', () => ({ recordReading: vi.fn(), requestCode: vi.fn(), sign: vi.fn() }))
vi.mock('../face-id', () => ({ signWithFaceId: vi.fn() }))
vi.mock('@/lib/face-id-actions', () => ({ askChallenge: vi.fn() }))
vi.mock('@/lib/text', async (load) => {
  const real = await load<typeof import('@/lib/text')>()
  return { ...real, sayer: async () => real.texts('fr') }
})
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  redirect: (to: string) => {
    throw new Error(`redirect ${to}`)
  },
}))

const { default: SignatureStep } = await import('./page')
const nb = /[  ]/g
const COMPANY = {
  review: {
    name: 'Rouvière Participations SAS',
    signer: {
      name: 'Monsieur Étienne ROUVIÈRE',
      role: 'legal_representative',
      office: 'president',
      personId: 'p-1',
      powersAcceptedAt: '2026-12-17T09:00:00.000Z',
    },
  },
  people: null,
  funds: { account: { iban: 'FR76 0000 0000 0000 0000 0000 074' } },
}

const page = async () => {
  const host = document.createElement('div')
  host.innerHTML = renderToStaticMarkup(
    await SignatureStep({ params: Promise.resolve({ id: 's-c' }) }),
  )
  return host
}
const value = (host: HTMLElement, term: string) => {
  const dt = [...host.querySelectorAll('#r-ordre ~ dl dt, .iv-confirm dl dt')].find(
    (d) => d.textContent === term,
  )
  return dt?.nextElementSibling?.textContent?.replace(nb, ' ') ?? null
}

beforeEach(() => {
  read.flow = 'societe'
  read.owner = { id: 'h-rouviere', type: 'legal_entity', person: null }
  read.company = COMPANY
})

describe('INV-54 on a company’s order (D1 (suite) v64 4 c)', () => {
  it('names the company as holder, represented by him in his function, his powers accepted', async () => {
    expect(value(await page(), 'Titulaire')).toBe(
      'Rouvière Participations SAS, représentée par Monsieur Étienne ROUVIÈRE, au titre de sa présidencePouvoirs acceptés par 1vest le 17/12/2026',
    )
  })

  it('pays from the company’s account', async () => {
    expect(value(await page(), 'Mode de règlement')).toContain(
      'Virement, depuis le compte de la société (IBAN fictif se terminant par 0074)',
    )
  })

  it('keeps her own holder on her own order', async () => {
    read.flow = 'retour'
    read.owner = {
      id: 'h-1',
      type: 'person',
      person: { civility: 'Mme', firstNames: 'Camille', lastName: 'Vasseur' },
    }
    read.company = null
    const titular = value(await page(), 'Titulaire')
    expect(titular?.includes('Rouvière')).toBe(false)
    expect(titular?.includes('Camille')).toBe(true)
  })
})
