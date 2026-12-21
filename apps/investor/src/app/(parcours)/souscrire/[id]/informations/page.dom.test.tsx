// INV-50 as a page (D1 suite v12 `DossierRevueAppels`, #963): while 1vest reviews the file, the
// card says since when and offers neither « Tout est exact » nor « Modifier une information »,
// the step goes on, « Écrire à 1vest » leads to INV-105 on « Mon dossier », and the piece that
// ends has no link. The props are read from the element the page returns.

import { isValidElement, type ReactElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import type { Block } from '@/lib/core'
import { texts } from '@/lib/text'

const read = vi.hoisted(() => ({ file: null as unknown, flow: 'retour' }))
vi.mock('@/lib/order', () => ({
  loadOrder: async () => ({
    flow: read.flow,
    file: read.file,
    sub: { id: 's-1', updatedAt: null, paymentMethod: null },
    prepared: { name: 'Julien Abadie', at: '2026-11-24T10:00:00.000Z' },
  }),
}))
vi.mock('../actions', () => ({
  confirmInformation: vi.fn(),
  informationConfirmed: async () => false,
}))
vi.mock('@/app/(espace)/profil/dossier/mise-a-jour/actions', () => ({ renewIdentity: vi.fn() }))
vi.mock('@/components/info-step', () => ({ InfoStep: () => null }))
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

const { default: Informations } = await import('./page')
const x = texts('fr')
const SENT = '2026-12-01T09:00:00.000Z'
const SOON = new Date(Date.now() + 60 * 86_400_000).toISOString().slice(0, 10)

const block = (kind: string, data: Record<string, unknown>, more: Partial<Block> = {}): Block => ({
  id: `b-${kind}`,
  kind,
  version: 1,
  data,
  validUntil: null,
  status: 'validated',
  source: 'adviser_on_behalf',
  enteredBy: null,
  confirmedByHolderAt: SENT,
  validatedAt: null,
  createdAt: '2026-03-12T10:00:00.000Z',
  ...more,
})

const fileIn = (status: string, submittedAt: string | null = SENT) => ({
  id: 'f-1',
  status,
  submittedAt,
  approvedAt: status === 'approved' ? '2026-03-20T10:00:00.000Z' : null,
  nextReviewAt: null,
  update: null,
  blocks: [
    block('identity', {
      civility: 'Mme',
      firstNames: 'Camille',
      lastName: 'Vasseur',
      idDocument: { type: 'id_card', expiresOn: SOON },
    }),
    block('contact', { address: { line1: '14 rue des Tanneurs' }, email: 'c@exemple.fr' }),
  ],
  requirements: [],
  requests: [],
})

type Props = {
  card: { title: string; status: { tone: string; label: string } }
  by: ReactNode
  after: ReactNode
  held?: { text: string; write: ReactNode } | null
}
const propsOf = async () => {
  const element = (await Informations({ params: Promise.resolve({ id: 's-1' }) })) as ReactElement
  expect(isValidElement(element)).toBe(true)
  return element.props as Props
}
const flat = (s: string) => s.replace(/[  ]/g, ' ')
const html = (node: ReactNode) => flat(renderToStaticMarkup(<>{node}</>))

describe('INV-50 while 1vest reviews the file (#963)', () => {
  it.each(['submitted', 'in_review'])(
    '%s: one sentence and « Écrire à 1vest », no button',
    async (status) => {
      read.file = fileIn(status)
      const p = await propsOf()
      expect(flat(p.card.title)).toBe('Vos informations, envoyées pour revue le 01/12/2026')
      expect(p.card.status).toEqual({ tone: 'info', label: 'En revue' })
      expect(p.held && flat(p.held.text)).toBe(flat(x.say('inv.info.held', { date: x.day(SENT) })))
      const write = html(p.held?.write)
      expect(write.includes('href="/profil/aide?sujet=investor_file"')).toBe(true)
      expect(write.includes('Écrire à 1vest')).toBe(true)
      expect(
        html(p.by).includes('Vos informations sont celles de votre dossier, en revue chez 1vest.'),
      ).toBe(true)
      const after = html(p.after)
      expect(
        after.includes('Vous la remplacerez une fois la revue de votre dossier terminée.'),
      ).toBe(true)
      expect(after.includes('Pendant la revue de votre dossier')).toBe(true)
      // The piece that ends offers nothing to do, and the edit note goes.
      expect(after.includes(x.say('inv.info.id.update'))).toBe(false)
      expect(after.includes('Si vous modifiez une information')).toBe(false)
    },
  )

  it('undated, the card and its sentence say no day', async () => {
    read.file = fileIn('in_review', null)
    const p = await propsOf()
    expect(p.card.title).toBe('Vos informations')
    expect(p.held?.text).toBe(x.say('inv.info.held.undated'))
  })

  it('refused: no « Modifier une information », no piece’s link, no edit note (#981)', async () => {
    read.file = fileIn('rejected')
    const p = (await propsOf()) as Props & { editHref: string | null }
    expect(p.held).toBeFalsy()
    expect(p.editHref).toBe(null)
    expect(html(p.after).includes(x.say('inv.info.id.update'))).toBe(false)
    expect(html(p.after).includes('Si vous modifiez une information')).toBe(false)
  })

  it.each(['in_review', 'rejected'])(
    '%s: an account entered for her asks no code here, as INV-101 asks none',
    async (status) => {
      const file = fileIn(status)
      file.blocks.push(
        block(
          'bank_details',
          { iban: 'FR7600000000000000000000099' },
          { awaitsCode: true, source: 'staff', confirmedByHolderAt: null },
        ),
      )
      read.file = file
      const p = (await propsOf()) as Props & {
        entered: ReactNode
        card: { items: { value: ReactNode }[] }
      }
      expect(p.entered).toBeFalsy()
      const rows = html(p.card.items.map((i) => i.value))
      expect(rows.includes(x.say('inv.entered.info.row'))).toBe(false)
      // Not held, the banner and its badge call for the code, as before (D1 v233).
      read.file = { ...file, status: 'approved' }
      const q = (await propsOf()) as typeof p
      expect(Boolean(q.entered)).toBe(true)
      expect(html(q.card.items.map((i) => i.value)).includes(x.say('inv.entered.info.row'))).toBe(
        true,
      )
    },
  )

  it('in review, a block 1vest corrected and she has not confirmed: « Tout est exact » stays', async () => {
    const file = fileIn('in_review')
    file.blocks.push(
      block('tax_residence', { residences: [{ country: 'FR' }] }, { confirmedByHolderAt: null }),
    )
    read.file = file
    const p = (await propsOf()) as Props & { editHref: string | null }
    expect(p.held).toBeFalsy()
    expect(p.editHref).toBe(null)
    expect(p.card.status.label).toBe('En revue')
  })

  // An item requested is #934's (`DossierDemande`): INV-50 is left as it was.
  it.each(['approved', 'update_due'])(
    '%s: the card as before, its buttons and the piece’s link',
    async (status) => {
      read.file = fileIn(status)
      const p = await propsOf()
      expect(p.held).toBeFalsy()
      expect(p.card.status.label === 'En revue').toBe(false)
      expect(html(p.after).includes(x.say('inv.info.id.update'))).toBe(true)
      expect(html(p.after).includes('Si vous modifiez une information')).toBe(true)
    },
  )
})

describe('INV-50 on a company’s order (D1 (suite) v64 4 c)', () => {
  it('is not his to confirm: the order starts at the fund', async () => {
    read.flow = 'societe'
    await expect(Informations({ params: Promise.resolve({ id: 's-1' }) })).rejects.toThrow(
      'redirect /souscrire/s-1/fonds',
    )
    read.flow = 'retour'
  })
})
