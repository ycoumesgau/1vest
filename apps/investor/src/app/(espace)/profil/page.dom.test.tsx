// INV-100 as a page while 1vest holds the file (D1 suite v12 `DossierRevueAppels`, #963):
// « Coordonnées » and « Identité » read « En revue », the contact card's « Modifier » gives way to
// the sentence that says when they change, « Voir mon dossier » stays, the e-mail still changes,
// and « Mon dossier investisseur » says since when.

import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Block, InvestorFile } from '@/lib/core'
import { texts } from '@/lib/text'

vi.mock('react', async (load) => ({ ...(await load<object>()), cache: (f: unknown) => f }))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/profil',
  useSearchParams: () => new URLSearchParams(),
}))
const read = vi.hoisted(() => ({ file: null as null | Record<string, unknown> }))
vi.mock('@/lib/core', () => ({
  ID: /^[A-Za-z0-9_-]+$/,
  holderId: async () => 'h-1',
  holderRole: async () => 'signatory',
  api: {
    me: async () => ({ user: { id: 'u-1', displayName: 'Camille Vasseur' } }),
    preferences: async () => ({ demoProfile: false }),
    file: async () => read.file,
    documents: async () => [],
    holder: async () => ({
      id: 'h-1',
      type: 'person',
      adviserFirmId: 'f-1',
      referentAdviserId: 'a-1',
      person: {
        civility: 'Mme',
        firstNames: 'Camille',
        lastName: 'Vasseur',
        email: 'camille.vasseur@exemple.fr',
      },
      file: null,
      referent: { id: 'a-1', name: 'Julien Abadie' },
      adviserFirm: { id: 'f-1', name: 'Hélianthe Patrimoine' },
      users: [{ id: 'u-1', role: 'holder' }],
    }),
  },
}))
vi.mock('@/lib/company-file-read', () => ({ readMyCompanies: async () => [] }))
vi.mock('./actions', () => ({ askEmailCode: vi.fn(), confirmEmail: vi.fn() }))
vi.mock('./dossier/mise-a-jour/actions', () => ({ declareChange: vi.fn(), savePhone: vi.fn() }))
vi.mock('@/lib/text', async (load) => {
  const real = await load<typeof import('@/lib/text')>()
  return { ...real, sayer: async () => real.texts('fr') }
})

const { default: ProfilePage } = await import('./page')

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

let root: Root | undefined
afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  document.body.innerHTML = ''
})

const x = texts('fr')
const SET = '2026-03-12T10:00:00Z'
const SENT = '2026-12-01T09:00:00Z'
const block = (kind: string, data: Record<string, unknown>): Block => ({
  id: `b-${kind}`,
  kind,
  version: 1,
  data,
  validUntil: null,
  status: 'validated',
  source: 'holder',
  enteredBy: null,
  confirmedByHolderAt: SET,
  validatedAt: SET,
  createdAt: SET,
})
const FILE: InvestorFile = {
  id: 'file-1',
  status: 'approved',
  approvedAt: SET,
  nextReviewAt: '2029-03-12',
  blocks: [
    block('identity', {
      civility: 'Mme',
      firstNames: 'Camille',
      lastName: 'Vasseur',
      idDocument: { type: 'id_card', number: 'DEMO00017', expiresOn: '2031-02-14' },
    }),
    block('contact', {
      address: { line1: '14 rue des Tanneurs', postalCode: '69005', city: 'Lyon', country: 'FR' },
      phone: '+33600000017',
    }),
  ],
  requirements: [],
  requests: [],
}

async function page(file: Partial<InvestorFile>) {
  read.file = { ...FILE, ...file }
  const tree = (await ProfilePage({ searchParams: Promise.resolve({}) })) as ReactNode
  const host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root?.render(tree))
  return host
}
const flat = (s: string | null | undefined) => (s ?? '').replace(/[  ]/g, ' ')
const card = (host: HTMLElement, id: string) =>
  host.querySelector(`[aria-labelledby="${id}"]`) as HTMLElement
const names = (el: HTMLElement) =>
  [...el.querySelectorAll('a, button')].map((b) => flat(b.textContent).trim())

describe('INV-100 while 1vest reviews the file (#963)', () => {
  it.each(['submitted', 'in_review'])(
    '%s: the sentence in place of « Modifier »',
    async (status) => {
      const host = await page({ status, submittedAt: SENT, approvedAt: null })
      const contact = card(host, 'c-contact')
      expect(names(contact).includes(x.say('ui.edit'))).toBe(false)
      expect(flat(contact.querySelector('.iv-confirm__done')?.textContent)).toBe(
        flat(x.say('inv.profile.contact.held', { date: x.day(SENT) })),
      )
      expect(contact.querySelector('.iv-confirm__done .iv-i')?.getAttribute('style')).toContain(
        'hourglass',
      )
      expect(flat(contact.querySelector('.iv-badge')?.textContent)).toBe('En revue')
      const identity = card(host, 'c-identity')
      expect(flat(identity.querySelector('.iv-badge')?.textContent)).toBe('En revue')
      expect(names(identity)).toEqual([x.say('inv.profile.identity.see')])
      // The address she signs in with is no part of the file: it still changes.
      expect(names(host).includes(x.say('inv.profile.login.change'))).toBe(true)
      expect(flat(host.textContent).includes(`En revue chez 1vest depuis le ${x.day(SENT)}.`)).toBe(
        true,
      )
    },
  )

  it('in review, with no day from core: the sentence undated, still no « Modifier »', async () => {
    const host = await page({ status: 'in_review', submittedAt: null, approvedAt: null })
    const contact = card(host, 'c-contact')
    expect(names(contact).includes(x.say('ui.edit'))).toBe(false)
    expect(flat(contact.querySelector('.iv-confirm__done')?.textContent)).toBe(
      flat(x.say('inv.profile.contact.held.undated')),
    )
  })

  it('refused: no « Modifier » either, and the file no longer changes', async () => {
    const host = await page({ status: 'rejected', approvedAt: null })
    const contact = card(host, 'c-contact')
    expect(names(contact).includes(x.say('ui.edit'))).toBe(false)
    expect(flat(contact.querySelector('.iv-confirm__done')?.textContent)).toBe(
      flat(x.say('inv.profile.contact.held.rejected')),
    )
  })

  it('approved: « Modifier » as before, no sentence', async () => {
    const host = await page({})
    const contact = card(host, 'c-contact')
    expect(names(contact).includes(x.say('ui.edit'))).toBe(true)
    expect(contact.querySelector('.iv-confirm__done')).toBe(null)
  })
})

describe('INV-100 « Votre espace »', () => {
  const dossierLink = (host: HTMLElement) =>
    [...host.querySelectorAll('a[href="/profil/dossier"]')].some((a) =>
      flat(a.textContent).includes(x.say('inv.profile.space.dossier')),
    )

  it('with a file: « Mon dossier investisseur »', async () => {
    expect(dossierLink(await page({}))).toBe(true)
  })

  it('no file of her own (an LP team member): no line to a 404', async () => {
    read.file = null
    const tree = (await ProfilePage({ searchParams: Promise.resolve({}) })) as ReactNode
    const host = document.createElement('div')
    document.body.append(host)
    root = createRoot(host)
    act(() => root?.render(tree))
    expect(dossierLink(host)).toBe(false)
  })
})
