import { describe, expect, it } from 'vitest'
import {
  allAccepted,
  allSent,
  confidenceSaid,
  countsSaid,
  type DepositFile,
  fieldsOf,
  hasTarget,
  isClear,
  kept,
  namesOf,
  pagesSaid,
  proposalSaid,
  targetSaid,
  toCheck,
} from './deposit'
import { formatsOf } from './formats'
import type { LibraryProposal } from './library'

// BO-71 « Dépôt en masse » (D3 v145 `BO-71-affectation`, `-publication`): the words of a line.
const fr = formatsOf('fr').say
const flat = (s: string) => s.replace(/[  ]/g, ' ')
const at = <T>(value: T) => ({ value, page: 1, confidence: 'clear' as const })
const FUNDS = [
  {
    id: 'f1',
    name: '1vest Capital Europe 3',
    classes: [{ id: 'c1', code: 'A', isin: 'FR1V63091634' }],
  },
]
const HOLDERS = [
  {
    id: 'h1',
    name: 'Gaspard Lemarié',
    subscriptions: [{ id: 's1', reference: 'SOUS-2026-00033', fund: 'VCE 3', shareClass: 'A' }],
  },
]
const names = namesOf(FUNDS, HOLDERS)
const proposal = (over: Partial<LibraryProposal>): LibraryProposal =>
  ({
    class: null,
    category: null,
    title: null,
    fundId: null,
    shareClassId: null,
    holderId: null,
    subscriptionId: null,
    periodEnd: null,
    language: null,
    holderPartial: null,
    ...over,
  }) as LibraryProposal
const file = (over: Partial<DepositFile>): DepositFile => ({
  id: 'x',
  fileName: 'x.pdf',
  mimeType: 'application/pdf',
  sizeBytes: 1,
  pageCount: 1,
  state: 'sent',
  proposal: null,
  confidence: null,
  assignment: null,
  accepted: false,
  asProposed: null,
  ...over,
})

describe('a line of the deposit, as BO-71 says it', () => {
  it('takes from a reading the fields « Accepter » sends, by the class of its category', () => {
    const kid = fieldsOf(
      proposal({
        category: at('kid'),
        fundId: at('f1'),
        shareClassId: at('c1'),
        holderId: at('h1'),
      }),
      fr,
    )
    expect(kid).toMatchObject({ category: 'kid', fundId: 'f1', shareClassId: 'c1', holderId: null })
    // No title read: the category's name.
    expect(kid?.title).toBe('Document d’informations clés')
    const statement = fieldsOf(
      proposal({ category: at('statement'), fundId: at('f1'), holderId: at('h1') }),
      fr,
    )
    expect(statement).toMatchObject({ fundId: null, holderId: 'h1', language: 'fr' })
    expect(fieldsOf(proposal({}), fr)).toBe(null)
    expect(fieldsOf(null, fr)).toBe(null)
  })

  it('has a target only with its fund or its holder', () => {
    const generic = fieldsOf(proposal({ category: at('kid') }), fr)
    expect(hasTarget(generic)).toBe(false)
    expect(hasTarget(generic && { ...generic, fundId: 'f1' })).toBe(true)
    const personal = fieldsOf(proposal({ category: at('tax') }), fr)
    expect(hasTarget(personal)).toBe(false)
    expect(hasTarget(personal && { ...personal, holderId: 'h1' })).toBe(true)
    expect(hasTarget(null)).toBe(false)
  })

  it('says the proposal and the target as the canvas does', () => {
    const kid = fieldsOf(
      proposal({ category: at('kid'), fundId: at('f1'), shareClassId: at('c1') }),
      fr,
    )
    if (!kid) throw new Error('no fields')
    expect(flat(proposalSaid(kid, names, fr).main)).toBe('Générique, document d’informations clés')
    expect(flat(targetSaid(kid, names, fr))).toBe('1vest Capital Europe 3, part A')
    const avis = fieldsOf(
      proposal({
        category: at('transaction_confirmation'),
        holderId: at('h1'),
        subscriptionId: at('s1'),
      }),
      fr,
    )
    if (!avis) throw new Error('no fields')
    expect(flat(targetSaid(avis, names, fr))).toBe('Gaspard Lemarié, SOUS-2026-00033')
    const statement = fieldsOf(
      proposal({ category: at('statement'), holderId: at('h1'), periodEnd: at('2026-09-30') }),
      fr,
    )
    if (!statement) throw new Error('no fields')
    expect(flat(proposalSaid(statement, names, fr).sub)).toBe(
      'Gaspard Lemarié. Période : 3e trimestre 2026',
    )
    // A half-yearly report is dated by its last day (`BO-71-affectation`).
    const half = fieldsOf(
      proposal({ category: at('periodic_report'), fundId: at('f1'), periodEnd: at('2026-06-30') }),
      fr,
    )
    if (!half) throw new Error('no fields')
    expect(flat(proposalSaid(half, names, fr).sub)).toBe(
      '1vest Capital Europe 3. Période : au 30/06/2026',
    )
  })

  it('says the pages and the confidence', () => {
    expect(pagesSaid(1, fr)).toBe('1 page')
    expect(pagesSaid(38, fr)).toBe('38 pages')
    expect(pagesSaid(null, fr)).toBe('')
    expect(confidenceSaid('clear', fr)).toEqual({ text: 'Lecture nette', bars: 3 })
    expect(confidenceSaid('fair', fr)).toEqual({ text: 'Lecture correcte', bars: 2 })
    expect(confidenceSaid('uncertain', fr)).toEqual({
      text: 'Lecture incertaine, à vérifier',
      bars: 1,
    })
  })

  it('opens step 2 once every file kept is sent, step 3 once every one is accepted', () => {
    const removed = file({ state: 'removed' })
    expect(kept({ id: 'd', status: 'open', createdAt: '', files: [removed] })).toEqual([])
    expect(allSent([])).toBe(false)
    expect(allSent([file({}), file({ state: 'expected' })])).toBe(false)
    expect(allSent([file({}), file({ state: 'read' })])).toBe(true)
    expect(allAccepted([])).toBe(false)
    expect(allAccepted([file({ accepted: true }), file({})])).toBe(false)
    expect(allAccepted([file({ accepted: true })])).toBe(true)
  })

  it('counts in words that agree with the number, the zeros left out (D3 v202)', () => {
    expect(
      flat(
        countsSaid(
          [
            ['bo.dep.count.sent', 3],
            ['bo.dep.count.running', 0, false],
            ['bo.dep.count.refused', 4],
          ],
          fr,
        ),
      ),
    ).toBe('3 envoyés, 4 refusés')
    expect(
      countsSaid(
        [
          ['bo.dep.count.assigned', 1],
          ['bo.dep.count.removed', 1],
        ],
        fr,
      ),
    ).toBe('1 affecté, 1 retiré')
    expect(countsSaid([['bo.dep.count.capped', 2, false]], fr)).toBe('2 au-delà du plafond')
  })

  it('leaves to check what is not accepted and not read clearly with its target', () => {
    const clear = file({
      id: 'clear',
      state: 'read',
      confidence: 'clear',
      proposal: proposal({ category: at('statement'), holderId: at('h1') }),
    })
    const noTarget = file({
      id: 'none',
      state: 'read',
      confidence: 'clear',
      proposal: proposal({ category: at('statement') }),
    })
    const fair = file({
      id: 'fair',
      state: 'read',
      confidence: 'fair',
      proposal: proposal({ category: at('statement'), holderId: at('h1') }),
    })
    const unread = file({ id: 'unread', state: 'unread' })
    const done = file({ id: 'done', accepted: true })
    expect(isClear(clear, fr)).toBe(true)
    expect(isClear(noTarget, fr)).toBe(false)
    expect(toCheck([clear, noTarget, fair, unread, done], fr).map((f) => f.id)).toEqual([
      'none',
      'fair',
      'unread',
    ])
  })
})
