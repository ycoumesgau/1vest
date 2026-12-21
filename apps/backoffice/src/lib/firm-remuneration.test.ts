import { describe, expect, it } from 'vitest'
import {
  type AttestationHousehold,
  accountStatement,
  clientsOf,
  type FirmRow,
  firmRowState,
  type Hold,
  heldBanner,
  householdMatches,
  householdReview,
  inNameOf,
  listOrder,
  outcomeCounts,
  paidOnOldAccount,
  reviewDay,
  sentence,
  servicesOf,
  statementsNote,
  subscribersOf,
} from './firm-remuneration'
import { formatsOf } from './formats'
import type { Words } from './say'

const fr = { ...formatsOf('fr'), me: null } as unknown as Words

const review = (outcome: string, reviewedOn: string, channel = 'video') => ({
  outcome,
  reviewedOn,
  channel,
})
const household = (over: Partial<AttestationHousehold> = {}): AttestationHousehold => ({
  householdId: 'h1',
  name: 'Camille Vasseur',
  sortName: 'Vasseur',
  grouped: false,
  clients: [{ personId: 'p1', name: 'Camille Vasseur', ...review('done', '2026-11-09') }],
  subscribers: 1,
  referent: 'Julien Abadie',
  lines: [
    { name: 'Camille Vasseur', company: false, report: false, ...review('done', '2026-11-09') },
  ],
  holderId: 'x1',
  people: [{ personId: 'p1', firstNames: 'Camille', lastName: 'Vasseur' }],
  reportId: null,
  ...over,
})
const santerre = household({
  householdId: 'h2',
  name: 'Foyer Santerre',
  sortName: 'Santerre',
  grouped: true,
  referent: 'Nadia Ferrand',
  clients: [
    { personId: 'p2', name: 'Olivier Santerre', ...review('offered_no_answer', '2026-12-01') },
    { personId: 'p3', name: 'Anne Santerre', ...review('done', '2026-06-23') },
  ],
  lines: [
    { name: 'Olivier Santerre', company: false, report: false, ...review('done', '2026-06-23') },
    { name: 'SCI Santerre', company: true, report: true, ...review('done', '2026-06-23') },
    { name: 'Holding Santerre', company: true, report: false, ...review('done', '2026-06-23') },
  ],
  people: [
    { personId: 'p2', firstNames: 'Olivier', lastName: 'Santerre' },
    { personId: 'p3', firstNames: 'Anne', lastName: 'Santerre' },
  ],
})
const lescure = household({
  householdId: 'h3',
  name: 'Thibault Lescure',
  sortName: 'Lescure',
  clients: [
    {
      personId: 'p4',
      name: 'Thibault Lescure',
      ...review('offered_no_answer', '2026-10-02', 'mail'),
    },
  ],
})
const kervella = household({
  householdId: 'h4',
  name: 'Inès Kervella',
  sortName: 'Kervella',
  clients: [
    { personId: 'p5', name: 'Inès Kervella', ...review('offered_declined', '2026-09-05', 'phone') },
  ],
})

describe('the joined list of BO-51 « Rémunération »', () => {
  it("gives a household its clients' best review, the latest of them", () => {
    expect(householdReview(santerre)).toMatchObject(review('done', '2026-06-23'))
    expect(householdReview(lescure)?.outcome).toBe('offered_no_answer')
    expect(householdReview(household({ clients: [] }))).toBeNull()
    const two = household({
      clients: [
        { personId: 'a', name: 'A', ...review('done', '2026-02-01') },
        { personId: 'b', name: 'B', ...review('done', '2026-05-01') },
      ],
    })
    expect(householdReview(two)?.reviewedOn).toBe('2026-05-01')
  })

  it('counts households and their clients by result, summing to the list', () => {
    expect(outcomeCounts([household(), santerre, lescure, kervella])).toEqual([
      { outcome: 'done', households: 2, clients: 3 },
      { outcome: 'offered_declined', households: 1, clients: 1 },
      { outcome: 'offered_no_answer', households: 1, clients: 1 },
    ])
  })

  it('puts the reviews offered without a follow-up first, then by name', () => {
    expect(listOrder([household(), santerre, kervella, lescure]).map((h) => h.name)).toEqual([
      'Thibault Lescure',
      'Inès Kervella',
      'Foyer Santerre',
      'Camille Vasseur',
    ])
  })

  it('names the clients of a household, its subscribers, its review day', () => {
    expect(clientsOf(santerre, fr)).toBe('Olivier et Anne Santerre')
    expect(
      clientsOf(
        { people: [...santerre.people, { personId: 'p9', firstNames: 'Léa', lastName: 'Dumas' }] },
        fr,
      ),
    ).toBe('Olivier Santerre, Anne Santerre et Léa Dumas')
    expect(subscribersOf(household(), fr)).toBe('En nom propre')
    expect(subscribersOf(santerre, fr)).toBe('En nom propre et 2 sociétés')
    expect(subscribersOf({ lines: [...household().lines, ...household().lines] }, fr)).toBe(
      '2 en nom propre',
    )
    expect(subscribersOf({ lines: santerre.lines.filter((l) => l.company) }, fr)).toBe('2 sociétés')
    expect(reviewDay(review('done', '2026-11-26'), fr)).toBe('Le 26/11/2026')
    expect(reviewDay(review('offered_no_answer', '2026-10-02'), fr)).toBe('Proposée le 02/10/2026')
  })

  it('filters by name or client, ignoring case and accents, by result and by referent', () => {
    const none = { q: '', outcome: '', referent: '' }
    expect(householdMatches(santerre, { ...none, q: 'anne' })).toBe(true)
    expect(householdMatches(kervella, { ...none, q: 'INES' })).toBe(true)
    expect(householdMatches(kervella, { ...none, q: 'santerre' })).toBe(false)
    expect(householdMatches(santerre, { ...none, outcome: 'done' })).toBe(true)
    expect(householdMatches(santerre, { ...none, outcome: 'offered_no_answer' })).toBe(false)
    expect(householdMatches(santerre, { ...none, referent: 'Nadia Ferrand' })).toBe(true)
    expect(householdMatches(santerre, { ...none, referent: 'Julien Abadie' })).toBe(false)
  })
})

describe('the attestation and the account', () => {
  it('says the services rendered, the review always first', () => {
    expect(servicesOf({ statement: true, range: true, other: null }, fr)).toBe(
      'Revue annuelle proposée à chaque client ; rapport périodique sur les placements ; accès à une gamme de fonds, avec des outils de suivi',
    )
    expect(servicesOf({ statement: false, range: false, other: 'Un bilan' }, fr)).toBe(
      'Revue annuelle proposée à chaque client ; Un bilan',
    )
  })

  it('closes a sentence once, after a short name too', () => {
    expect(sentence('Lue le 20/11/2026 par Sarah B.')).toBe('Lue le 20/11/2026 par Sarah B.')
    expect(sentence('Lue le 20/11/2026 par Sarah Benali')).toBe(
      'Lue le 20/11/2026 par Sarah Benali.',
    )
  })

  it("elides « de » before a vowel or an h: « au nom d'Hélianthe »", () => {
    expect(inNameOf('Hélianthe Patrimoine', fr)).toBe('au nom d’Hélianthe Patrimoine')
    expect(inNameOf('Cabinet Vauclair Finance', fr)).toBe('au nom de Cabinet Vauclair Finance')
  })
})

const row = (over: Partial<FirmRow> = {}): FirmRow =>
  ({
    id: 's3',
    number: 'VAU-2026-T3',
    period: { start: '2026-07-01', end: '2026-09-30', year: 2026, q: 3 },
    issuedOn: '2026-10-15',
    amountBeforeTax: 31_845,
    status: 'issued',
    holdReasons: [],
    paidOn: null,
    firm: { id: 'f', name: 'Cabinet Vauclair Finance' },
    approvals: { first: null, second: null },
    secondRight: { yours: false, holders: [] },
    invoice: {
      number: 'X',
      issuer: 'onevest',
      mode: 'self_billing',
      documentId: null,
      receivedAt: null,
      receivedBy: null,
    },
    agreement: { status: 'in_force', startsOn: '2026-03-02', endsOn: null },
    billing: {
      state: 'verified',
      country: 'FR',
      ibanEnd: '0057',
      iban: null,
      ibanValid: true,
      sepa: true,
      elsewhere: false,
      changedOn: '2026-10-02',
      verified: { on: '2026-11-12', userId: 'u', name: 'Sarah Benali' },
      change: null,
      refused: null,
    },
    holds: [],
    released: null,
    ...over,
  }) as FirmRow

describe("a statement's state on BO-51", () => {
  it('says a paid statement by its day, « sur l’ancien compte » when changed since', () => {
    expect(
      firmRowState(row({ status: 'paid', paidOn: '2026-08-18' }), fr, null, '2026-11-12'),
    ).toMatchObject({
      badge: 'Payé',
      line: 'Le 18/08/2026, sur l’ancien compte',
    })
    expect(
      firmRowState(row({ status: 'paid', paidOn: '2026-10-20' }), fr, null, '2026-11-12').line,
    ).toBe('Le 20/10/2026')
    // No « Ouvrir » on a row paid on the former account (D3 v145 `BO-51-compte`).
    expect(paidOnOldAccount(row({ status: 'paid', paidOn: '2026-08-18' }))).toBe(true)
    expect(paidOnOldAccount(row({ status: 'paid', paidOn: '2026-10-20' }))).toBe(false)
    expect(paidOnOldAccount(row({ paidOn: '2026-08-18' }))).toBe(false)
  })

  it('says a held statement by every reason, then its step (D3 v182 `-retenues`)', () => {
    const toCheck: Hold = { code: 'account_to_check', since: '2026-10-02', changedOn: '2026-10-02' }
    const received = { status: 'invoice_received' } as Partial<FirmRow>
    expect(
      firmRowState(row({ ...received, holds: [toCheck] }), fr, null, '2026-11-12'),
    ).toMatchObject({
      tone: 'warning',
      badge: 'En attente',
      line: 'Compte de facturation à vérifier, changé le 02/10/2026',
    })
    // Issued, its step follows even alone (D3 v195, 4: « …. Facture attendue du cabinet »).
    expect(
      firmRowState(
        row({ holds: [{ code: 'firm_not_registered', since: '2026-12-15' }] }),
        fr,
        null,
        '2027-01-20',
      ).line,
    ).toBe('Cabinet plus inscrit à l’ORIAS depuis le 15/12/2026. Facture attendue du cabinet')
    expect(
      firmRowState(
        row({
          ...received,
          holds: [{ code: 'attestation_missing', since: '2026-10-15', year: 2026 }],
        }),
        fr,
        null,
        '2026-11-12',
      ).line,
    ).toBe('Attestation annuelle 2026 non reçue')
    expect(
      firmRowState(
        row({
          ...received,
          holds: [{ code: 'agreement_ended', since: '2026-07-01', endsOn: '2026-06-30' }],
        }),
        fr,
        null,
        '2026-11-12',
      ).line,
    ).toBe('Convention terminée le 30/06/2026')
    // Alone, approved: « Cabinet suspendu le 02/12/2026. Approuvé le 25/11/2026 par Sarah B. »
    const suspended: Hold = { code: 'agreement_suspended', since: '2026-12-02', reason: 'x' }
    const approved = {
      status: 'approved' as const,
      approvals: {
        first: { userId: 'u', name: 'Sarah Benali', at: '2026-11-25T09:00:00Z' },
        second: null,
      },
    } as unknown as Partial<FirmRow>
    expect(
      firmRowState(row({ ...approved, holds: [suspended] }), fr, null, '2026-12-04').line,
    ).toBe('Cabinet suspendu le 02/12/2026. Approuvé le 25/11/2026 par Sarah B.')
    // Several: short, « ; » between them, then the step without a name.
    const both = [suspended, { ...toCheck, since: '2027-01-12', changedOn: '2027-01-12' }]
    expect(firmRowState(row({ ...approved, holds: both }), fr, null, '2027-01-20').line).toBe(
      'Cabinet suspendu ; compte de facturation à vérifier. Approuvé le 25/11/2026',
    )
    expect(firmRowState(row({ holds: both }), fr, null, '2027-01-20').line).toBe(
      'Cabinet suspendu ; compte de facturation à vérifier. Facture attendue du cabinet',
    )
  })

  it('says an issued statement by the invoice awaited, and the days its attestation held it', () => {
    expect(firmRowState(row(), fr, null, '2026-11-12')).toMatchObject({
      tone: 'info',
      badge: 'Émis',
      line: 'Facture attendue du cabinet',
    })
    expect(firmRowState(row({ released: '2026-11-28' }), fr, null, '2026-12-06').line).toBe(
      'Facture attendue du cabinet. Retenu du 15/10 au 28/11/2026, jusqu’à l’attestation',
    )
  })

  it('draws the banner of one statement held by one reason (D3 v182, 1, 2 and 4)', () => {
    const ended = row({
      holds: [{ code: 'agreement_ended', since: '2026-07-01', endsOn: '2026-06-30' }],
    })
    const paid = row({ id: 's2', status: 'paid', paidOn: '2026-08-18' })
    expect(
      heldBanner(
        { held: { count: 1, since: '2026-10-15' }, statements: [ended, paid] },
        fr,
        '2026-11-12',
      ),
    ).toEqual({
      title: '1 relevé retenu depuis 28 jours',
      lines: [
        'Le relevé du 3e trimestre 2026 attend une convention en vigueur : celle du cabinet a pris fin le 30/06/2026. Il ne part pas tant qu’aucune convention ne couvre la période.',
      ],
      agreement: true,
    })
    const approved = {
      status: 'approved' as const,
      approvals: {
        first: { userId: 'u', name: 'Sarah Benali', at: '2026-11-25T09:00:00Z' },
        second: null,
      },
    } as unknown as Partial<FirmRow>
    const suspended = row({
      ...approved,
      holds: [
        {
          code: 'agreement_suspended',
          since: '2026-12-02',
          reason: 'contrôle de son inscription à l’ORIAS',
        },
      ],
    })
    expect(
      heldBanner(
        { held: { count: 1, since: '2026-12-02' }, statements: [suspended] },
        fr,
        '2026-12-04',
      ),
    ).toEqual({
      title: '1 relevé retenu depuis 2 jours',
      lines: [
        'Le relevé du 3e trimestre 2026, approuvé le 25/11/2026, attend la fin de la suspension du cabinet, depuis le 02/12/2026 (motif : contrôle de son inscription à l’ORIAS). Il reprend dès que la suspension est levée.',
      ],
      agreement: true,
    })
    const attestation = row({
      holds: [{ code: 'attestation_missing', since: '2026-10-15', year: 2026 }],
    })
    expect(
      heldBanner(
        { held: { count: 1, since: '2026-10-15' }, statements: [attestation] },
        fr,
        '2026-11-12',
      ),
    ).toEqual({
      title: '1 relevé retenu depuis 28 jours',
      lines: [
        'Le relevé du 3e trimestre 2026 attend l’attestation annuelle 2026 du cabinet. Il reprend dès qu’elle est reçue.',
      ],
      agreement: false,
    })
    expect(heldBanner({ held: null, statements: [paid] }, fr, '2026-11-12')).toBeNull()
  })

  it('draws a line per reason with its statements when several are held (D3 v182, 3)', () => {
    const suspended: Hold = { code: 'agreement_suspended', since: '2026-12-02', reason: null }
    const toCheck: Hold = { code: 'account_to_check', since: '2027-01-12', changedOn: '2027-01-12' }
    const t4 = row({
      id: 't4',
      number: 'RIV-2026-T4',
      period: { start: '2026-10-01', end: '2026-12-31', year: 2026, q: 4 } as FirmRow['period'],
      issuedOn: '2027-01-15',
      holds: [suspended, toCheck],
    })
    const t3 = row({ id: 't3', number: 'RIV-2026-T3', holds: [suspended, toCheck] })
    expect(
      heldBanner(
        { held: { count: 2, since: '2026-12-02' }, statements: [t4, t3] },
        fr,
        '2027-01-20',
      ),
    ).toEqual({
      title: '2 relevés retenus, le plus ancien depuis 49 jours',
      lines: [
        'Cabinet suspendu depuis le 02/12/2026 : RIV-2026-T3 et RIV-2026-T4. Ils reprennent quand la suspension est levée.',
        'Compte de facturation changé par le cabinet le 12/01/2027, à vérifier : RIV-2026-T3 et RIV-2026-T4, qui seront payés sur ce compte.',
        'Un relevé reprend quand tous ses motifs sont levés.',
      ],
      agreement: false,
    })
    expect(accountStatement([t4, t3])?.id).toBe('t4')
    expect(accountStatement([row()])).toBeNull()
  })

  it('draws D3 v195 (#835): two reasons, the fixed order, one reason over two statements', () => {
    const q4 = {
      number: 'COR-2026-T4',
      period: { start: '2026-10-01', end: '2026-12-31', year: 2026, q: 4 } as FirmRow['period'],
      issuedOn: '2027-01-15',
    }
    const attestation: Hold = { code: 'attestation_missing', since: '2026-10-15', year: 2026 }
    const toCheck: Hold = { code: 'account_to_check', since: '2026-10-20', changedOn: '2026-10-20' }
    // 1. One statement, two reasons: the list form, closed by « Il reprend… ».
    const one = row({ number: 'COR-2026-T3', holds: [attestation, toCheck] })
    expect(
      heldBanner({ held: { count: 1, since: '2026-10-15' }, statements: [one] }, fr, '2026-10-27')
        ?.lines,
    ).toEqual([
      'Compte de facturation changé par le cabinet le 20/10/2026, à vérifier : COR-2026-T3, qui sera payé sur ce compte.',
      'Attestation annuelle 2026 non reçue : COR-2026-T3. Il reprend dès qu’elle est reçue.',
      'Il reprend quand tous ses motifs sont levés.',
    ])
    expect(firmRowState(one, fr, null, '2026-10-27').line).toBe(
      'Compte de facturation à vérifier ; attestation annuelle 2026 non reçue. Facture attendue du cabinet',
    )
    // 2. Two statements, an account refused and the attestation.
    const refused: Hold = { code: 'account_refused', since: '2026-11-12', changedOn: '2026-10-20' }
    const t3 = row({ id: 't3', number: 'COR-2026-T3', holds: [refused, attestation] })
    const t4 = row({ id: 't4', ...q4, holds: [refused, attestation] })
    expect(
      heldBanner(
        { held: { count: 2, since: '2026-10-15' }, statements: [t4, t3] },
        fr,
        '2027-01-20',
      )?.lines,
    ).toEqual([
      'Compte de facturation refusé le 12/11/2026 : COR-2026-T3 et COR-2026-T4. Ils reprennent quand le cabinet en a donné un autre et qu’il est vérifié.',
      'Attestation annuelle 2026 non reçue : COR-2026-T3 et COR-2026-T4. Ils reprennent dès qu’elle est reçue.',
      'Un relevé reprend quand tous ses motifs sont levés.',
    ])
    // 3. The agreement ended and no account given: short forms, the agreement first.
    const missing: Hold = { code: 'account_missing', since: '2026-10-15' }
    const ended: Hold = { code: 'agreement_ended', since: '2026-10-01', endsOn: '2026-09-30' }
    const q3 = row({ id: 'q3', number: 'QRV-2026-T3', holds: [missing] })
    const qq4 = row({ id: 'q4', ...q4, number: 'QRV-2026-T4', holds: [missing, ended] })
    expect(
      heldBanner(
        { held: { count: 2, since: '2026-10-15' }, statements: [qq4, q3] },
        fr,
        '2027-01-20',
      )?.lines,
    ).toEqual([
      'Convention terminée le 30/09/2026 : QRV-2026-T4. Il ne part pas tant qu’aucune convention ne couvre sa période.',
      'Aucun compte de facturation donné : QRV-2026-T3 et QRV-2026-T4. Ils reprennent quand le cabinet en a donné un et que vous l’avez vérifié.',
      'Un relevé reprend quand tous ses motifs sont levés.',
    ])
    expect(firmRowState(qq4, fr, null, '2027-01-20').line).toBe(
      'Convention terminée ; aucun compte de facturation donné. Facture attendue du cabinet',
    )
    // Two years' attestations: one line each (D3 v195, 5 a: the attestation keeps its year).
    const y25 = row({
      id: 'y25',
      number: 'COR-2025-T4',
      period: { start: '2025-10-01', end: '2025-12-31', year: 2025, q: 4 } as FirmRow['period'],
      holds: [{ ...attestation, year: 2025 }],
    })
    const y26 = row({ id: 'y26', number: 'COR-2026-T1', holds: [attestation] })
    expect(
      heldBanner(
        { held: { count: 2, since: '2026-01-15' }, statements: [y26, y25] },
        fr,
        '2026-05-20',
      )?.lines,
    ).toEqual([
      'Attestation annuelle 2025 non reçue : COR-2025-T4. Il reprend dès qu’elle est reçue.',
      'Attestation annuelle 2026 non reçue : COR-2026-T1. Il reprend dès qu’elle est reçue.',
      'Un relevé reprend quand tous ses motifs sont levés.',
    ])
    // 4. No longer registered, two statements, one reason: no closing sentence.
    const gone: Hold = { code: 'firm_not_registered', since: '2026-12-15' }
    const b3 = row({ id: 'b3', number: 'BRU-2026-T3', holds: [gone] })
    const b4 = row({ id: 'b4', ...q4, number: 'BRU-2026-T4', holds: [gone] })
    expect(
      heldBanner(
        { held: { count: 2, since: '2026-12-15' }, statements: [b4, b3] },
        fr,
        '2027-01-20',
      )?.lines,
    ).toEqual([
      'Cabinet plus inscrit à l’ORIAS depuis le 15/12/2026 : BRU-2026-T3 et BRU-2026-T4. Ils reprennent à sa réinscription.',
    ])
  })

  it('notes the agreement under the statements: in force, ended, the firm suspended', () => {
    const r = { statements: [row()] }
    expect(statementsNote(r, { status: 'in_force', since: '2026-01-15' }, fr)).toBe(
      'Un relevé par trimestre. Montants hors taxe. Convention en vigueur depuis le 15/01/2026.',
    )
    expect(
      statementsNote(r, { status: 'ended', since: '2025-01-01', endsOn: '2026-06-30' }, fr),
    ).toBe('Un relevé par trimestre. Montants hors taxe. Convention terminée le 30/06/2026.')
    const held = {
      statements: [row({ holds: [{ code: 'agreement_suspended', since: '2026-12-02' }] })],
    }
    expect(statementsNote(held, { status: 'suspended', since: '2026-05-20' }, fr)).toBe(
      'Un relevé par trimestre. Montants hors taxe. Convention en vigueur depuis le 20/05/2026 ; cabinet suspendu depuis le 02/12/2026.',
    )
    expect(statementsNote(r, null, fr)).toBe('Un relevé par trimestre. Montants hors taxe.')
    const gone = {
      statements: [row({ holds: [{ code: 'firm_not_registered', since: '2026-12-15' }] })],
    }
    expect(statementsNote(gone, { status: 'in_force', since: '2026-01-15' }, fr)).toBe(
      'Un relevé par trimestre. Montants hors taxe. Cabinet plus inscrit à l’ORIAS depuis le 15/12/2026.',
    )
  })
})
