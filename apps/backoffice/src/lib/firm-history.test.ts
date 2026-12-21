import { describe, expect, it } from 'vitest'
import {
  byLines,
  type HistoryLine,
  historyFormats,
  lineWords,
  linkHref,
  pageSpan,
  piecesText,
  sourceText,
} from './firm-history'
import { formatsOf } from './formats'
import type { Words } from './say'

const fr = historyFormats({ ...formatsOf('fr'), me: null } as unknown as Words)
const en = historyFormats({ ...formatsOf('en'), me: null } as unknown as Words)

const STAFF = {
  type: 'user',
  id: 'u1',
  name: 'Sarah Benali',
  civility: 'Mme',
  audience: 'backoffice',
  staffRoles: ['middle_office'],
  firmRole: null,
} as const
const line = (over: Partial<HistoryLine>): HistoryLine => ({
  id: 'l1',
  occurredAt: '2026-11-28T09:12:00.000Z',
  timed: true,
  action: 'retro_statement.issued',
  kind: 'statements',
  by: 'onevest',
  source: 'backoffice',
  actor: STAFF as unknown as HistoryLine['actor'],
  reason: null,
  subject: { type: 'retro_statement', id: 'st-1' },
  detail: {},
  ...over,
})
const said = (l: HistoryLine, f = fr) => {
  const w = lineWords(l, f)
  // The formats space a number with a narrow no-break space: a plain one, to read the cases.
  return [piecesText(w.event), piecesText(w.detail)].map((s) => s.replace(/[\u00a0\u202f]/g, ' '))
}

/** BO-51 « Historique »: the words of a line (D3 v201 `BO-51-historique-lignes`). */
describe('lineWords', () => {
  it('says a spot check’s answer as the #851 board: the report, or a message and its pieces', () => {
    const answered = (detail: HistoryLine['detail']) =>
      said(line({ action: 'spot_check.answered', kind: 'attestations', detail }))
    expect(answered({ report: true, documents: 1, household: 'Florent Vételay' })).toEqual([
      'Contrôle par sondage : compte rendu reçu',
      'Florent Vételay',
    ])
    expect(answered({ documents: 1, household: 'Thibault Lescure' })).toEqual([
      'Contrôle par sondage : message reçu',
      'Thibault Lescure, avec 1 pièce',
    ])
    expect(answered({ documents: 0, household: 'Thibault Lescure' })[1]).toBe('Thibault Lescure')
  })

  it('says a statement with its number as a link to BO-84, its amount and why it is held', () => {
    const l = line({
      detail: {
        number: 'HEL-2026-T3',
        amount: 271_928,
        holdReasons: ['attestation_missing'],
        periodStart: '2026-07-01',
        periodEnd: '2026-09-30',
      },
    })
    const [event, detail] = said(l)
    expect(event).toBe('Relevé HEL-2026-T3 émis : 2 719,28 €')
    expect(detail).toBe('Retenu jusqu’à l’attestation annuelle 2026')
    const pieces = lineWords(l, fr).event
    expect(pieces[1]).toEqual({ text: 'HEL-2026-T3', link: { statement: 'st-1' } })
    expect(linkHref('f1', { statement: 'st-1' }, () => '')).toBe('/partenaires/retrocessions/st-1')
    expect(said(l, en)[0]).toMatch(/^Statement HEL-2026-T3 /)
    // Only the line that issued it leads to BO-84.
    const paid = line({
      action: 'retro_statement.paid',
      detail: { number: 'HEL-2026-T3', amount: 1 },
    })
    expect(lineWords(paid, fr).event.every((p) => typeof p === 'string')).toBe(true)
  })

  it('says a part of a quarter, and nothing for a whole one', () => {
    const part = line({
      detail: { number: 'N', amount: 100, periodStart: '2026-01-15', periodEnd: '2026-03-31' },
    })
    expect(said(part)[1]).toBe('Du 15/01 au 31/03/2026')
    const whole = line({
      detail: { number: 'N', amount: 100, periodStart: '2026-01-01', periodEnd: '2026-03-31' },
    })
    expect(said(whole)[1]).toBe('')
  })

  it('says a version’s day of effect, a first one, and links it to the agreement', () => {
    const first = line({
      action: 'distribution_terms.in_force',
      timed: false,
      actor: { type: 'system' },
      subject: { type: 'distribution_terms', id: 'v1' },
      detail: { version: 1, startsOn: '2026-01-15', first: true },
    })
    expect(said(first)).toEqual([
      'Convention, version 1 en vigueur',
      'Première convention du cabinet',
    ])
    expect(lineWords(first, fr).event[0]).toMatchObject({ link: { tab: 'agreement' } })
    const next = line({
      ...first,
      detail: {
        version: 2,
        startsOn: '2026-07-01',
        previousVersion: 1,
        previousEndsOn: '2026-06-30',
      },
    })
    expect(said(next)[1]).toBe('La version 1 s’arrête le 30/06/2026')
  })

  it('says a version’s rates: up to two whole, three or more by their number', () => {
    const one = line({
      action: 'distribution_terms.version_saved',
      detail: {
        version: 2,
        signedOn: '2026-06-10',
        startsOn: '2026-07-01',
        rates: [{ fund: 'VCE 3', field: 'retro', from: 4500, to: 5000 }],
      },
    })
    expect(said(one)[1]).toBe(
      'Signée le 10/06/2026, en vigueur le 01/07/2026. Rétrocession VCE 3 : 50 %, était 45 %',
    )
    const many = line({
      ...one,
      detail: {
        ...one.detail,
        rates: [
          { fund: 'VCE 3', field: 'retro', from: 4500, to: 5000 },
          { fund: 'VFC 3', field: 'entry', from: null, to: 400 },
        ],
      },
    })
    // D3 v202 `BO-51-historique-lignes-suite`, 2: « ajoutée », « retirée, était … ».
    expect(said(many)[1]).toBe(
      'Signée le 10/06/2026, en vigueur le 01/07/2026. Rétrocession VCE 3 : 50 %, était 45 %. Droits d’entrée VFC 3 : 4,00 %, ajoutés',
    )
    const added = { ...one, detail: { ...one.detail, rates: [] as never[] } }
    const two = (rates: NonNullable<HistoryLine['detail']['rates']>) =>
      said({ ...added, detail: { ...added.detail, rates } })[1]
    expect(
      two([
        { fund: 'VFC 3', field: 'retro', from: null, to: 4000 },
        { fund: 'QFC', field: 'retro', from: 4000, to: null },
      ]),
    ).toBe(
      'Signée le 10/06/2026, en vigueur le 01/07/2026. Rétrocession VFC 3 : 40 %, ajoutée. Rétrocession QFC retirée, était 40 %',
    )
    expect(
      two([
        { fund: 'VCE 3', field: 'retro', from: 4500, to: 5000 },
        { fund: 'VFC 3', field: 'retro', from: null, to: 4000 },
        { fund: 'QFC', field: 'retro', from: 4000, to: null },
      ]),
    ).toBe('Signée le 10/06/2026, en vigueur le 01/07/2026. 3 taux changés : voir la version 2')
  })

  it('says the 10 wordings D3 v202 redrew (#851)', () => {
    // 3: « Désormais sans cabinet » in the grey line.
    expect(
      said(
        line({
          action: 'holder.firm_changed',
          kind: 'clients',
          detail: { name: 'Florent Vételay', gender: 'm', joined: false, otherFirm: null },
        }),
      ),
    ).toEqual(['Florent Vételay détaché du cabinet', 'Désormais sans cabinet'])
    // 4: the amount before tax; the amounts with tax and the cause in the grey line.
    expect(
      said(
        line({
          action: 'retro_statement.repriced',
          detail: {
            number: 'HEL-2026-T3',
            amount: 271928,
            amountWithTax: 326314,
            previousAmount: 271928,
          },
        }),
      ),
    ).toEqual([
      'Relevé HEL-2026-T3 recalculé : 2 719,28 €',
      'Le régime de TVA du cabinet a changé : 3 263,14 € TTC, était 2 719,28 € sans TVA',
    ])
    // 9: the names first.
    expect(
      said(
        line({
          action: 'household.member_replaced',
          kind: 'clients',
          detail: {
            household: 'Santerre',
            name: 'Paul Santerre',
            gender: 'm',
            previousName: 'Anne Santerre',
            previousGender: 'f',
          },
        }),
      )[0],
    ).toBe('Anne Santerre remplacée par Paul Santerre dans le foyer Santerre')
    // 10: one form per reason; two or more counted, in BO-51-retenues-suite's order.
    const held = (holdReasons: string[]) =>
      said(
        line({
          detail: {
            number: 'HEL-2026-T3',
            amount: 271928,
            periodEnd: '2026-09-30',
            holdReasons,
          },
        }),
      )[1]
    expect(held(['bank_details_unverified'])).toBe(
      'Retenu jusqu’à la vérification du compte de facturation',
    )
    expect(held(['attestation_missing', 'bank_details_unverified'])).toBe(
      'Retenu par 2 motifs : compte de facturation, attestation annuelle 2026',
    )
    // D3 v198 `BO-51-retenues-suite`: « du cabinet au relevé », its short forms.
    expect(held(['attestation_missing', 'firm_not_registered', 'agreement_suspended'])).toBe(
      'Retenu par 3 motifs : cabinet suspendu, cabinet plus inscrit à l’ORIAS, attestation annuelle 2026',
    )
    expect(held(['agreement_not_in_force', 'firm_not_registered'])).toBe(
      'Retenu par 2 motifs : cabinet plus inscrit à l’ORIAS, aucune convention en vigueur',
    )
    expect(held(['agreement_suspended'])).toBe('Retenu tant que la convention est suspendue')
    // 14: « payé » before tax, the amount paid with tax in the grey line.
    expect(
      said(
        line({
          action: 'retro_statement.paid',
          detail: {
            number: 'HEL-2026-T2',
            amount: 262302,
            amountWithTax: 314762,
            ibanStart: 'FR76',
            ibanEnd: '0042',
          },
        }),
      ),
    ).toEqual(['Relevé HEL-2026-T2 payé : 2 623,02 €', 'Versé 3 147,62 € TTC sur FR76 •••• 0042'])
    // Always « TTC » for a payment; no amount with tax known, the account alone.
    const paid = (detail: HistoryLine['detail']) =>
      said(
        line({ action: 'retro_statement.paid', detail: { number: 'N', amount: 100, ...detail } }),
      )[1]
    expect(paid({ amountWithTax: 100 })).toBe('Versé 1,00 € TTC')
    expect(paid({ ibanEnd: '0042' })).toBe('Sur •••• 0042')
    // A replacement whose replaced person is unknown.
    expect(
      said(
        line({
          action: 'household.member_replaced',
          kind: 'clients',
          detail: { household: 'Santerre', name: 'Paul Santerre', gender: 'm' },
        }),
      )[0],
    ).toBe('Membre du foyer Santerre remplacé par Paul Santerre')
    // 11, 13, 16: no grey line for an unknown role, « pour » a client, « Conseiller ».
    const partner = (firmRole: string | null, civility: string | null = null) =>
      ({
        type: 'user',
        id: 'u2',
        name: 'Julien Abadie',
        civility,
        audience: 'partner',
        staffRoles: [],
        firmRole,
      }) as unknown as HistoryLine['actor']
    expect(byLines(partner(null), fr.say)).toEqual({ name: 'Julien Abadie', sub: null })
    expect(byLines(partner('adviser', 'M.'), fr.say, 'Anne Santerre')).toEqual({
      name: 'Julien Abadie',
      sub: 'Conseiller, pour Anne Santerre',
    })
    expect(byLines(partner('adviser'), fr.say).sub).toBe('Conseiller')
    expect(byLines(partner('firm_admin'), fr.say).sub).toBe('Direction du cabinet')
  })

  it('says the profile’s fields, a person by their gender, and a refusal’s reason', () => {
    expect(
      said(line({ action: 'firm.updated', detail: { fields: ['phone', 'website'] } })),
    ).toEqual(['Profil du cabinet modifié', 'Téléphone, site internet'])
    expect(
      said(line({ action: 'invitation.sent', detail: { name: 'Léa Morel', gender: 'f' } }))[0],
    ).toBe('Léa Morel invitée au cabinet')
    expect(said(line({ action: 'invitation.sent', detail: {} }))[0]).toBe(
      'Invitation d’un conseiller',
    )
    const refused = line({
      action: 'retro_statement.invoice_refused',
      reason: 'Le numéro de facture manque.',
      detail: { number: 'HEL-2026-T3' },
    })
    expect(said(refused)).toEqual([
      'Facture du relevé HEL-2026-T3 refusée',
      'Motif : Le numéro de facture manque.',
    ])
  })

  it('never shows a key nor an empty event, in either language', () => {
    const actions = [
      'distribution_terms.version_saved',
      'distribution_terms.in_force',
      'distribution_terms.suspended',
      'retro_statement.issued',
      'retro_statement.repriced',
      'retro_statement.resumed',
      'retro_statement.invoice_deposited',
      'retro_statement.invoice_validated',
      'retro_statement.invoice_refused',
      'retro_statement.approved',
      'retro_statement.paid',
      'firm.billing_account_changed',
      'firm.billing_account_verified',
      'firm.billing_account_refused',
      'quality_attestation.sent',
      'quality_attestation.read',
      'invitation.sent',
      'invitation.accepted',
      'invitation.revoked',
      'firm.member_removed',
      'firm.updated',
      'holder.firm_changed',
      'household.created',
      'household.member_added',
      'household.member_left',
      'household.member_replaced',
      'household.main_contact_changed',
      'something.else',
    ]
    for (const f of [fr, en]) {
      for (const action of actions) {
        const l = line({
          action,
          reason: 'R',
          detail: {
            number: 'N',
            amount: 100,
            previousAmount: 90,
            amountWithTax: 120,
            holdReasons: ['attestation_missing', 'bank_details_unverified'],
            previousGender: 'm',
            version: 2,
            year: 2026,
            name: 'Léa Morel',
            gender: 'f',
            household: 'Morel',
            previousName: 'Paul Morel',
            fields: ['phone'],
            ibanEnd: '0042',
            role: 'adviser',
            toRead: true,
            rates: [],
            startsOn: '2026-07-01',
            signedOn: '2026-06-10',
            previousVersion: 1,
            previousEndsOn: '2026-06-30',
            joined: true,
            otherFirm: 'Vauclair',
          },
        })
        const [event, detail] = said(l, f)
        expect(event, `${f.locale} ${action}`).not.toBe('')
        expect(`${event} ${detail}`, `${f.locale} ${action}`).not.toMatch(/bo\.firm|\{\{/)
      }
    }
  })
})

describe('« Par » and « Source »', () => {
  it('names a colleague by first name and initial, with their job; no one is « Automatique »', () => {
    expect(byLines(STAFF as unknown as HistoryLine['actor'], fr.say)).toEqual({
      name: 'Sarah B.',
      sub: expect.any(String),
    })
    expect(byLines({ type: 'system' }, fr.say)).toEqual({ name: 'Automatique', sub: null })
    expect(sourceText(line({}), fr.say)).not.toBe('')
  })
})

describe('pageSpan', () => {
  it('gives the first and last line of the page', () => {
    expect(pageSpan(1, 25, 10)).toEqual({ from: 1, to: 10, total: 10 })
    expect(pageSpan(2, 25, 60)).toEqual({ from: 26, to: 50, total: 60 })
    expect(pageSpan(1, 25, 0)).toEqual({ from: 0, to: 0, total: 0 })
  })
})
