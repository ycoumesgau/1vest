// #1247 under #1330 (D1 (suite) v70 `SocieteDossierSuite` 2 a to 6 b): the company file's states
// the first boards did not draw, as the blocks and the bar say them.
import { describe, expect, it } from 'vitest'
import {
  barOf,
  blocksOf,
  type CompanyReads,
  type CompanyReview,
  type CompanySectionView,
  updateChecks,
} from './company-file'
import type { Block } from './core'
import { texts } from './text'

const x = texts('fr')
const JULIEN = { userId: 'u-julien', name: 'Julien Abadie' }
const REPORT = {
  field: 'origin',
  text: 'Aussi la trésorerie',
  at: '2026-12-15T10:05:00Z',
  documentId: null,
}

const section = (
  key: CompanySectionView['key'],
  more: Partial<CompanySectionView> = {},
): CompanySectionView => ({
  key,
  state: 'to_confirm',
  confirmedAt: null,
  report: null,
  corrected: null,
  answer: null,
  transmittedAt: null,
  onevest: null,
  changedAt: null,
  changedBy: null,
  before: null,
  ...more,
})

const review = (
  sections: CompanySectionView[],
  more: Partial<CompanyReview> = {},
): CompanyReview => ({
  holderId: 'h-1',
  fileId: 'f-1',
  name: 'Rouvière Participations SAS',
  registrationNumber: '000000074',
  status: 'draft',
  sentAt: '2026-11-28T09:00:00Z',
  approvedAt: null,
  preparedBy: JULIEN,
  signer: {
    personId: 'p-1',
    name: 'Étienne Rouvière',
    role: 'legal_representative',
    powersAcceptedAt: null,
  },
  update: null,
  sections,
  documents: [],
  signed: null,
  extract: null,
  lock: 'sections',
  ...more,
})

const funds: Block & { enteredByName: string } = {
  id: 'b-1',
  kind: 'wealth_and_source_of_funds',
  version: 2,
  data: { sourceOfFunds: ['asset_sale'], sourceOfFundsDetail: 'Vente de locaux' },
  validUntil: null,
  status: 'entered',
  source: 'adviser',
  enteredBy: 'u-julien',
  confirmedByHolderAt: null,
  validatedAt: null,
  createdAt: '2026-12-16T08:00:00Z',
  enteredByName: 'Julien Abadie',
}

const reads = (r: CompanyReview): CompanyReads => ({
  review: r,
  blocks: [funds],
  requirements: [],
  identity: null,
  people: null,
  ownership: null,
  tax: null,
  funds: null,
})

describe('a value of the register passed on to 1vest (2 a)', () => {
  const blocks = blocksOf(
    reads(
      review([
        section('identity'),
        section('people'),
        section('funds_and_account', {
          state: 'checking',
          report: REPORT,
          transmittedAt: '2026-12-16T09:00:00Z',
        }),
      ]),
    ),
    x,
  )
  const checking = blocks.find((b) => b.key === 'funds_and_account')

  it('keeps his report, says who passed it on and when, and why 1vest checks it', () => {
    expect(checking?.badge).toEqual({ tone: 'info', label: x.say('inv.cf.badge.checking') })
    expect(checking?.report?.status).toBe(x.say('inv.cf.report.checking'))
    expect(checking?.transmitted).toEqual({
      title: x.say('inv.cf.transmitted', { adviser: 'Julien Abadie', date: '16/12/2026' }),
      text: x.say('inv.cf.transmitted.why', { field: x.say('inv.cf.row.origin') }),
    })
    expect(checking?.answer).toBeNull()
    // The frame's words (D1 (suite) v70 2 a).
    expect(checking?.transmitted?.title).toBe('Transmis à 1vest par Julien Abadie le 16/12/2026')
    expect(checking?.badge.label).toBe('En vérification')
  })

  it('counts the value in 1vest’s hands on the bar, beside the blocks left', () => {
    const bar = barOf(blocks, 'Julien Abadie', x)
    expect(bar.held).toBe(1)
    expect(bar.status).toBe(
      x.say('inv.cf.bar.checking', { left: x.say('inv.cf.bar.blocks.other', { n: 2 }), n: 1 }),
    )
  })
})

describe('a report answered without a change (3 a, 3 b)', () => {
  it('by the adviser: « Répondu, à confirmer », his report, the answer, the value unchanged', () => {
    const [b] = blocksOf(
      reads(
        review([
          section('funds_and_account', {
            report: REPORT,
            answer: { text: 'La vente couvre tout', at: '2026-12-16T09:00:00Z', by: JULIEN },
          }),
        ]),
      ),
      x,
    )
    expect(b?.state).toBe('corrected')
    expect(b?.badge).toEqual({ tone: 'info', label: x.say('inv.cf.badge.answered') })
    expect(b?.report?.quote).toBe(
      x.say('inv.cf.report.quote', { field: x.say('inv.cf.row.origin'), text: REPORT.text }),
    )
    expect(b?.answer?.title).toBe('Réponse de Julien Abadie le 16/12/2026')
    expect(b?.answer).toEqual({
      title: x.say('inv.cf.answer.adviser', { name: 'Julien Abadie', date: '16/12/2026' }),
      quote: x.say('inv.cf.answer.quote', { text: 'La vente couvre tout' }),
    })
    expect(b?.rows.find((r) => r.key === 'origin')?.mark).toEqual({
      icon: 'check',
      text: x.say('inv.cf.mark.kept'),
    })
    // The other rows keep their own marks.
    expect(b?.rows.find((r) => r.key === 'details')?.mark?.text).not.toBe(x.say('inv.cf.mark.kept'))
  })

  it('by 1vest keeping the register’s value: its answer, signed as 1vest’s', () => {
    const [b] = blocksOf(
      reads(
        review([
          section('funds_and_account', {
            report: REPORT,
            onevest: {
              outcome: 'retained',
              text: 'Le registre inscrit Lyon',
              at: '2026-12-16T09:00:00Z',
            },
          }),
        ]),
      ),
      x,
    )
    expect(b?.badge.label).toBe(x.say('inv.cf.badge.answered'))
    expect(b?.answer).toEqual({
      title: x.say('inv.cf.answer.onevest', { date: '16/12/2026' }),
      quote: x.say('inv.cf.answer.quote', { text: 'Le registre inscrit Lyon' }),
    })
  })

  it('a correction is no answer: « Corrigé, à confirmer », and 1vest’s is said as its own', () => {
    const before = {
      at: '2026-12-15T10:05:00Z',
      by: JULIEN,
      approved: false,
      changes: [
        {
          kind: 'wealth_and_source_of_funds',
          field: 'sourceOfFundsDetail',
          before: 'Vente',
          after: 'Vente de locaux',
        },
      ],
    }
    const [b] = blocksOf(
      reads(
        review([
          section('funds_and_account', {
            report: REPORT,
            onevest: { outcome: 'corrected', text: null, at: '2026-12-16T09:00:00Z' },
            before,
          }),
        ]),
      ),
      x,
    )
    expect(b?.badge.label).toBe(x.say('inv.cf.badge.corrected'))
    expect(b?.answer).toBeNull()
    expect(b?.report).toBeNull()
    expect(b?.compare?.after.source).toBe(
      'Corrigé par 1vest le 16/12/2026, d’après le registre du 16/12/2026',
    )
  })
})

describe('the registers disagree (4 a, 5 a)', () => {
  it('an update’s extract: each field that differs, what agrees, then what to do', () => {
    const [b] = blocksOf(
      reads(
        review(
          [
            section('identity', { changedAt: '2026-12-02T09:00:00Z', changedBy: JULIEN }),
            section('funds_and_account', { state: 'unchanged' }),
          ],
          {
            status: 'update_due',
            update: { openedAt: '2026-12-01T09:00:00Z', signs: false },
            extract: {
              on: '2026-12-01',
              documentId: 'd-1',
              title: null,
              readFields: [],
              source: 'email',
              receivedOn: null,
              compared: 'differs',
              replaces: null,
              differs: {
                consultedAt: '2026-12-15T09:00:00Z',
                fields: [
                  { field: 'president', read: 'Olivier Santerre', register: 'Anne Santerre' },
                ],
                agree: ['legalName'],
              },
            },
          },
        ),
      ),
      x,
    )
    expect(b?.note).toBeNull()
    expect(b?.warning?.title).toBe('Ne concorde pas avec le registre national des entreprises')
    expect(b?.warning?.text).toMatch(/^Consulté par 1vest le 15\/12\/2026 : /)
    expect(b?.warning).toEqual({
      title: x.say('inv.cf.register.differs'),
      text: `${x.say('inv.cf.register.consulted', {
        date: '15/12/2026',
        gaps: x.say('inv.cf.register.gap.president', {
          register: 'Anne Santerre',
          read: 'Olivier Santerre',
        }),
      })} ${x.say('inv.cf.register.agree.one', { field: x.say('inv.cf.register.field.legalName') })}`,
      after: x.say('inv.cf.register.differs.after', {
        field: 'la présidence',
        adviser: 'Julien Abadie',
      }),
    })
  })

  it('the register of beneficial owners names one more: « aussi », each with the capital', () => {
    const blocks = blocksOf(
      reads(
        review([section('ownership')], {
          beneficialOwners: {
            consultedAt: '2026-11-28T10:00:00Z',
            same: false,
            names: ['Étienne Rouvière', 'Hélène Rouvière'],
            registered: [
              { name: 'Étienne Rouvière', percentageBp: 7000 },
              { name: 'Hélène Rouvière', percentageBp: 3000 },
            ],
            declared: [{ name: 'Étienne Rouvière', percentageBp: 10000, civility: 'M.' }],
          },
        }),
      ),
      x,
    )
    const ownership = blocks.find((b) => b.key === 'ownership')
    expect(ownership?.note).toBeNull()
    expect(ownership?.warning).toEqual({
      title: x.say('inv.cf.rbe.differs'),
      text: 'Consulté par 1vest le 28/11/2026 : le registre inscrit aussi Hélène Rouvière, avec 30 % du capital ; le dossier inscrit Étienne Rouvière seul, avec 100 %.',
      after: x.say('inv.cf.rbe.differs.after', { adviser: 'Julien Abadie' }),
    })
    // Still to confirm: nothing is blocked.
    expect(ownership?.state).toBe('to_confirm')
    // « seule » for a woman; without a civility, no word that may be wrong.
    const side = (civility: string | null) =>
      blocksOf(
        reads(
          review([section('ownership')], {
            beneficialOwners: {
              consultedAt: '2026-11-28T10:00:00Z',
              same: false,
              names: ['Claire Morel', 'Paul Morel'],
              registered: [
                { name: 'Claire Morel', percentageBp: 6000 },
                { name: 'Paul Morel', percentageBp: 4000 },
              ],
              declared: [{ name: 'Claire Morel', percentageBp: 10000, civility }],
            },
          }),
        ),
        x,
      ).find((b) => b.key === 'ownership')?.warning?.text
    expect(side('Mme')).toContain('le dossier inscrit Claire Morel seule, avec 100 %.')
    expect(side(null)).toContain('le dossier inscrit Claire Morel, avec 100 %.')
    // A file that declares no one: said, never « le dossier inscrit . ».
    const none = blocksOf(
      reads(
        review([section('ownership')], {
          beneficialOwners: {
            consultedAt: '2026-11-28T10:00:00Z',
            same: false,
            names: ['Paul Morel'],
            registered: [{ name: 'Paul Morel', percentageBp: null }],
            declared: [],
          },
        }),
      ),
      x,
    ).find((b) => b.key === 'ownership')?.warning?.text
    expect(none).toBe(
      'Consulté par 1vest le 28/11/2026 : le registre inscrit Paul Morel ; le dossier inscrit aucun bénéficiaire effectif.',
    )
  })

  it('names both sides whole when the register does not merely add to the file', () => {
    const blocks = blocksOf(
      reads(
        review([section('ownership')], {
          beneficialOwners: {
            consultedAt: '2026-11-28T10:00:00Z',
            same: false,
            names: ['Hélène Rouvière'],
            registered: [{ name: 'Hélène Rouvière', percentageBp: null }],
            declared: [{ name: 'Étienne Rouvière', percentageBp: 10000, civility: 'M.' }],
          },
        }),
      ),
      x,
    )
    expect(blocks.find((b) => b.key === 'ownership')?.warning?.text).toBe(
      'Consulté par 1vest le 28/11/2026 : le registre inscrit Hélène Rouvière ; le dossier inscrit Étienne Rouvière, avec 100 %.',
    )
  })
})

describe('what 1vest checks in an update (6 a, 6 b)', () => {
  it('says the new extract, else each changed block, joined', () => {
    expect(updateChecks(['identity'], true, x)).toBe(x.say('inv.cf.checks.extract'))
    expect(updateChecks(['ownership', 'tax'], false, x)).toBe(
      x.say('inv.cf.origin.and', {
        first: x.say('inv.cf.checks.ownership'),
        second: x.say('inv.cf.checks.tax'),
      }),
    )
  })
})
