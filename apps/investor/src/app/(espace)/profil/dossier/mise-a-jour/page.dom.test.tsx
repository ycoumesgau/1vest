// INV-106 as a page (#958, D1 suite v12 `MiseAJourSituation`): an update she opened from INV-101
// to change her situation hands `Update` the block, open first, as its one point; the rest of the
// file valid as it stands, with no « Tout est exact »; no answer date nor « Sans réponse » box but
// the padlock once restricted; a piece that ends within three months joins it. The props are read
// from the element the page returns: its steps are server components of their own.

import { isValidElement, type ReactElement, type ReactNode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Block, FileUpdate } from '@/lib/core'
import { hourSaid } from '@/lib/dossier-edits'
import { texts } from '@/lib/text'

const read = vi.hoisted(() => ({
  file: null as unknown,
}))
vi.mock('@/lib/core', () => ({
  holderId: async () => 'h-1',
  api: {
    file: async () => read.file,
    holder: async () => ({
      person: { civility: 'Mme', firstNames: 'Camille', lastName: 'Vasseur' },
      adviserFirm: null,
      referent: null,
    }),
  },
}))
vi.mock('@/lib/text', async (load) => {
  const real = await load<typeof import('@/lib/text')>()
  return { ...real, sayer: async () => real.texts('fr') }
})
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('not found')
  },
  redirect: (to: string) => {
    throw new Error(`redirect ${to}`)
  },
}))
vi.mock('@/components/file/actions', () => ({
  confirmBlocks: vi.fn(),
  confirmFile: vi.fn(),
  filePiece: vi.fn(),
  preparePiece: vi.fn(),
  requestFileCode: vi.fn(),
  saveBlock: vi.fn(),
  searchAddress: vi.fn(),
}))
vi.mock('@/components/file/steps/identity-step', () => ({ IdentityStep: () => null }))
vi.mock('@/components/file/steps/situation-step', () => ({ SituationStep: () => null }))
vi.mock('@/components/file/steps/tax-step', () => ({
  taxTexts: () => ({}),
  TaxEdit: () => null,
}))
vi.mock('@/components/update', () => ({ Update: () => null }))
vi.mock('../actions', () => ({ confirmUnchanged: vi.fn() }))
vi.mock('./actions', () => ({ cancelUpdate: vi.fn(), discardBlock: vi.fn(), readProof: vi.fn() }))

const { default: UpdatePage } = await import('./page')
const { StatusTimeline } = await import('@1vest/ui')
const { DiscardChanges, EditBadge } = await import('@/components/update-open')
const { SituationStep } = await import('@/components/file/steps/situation-step')
const { TaxEdit } = await import('@/components/file/steps/tax-step')

const x = texts('fr')
const SINCE = '2026-12-08T08:00:00.000Z'
/** A part saved during the update (#974, `core`'s `changes`), replacing the adviser's of March. */
const saved = (kind: string, fields: string[], at = SINCE, source = 'holder') => ({
  kind,
  savedAt: at,
  source,
  fields,
  was: { createdAt: '2026-03-12T10:00:00.000Z', source: 'adviser_on_behalf' },
})
/** A situation with every field `core` requires (`situationComplete`). */
const SITUATION = {
  professionalStatus: 'employee',
  profession: 'Cheffe de projet',
  sector: 'J',
  incomeBand: 'b1',
  netWealthBand: 'b1',
  financialAssetsBand: 'b1',
  debtServiceBand: 'b1',
  sourceOfFunds: ['savings'],
}
const day = (offset: number) =>
  new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10)

const block = (kind: string, data: Record<string, unknown>, more: Partial<Block> = {}): Block => ({
  id: `b-${kind}`,
  kind,
  version: 1,
  data,
  validUntil: null,
  status: 'validated',
  source: 'holder',
  enteredBy: null,
  confirmedByHolderAt: null,
  validatedAt: '2026-03-12T10:00:00.000Z',
  createdAt: '2026-03-12T10:00:00.000Z',
  ...more,
})

function file({
  status = 'update_due',
  update = {},
  expiresOn = '2031-05-31',
  wealth = {},
  contact = {},
  requirements = [],
}: {
  requirements?: unknown[]
  status?: string
  update?: Partial<FileUpdate>
  expiresOn?: string
  wealth?: Partial<Block>
  contact?: Record<string, unknown>
} = {}) {
  return {
    id: 'f-1',
    status,
    nextReviewAt: '2027-03-12',
    requirements,
    update: {
      since: SINCE,
      change: null,
      edit: 'wealth_and_source_of_funds',
      answerBy: null,
      sentAt: null,
      // The holder's own read (`core` serves `changes` to her alone).
      changes: [],
      ...update,
    },
    blocks: [
      block('identity', {
        civility: 'Mme',
        firstNames: 'Camille',
        lastName: 'Vasseur',
        idDocument: { type: 'identity_card', number: 'DEMO00017', expiresOn },
      }),
      block('contact', {
        address: { line1: '14 rue des Tanneurs', postalCode: '69005', city: 'Lyon' },
        phone: '+33600000017',
        ...contact,
      }),
      block('wealth_and_source_of_funds', SITUATION, { source: 'adviser_on_behalf', ...wealth }),
      block('tax_residence', { residences: [{ country: 'FR' }], usPerson: false }),
      block('bank_details', { iban: 'FR7600000000000000000000017' }),
    ],
  }
}

afterEach(() => {
  read.file = null
})

type Props = {
  editing: { box: ReactNode; done: boolean; id: string; kind: string; title: string } | null
  identity: { box: ReactNode; done: boolean } | null
  rest: { id: string; meta: string; changedMeta?: string; edit: string | null }[]
  confirmUnchanged: unknown
  cancel: unknown
  kept?: string | null
  side: ReactNode
  texts: {
    head: { title: string; lead: string }
    banner: { title: string; body: string; late?: boolean } | null
    settled?: { state: string; intro: string }
    restIntro?: string
  }
}

async function page(at: unknown): Promise<Props> {
  read.file = at
  const tree = (await UpdatePage({ searchParams: Promise.resolve({}) })) as ReactElement<Props>
  return tree.props
}

/** Every element and string under a node, in order. */
function walk(node: ReactNode, out: { texts: string[]; elements: ReactElement[] }) {
  if (typeof node === 'string') out.texts.push(node)
  else if (Array.isArray(node)) for (const n of node) walk(n, out)
  else if (isValidElement(node)) {
    out.elements.push(node)
    walk((node.props as { children?: ReactNode }).children, out)
  }
  return out
}
const under = (node: ReactNode) => walk(node, { texts: [], elements: [] })
/** What the box hands her situation's step once its review date has come (#1003). */
const reviewOf = (box: ReturnType<typeof under>) =>
  (box.elements.find((e) => e.type === SituationStep)?.props as { review?: { act: ReactNode } })
    ?.review

describe('INV-106 opened to change her situation (#958)', () => {
  it('the block open first, the one point; the rest valid, nothing to confirm', async () => {
    const props = await page(file())
    expect(props.editing).toMatchObject({
      id: 'u-situation',
      kind: 'wealth_and_source_of_funds',
      done: false,
      title: x.say('inv.update.rest.situation'),
    })
    expect(props.confirmUnchanged).toBeNull()
    expect(props.identity).toBeNull()
    expect(props.rest.map((c) => c.id)).toEqual(['u-identity', 'u-contact', 'u-tax', 'u-bank'])
    expect(props.rest[0]?.meta).toBe(
      x.say('inv.update.rest.id.valid', { name: 'Madame Camille VASSEUR' }),
    )
    expect(props.texts.head).toMatchObject({
      title: x.say('inv.update.head.edit.situation'),
      lead: x.say('inv.update.lead.edit'),
    })
    expect(props.texts.banner).toBeNull()
    expect(props.texts.settled).toEqual({
      state: x.say('inv.update.edit.badge'),
      intro: x.say('inv.update.rest.settled'),
    })
    // « En modification », and who gave the declaration she changes, and when.
    const box = under(props.editing?.box)
    const badge = box.elements.find((e) => e.type === EditBadge)
    expect(badge?.props).toMatchObject({
      changed: false,
      texts: { editing: x.say('inv.update.edit.badge') },
    })
    expect(
      box.texts.includes(x.say('inv.update.edit.by.adviser', { date: x.day('2026-03-12') })),
    ).toBe(true)
    expect(box.elements.some((e) => (e.props as { id?: string }).id === 'u-situation')).toBe(true)
    // « Et ensuite ? »: her step, undated; no « Sans réponse de votre part ».
    const side = under(props.side)
    const timeline = side.elements.find((e) => e.type === StatusTimeline)
    const steps = (timeline?.props as { steps?: { label: string; meta?: string }[] })?.steps ?? []
    expect(steps.map((s) => s.label)).toEqual([
      x.say('inv.update.next.you.edit.situation'),
      x.say('inv.update.next.team.edit.situation'),
      x.say('inv.update.next.done'),
    ])
    expect(steps[0]?.meta).toBe(x.say('inv.update.next.you.edit.meta'))
    expect(side.texts.includes(x.say('inv.update.silent'))).toBe(false)
  })

  it('once she saved hers, the block is no point, « Modifiée », and names the one it replaced', async () => {
    const props = await page(
      file({
        wealth: { source: 'holder', createdAt: SINCE },
        update: { changes: [saved('wealth_and_source_of_funds', ['profession'])] },
      }),
    )
    expect(props.editing?.done).toBe(true)
    const box = under(props.editing?.box)
    expect(box.elements.find((e) => e.type === EditBadge)?.props).toMatchObject({ changed: true })
    // Its review date not come: nothing to put back but the whole update (« Annuler la modification »).
    expect(reviewOf(box)).toBeUndefined()
    // The version it replaced (#974), her adviser's, as the frame keeps it.
    expect(
      box.texts.includes(x.say('inv.update.edit.by.adviser', { date: x.day('2026-03-12') })),
    ).toBe(true)
  })

  it('names who gave the declaration she changes: her, or 1vest', async () => {
    const line = async (source: string, key: Parameters<typeof x.say>[0]) => {
      const props = await page(file({ wealth: { source } }))
      return under(props.editing?.box).texts.includes(x.say(key, { date: x.day('2026-03-12') }))
    }
    // Hers, given before the update opened: still the previous one.
    expect(await line('holder', 'inv.update.edit.by.holder')).toBe(true)
    expect(await line('backoffice_from_post', 'inv.update.edit.by.staff')).toBe(true)
    // One her adviser gave since the update opened is still the one she changes.
    const props = await page(file({ wealth: { createdAt: SINCE } }))
    expect(props.editing?.done).toBe(false)
    expect(
      under(props.editing?.box).texts.includes(
        x.say('inv.update.edit.by.adviser', { date: x.day(SINCE) }),
      ),
    ).toBe(true)
  })

  it('a piece that ends within three months joins it: its box, the lead says so', async () => {
    const soon = day(30)
    const props = await page(file({ expiresOn: soon }))
    expect(props.identity).not.toBeNull()
    expect(props.rest.map((c) => c.id)).toEqual(['u-contact', 'u-tax', 'u-bank'])
    expect(props.texts.head.lead).toBe(x.say('inv.update.lead.edit.id', { date: x.day(soon) }))
    expect(props.texts.banner).toBeNull()
    expect(props.confirmUnchanged).toBeNull()
  })

  it('restricted, the padlock banner and its date, still no « Sans réponse » box', async () => {
    const props = await page(file({ status: 'restricted', update: { answerBy: '2026-12-01' } }))
    expect(props.texts.banner).toMatchObject({
      title: x.say('inv.update.late', { date: x.day('2026-12-01') }),
      late: true,
    })
    expect(under(props.side).texts.includes(x.say('inv.update.silent'))).toBe(false)
  })

  it('a review with no edit keeps its own course: « Tout est exact », the situation to confirm', async () => {
    // Her piece undated: no piece asked, so « Tout est exact » stands.
    const props = await page(
      file({ expiresOn: '', update: { edit: null, answerBy: '2027-01-31' } }),
    )
    expect(props.editing).toBeNull()
    expect(props.confirmUnchanged).not.toBeNull()
    expect(props.rest.map((c) => c.id)).toContain('u-situation')
    expect(props.texts.settled).toBeUndefined()
    expect(props.texts.head.title).toBe(x.say('inv.update.title'))
    expect(under(props.side).texts.includes(x.say('inv.update.silent'))).toBe(true)
  })
})

describe('INV-106, an update she opened herself (#974, D1 suite v16 `MiseAJourOuverte`)', () => {
  it('offers « Annuler la modification » only when `core` would take it', async () => {
    expect((await page(file({ update: { cancellable: true } }))).cancel).not.toBeNull()
    expect((await page(file({ update: { cancellable: false } }))).cancel).toBeNull()
    expect((await page(file())).cancel).toBeNull()
  })

  it('« Modifier » on a part edited on its page comes back here once saved', async () => {
    const props = await page(file())
    const back = `?retour=${encodeURIComponent('/profil/dossier/mise-a-jour')}`
    expect(props.rest.map((c) => c.edit)).toEqual([
      null,
      `/dossier/coordonnees${back}`,
      `/dossier/residence-fiscale${back}`,
      `/dossier/banque${back}`,
    ])
  })

  it('another part changed: « Vous modifiez votre dossier. », its line first, « Modifiée »', async () => {
    const props = await page(
      file({
        contact: { phone: '+33600000042' },
        update: { changes: [saved('contact', ['phone'], '2026-12-07T09:51:00.000Z')] },
      }),
    )
    expect(props.texts.head).toEqual(
      expect.objectContaining({
        title: x.say('inv.update.open.head.many'),
        lead: x.say('inv.update.open.lead.many', {
          parts: 'situation professionnelle et financière, coordonnées',
        }),
      }),
    )
    expect(props.rest.map((c) => c.id)).toEqual(['u-contact', 'u-identity', 'u-tax', 'u-bank'])
    expect(props.rest[0]?.changedMeta).toBe(
      x.say('inv.update.open.phone', {
        phone: '+33600000042',
        when: x.say('inv.update.open.on', { date: x.day('2026-12-07T09:51:00.000Z') }),
      }),
    )
    expect(props.rest.slice(1).every((c) => c.changedMeta === undefined)).toBe(true)
  })

  it('a new address reads as one, saved today at its hour; another part by its content', async () => {
    const now = new Date().toISOString()
    const props = await page(
      file({
        update: {
          changes: [
            saved('contact', ['address', 'proof'], now),
            saved('bank_details', ['iban'], '2026-12-01T09:00:00.000Z'),
            saved('tax_residence', ['taxId'], '2026-12-01T09:00:00.000Z'),
          ],
        },
      }),
    )
    const at = x.say('inv.update.open.at', { time: hourSaid(now, 'fr') })
    const contact = props.rest.find((c) => c.id === 'u-contact')
    expect(contact?.changedMeta).toBe(
      x.say('inv.update.open.address', { address: '14 rue des Tanneurs, 69005 Lyon', when: at }),
    )
    const bank = props.rest.find((c) => c.id === 'u-bank')
    const on = x.say('inv.update.open.on', { date: x.day('2026-12-01T09:00:00.000Z') })
    // « Nouveau compte : IBAN (fictif) … · enregistré le … » (D1 suite v19).
    expect(bank?.changedMeta).toBe(
      x.say('inv.update.open.account', { meta: bank?.meta ?? '', when: on }),
    )
    const tax = props.rest.find((c) => c.id === 'u-tax')
    expect(tax?.changedMeta).toBe(
      x.say('inv.update.open.other.f', { meta: tax?.meta ?? '', when: on }),
    )
  })

  it('no longer cancelled, says why in place of « Rien à changer finalement ? » (#1003)', async () => {
    // A new home address declared in it, its proof given (D1 suite v19): the list of her changes,
    // the address « déclarée le … », the note at the foot of the rest.
    const declared = {
      kind: 'address' as const,
      residenceCountry: 'FR',
      previousCountry: 'FR',
      declaredOn: '2026-12-08',
    }
    const proofGiven = {
      requirements: [
        {
          id: 'r-1',
          kind: 'proof_of_address',
          status: 'provided',
          documentId: 'd-1',
          createdAt: SINCE,
        },
      ],
      contact: {
        address: { line1: '8 place Bellecour', postalCode: '69002', city: 'Lyon' },
        proof: { type: 'energy_bill', date: '2026-11-30', documentId: 'd-1' },
      },
    }
    const moved = await page(
      file({
        ...proofGiven,
        update: {
          cancellable: false,
          kept: 'residence',
          change: declared,
          changes: [
            saved('wealth_and_source_of_funds', ['profession']),
            saved('contact', ['address', 'proof']),
          ],
        },
      }),
    )
    expect(moved.cancel ?? null).toBeNull()
    expect(moved.kept).toBe(x.say('inv.update.open.final.residence'))
    expect(moved.texts.head.title).toBe(x.say('inv.update.open.head.many'))
    expect(moved.rest.find((c) => c.id === 'u-contact')?.changedMeta).toBe(
      x.say('inv.update.open.address.declared', {
        address: '8 place Bellecour, 69002 Lyon',
        date: x.day('2026-12-08'),
      }),
    )
    // Its proof still owed, or a new country: the move's page (D1 v232), which says it too.
    for (const owed of [
      file({ update: { cancellable: false, kept: 'residence', change: declared } }),
      file({
        ...proofGiven,
        update: {
          cancellable: false,
          kept: 'residence',
          change: { ...declared, kind: 'country', residenceCountry: 'BE' },
        },
      }),
    ]) {
      const flow = await page(owed)
      expect(flow.texts.head.title.startsWith('Vous modifiez')).toBe(false)
      expect(flow.kept).toBe(x.say('inv.update.open.final.residence'))
    }
    // Not on an update the review or a change opened: nothing of hers to cancel.
    expect(
      (
        await page(
          file({
            update: {
              edit: null,
              cancellable: false,
              kept: 'residence',
              change: {
                kind: 'address',
                residenceCountry: 'FR',
                previousCountry: 'FR',
                declaredOn: '2026-12-08',
              },
            },
          }),
        )
      ).kept,
    ).toBeNull()
    for (const kept of ['account', 'account_mandates'] as const)
      expect((await page(file({ update: { cancellable: false, kept } }))).kept).toBe(
        x.say(`inv.update.open.final.${kept}`),
      )
    // Cancellable, or its review come (the review owns the page), nothing is said.
    expect((await page(file({ update: { cancellable: true, kept: null } }))).kept).toBeNull()
    expect(
      (
        await page(
          file({
            update: {
              answerBy: '2027-05-11',
              cancellable: false,
              kept: 'account',
              changes: [saved('wealth_and_source_of_funds', ['profession'])],
            },
          }),
        )
      ).kept,
    ).toBeNull()
  })

  it('her identity changed here: a block under the situation, out of the list', async () => {
    const props = await page(file({ update: { changes: [saved('identity', ['firstNames'])] } }))
    expect(props.identity).toMatchObject({ done: true })
    expect(props.rest.map((c) => c.id)).toEqual(['u-contact', 'u-tax', 'u-bank'])
  })

  it('the review date come with her situation changed: the page is the review and keeps it', async () => {
    const props = await page(
      file({
        update: {
          answerBy: '2027-05-11',
          cancellable: false,
          changes: [saved('wealth_and_source_of_funds', ['profession'])],
        },
      }),
    )
    expect(props.texts.head).toEqual(
      expect.objectContaining({
        title: x.say('inv.update.open.review.head'),
        lead: x.say('inv.update.open.review.lead', { date: x.day(SINCE) }),
      }),
    )
    expect(props.texts.banner).toEqual({
      title: x.say('inv.update.answer', { date: x.day('2027-05-11') }),
      body: x.say('inv.update.open.review.answer', { date: x.day('2027-03-12') }),
    })
    // The rest is to confirm, the four together if nothing changed; no way out but sending.
    expect(props.texts.settled).toBeUndefined()
    expect(props.texts.restIntro).toBe(x.say('inv.update.open.review.rest', { n: 'quatre' }))
    expect(props.rest.map((c) => c.id)).toEqual(['u-identity', 'u-contact', 'u-tax', 'u-bank'])
    expect(props.confirmUnchanged).toBeNull()
    expect(props.cancel).toBeNull()
    // Her situation stays open with its changes, and « Annuler mes changements » at its foot.
    expect(props.editing).toMatchObject({ done: true })
    const box = under(props.editing?.box)
    expect(box.texts.includes(x.say('inv.update.edit.badge'))).toBe(true)
    // In the block's foot beside « Enregistrée le … : elle compte pour la revue. » (D1 suite v19).
    const discard = under(reviewOf(box)?.act).elements.find((e) => e.type === DiscardChanges)
    expect((discard?.props as { texts?: unknown })?.texts).toEqual({
      go: x.say('inv.update.open.discard.go'),
      failed: x.say('inv.update.open.discard.failed'),
    })
    // A situation she gave for the first time in it: nothing to put back, no button.
    const first = await page(
      file({
        update: {
          answerBy: '2027-05-11',
          cancellable: false,
          changes: [{ ...saved('wealth_and_source_of_funds', ['profession']), was: null }],
        },
      }),
    )
    expect(reviewOf(under(first.editing?.box))).toEqual({ act: null })
    const side = under(props.side)
    const timeline = side.elements.find((e) => e.type === StatusTimeline)
    const steps = (timeline?.props as { steps?: { label: string; meta?: string }[] })?.steps ?? []
    expect(steps.map((s) => s.label)).toEqual([
      x.say('inv.update.next.you.edit.review'),
      x.say('inv.update.next.team.edit.review'),
      x.say('inv.update.next.done'),
    ])
    expect(steps[0]?.meta).toBe(x.say('inv.update.next.before', { date: x.day('2027-05-11') }))
    expect(side.texts.includes(x.say('inv.update.silent'))).toBe(true)
  })

  it('the review date come, her situation unchanged or put back: the file’s review as any', async () => {
    const plain = await page(file({ expiresOn: '', update: { answerBy: '2027-05-11' } }))
    expect(plain.editing).toBeNull()
    expect(plain.texts.head.title).toBe(x.say('inv.update.title'))
    expect(plain.texts.restIntro).toBeUndefined()
    expect(plain.rest.map((c) => c.id)).toContain('u-situation')
    expect(plain.confirmUnchanged).not.toBeNull()
    // Another part changed meanwhile: « Tout est exact » confirms the parts, the file is not sent
    // as it stands (`core` refuses `confirm_unchanged` then).
    const moved = await page(
      file({
        expiresOn: '',
        update: { answerBy: '2027-05-11', changes: [saved('contact', ['phone'])] },
      }),
    )
    expect(moved.editing).toBeNull()
    expect(moved.confirmUnchanged).toBeNull()
  })

  it('the review date come: her piece reads « valable », as open to edit', async () => {
    const open = await page(file())
    const review = await page(
      file({
        update: {
          answerBy: '2027-05-11',
          changes: [saved('wealth_and_source_of_funds', ['profession'])],
        },
      }),
    )
    const meta = (p: typeof open) => p.rest.find((c) => c.id === 'u-identity')?.meta
    expect(meta(review)).toBe(meta(open))
    expect(meta(review)).toContain(x.say('inv.update.rest.id.valid', { name: '' }).trim())
  })

  it('a required field of her situation left empty: its point stays', async () => {
    const props = await page(
      file({
        wealth: { data: { professionalStatus: 'employee' } },
        update: { changes: [saved('wealth_and_source_of_funds', ['profession'])] },
      }),
    )
    expect(props.editing?.done).toBe(false)
  })

  it('the PEP status changed alone is « Résidence fiscale et statut » changed', async () => {
    const props = await page(file({ update: { changes: [saved('pep_status', ['isPep'])] } }))
    expect(props.rest.find((c) => c.id === 'u-tax')?.changedMeta).toBeDefined()
    expect(props.texts.head.title).toBe(x.say('inv.update.open.head.many'))
    expect(props.texts.head.lead).toContain(x.say('inv.update.open.part.tax_residence'))
  })

  it('a part someone else saved is not hers, and still holds « Tout est exact » back', async () => {
    const other = saved('contact', ['phone'], SINCE, 'adviser_on_behalf')
    const open = await page(file({ update: { changes: [other] } }))
    expect(open.rest.find((c) => c.id === 'u-contact')?.changedMeta).toBeUndefined()
    expect(open.texts.head.title).not.toBe(x.say('inv.update.open.head.many'))
    const review = await page(
      file({ expiresOn: '', update: { answerBy: '2027-05-11', changes: [other] } }),
    )
    expect(review.confirmUnchanged).toBeNull()
  })

  it('read by someone else than the holder (no `changes`): her update as it stands', async () => {
    const props = await page(
      file({
        expiresOn: '',
        wealth: { source: 'holder', createdAt: SINCE },
        update: { answerBy: '2027-05-11', changes: undefined },
      }),
    )
    expect(props.editing).not.toBeNull()
    expect(props.confirmUnchanged).toBeNull()
  })
})

describe('#954 INV-106 opened from « Résidence fiscale et statut » (D1 suite v12 `MiseAJourFiscalite`)', () => {
  const taxFile = (update: Partial<FileUpdate> = {}, pep: Record<string, unknown> = {}) => {
    const at = file({ update: { edit: 'tax_residence', ...update } })
    at.blocks.push(block('pep_status', { isPep: false, closeToPep: false, ...pep }))
    return at
  }
  const stepsOf = (props: Props) =>
    (
      under(props.side).elements.find((e) => e.type === StatusTimeline)?.props as {
        steps?: { label: string; meta?: string }[]
      }
    )?.steps ?? []

  it('the block open first, in place; the situation back among the rest', async () => {
    const props = await page(taxFile())
    expect(props.editing).toMatchObject({
      id: 'u-tax',
      kind: 'tax_residence',
      done: false,
      title: x.say('inv.update.rest.tax'),
    })
    expect(props.rest.map((c) => c.id)).toEqual([
      'u-identity',
      'u-contact',
      'u-situation',
      'u-bank',
    ])
    expect(props.texts.head.title).toBe(x.say('inv.update.head.edit.tax'))
    const box = under(props.editing?.box)
    // INV-44 in place with the PEP questions, the move abroad by « Modifier vos coordonnées ».
    const edit = box.elements.find((e) => e.type === TaxEdit)
    expect(edit?.props).toEqual({ move: '/profil?coordonnees=1', certified: false })
    expect(box.elements.some((e) => e.type === SituationStep)).toBe(false)
    // What she declared, as the frame says it.
    expect(
      box.texts.some(
        (t) =>
          t.startsWith('Vous modifiez ce bloc. Votre déclaration du 12/03/2026') &&
          t.includes(x.say('inv.update.tax.edit.pep.none')),
      ),
    ).toBe(true)
    expect(stepsOf(props).map((s) => s.label)).toEqual([
      x.say('inv.update.next.you.edit.tax'),
      x.say('inv.update.next.team.edit.tax'),
      x.say('inv.update.next.done'),
    ])
    expect(stepsOf(props)[0]?.meta).toBe(x.say('inv.update.next.you.edit.tax.meta'))
  })

  it('her PEP answer changed: compliance reviews it; certified and answered, no point left', async () => {
    const props = await page(
      taxFile({ changes: [saved('pep_status', ['closeToPep', 'relative'])] }, { closeToPep: true }),
    )
    expect(stepsOf(props)[1]?.label).toBe(x.say('inv.update.next.team.edit.tax.pep'))
    // Not certified yet: the point stays.
    expect(props.editing?.done).toBe(false)
    const certified = taxFile({ changes: [saved('tax_residence', ['selfCertification'])] })
    const tax = certified.blocks.find((b) => b.kind === 'tax_residence')
    if (tax) tax.data = { ...tax.data, selfCertification: true }
    const done = await page(certified)
    expect(done.editing?.done).toBe(true)
    expect(under(done.editing?.box).elements.find((e) => e.type === TaxEdit)?.props).toMatchObject({
      certified: true,
    })
    // Certified before the update, nothing saved in it: the box starts unticked, the point stays.
    const before = taxFile({ changes: [saved('pep_status', ['closeToPep'])] }, { closeToPep: true })
    const old = before.blocks.find((b) => b.kind === 'tax_residence')
    if (old) old.data = { ...old.data, selfCertification: true }
    const still = await page(before)
    expect(still.editing?.done).toBe(false)
    expect(under(still.editing?.box).elements.find((e) => e.type === TaxEdit)?.props).toMatchObject(
      {
        certified: false,
      },
    )
    expect(stepsOf(done)[1]?.label).toBe(x.say('inv.update.next.team.edit.tax'))
  })
})
