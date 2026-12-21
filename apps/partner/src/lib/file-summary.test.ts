// PAR-24 step 6 (D2 v120, PAR-24 · États, state 2): the file in a few lines before sending.
import { describe, expect, it } from 'vitest'
import { filePoints, fileSummary } from './file-summary'

describe('PAR-24, « Vérification et envoi »', () => {
  it('names the place of birth and how the document came, and says what is still to fill', () => {
    const rows = fileSummary(
      {
        id: 'f1',
        status: 'draft',
        blocks: [
          {
            id: 'b1',
            kind: 'identity',
            status: 'draft',
            validUntil: null,
            data: {
              firstNames: 'Étienne, Paul',
              lastName: 'Rouvière',
              birthDate: '1984-07-22',
              birthCommune: '74010',
              idDocument: { type: 'identity_card', source: 'meeting', receivedOn: '2026-11-25' },
            },
          },
        ],
      },
      false,
      [],
      'fr',
      (code) => (code === '74010' ? 'Annecy (74)' : ''),
    )
    expect(rows[0]?.value).toBe('Étienne, Paul Rouvière, né le 22/07/1984 à Annecy (74)')
    expect(rows[1]?.value).toBe('Carte nationale d’identité, remise en rendez-vous le 25/11/2026')
    expect(rows.find((r) => r.label === 'Compte')?.value).toBe('À remplir')
  })
})

describe('PAR-24, « Points à vérifier » (partner PRD PAR-24, rule 3)', () => {
  it('lists the steps not filled, what they lack and core’s points, the client’s own apart', () => {
    const block = (kind: string, extra: Record<string, unknown>) => ({
      id: kind,
      kind,
      status: 'draft',
      validUntil: null,
      data: {},
      ...extra,
    })
    const points = filePoints(
      {
        id: 'f1',
        status: 'draft',
        absentBlocks: ['wealth_and_source_of_funds'],
        blocks: [
          block('identity', { missing: [], points: [] }),
          block('contact', {
            missing: ['phone', 'proof.date'],
            points: [{ field: 'proof.date', code: 'too_old', level: 'warning' }],
          }),
          block('tax_residence', {
            missing: [],
            points: [{ field: 'selfCertification', code: 'certification_due', level: 'blocking' }],
          }),
          block('bank_details', {
            missing: [],
            points: [{ field: 'iban', code: 'iban_check', level: 'blocking' }],
          }),
        ],
      },
      'fr',
    )
    expect(points.map((p) => [p.step, p.fixable, p.lines.map((l) => l.text)])).toEqual([
      [
        'contact',
        true,
        ['2 informations à compléter.', 'Le justificatif de domicile a plus de trois mois.'],
      ],
      ['situation', true, ['Étape à remplir.']],
      ['tax', false, ['La certification de la résidence fiscale reste à faire par le client.']],
      ['bank', true, ['L’IBAN n’est pas valide.']],
    ])
  })
})
