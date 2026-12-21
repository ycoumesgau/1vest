import { describe, expect, it } from 'vitest'
import { formatsOf } from './formats'
import {
  approveState,
  bp,
  holds,
  invoiceChecks,
  lastEndedQuarter,
  maskedAccount,
  nextQuarter,
  quarterFacts,
  refusalPrefill,
  rowState,
  type StaffStatement,
  secondAwaitedSub,
  secondRightGivers,
  secondRightHolders,
  since,
} from './retro'

// The words of a page, with the real catalogue and the real formats (Paris clock, euros).
const fr = { ...formatsOf('fr'), me: null }
const en = { ...formatsOf('en'), me: null }

/** The formats' narrow and no-break spaces, read as spaces. */
const plain = (text: string | undefined) => text?.replace(/[\u202f\u00a0]/g, ' ')

const SARAH = 'u-sarah'
const THEO = 'u-theo'

/** HEL-2026-T3 as `core` gives it: 2 719,28 € before tax, the invoice 1vest wrote, received. */
function statement(over: Partial<StaffStatement> = {}): StaffStatement {
  return {
    id: 's-3',
    number: 'HEL-2026-T3',
    period: { start: '2026-07-01', end: '2026-09-30', year: 2026, q: 3 },
    issuedOn: '2026-10-15',
    amountBeforeTax: 271_928,
    status: 'invoice_received',
    holdReasons: [],
    paidOn: null,
    firm: { id: 'f-1', name: 'Hélianthe Patrimoine' },
    groups: [],
    lineCount: 19,
    vatBp: 2000,
    vat: 54_386,
    amountWithTax: 326_314,
    invoice: {
      number: 'AF-2026-T3-0042',
      issuer: 'onevest',
      mode: 'self_billing',
      documentId: null,
      receivedAt: '2026-10-22T07:12:00.000Z',
      receivedBy: 'Nadia Ferrand',
    },
    approvedAt: null,
    payment: { vatRegime: 'standard' },
    firmName: 'Hélianthe Patrimoine',
    issuedBy: 'Sarah Benali',
    threshold: 500_000,
    secondNeeded: false,
    approvals: { first: null, second: null },
    secondRight: { yours: true, holders: [] },
    paid: null,
    deposit: null,
    agreement: { status: 'in_force', startsOn: '2026-01-15', endsOn: null },
    attestation: { year: 2026, status: 'sent', signedAt: '2026-01-14T09:00:00.000Z' },
    billing: {
      state: 'verified',
      country: 'FR',
      ibanEnd: '0042',
      iban: 'FR7600000000000000000000042',
      ibanValid: true,
      sepa: true,
      elsewhere: false,
      changedOn: null,
      verified: { on: '2026-01-20', userId: SARAH, name: 'Sarah Benali' },
      change: null,
      refused: null,
    },
    ...over,
  }
}

/** The firm's own invoice, deposited, with what the engine read on it. */
function deposited(
  read: Partial<NonNullable<NonNullable<StaffStatement['deposit']>['read']>>,
  blocks: NonNullable<StaffStatement['deposit']>['blocks'] = [],
  numberSeen: NonNullable<StaffStatement['deposit']>['numberSeen'] = null,
) {
  return statement({
    invoice: {
      number: 'HP-2026-031',
      issuer: 'firm',
      mode: 'firm_invoice',
      documentId: 'd-1',
      receivedAt: '2026-12-01T09:00:00.000Z',
      receivedBy: 'Nadia Ferrand',
    },
    deposit: {
      read: {
        number: 'HP-2026-031',
        amount: 326_314,
        vat: 54_386,
        issuer: 'Hélianthe Patrimoine',
        addressee: '1vest Asset Management',
        ...read,
      },
      asRead: { number: true, amount: true },
      numberSeen,
      blocks,
      ours: 'AF-2026-T3-0042',
      file: 'facture-helianthe-2026-t3.pdf',
    },
  })
}

describe('why a payment waits', () => {
  it('adds the account to check, even approved, and holds nothing once paid', () => {
    const changed = { ...statement().billing, state: 'to_check' as const }
    expect(holds(statement({ holdReasons: ['attestation_missing'], billing: changed }))).toEqual([
      'attestation_missing',
      'bank_details_unverified',
    ])
    expect(holds(statement({ status: 'approved', billing: changed }))).toEqual([
      'bank_details_unverified',
    ])
    expect(holds(statement({ status: 'paid', holdReasons: ['attestation_missing'] }))).toEqual([])
  })
})

describe('what the actions offer', () => {
  it('approves, unless the first approval is mine or a control blocks; pays a checked account', () => {
    expect(approveState(statement(), SARAH)).toEqual({ kind: 'approve', disabled: null })
    const first = { userId: SARAH, name: 'Sarah Benali', at: '2026-12-01T12:20:00.000Z' }
    const two = statement({ secondNeeded: true, approvals: { first, second: null } })
    expect(approveState(two, SARAH)).toEqual({ kind: 'approve', disabled: 'mine' })
    expect(approveState(two, THEO)).toEqual({ kind: 'approve', disabled: null })
    // The second approval is a right (D3 v169 state 7): without it, locked before any click.
    const noRight = { ...two, secondRight: { yours: false, holders: [] } }
    expect(approveState(noRight, THEO)).toEqual({ kind: 'approve', disabled: 'right' })
    expect(approveState(noRight, SARAH)).toEqual({ kind: 'approve', disabled: 'mine' })
    // Before any first approval the right is not asked; after one, it is, as `core` asks it,
    // even if the threshold has risen since.
    expect(approveState({ ...noRight, secondNeeded: false }, THEO)).toEqual({
      kind: 'approve',
      disabled: 'right',
    })
    expect(approveState({ ...noRight, approvals: { first: null, second: null } }, THEO)).toEqual({
      kind: 'approve',
      disabled: null,
    })
    expect(approveState(deposited({}, ['amount_read']), SARAH)).toEqual({
      kind: 'approve',
      disabled: 'blocked',
    })
    expect(approveState(statement({ holdReasons: ['attestation_missing'] }), SARAH)).toEqual({
      kind: 'none',
    })
    expect(approveState(statement({ status: 'approved' }), SARAH)).toEqual({
      kind: 'pay',
      disabled: false,
    })
    const refused = { ...statement().billing, state: 'refused' as const }
    expect(approveState(statement({ status: 'approved', billing: refused }), SARAH)).toEqual({
      kind: 'pay',
      disabled: true,
    })
    expect(approveState(statement({ status: 'paid' }), SARAH)).toEqual({ kind: 'done' })
  })
})

describe('who else holds the second approval (D3 v169 state 7)', () => {
  it('names two people at most, then counts the others; none sends to the administration', () => {
    expect(secondRightHolders([], fr)).toBe(
      'Aucun autre compte ne l’a : l’administration le donne dans {{where}}.',
    )
    expect(secondRightHolders(['Théo Mallet'], fr)).toBe('Théo M. l’a.')
    expect(secondRightHolders(['Théo Mallet', 'Lina Roux'], fr)).toBe('Théo M. et Lina R. l’ont.')
    expect(secondRightHolders(['Théo Mallet', 'Lina Roux', 'Ana Pons'], fr)).toBe(
      'Théo M., Lina R. et une autre personne l’ont.',
    )
    expect(secondRightHolders(['Théo Mallet', 'Lina Roux', 'Ana Pons', 'Paul Ky'], fr)).toBe(
      'Théo M., Lina R. et 2 autres personnes l’ont.',
    )
  })
})

describe('the « Seconde approbation » row by who reads it (D3 v175 state 8)', () => {
  const first = { userId: SARAH, name: 'Sarah Bensaïd', at: '2026-11-04T09:12:00.000Z' }
  const s = (yours: boolean, holders: string[]) => ({
    approvals: { first, second: null },
    secondRight: { yours, holders },
  })
  it('names who may give the second to the first approver', () => {
    expect(plain(secondAwaitedSub(s(false, ['Théo Mallet']), SARAH, '5 000,00 €', fr) ?? '')).toBe(
      'Au-dessus de 5 000,00 € hors taxe. Vous avez fait la première. Théo M. a le droit de donner la seconde.',
    )
    expect(secondRightGivers(['Théo Mallet', 'Lina Roux'], fr)).toBe(
      'Théo M. et Lina R. ont le droit de donner la seconde.',
    )
    expect(secondRightGivers([], fr)).toBe(
      'Aucun autre compte n’a le droit de donner la seconde : l’administration le donne dans {{where}}.',
    )
  })
  it('says « Approuver » is on to a holder, and who holds it to anyone else', () => {
    expect(plain(secondAwaitedSub(s(true, []), THEO, '5 000,00 €', fr) ?? '')).toBe(
      'Au-dessus de 5 000,00 € hors taxe. Vous en avez le droit : « Approuver » est actif.',
    )
    expect(
      plain(secondAwaitedSub(s(false, ['Théo Mallet']), 'u-ana', '5 000,00 €', fr) ?? ''),
    ).toBe('Au-dessus de 5 000,00 € hors taxe. Ce n’est pas l’un de vos droits. Théo M. l’a.')
    expect(secondAwaitedSub(s(false, []), 'u-ana', '5 000,00 €', fr)).toContain(
      'aucun autre compte ne l’a',
    )
  })
  it('says nothing before the first approval', () => {
    expect(
      secondAwaitedSub(
        { approvals: { first: null, second: null }, secondRight: { yours: true, holders: [] } },
        THEO,
        '5 000,00 €',
        fr,
      ),
    ).toBeNull()
  })
})

describe('« Ce que 1vest vérifie avant d’approuver »', () => {
  it('reads four controls on a deposited invoice, none on 1vest’s own', () => {
    expect(invoiceChecks(statement(), fr)).toEqual([])
    expect(invoiceChecks(deposited({}), fr).map((c) => [c.key, c.result])).toEqual([
      ['amount', 'ok'],
      ['vat', 'ok'],
      ['parties', 'ok'],
      ['number', 'ok'],
    ])
  })

  it('looks at what is not read, blocks what differs or was already received', () => {
    const seen = { period: { start: '2026-04-01', end: '2026-06-30' }, receivedAt: '2026-07-20' }
    const checks = invoiceChecks(
      deposited({ amount: 362_314, addressee: null }, ['amount_read', 'number_seen'], seen),
      fr,
    )
    expect(checks.map((c) => [c.key, c.result, !!c.block])).toEqual([
      ['amount', 'block', true],
      ['vat', 'ok', false],
      ['parties', 'look', false],
      ['number', 'block', true],
    ])
    expect(plain(checks[0]?.source)).toBe('Lu sur la facture : 3 623,14 €. Relevé : 3 263,14 €.')
    expect(checks[3]?.source).toBe(
      'HP-2026-031 porte déjà la facture du 2e trimestre 2026, reçue le 20/07/2026.',
    )
    // Under the VAT exemption, a VAT read on the invoice is to look at.
    const franchise = { ...deposited({ vat: 54_386 }), vatBp: 0, vat: 0 }
    expect(invoiceChecks(franchise, fr)[1]?.result).toBe('look')
    expect(invoiceChecks({ ...deposited({ vat: null }), vatBp: 0, vat: 0 }, fr)[1]?.result).toBe(
      'ok',
    )
  })

  it('looks at a VAT, an issuer or an addressee that is not the statement’s', () => {
    const result = (read: Parameters<typeof deposited>[0]) =>
      invoiceChecks(deposited(read), fr).map((c) => [c.key, c.result])
    expect(result({ vat: 30_000 })).toContainEqual(['vat', 'look'])
    expect(result({ vat: null })).toContainEqual(['vat', 'look'])
    expect(result({ issuer: 'Ardéval Patrimoine' })).toContainEqual(['parties', 'look'])
    expect(result({ addressee: 'Amundi Asset Management' })).toContainEqual(['parties', 'look'])
    expect(result({ issuer: null })).toContainEqual(['parties', 'look'])
  })

  it('prefills the refusal from what blocks, 300 characters at most', () => {
    const seen = { period: { start: '2026-04-01', end: '2026-06-30' }, receivedAt: null }
    expect(
      plain(
        refusalPrefill(deposited({ amount: 362_314 }, ['amount_read', 'number_seen'], seen), fr),
      ),
    ).toBe(
      'Le montant de la facture, 3 623,14 €, n’est pas celui du relevé, 3 263,14 €. Son numéro HP-2026-031 a déjà servi au 2e trimestre 2026.',
    )
    const long = deposited({ amount: 362_314 }, ['amount_read', 'number_seen'], seen)
    long.invoice = { ...long.invoice, number: 'N'.repeat(400) }
    expect(refusalPrefill(long, fr).length).toBe(300)
    expect(refusalPrefill(deposited({}), fr)).toBe('')
    expect(refusalPrefill(statement(), fr)).toBe('')
  })
})

describe('the list of a quarter', () => {
  it('counts issued, to approve or pay, on hold since the oldest, and paid', () => {
    const rows = [
      statement(),
      statement({ id: 'b', status: 'approved', amountBeforeTax: 100 }),
      statement({ id: 'c', holdReasons: ['attestation_missing'], amountBeforeTax: 10 }),
      statement({ id: 'd', status: 'paid', amountBeforeTax: 1, paidOn: '2026-11-10' }),
      statement({ id: 'e', status: 'issued', amountBeforeTax: 1000 }),
    ]
    expect(quarterFacts(rows, '2026-11-12')).toEqual({
      issued: { amount: 273_039, firms: 5, lines: 95 },
      todo: { amount: 272_028, count: 2 },
      held: { amount: 10, count: 1, days: 28 },
      paid: { amount: 1, count: 1 },
    })
  })

  it('offers « Approuver » only for 1vest’s invoice, « Payer » only on a checked account', () => {
    expect(rowState(statement(), fr, SARAH, '2026-12-01')).toMatchObject({
      badge: 'Facture reçue',
      line: 'Validée par le cabinet le 22/10/2026',
      act: 'approve',
    })
    expect(rowState(deposited({}), fr, SARAH, '2026-12-01').act).toBeNull()
    expect(rowState(statement({ status: 'approved' }), fr, SARAH, '2026-12-01').act).toBe('pay')
    const held = rowState(
      statement({
        holdReasons: ['attestation_missing', 'agreement_not_in_force'],
        agreement: { status: 'ended', startsOn: '2025-01-01', endsOn: '2026-06-30' },
      }),
      fr,
      SARAH,
      '2026-11-12',
    )
    expect(held).toEqual({
      tone: 'warning',
      badge: 'En attente',
      line: 'Depuis 28 jours : attestation annuelle 2026 non reçue, convention terminée le 30/06/2026',
      act: null,
    })
    const first = { userId: SARAH, name: 'Sarah Benali', at: '2026-11-04T09:00:00.000Z' }
    const second = { userId: THEO, name: 'Théo Mallet', at: '2026-11-05T09:00:00.000Z' }
    expect(
      plain(
        rowState(
          statement({ status: 'approved', approvals: { first, second } }),
          fr,
          SARAH,
          '2026-12-01',
        ).line,
      ),
    ).toBe('Par Sarah B. le 04/11/2026, puis par Théo M. le 05/11/2026 : au-dessus de 5 000,00 €')
    expect(rowState(statement({ status: 'issued' }), en, SARAH, '2026-12-01')).toMatchObject({
      tone: 'neutral',
      line: 'On 15/10/2026. Invoice awaited from the firm',
    })
  })

  it('says since when a statement waits: today, yesterday, then days (D3 v145)', () => {
    expect([0, 1, 2, 28].map((n) => since(n, fr))).toEqual([
      'aujourd’hui',
      'hier',
      '2 jours',
      '28 jours',
    ])
    const held = (issuedOn: string) =>
      rowState(
        statement({ holdReasons: ['attestation_missing'], issuedOn }),
        fr,
        SARAH,
        '2026-12-01',
      ).line
    expect([held('2026-12-01'), held('2026-11-30')]).toEqual([
      'Depuis aujourd’hui : attestation annuelle 2026 non reçue',
      'Depuis hier : attestation annuelle 2026 non reçue',
    ])
  })

  it('offers a first launch the last quarter ended, across the year', () => {
    expect(lastEndedQuarter('2026-12-01')).toEqual({ start: '2026-07-01', end: '2026-09-30' })
    expect(lastEndedQuarter('2027-02-10')).toEqual({ start: '2026-10-01', end: '2026-12-31' })
    expect(lastEndedQuarter('2026-04-01')).toEqual({ start: '2026-01-01', end: '2026-03-31' })
  })

  it('launches the next quarter once it has ended, across the year', () => {
    expect(nextQuarter({ period: { start: '2026-07-01', end: '2026-09-30' } })).toEqual({
      start: '2026-10-01',
      end: '2026-12-31',
    })
    expect(nextQuarter({ period: { start: '2026-10-01', end: '2026-12-31' } })).toEqual({
      start: '2027-01-01',
      end: '2027-03-31',
    })
  })
})

describe('formats', () => {
  it('writes a rate with the decimals it needs, an account by its ends only', () => {
    expect([bp(180, fr), bp(4000, fr), bp(2000, en, 0)].map(plain)).toEqual([
      '1,80 %',
      '40 %',
      '20%',
    ])
    expect(maskedAccount(statement().billing)).toBe('FR76 •••• 0042')
    expect(maskedAccount({ iban: null, country: 'FR', ibanEnd: '0031' })).toBe('FR•• •••• 0031')
    expect(maskedAccount({ iban: null, country: null, ibanEnd: null })).toBe('')
  })
})
