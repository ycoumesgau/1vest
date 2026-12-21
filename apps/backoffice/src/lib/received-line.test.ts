import { type MessageKey, t } from '@1vest/i18n'
import { describe, expect, it } from 'vitest'
import { formatsOf } from './formats'
import { oncePerPiece, receivedWords } from './received-line'

const say = (key: string, values: Record<string, string | number> = {}) =>
  (t(key as MessageKey, 'fr') ?? '').replace(/\{\{(\w+)\}\}/g, (all, k: string) =>
    k in values ? String(values[k]) : all,
  )
const date = (at: string) => at.split('-').reverse().join('/')
const line = (over: Record<string, unknown> = {}) => ({
  action: 'document.received',
  source: 'post',
  after: {
    documentId: 'd1',
    title: 'Lettre du 10/11/2026',
    category: 'correspondence',
    source: 'post',
    receivedAt: '2026-11-12',
  },
  reason: 'Lettre de la cliente qui accompagne son bulletin.',
  ...over,
})

describe('a piece received, as a line of the history (D3 v136, answer 5)', () => {
  it('says the title, the day by its channel and the reason, the source as the entries’', () => {
    expect([
      receivedWords(line(), say, date),
      receivedWords(line(), say, date, true)?.detail,
      receivedWords(line({ source: 'email' }), say, date)?.source,
    ]).toEqual([
      {
        event: 'Document ajouté : Lettre du 10/11/2026',
        detail:
          'Courrier reçu le 12/11/2026. Motif : «\u00a0Lettre de la cliente qui accompagne son bulletin.\u00a0»',
        source: 'Back-office, reçu par courrier',
      },
      'Correspondance. Courrier reçu le 12/11/2026. Motif : «\u00a0Lettre de la cliente qui accompagne son bulletin.\u00a0»',
      'Back-office, reçu par e-mail',
    ])
  })

  it('says an e-mail, a line with no day, no reason or no title, and no other line', () => {
    const bare = { documentId: 'd1', category: 'correspondence', source: 'email' }
    expect([
      receivedWords(line({ source: 'email' }), say, date)?.detail.startsWith(
        'E-mail reçu le 12/11/2026.',
      ),
      receivedWords(line({ source: 'email', after: bare, reason: null }), say, date),
      receivedWords(line({ action: 'document.added' }), say, date),
      receivedWords(line({ source: 'in_app' }), say, date),
      receivedWords(line({ after: { ...line().after, receivedAt: 'hier' } }), say, date)?.detail,
    ]).toEqual([
      true,
      { event: 'Document ajouté', detail: 'E-mail reçu.', source: 'Back-office, reçu par e-mail' },
      null,
      null,
      'Courrier reçu. Motif : «\u00a0Lettre de la cliente qui accompagne son bulletin.\u00a0»',
    ])
  })

  it('says an impossible day as none, with the page’s own formatter, which would throw on it', () => {
    const real = formatsOf('fr').date
    const on = (receivedAt: string) =>
      receivedWords(line({ after: { ...line().after, receivedAt }, reason: null }), say, real)
        ?.detail
    expect(['2026-13-45', '2026-00-10', '2026-02-30', '2028-02-29'].map(on)).toEqual([
      'Courrier reçu.',
      'Courrier reçu.',
      'Courrier reçu.',
      'Courrier reçu le 29/02/2028.',
    ])
  })
})

describe('BO-31: a piece received said once', () => {
  const on = (type: string, id = 'd1', extra: Record<string, unknown> = {}) => ({
    ...line(),
    after: { ...line().after, documentId: id },
    subject: { type },
    ...extra,
  })

  it('keeps the file’s line over the order’s, whatever their order, and every other line', () => {
    const other = { ...on('subscription'), action: 'subscription.submitted' }
    expect(
      oncePerPiece([on('subscription'), on('investor_file'), other]).map((l) => [
        l.action,
        l.subject.type,
      ]),
    ).toEqual([
      ['document.received', 'investor_file'],
      ['subscription.submitted', 'subscription'],
    ])
    expect(oncePerPiece([on('investor_file'), on('subscription')]).length).toBe(1)
    // A line naming no piece is kept as it is.
    const none = { ...on('subscription'), after: { title: 'Sans pièce' } }
    expect(oncePerPiece([none, on('investor_file')]).length).toBe(2)
    // A file's line naming no piece takes away no order's line naming none.
    expect(oncePerPiece([none, { ...none, subject: { type: 'investor_file' } }]).length).toBe(2)
  })

  it('keeps the order’s line when no file has it, and two pieces apart', () => {
    expect(
      oncePerPiece([on('subscription'), on('subscription', 'd2'), on('investor_file', 'd2')]).map(
        (l) => [l.after.documentId, l.subject.type],
      ),
    ).toEqual([
      ['d1', 'subscription'],
      ['d2', 'investor_file'],
    ])
  })
})
