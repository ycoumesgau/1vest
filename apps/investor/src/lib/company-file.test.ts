// #1247 (D1 (suite) v64 `SocieteDossierEtats` 2 a to 2 e, 5 b): the company's blocks as the page
// draws them, from `core`'s reads.
import { describe, expect, it } from 'vitest'
import {
  barOf,
  blocksOf,
  type CompanyReads,
  type CompanyReview,
  type CompanySectionView,
  changeRow,
  fieldKey,
  withHim,
} from './company-file'
import type { Block } from './core'
import { texts } from './text'

const x = texts('fr')
const JULIEN = { userId: 'u-julien', name: 'Julien Abadie' }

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
  data: { sourceOfFunds: ['asset_sale', 'operating_cash'], sourceOfFundsDetail: 'Vente de locaux' },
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

describe('a value of a block, in the words of its row', () => {
  it('names the origins of the funds, joined as the frame says them', () => {
    expect(changeRow('wealth_and_source_of_funds', 'sourceOfFunds', ['asset_sale'], x)).toEqual({
      key: 'origin',
      label: x.say('inv.cf.row.origin'),
      value: x.say('inv.cf.origin.asset_sale'),
    })
    const two = changeRow(
      'wealth_and_source_of_funds',
      'sourceOfFunds',
      ['asset_sale', 'operating_cash'],
      x,
    )
    expect(two?.value).toBe(
      x.say('inv.cf.origin.and', {
        first: x.say('inv.cf.origin.asset_sale'),
        second: x.say('inv.cf.origin.operating_cash'),
      }),
    )
  })

  it('says « Non renseigné » for a value gone, and nothing for a value no row shows', () => {
    expect(changeRow('wealth_and_source_of_funds', 'sourceOfFundsDetail', null, x)?.value).toBe(
      x.say('inv.cf.none'),
    )
    expect(changeRow('wealth_and_source_of_funds', 'other', 'x', x)).toBeNull()
  })
})

describe('the blocks of the review (2 a to 2 e)', () => {
  it('says each state with its badge; a reported block holds his report and its waiting', () => {
    const blocks = blocksOf(
      reads(
        review([
          section('identity', { state: 'confirmed', confirmedAt: '2026-12-15T10:00:00Z' }),
          section('people'),
          section('funds_and_account', {
            state: 'reported',
            report: {
              field: 'origin',
              text: 'Aussi la trésorerie',
              at: '2026-12-15T10:05:00Z',
              documentId: null,
            },
          }),
        ]),
      ),
      x,
    )
    expect(blocks.map((b) => [b.key, b.state, b.badge.tone])).toEqual([
      ['identity', 'confirmed', 'success'],
      ['people', 'to_confirm', 'warning'],
      ['funds_and_account', 'reported', 'warning'],
    ])
    const reported = blocks[2]
    expect(reported?.report?.quote).toBe(
      x.say('inv.cf.report.quote', {
        field: x.say('inv.cf.row.origin'),
        text: 'Aussi la trésorerie',
      }),
    )
    expect(reported?.report?.status).toBe(
      x.say('inv.cf.report.waiting', { adviser: 'Julien Abadie' }),
    )
  })

  it('shows « Avant » and « après » on a corrected block, the value said once (2 d)', () => {
    const [b] = blocksOf(
      reads(
        review([
          section('funds_and_account', {
            report: {
              field: 'origin',
              text: 'Aussi la trésorerie',
              at: '2026-12-15T10:05:00Z',
              documentId: null,
            },
            corrected: { at: '2026-12-16T08:00:00Z', by: JULIEN },
            changedAt: '2026-12-16T08:00:00Z',
            changedBy: JULIEN,
            before: {
              at: '2026-11-28T09:00:00Z',
              by: JULIEN,
              approved: false,
              changes: [
                {
                  kind: 'wealth_and_source_of_funds',
                  field: 'sourceOfFunds',
                  before: ['asset_sale'],
                  after: ['asset_sale', 'operating_cash'],
                },
              ],
            },
          }),
        ]),
      ),
      x,
    )
    expect(b?.state).toBe('corrected')
    expect(b?.badge.label).toBe(x.say('inv.cf.badge.corrected'))
    expect(b?.compare?.before.value).toBe(x.say('inv.cf.origin.asset_sale'))
    expect(b?.compare?.before.source).toBe(
      x.say('inv.cf.before.entered', {
        name: 'Julien Abadie',
        date: x.day('2026-11-28T09:00:00Z'),
      }),
    )
    expect(b?.compare?.after.source).toBe(
      x.say('inv.cf.after.corrected', {
        name: 'Julien Abadie',
        date: x.day('2026-12-16T08:00:00Z'),
      }),
    )
    // The origin is in the comparison: not again among the rows; the details stay.
    expect(b?.rows.map((r) => r.key)).toEqual(['details'])
  })

  it('in an update, draws only the blocks it changed, « Modifié » (5 b)', () => {
    const blocks = blocksOf(
      reads(
        review(
          [
            section('identity', { state: 'unchanged' }),
            section('funds_and_account', { changedAt: '2026-12-02T09:00:00Z', changedBy: JULIEN }),
          ],
          { update: { openedAt: '2026-12-01T09:00:00Z', signs: false }, status: 'update_due' },
        ),
      ),
      x,
    )
    expect(blocks.map((b) => [b.key, b.state, b.badge.label])).toEqual([
      ['funds_and_account', 'changed', x.say('inv.cf.badge.changed')],
    ])
  })

  it('offers each row it shows as the reported value, in the form `core` takes', () => {
    const [b] = blocksOf(reads(review([section('funds_and_account')])), x)
    expect(b?.fields.map((f) => f.value)).toEqual(['origin', 'details'])
    const FIELD = /^[a-z][a-z0-9_.]{0,59}$/
    const key = fieldKey('functions.0b5c4e7a-1d2f-4c3b-9a8e-7f6d5c4b3a21')
    expect(FIELD.test(key)).toBe(true)
  })
})

describe('the bar of the review', () => {
  it('counts the blocks left, then the reports that wait, and leads to the next block', () => {
    const blocks = blocksOf(
      reads(
        review([
          section('identity'),
          section('people'),
          section('funds_and_account', {
            state: 'reported',
            report: { field: 'origin', text: 't', at: '2026-12-15T10:05:00Z', documentId: null },
          }),
        ]),
      ),
      x,
    )
    const bar = barOf(blocks, 'Julien Abadie', x)
    expect(bar.left).toBe(2)
    expect(bar.held).toBe(1)
    expect(bar.next?.key).toBe('identity')
    // The block's title alone: the kit says « Suivant : » before it.
    expect(bar.next?.say).toBe(x.say('inv.cf.block.identity'))
    expect(bar.status).toBe(
      x.say('inv.cf.bar.reports.one', {
        left: x.say('inv.cf.bar.blocks.other', { n: 2 }),
        n: 1,
        adviser: 'Julien Abadie',
      }),
    )
  })

  it('says all is confirmed once nothing is left', () => {
    const blocks = blocksOf(
      reads(
        review([
          section('identity', { state: 'confirmed' }),
          section('people', { state: 'confirmed' }),
        ]),
      ),
      x,
    )
    const bar = barOf(blocks, 'Julien Abadie', x)
    expect(bar.left + bar.held).toBe(0)
    expect(bar.status).toBe(x.say('inv.cf.bar.done', { n: 2 }))
  })
})

describe('the register’s word and the pieces (D1 `SocieteDossier`)', () => {
  const EXTRACT = {
    on: '2026-11-21',
    documentId: 'd-extract',
    title: null,
    readFields: [],
    source: null,
    receivedOn: null,
    compared: null,
    replaces: null,
  }
  const at = (r: CompanyReview, today: string) => {
    const all = reads(r)
    return blocksOf(
      {
        ...all,
        funds: { evidence: { document: { name: 'acte-de-vente.pdf', pages: 6 } } } as never,
      },
      x,
      new Date(today),
    )
  }
  const sections = [section('ownership'), section('tax'), section('funds_and_account')]

  it('says the register of beneficial owners agrees, by whom it was consulted and when', () => {
    const blocks = at(
      review(sections, {
        extract: EXTRACT,
        beneficialOwners: {
          consultedAt: '2026-11-28T10:00:00Z',
          same: true,
          names: ['Étienne Rouvière'],
        },
      }),
      '2026-12-16',
    )
    const ownership = blocks.find((b) => b.key === 'ownership')
    expect(ownership?.note).toEqual({
      title: x.say('inv.cf.rbe.match'),
      text: x.say('inv.cf.rbe.consulted.one', { date: '28/11/2026', names: 'Étienne Rouvière' }),
    })
    // The extract under the register's word, « moins de trois mois » while it is.
    expect(ownership?.pieces.map((r) => r.value)).toEqual([
      x.say('inv.cf.row.extract.recent', { date: '21/11/2026' }),
    ])
    expect(ownership?.fields.map((f) => f.value)).toContain('extract')
    expect(blocks.find((b) => b.key === 'tax')?.footnote).toBe(x.say('inv.cf.tax.note'))
    expect(blocks.find((b) => b.key === 'tax')?.note).toBeNull()
    expect(
      blocks.find((b) => b.key === 'funds_and_account')?.rows.find((r) => r.key === 'evidence')
        ?.value,
    ).toBe(x.say('inv.cf.row.evidence.pages', { name: 'acte-de-vente.pdf', n: 6 }))
  })

  it('says nothing of a register that differs, and no « trois mois » past them', () => {
    const blocks = at(
      review(sections, {
        extract: EXTRACT,
        beneficialOwners: { consultedAt: '2026-11-28T10:00:00Z', same: false, names: ['X'] },
      }),
      '2027-03-01',
    )
    const ownership = blocks.find((b) => b.key === 'ownership')
    expect(ownership?.note).toBeNull()
    expect(ownership?.pieces[0]?.value).toBe(x.say('inv.cf.row.extract.on', { date: '21/11/2026' }))
  })
})

describe('the marks of the evidence of the funds (2 a)', () => {
  it('says the values were entered from the deed of sale, and read on it, with its day', () => {
    const r = reads(review([section('funds_and_account')]))
    const [block] = blocksOf(
      {
        ...r,
        blocks: [
          {
            ...funds,
            data: { ...funds.data, evidenceKind: 'sale_deed', evidenceOn: '2026-03-18' },
          },
        ],
      },
      x,
    )
    const marks = Object.fromEntries(block?.rows.map((row) => [row.key, row.mark?.text]) ?? [])
    expect(marks.origin).toBe('Saisi par Julien Abadie le 16/12/2026, d’après l’acte de vente')
    expect(marks.details).toBe('Lu sur l’acte de vente du 18/03/2026')
  })

  it('keeps « Saisi par … » alone where the block names no evidence, or one core does not know', () => {
    const r = reads(review([section('funds_and_account')]))
    for (const data of [funds.data, { ...funds.data, evidenceKind: 'rumour' }]) {
      const [block] = blocksOf({ ...r, blocks: [{ ...funds, data }] }, x)
      expect(block?.rows.map((row) => row.mark?.text)).toEqual([
        'Saisi par Julien Abadie le 16/12/2026',
        'Saisi par Julien Abadie le 16/12/2026',
      ])
    }
  })
})

describe('whether the file is still with him', () => {
  it('is while a draft, asked again or due an update; not once sent or approved', () => {
    expect(['draft', 'info_requested', 'update_due', 'restricted'].every(withHim)).toBe(true)
    expect(['submitted', 'in_review', 'approved'].some(withHim)).toBe(false)
  })
})
