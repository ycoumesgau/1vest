import { describe, expect, it } from 'vitest'
import { whoAnswers } from '../components/spot-requests'
import type { HolderLine } from './core'
import { eventRows } from './lines'
import { refusedFile, SPOT_MAX_BYTES, spotWhy } from './spot'

describe('spotWhy (« Envoyer à 1vest », D2 v195 9 b, 9 b bis; v196 9 e)', () => {
  it('sends the recorded report, a dropped file, or a message alone', () => {
    expect(spotWhy('recorded', '', null, true)).toBeNull()
    expect(spotWhy('document', '', { state: 'ok' }, true)).toBeNull()
    expect(spotWhy('message', 'Revue faite par téléphone.', null, true)).toBeNull()
    // A review with no report: the drop zone and the message, either is enough.
    expect(spotWhy('document', 'Une note', null, false)).toBeNull()
  })

  it('says why it waits', () => {
    expect(spotWhy('message', '  ', null, true)).toBe('message')
    expect(spotWhy('document', '', null, false)).toBe('any')
    expect(spotWhy('document', '', null, true)).toBe('any')
    expect(spotWhy('document', 'Un message', { state: 'error' }, false)).toBe('refused')
    expect(spotWhy('document', '', { state: 'sending' }, true)).toBe('sending')
  })
})

describe('refusedFile (D2 v196 9 e)', () => {
  it('refuses another type and a file over 10 MB, before any sending', () => {
    expect(refusedFile({ type: 'application/pdf', size: SPOT_MAX_BYTES }, 'fr')).toBeNull()
    expect(refusedFile({ type: 'image/png', size: 1000 }, 'fr')).toBeNull()
    expect(
      refusedFile(
        {
          type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          size: 1,
        },
        'fr',
      ),
    ).toBe('Fichier refusé : déposez un PDF ou une image (JPEG, PNG, HEIC).')
    expect(refusedFile({ type: 'application/pdf', size: 14.2 * 1024 * 1024 }, 'fr')).toBe(
      'Fichier refusé : il pèse 14,2 Mo, 10 Mo au plus.',
    )
  })
})

describe('the firm’s answer in the client’s « Activité » (D2 v194 9 c, v195 9 c bis)', () => {
  const line = (kind: string) =>
    ({
      id: `l-${kind}`,
      action: 'spot_check.answered',
      actorName: 'Julien Abadie',
      occurredAt: '2026-12-05T08:40:00.000Z',
      after: { kind, year: 2026, documents: kind === 'message' ? 0 : 1 },
      subject: { type: 'holder', id: 'h-1' },
    }) as unknown as HolderLine
  it('says the report, a document or a message, by whom', () => {
    const rows = eventRows(
      [line('recorded'), line('document'), line('message')],
      {
        id: 'h-1',
        name: 'Florent Vételay',
      },
      'fr',
    )
    expect(rows.map((r) => [r.label, r.by])).toEqual([
      ['Compte rendu de la revue transmis à 1vest', 'Julien Abadie'],
      ['Document transmis à 1vest pour le contrôle par sondage', 'Julien Abadie'],
      ['Réponse à la demande de 1vest envoyée par message', 'Julien Abadie'],
    ])
  })
})

describe('1vest’s lines in the client’s « Activité » (D2 v198 15 a, 16)', () => {
  it('reads the request’s arrival and its check closed unanswered, by 1vest', () => {
    const rows = eventRows(
      ['spot_check.sent', 'spot_check.closed'].map(
        (action) =>
          ({
            id: action,
            action,
            actorName: null,
            occurredAt: '2026-12-04T09:15:00.000Z',
            after: { year: 2026 },
            subject: { type: 'holder', id: 'h-1' },
          }) as unknown as HolderLine,
      ),
      { id: 'h-1', name: 'Florent Vételay' },
      'fr',
    )
    expect(rows.map((r) => [r.label, r.by])).toEqual([
      ['Demande de 1vest : compte rendu de la revue annuelle', null],
      ['Contrôle par sondage clos par 1vest, sans réponse du cabinet', null],
    ])
  })
})

describe('whoAnswers (D2 v198 15 b)', () => {
  const who = (over: Partial<Parameters<typeof whoAnswers>[0]>) =>
    whoAnswers({ head: 'Mme', adviser: 'M.', client: 'M.', headFollows: false, ...over }, 'fr')
  it('follows each person’s civility, and several heads read « La direction du cabinet »', () => {
    expect(who({})).toBe(
      'Demande adressée au cabinet. La dirigeante du cabinet et le conseiller qui suit le client peuvent y répondre.',
    )
    expect(who({ head: 'M.', adviser: 'Mme', client: 'Mme' })).toBe(
      'Demande adressée au cabinet. Le dirigeant du cabinet et la conseillère qui suit la cliente peuvent y répondre.',
    )
    expect(who({ head: 'many' })).toBe(
      'Demande adressée au cabinet. La direction du cabinet et le conseiller qui suit le client peuvent y répondre.',
    )
    expect(who({ head: null, adviser: null, client: null })).toBe(
      'Demande adressée au cabinet. La direction du cabinet et le conseiller qui suit le client peuvent y répondre.',
    )
  })
  it('lets the only head who follows the household answer alone', () => {
    expect(who({ head: 'M.', headFollows: true })).toBe(
      'Demande adressée au cabinet. Le dirigeant du cabinet, qui suit le client, peut y répondre.',
    )
    // Several heads: the general sentence, even if one of them follows it.
    expect(who({ head: 'many', headFollows: true })).toContain('La direction du cabinet et')
  })
})
