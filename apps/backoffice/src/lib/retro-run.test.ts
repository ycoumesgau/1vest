import { describe, expect, it } from 'vitest'
import { formatsOf } from './formats'
import { basesNote, type RunPreview, runAnomalies, runSummary, sharedNote } from './retro-run'

// The words of a page, with the real catalogue and the real formats (Paris clock, euros).
const fr = { ...formatsOf('fr'), me: null }
const en = { ...formatsOf('en'), me: null }
const plain = (text: string | null | undefined) => text?.replace(/[  ]/g, ' ')

/** D3 v145 `BO-84-apercu`, the 3rd quarter 2026 on 15/10/2026. */
function preview(over: Partial<RunPreview> = {}): RunPreview {
  return {
    period: { start: '2026-07-01', end: '2026-09-30', year: 2026, q: 3, days: 92 },
    funds: [
      { id: 'f1', name: '1vest Capital Europe 3', shortName: 'VCE 3' },
      { id: 'f2', name: 'Qorval Founders Club', shortName: 'QFC' },
      { id: 'f3', name: '1vest Flexible Opportunities 3', shortName: 'VFO 3' },
    ],
    totals: { firms: 3, lines: 24, amount: 316_403, held: { amount: 316_403, count: 3 } },
    firms: [
      {
        id: 'hel',
        name: 'Hélianthe Patrimoine',
        lines: 19,
        amount: 271_928,
        holdReasons: ['attestation_missing'],
        billing: null,
        agreement: null,
      },
      {
        id: 'vau',
        name: 'Cabinet Vauclair Finance',
        lines: 3,
        amount: 31_845,
        holdReasons: ['bank_details_unverified'],
        billing: { changedOn: '2026-10-02', missing: false },
        agreement: null,
      },
      {
        id: 'tes',
        name: 'Cabinet Tessier Conseil',
        lines: 2,
        amount: 12_630,
        holdReasons: ['agreement_not_in_force'],
        billing: null,
        agreement: { status: 'ended', endsOn: '2026-06-30' },
      },
    ],
    withoutFirm: [
      {
        holderId: 'h1',
        name: 'Honorine Castel',
        shareClassId: 'vce-a',
        fundShortName: 'VCE 3',
        classCode: 'A',
        unitsScaled: 10_000,
        amount: 2_060,
      },
      {
        holderId: 'h2',
        name: 'Firmin Delcourt',
        shareClassId: 'vce-a',
        fundShortName: 'VCE 3',
        classCode: 'A',
        unitsScaled: 10_000,
        amount: 2_060,
      },
    ],
    ratesAboveMax: [],
    shared: [],
    bases: [
      {
        shareClassId: 'vce-a',
        fundName: '1vest Capital Europe 3',
        fundShortName: 'VCE 3',
        classCode: 'A',
        base: 'nav_share',
        navDate: '2026-09-25',
      },
      {
        shareClassId: 'qfc-a',
        fundName: 'Qorval Founders Club',
        fundShortName: 'QFC',
        classCode: 'A',
        base: 'subscriptions_net',
        navDate: null,
      },
    ],
    ...over,
  }
}

describe('the preview of a quarter (BO-84 « Lancer un trimestre »)', () => {
  it('says the choice as D3 draws it done', () => {
    expect(plain(runSummary(preview(), fr))).toBe(
      '3e trimestre 2026, du 01/07 au 30/09/2026 : 92 jours. 3 fonds.',
    )
    expect(plain(runSummary(preview(), en))).toContain('92 days. 3 funds.')
  })

  it('names each anomaly in D3’s order, with no anomaly when nothing holds', () => {
    const lines = runAnomalies(preview(), fr).map((a) => [plain(a.title), plain(a.detail)])
    expect(lines).toEqual([
      [
        '2 détentions n’ont pas de cabinet',
        'Honorine Castel et Firmin Delcourt, VCE 3 part A : 41,20 € ne sont dans aucun relevé.',
      ],
      [
        'Cabinet Tessier Conseil : convention terminée le 30/06/2026',
        'Le relevé est émis, son paiement reste en attente.',
      ],
      [
        'Cabinet Vauclair Finance : compte de facturation non vérifié',
        'Changé le 02/10/2026. Le relevé est émis, son paiement reste en attente.',
      ],
      [
        'Hélianthe Patrimoine : attestation annuelle 2026 manquante',
        'Le relevé est émis, son paiement reste en attente et le cabinet en voit la raison.',
      ],
    ])
    const calm = preview({
      withoutFirm: [],
      firms: preview().firms.map((f) => ({ ...f, holdReasons: [] })),
    })
    expect(runAnomalies(calm, fr)).toEqual([])
    // A holding whose holder has no firm: no amount to name.
    const noRate = preview({
      withoutFirm: [
        { ...(preview().withoutFirm[0] as RunPreview['withoutFirm'][0]), amount: null },
      ],
    })
    expect(plain(runAnomalies(noRate, fr)[0]?.detail)).toBe(
      'Honorine Castel, VCE 3 part A : ces parts ne sont dans aucun relevé.',
    )
  })

  it('names a rate above a maximum, and says when there is none', () => {
    expect(plain(basesNote(preview(), fr))).toBe(
      'Une ligne par détention et par cabinet : l’assiette, le taux des frais, le taux de la convention et les jours de droit. Assiette de 1vest Capital Europe 3 : valeur des parts à la valeur liquidative du 25/09/2026. Assiette de Qorval Founders Club : souscriptions nettes des rachats. Aucun taux n’est au-dessus du maximum d’un fonds.',
    )
    const above = preview({
      ratesAboveMax: [
        {
          firmId: 'hel',
          firmName: 'Hélianthe Patrimoine',
          shareClassId: 'vce-a',
          rateBp: 95,
          capBp: 90,
        },
      ],
    })
    expect(runAnomalies(above, fr).at(-1)?.title).toBe(
      'Hélianthe Patrimoine : taux au-dessus du maximum de VCE 3',
    )
    expect(basesNote(above, fr).includes('Aucun taux')).toBe(false)
  })

  it('says a holding shared by two firms, with each firm’s days', () => {
    expect(sharedNote(preview(), fr)).toBeNull()
    const shared = preview({
      shared: [
        {
          holderId: 'h3',
          name: 'Antoine Mercadier',
          shareClassId: 'vce-a',
          fundShortName: 'VCE 3',
          classCode: 'A',
          firms: [
            { id: 'lor', name: 'Cabinet Lormel Conseil', days: 46 },
            { id: 'hel', name: 'Hélianthe Patrimoine', days: 46 },
          ],
          changedOn: '2026-08-16',
        },
      ],
    })
    expect(plain(sharedNote(shared, fr))).toBe(
      '1 détention partagée entre deux cabinets : Antoine Mercadier, VCE 3 part A, a changé de cabinet le 16/08/2026. 46 jours pour Cabinet Lormel Conseil, 46 jours pour Hélianthe Patrimoine.',
    )
    const corentin = {
      ...shared.shared[0],
      holderId: 'h4',
      name: 'Corentin Mercadier',
      fundShortName: 'VFO 3',
    } as RunPreview['shared'][number]
    const other = { ...corentin, holderId: 'h5', name: 'Léa Brunet', changedOn: '2026-09-01' }
    // D3 v145's sentence: the holdings of one day and one pair of firms in one sentence.
    expect(plain(sharedNote(preview({ shared: [...shared.shared, corentin] }), fr))).toBe(
      '2 détentions partagées entre deux cabinets : Antoine Mercadier, VCE 3 part A, et Corentin Mercadier, VFO 3 part A, ont changé de cabinet le 16/08/2026. 46 jours pour Cabinet Lormel Conseil, 46 jours pour Hélianthe Patrimoine.',
    )
    const undated = { ...corentin, changedOn: null }
    expect(plain(sharedNote(preview({ shared: [undated] }), fr))).toBe(
      '1 détention partagée entre deux cabinets : Corentin Mercadier, VFO 3 part A : 46 jours pour Cabinet Lormel Conseil, 46 jours pour Hélianthe Patrimoine.',
    )
    expect(plain(sharedNote(preview({ shared: [...shared.shared, other] }), fr))).toBe(
      '2 détentions partagées entre deux cabinets : Antoine Mercadier, VCE 3 part A, a changé de cabinet le 16/08/2026. 46 jours pour Cabinet Lormel Conseil, 46 jours pour Hélianthe Patrimoine. Léa Brunet, VFO 3 part A, a changé de cabinet le 01/09/2026. 46 jours pour Cabinet Lormel Conseil, 46 jours pour Hélianthe Patrimoine.',
    )
  })
})
