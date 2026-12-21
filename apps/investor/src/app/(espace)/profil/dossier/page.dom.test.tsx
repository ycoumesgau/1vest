// INV-101 as a page (happy-dom), while 1vest holds the file (D1 suite v11 `DossierEnRevue`,
// #938): one banner says why, « Écrire à 1vest » leads to INV-105 on « Mon dossier » where the
// frame draws it, no card offers a button, and « Si vous modifiez une information » goes.

import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { InvestorFile } from '@/lib/core'
import { texts } from '@/lib/text'

vi.mock('react', async (load) => ({ ...(await load<object>()), cache: (f: unknown) => f }))
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('not found')
  },
  redirect: (to: string) => {
    throw new Error(`redirect ${to}`)
  },
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }),
}))
const read = vi.hoisted(() => ({
  file: null as null | Record<string, unknown>,
  referent: null as null | { id: string; name: string },
  firm: false,
  team: false,
}))
vi.mock('@/lib/calendar', () => ({ institutional: async () => read.team }))
vi.mock('@/lib/core', () => ({
  ID: /^[A-Za-z0-9_-]+$/,
  holderId: async () => 'h-1',
  holderRole: async () => 'signatory',
  api: {
    me: async () => ({ user: { id: 'u-1' } }),
    file: async () => read.file,
    documents: async () => [],
    holder: async () => ({
      id: 'h-1',
      type: 'person',
      adviserFirmId: read.referent || read.firm ? 'f-1' : null,
      referentAdviserId: read.referent?.id ?? null,
      person: { civility: 'Mme', firstNames: 'Camille', lastName: 'Vasseur' },
      file: null,
      referent: read.referent,
      adviserFirm: read.referent || read.firm ? { id: 'f-1', name: 'Hélianthe Patrimoine' } : null,
    }),
  },
}))
vi.mock('./actions', () => ({
  askBankCode: vi.fn(),
  changeBankAccount: vi.fn(),
  confirmEnteredAccount: vi.fn(),
  confirmUnchanged: vi.fn(),
  readBankDocument: vi.fn(),
}))
vi.mock('./mise-a-jour/actions', () => ({ openUpdate: vi.fn(), renewIdentity: vi.fn() }))
vi.mock('@/components/file/actions', () => ({ filePiece: vi.fn(), preparePiece: vi.fn() }))
vi.mock('@/lib/text', async (load) => {
  const real = await load<typeof import('@/lib/text')>()
  return { ...real, sayer: async () => real.texts('fr') }
})

const { default: DossierPage } = await import('./page')

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

let root: Root | undefined
afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  document.body.innerHTML = ''
  read.file = null
  read.referent = null
  read.firm = false
  read.team = false
})

const x = texts('fr')
const SET = '2026-03-12T10:00:00Z'
const FILE: InvestorFile = {
  id: 'file-1',
  status: 'approved',
  approvedAt: SET,
  nextReviewAt: '2029-03-12',
  blocks: [
    {
      id: 'b-bank',
      kind: 'bank_details',
      version: 1,
      data: { iban: 'FR7600000000000000000000017', bic: 'DEMOFRPPXXX', accountHolder: 'C. V.' },
      validUntil: null,
      status: 'validated',
      source: 'holder',
      enteredBy: null,
      confirmedByHolderAt: SET,
      validatedAt: SET,
      createdAt: SET,
    },
  ],
  requirements: [],
  requests: [],
}

async function page(
  file: Partial<InvestorFile>,
  query: Record<string, string> = {},
): Promise<string> {
  read.file = { ...FILE, ...file }
  const tree = (await DossierPage({ searchParams: Promise.resolve(query) })) as ReactNode
  const host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root?.render(tree))
  return host.textContent ?? ''
}
const has = (text: string, part: string) => text.replace(/\u00a0/g, ' ').includes(part)
const write = () =>
  [...document.querySelectorAll('a')].find((a) => a.textContent === x.say('inv.dossier.held.write'))

describe('#938 INV-101 while 1vest holds the file', () => {
  it('in review: the banner and its « Écrire à 1vest », no button, no list', async () => {
    read.referent = { id: 'a-1', name: 'Julien Abadie' }
    const text = await page({
      status: 'in_review',
      approvedAt: null,
      submittedAt: '2026-12-01T09:30:00Z',
    })
    expect(has(text, 'Votre dossier est en revue chez 1vest depuis le 01/12/2026')).toBe(true)
    expect(write()?.getAttribute('href')).toBe('/profil/aide?sujet=investor_file')
    expect(document.querySelectorAll('button').length).toBe(0)
    expect(text.includes(x.say('inv.dossier.note.edit'))).toBe(false)
    expect(text.includes(x.say('inv.dossier.note.question'))).toBe(false)
  })

  it('refused, advised: her adviser explains, no « Écrire à 1vest »', async () => {
    read.referent = { id: 'a-1', name: 'Julien Abadie' }
    const text = await page({
      status: 'rejected',
      approvedAt: null,
      rejectedAt: '2026-12-03T15:00:00Z',
    })
    expect(text.includes(x.say('inv.dossier.rejected.title'))).toBe(true)
    expect(has(text, 'Votre conseiller, Julien Abadie, vous explique la suite.')).toBe(true)
    expect(write()).toBe(undefined)
    expect(document.querySelectorAll('button').length).toBe(0)
    expect(text.includes(x.say('inv.dossier.note.edit'))).toBe(false)
    expect(document.querySelectorAll('.iv-banner--error').length).toBe(1)
  })

  it('refused, a firm but no referent: still her adviser, unnamed', async () => {
    read.firm = true
    const text = await page({ status: 'rejected', approvedAt: null, rejectedAt: null })
    expect(text.includes(x.say('inv.dossier.rejected.adviser.unnamed'))).toBe(true)
    expect(write()).toBe(undefined)
  })

  it('refused, a direct client: « Écrire à 1vest »', async () => {
    const text = await page({ status: 'rejected', approvedAt: null, rejectedAt: null })
    expect(text.includes(x.say('inv.dossier.rejected.direct'))).toBe(true)
    expect(write()?.getAttribute('href')).toBe('/profil/aide?sujet=investor_file')
  })

  it('a file « À jour »: no such banner, its buttons and its list', async () => {
    const text = await page({})
    expect(write()).toBe(undefined)
    expect(document.querySelectorAll('button').length > 0).toBe(true)
    expect(text.includes(x.say('inv.dossier.note.edit'))).toBe(true)
  })
})

describe('#934 INV-101 when 1vest asks something on the file', () => {
  const REQUEST = {
    id: 'r-1',
    subscriptionId: null,
    requirementId: null,
    investorFileId: 'file-1',
    templateKey: null,
    subject: 'Précisez l’origine de votre dernier versement',
    addresseeUserId: 'u-1',
    addresseeRole: 'investor',
    dueOn: '2026-12-09',
    status: 'open' as const,
    answeredAt: null,
    createdAt: '2026-12-02T10:12:00Z',
  }
  const reply = () =>
    [...document.querySelectorAll('a')].find((a) => a.textContent === x.say('inv.asks.go.answer'))

  it('its banner at the top leads to the answer page; the review’s banner gives way', async () => {
    const text = await page({
      status: 'info_requested',
      approvedAt: null,
      requests: [REQUEST] as InvestorFile['requests'],
    })
    expect(text.includes(x.say('inv.asks.answer.title'))).toBe(true)
    expect(has(text, 'Précisez l’origine de votre dernier versement')).toBe(true)
    expect(reply()?.getAttribute('href')).toBe('/profil/dossier/demandes/r-1')
    expect(document.querySelectorAll('.iv-banner--warning').length).toBe(1)
    expect(write()).toBe(undefined)
    // Held meanwhile: no card offers a button.
    expect(document.querySelectorAll('button').length).toBe(0)
  })

  it('her answer sent, the review resumed: « Votre réponse est envoyée », in blue', async () => {
    const text = await page({
      status: 'in_review',
      approvedAt: null,
      submittedAt: '2026-12-01T09:30:00Z',
      requests: [
        { ...REQUEST, status: 'answered', answeredAt: '2026-12-04T08:00:00Z' },
      ] as InvestorFile['requests'],
    })
    expect(text.includes(x.say('inv.asks.answered.title'))).toBe(true)
    // Info: no tone of its own (the kit's default), with the mail's icon.
    const banner = document.querySelector('.iv-banner') as HTMLElement
    expect([
      banner.className.includes('iv-banner--'),
      banner.className.includes('iv-wide'),
    ]).toEqual([false, true])
    expect((banner.querySelector('.iv-i') as HTMLElement).style.getPropertyValue('--i')).toBe(
      'var(--iv-icon-mail)',
    )
    expect(reply()).toBe(undefined)
  })

  it('an answered request: no banner of an ask', async () => {
    await page({
      status: 'info_requested',
      approvedAt: null,
      requests: [{ ...REQUEST, status: 'answered' }] as InvestorFile['requests'],
    })
    expect(reply()).toBe(undefined)
  })
})

describe('#974 INV-101 after « Annuler la modification »', () => {
  const said = () => (document.body.textContent ?? '').includes(x.say('inv.update.open.cancelled'))

  it('lands with « Modification annulée » once no update is open', async () => {
    await page({ update: null }, { modification: 'annulee' })
    expect(said()).toBe(true)
  })

  it('says nothing without the landing, nor while an update is still open', async () => {
    await page({ update: null })
    expect(said()).toBe(false)
    act(() => root?.unmount())
    document.body.innerHTML = ''
    await page(
      {
        status: 'update_due',
        update: {
          since: SET,
          change: null,
          edit: 'wealth_and_source_of_funds',
          sentAt: null,
        } as InvestorFile['update'],
      },
      { modification: 'annulee' },
    )
    expect(said()).toBe(false)
  })
})

describe('no file of her own', () => {
  it('an LP team member goes to « Groupe », not to a 404', async () => {
    read.team = true
    await expect(DossierPage({ searchParams: Promise.resolve({}) })).rejects.toThrow(
      'redirect /groupe',
    )
  })

  it('anyone else without a file: a 404', async () => {
    await expect(DossierPage({ searchParams: Promise.resolve({}) })).rejects.toThrow('not found')
  })
})
