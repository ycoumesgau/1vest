// INV-101 « Mon dossier investisseur » from the file as `core` reads it (D1 v219 `Dossier`,
// `DossierCompteEnvoye`; `core`'s PR H for `nextUpdate`, `plannedDebit` and `suitability`).

import { describe, expect, it, vi } from 'vitest'
import type { Block, InvestorFile } from './core'
import type { DossierCard } from './dossier'

vi.mock('@1vest/portal/server', () => ({ locale: async () => 'fr' }))
const { canConfirmAll, dossierOf, expiresSoon } = await import('./dossier')
const { texts } = await import('./text')

const x = texts('fr')
const SET = '2026-03-12T10:00:00Z'
const TODAY = '2026-11-30'

const block = (kind: string, data: Record<string, unknown>, more: Partial<Block> = {}): Block => ({
  id: `b-${kind}`,
  kind,
  version: 1,
  data,
  validUntil: null,
  status: 'validated',
  source: 'holder',
  enteredBy: null,
  confirmedByHolderAt: SET,
  validatedAt: SET,
  createdAt: SET,
  ...more,
})

const BLOCKS = [
  block(
    'identity',
    {
      civility: 'Mme',
      firstNames: 'Camille',
      lastName: 'Vasseur',
      birthDate: '1984-04-03',
      birthCountry: 'FR',
      birthPlace: 'Lyon',
      birthDepartment: '69',
      nationalities: ['FR'],
      idDocument: { type: 'identity_card', number: 'DEMO00017', expiresOn: '2027-02-14' },
    },
    { source: 'ocr' },
  ),
  block('contact', {
    address: { line1: '14 rue des Tanneurs', postalCode: '69005', city: 'Lyon', country: 'FR' },
    proof: { documentId: 'doc-proof' },
    phone: '+33 6 00 00 00 17',
    email: 'camille.vasseur@exemple.fr',
  }),
  block(
    'wealth_and_source_of_funds',
    {
      professionalStatus: 'employee',
      incomeBand: 'from_50k_to_100k',
      netWealthBand: 'from_300k_to_800k',
      financialAssetsBand: 'from_100k_to_300k',
      sourceOfFunds: ['professional_income', 'savings'],
    },
    { source: 'adviser_on_behalf' },
  ),
  block('tax_residence', {
    residences: [{ country: 'FR', tin: '0000000000017' }],
    usPerson: false,
  }),
  block('pep_status', { isPep: false, closeToPep: false }),
  block(
    'bank_details',
    { iban: 'FR7600000000000000000000017', bic: 'DEMOFRPPXXX', accountHolder: 'Camille VASSEUR' },
    { source: 'document' },
  ),
]

const FILE: InvestorFile = {
  id: 'file-1',
  status: 'approved',
  approvedAt: SET,
  nextReviewAt: '2029-03-12',
  blocks: BLOCKS,
  requirements: [],
  requests: [],
  nextUpdate: { dueOn: '2027-02-14', reason: 'identity' },
  plannedDebit: {
    amount: 2_040_000,
    date: '2026-12-01',
    fundName: '1vest Capital Europe 3',
    subscriptionId: 'sub-1',
  },
  suitability: {
    type: 'adviser_attestation',
    doneAt: '2026-11-24T10:00:00Z',
    validUntil: '2028-11-24',
    by: { name: 'Julien Abadie', firm: 'Hélianthe Patrimoine' },
    subscription: { id: 'sub-1', fundName: '1vest Capital Europe 3' },
  },
}

const flat = (s: string) => s.replace(/ /g, ' ')
const card = (d: ReturnType<typeof dossierOf>, id: string) => {
  const found = d.cards.find((c) => c.id === id)
  if (!found) throw new Error(`no card ${id}`)
  return found
}
const labels = (d: ReturnType<typeof dossierOf>, id: string) =>
  card(d, id).items.map((i) => i.label)

describe('dossierOf', () => {
  it('states the file, the last confirmation and the next update, with its reason', () => {
    const d = dossierOf(FILE, [], x, TODAY)
    expect(d.facts.map((f) => [f.label, f.value, f.small && flat(f.small)])).toEqual([
      ['Votre dossier', 'À jour', 'validé par 1vest le 12/03/2026'],
      ['Dernière confirmation', '12/03/2026', 'par vous, à la revue de votre dossier'],
      [
        'Prochaine mise à jour',
        'Avant le 14/02/2027',
        'votre carte d’identité expire à cette date',
      ],
    ])
    // Not approved: its state in words, no « validé par 1vest » (in review: #938, below).
    const due = dossierOf({ ...FILE, status: 'update_due', nextUpdate: null }, [], x, TODAY)
    expect(due.facts.map((f) => [f.value, f.small])).toEqual([
      ['Mise à jour attendue', undefined],
      ['12/03/2026', 'par vous, à la revue de votre dossier'],
    ])
  })

  it('warns of a piece that ends within three months, on its line and over the cards', () => {
    const d = dossierOf(FILE, [], x, TODAY)
    expect(d.expiring && flat(d.expiring.title)).toBe('Votre carte d’identité expire le 14/02/2027')
    const piece = card(d, 'c-identity').items.find((i) => i.label === 'Pièce')
    expect(piece?.from).toEqual({ icon: 'calendar', text: 'Expire dans moins de trois mois' })
    expect(dossierOf(FILE, [], x, '2026-11-15').expiring).toBe(null)
    // 90 days, as `core` ages the block (`DUE_SOON_DAYS`): never a month that overflows.
    expect(expiresSoon('2027-02-14', '2026-11-16')).toBe(true)
    expect(expiresSoon('2027-02-14', '2026-11-15')).toBe(false)
    expect(expiresSoon('2027-02-28', '2026-11-30')).toBe(true)
    expect(expiresSoon('2027-03-01', '2026-11-30')).toBe(false)
    expect(expiresSoon('2026-11-30', '2026-11-30')).toBe(true)
    expect(expiresSoon('2026-11-29', '2026-11-30')).toBe(false)
  })

  it('names each foot button as the frame does: the piece to replace, the situation that changed', () => {
    const d = dossierOf(FILE, [], x, TODAY)
    expect(card(d, 'c-identity').edit).toEqual({
      label: 'Remplacer la pièce',
      variant: 'secondary',
    })
    expect(card(d, 'c-suitability').edit).toEqual({
      label: 'Ma situation a changé',
      variant: 'tertiary',
    })
    expect(card(d, 'c-contact').edit).toBe(undefined)
    // A piece far from its end keeps it (v225 `DossierDirect`).
    expect(card(dossierOf(FILE, [], x, '2026-11-01'), 'c-identity').edit?.label).toBe(
      'Remplacer la pièce',
    )
  })

  it('reads each card as the frame does: the lines it keeps, the bands in one line, its own sentence', () => {
    const d = dossierOf(FILE, [{ id: 'doc-proof', title: 'Facture.pdf' }], x, TODAY)
    expect(d.cards.map((c) => c.title)).toEqual([
      'Identité',
      'Coordonnées',
      'Situation professionnelle et financière',
      'Résidence fiscale et statut',
      'Coordonnées bancaires',
      'Adéquation de vos investissements',
    ])
    expect(labels(d, 'c-contact')).toEqual(['Adresse de résidence', 'Téléphone mobile', 'E-mail'])
    expect(labels(d, 'c-situation')).toEqual([
      'Situation',
      'Revenus, patrimoine et placements',
      'Origine du patrimoine',
    ])
    const bands = card(d, 'c-situation').items[1]
    expect([bands && flat(bands.value), bands?.from?.text]).toEqual([
      'Déclarés par tranches le 12/03/2026',
      'Saisi par votre conseiller, le 12/03/2026',
    ])
    expect(card(d, 'c-tax').doneText && flat(card(d, 'c-tax').doneText ?? '')).toBe(
      'Auto-certification signée par vous le 12/03/2026',
    )
    // Only the IBAN keeps its origin on the bank card; the BIC says it is fictitious.
    expect(card(d, 'c-bank').items.map((i) => [i.label, Boolean(i.from)])).toEqual([
      ['IBAN (fictif)', true],
      ['BIC (fictif)', false],
      ['Titulaire du compte', false],
    ])
    expect(card(d, 'c-bank').bank).toBe(true)
    expect(card(d, 'c-bank').checking).toBe(undefined)
    // An account confirmed at the review says nothing of a code.
    expect(card(d, 'c-bank').doneText).toBe(undefined)
    expect(d.bar).toBe('« Tout est exact » confirme de nouveau vos six blocs, ensemble.')
  })

  it('shows a direct client her proof of address, read on a document (D1 v225 `DossierDirect`)', () => {
    const direct = {
      ...FILE,
      // As v225 draws her: her card far from its end.
      blocks: FILE.blocks.map((b) =>
        b.kind === 'identity'
          ? {
              ...b,
              data: {
                ...b.data,
                idDocument: { type: 'identity_card', number: 'DEMO00042', expiresOn: '2032-05-11' },
              },
            }
          : b,
      ),
      suitability: {
        type: 'appropriateness' as const,
        doneAt: '2026-11-25T17:40:00Z',
        validUntil: '2028-11-25',
        by: null,
        subscription: null,
      },
    } as InvestorFile
    const d = dossierOf(
      direct,
      [{ id: 'doc-proof', title: 'Facture d’électricité du 03/11/2026' }],
      x,
      TODAY,
    )
    const proof = card(d, 'c-contact').items[1]
    // The piece, far from its end, carries no origin (v225 draws none under « Pièce »).
    expect(card(d, 'c-identity').items.find((i) => i.label === 'Pièce')?.from).toBe(undefined)
    expect(labels(d, 'c-contact')).toEqual([
      'Adresse de résidence',
      'Justificatif de domicile',
      'Téléphone mobile',
      'E-mail',
    ])
    expect([proof && flat(proof.value), proof?.from?.text]).toEqual([
      'Facture d’électricité du 03/11/2026',
      'Lu sur un document',
    ])
  })

  it('labels the bank card « fictif » only when its IBAN is', () => {
    const real = BLOCKS.map((b) =>
      b.kind === 'bank_details'
        ? { ...b, data: { ...b.data, iban: 'FR7630006000011234567890189', bic: 'BNPAFRPPXXX' } }
        : b,
    )
    const d = dossierOf({ ...FILE, blocks: real }, [], x, TODAY)
    expect(card(d, 'c-bank').items.map((i) => i.label)).toEqual([
      'IBAN',
      'BIC',
      'Titulaire du compte',
    ])
  })

  it('names who states the suitability, and when, for an advised client only', () => {
    const d = dossierOf(FILE, [], x, TODAY)
    const s = card(d, 'c-suitability')
    expect(s.items.map((i) => flat(i.value))).toEqual([
      'Votre conseiller, Julien Abadie, Hélianthe Patrimoine',
      '24/11/2026, pour votre souscription à 1vest Capital Europe 3',
    ])
    expect(flat(s.doneText ?? '')).toBe('Attestée le 24/11/2026')
    expect(s.blockIds).toEqual([])
    expect(d.cards.some((c) => c.id === 'c-test')).toBe(false)
  })

  it('never writes an adviser `core` leaves unnamed', () => {
    const named = (by: { name: string | null; firm: string | null }) => {
      const suitability = { ...(FILE.suitability as NonNullable<InvestorFile['suitability']>), by }
      return flat(
        card(dossierOf({ ...FILE, suitability }, [], x, TODAY), 'c-suitability').items[0]?.value ??
          '',
      )
    }
    expect(named({ name: null, firm: 'Hélianthe Patrimoine' })).toBe(
      'Votre conseiller, Hélianthe Patrimoine',
    )
    expect(named({ name: 'Julien Abadie', firm: null })).toBe('Votre conseiller, Julien Abadie')
    expect(named({ name: null, firm: null })).toBe('Votre conseiller')
  })

  it('a direct client: her own test, by kind of fund, and what comes next (D1 v225 `DossierDirect`)', () => {
    const direct: InvestorFile = {
      ...FILE,
      approvedAt: '2026-11-26T09:00:00Z',
      blocks: BLOCKS.map((b) => ({ ...b, confirmedByHolderAt: '2026-11-25T18:00:00Z' })),
      nextUpdate: { dueOn: '2028-11-25', reason: 'appropriateness' },
      suitability: {
        type: 'appropriateness',
        doneAt: '2026-11-25T17:40:00Z',
        validUntil: '2028-11-25',
        by: null,
        subscription: null,
        profiles: [
          {
            liquidityProfile: 'evergreen',
            result: 'appropriate',
            doneAt: '2026-11-25T17:40:00Z',
            validUntil: '2028-11-25',
          },
        ],
        untested: ['closed_ended'],
      },
    }
    const d = dossierOf(direct, [], x, TODAY)
    expect(d.cards.some((c) => c.id === 'c-suitability')).toBe(false)
    const t = card(d, 'c-test')
    expect([t.title, t.status.label]).toEqual(['Test du caractère approprié', 'À jour'])
    expect(t.items.map((i) => [i.label, flat(i.value)])).toEqual([
      ['Qui l’établit', 'Vous, en répondant au questionnaire de 1vest'],
      ['Résultat', 'Approprié, pour les fonds ouverts (evergreen)'],
      ['Validité', 'Du 25/11/2026 au 25/11/2028'],
      [
        'Autres types de fonds',
        'Pas encore de test : il viendra avec votre première souscription à un fonds d’un autre type.',
      ],
    ])
    expect(flat(t.doneText ?? '')).toBe('Répondu par vous le 25/11/2026')
    expect(t.edit?.label).toBe('Ma situation a changé')
    expect(d.facts.slice(1).map((f) => [flat(f.value), f.small && flat(f.small)])).toEqual([
      ['25/11/2026', 'par vous, à l’envoi de votre dossier'],
      ['Avant le 25/11/2028', 'votre test du caractère approprié expire à cette date'],
    ])
    // Both kinds tested: one line each, its validity under it (v226 `DossierDirectDeuxTests`).
    const two = dossierOf(
      {
        ...direct,
        suitability: {
          ...(direct.suitability as NonNullable<InvestorFile['suitability']>),
          doneAt: '2026-11-28T10:00:00Z',
          profiles: [
            ...((direct.suitability?.profiles ?? []) as NonNullable<
              NonNullable<InvestorFile['suitability']>['profiles']
            >),
            {
              liquidityProfile: 'closed_ended',
              result: 'warning',
              doneAt: '2026-11-28T10:00:00Z',
              validUntil: '2028-11-28',
            },
          ],
          untested: [],
        },
      },
      [],
      x,
      TODAY,
    )
    expect(
      card(two, 'c-test').items.map((i) => [
        i.label,
        flat(i.value),
        i.from && flat(String(i.from.text)),
      ]),
    ).toEqual([
      ['Qui l’établit', 'Vous, en répondant au questionnaire de 1vest', undefined],
      ['Fonds ouverts (evergreen)', 'Approprié', 'Valable du 25/11/2026 au 25/11/2028'],
      [
        'Fonds fermés',
        'Approprié avec une mise en garde, acceptée par vous',
        'Valable du 28/11/2026 au 28/11/2028',
      ],
    ])
    expect(flat(card(two, 'c-test').doneText ?? '')).toBe('Répondu par vous le 28/11/2026')
    // Both kinds tested: no « Autres types de fonds »; past its date, « À refaire ».
    const both = dossierOf(
      {
        ...direct,
        suitability: {
          ...(direct.suitability as NonNullable<InvestorFile['suitability']>),
          untested: [],
          validUntil: '2026-11-29',
        },
      },
      [],
      x,
      TODAY,
    )
    expect(card(both, 'c-test').items.some((i) => i.label === 'Autres types de fonds')).toBe(false)
    expect(card(both, 'c-test').status).toEqual({ tone: 'warning', label: 'À refaire' })
  })

  it('says a new account entered by her is checked, confirmed with a code', () => {
    const bank = BLOCKS.find((b) => b.kind === 'bank_details') as Block
    const changed = {
      ...FILE,
      blocks: BLOCKS.map((b) =>
        b === bank
          ? {
              ...bank,
              status: 'pending_validation',
              source: 'holder',
              createdAt: '2026-11-27T09:00:00Z',
              confirmedByHolderAt: '2026-11-27T09:00:00Z',
            }
          : b,
      ),
    }
    const after = dossierOf(changed, [], x, TODAY)
    // The review's date stays: the change of account is not a review (v223).
    expect(after.facts[1]?.value).toBe('12/03/2026')
    const c = card(after, 'c-bank')
    expect(c.status).toEqual({ tone: 'info', label: 'En cours de contrôle' })
    // The file stays up to date: « Tout est exact » stays on (D1 v223 `DossierCompteEnvoye`).
    expect(c.checking).toBe(true)
    expect(flat(c.doneText ?? '')).toBe('Confirmé par vous le 27/11/2026, avec un code')
    expect(c.items[0]?.from).toEqual({ icon: 'edit', text: 'Saisi par vous, le 27/11/2026' })
    // Once `core` names the account it replaces, the line says it (D1 v223 `DossierCompteEnvoye`).
    const replacing = {
      ...changed,
      blocks: changed.blocks.map((b) =>
        b.kind === 'bank_details' ? { ...b, replacesIban: 'FR7600000000000000000000017' } : b,
      ),
    }
    expect(
      flat(String(card(dossierOf(replacing, [], x, TODAY), 'c-bank').items[0]?.from?.text)),
    ).toBe('Saisi par vous, le 27/11/2026 · remplace FR76 0000 0000 0000 0000 0000 017')
  })

  it('#345: an account 1vest entered awaits her code, apart from « Tout est exact » (D1 v233)', () => {
    const bank = BLOCKS.find((b) => b.kind === 'bank_details') as Block
    const entered = (source: string, more: Partial<Block> = {}) => ({
      ...FILE,
      blocks: BLOCKS.map((b) =>
        b === bank
          ? {
              ...bank,
              id: 'b-entered',
              status: 'pending_validation',
              source,
              createdAt: '2026-12-01T09:00:00Z',
              confirmedByHolderAt: null,
              awaitsCode: true,
              replacesIban: 'FR76 0000 DEMO 0000 0000 0000 233',
              ...more,
            }
          : b,
      ),
    })
    const d = dossierOf(entered('backoffice_from_post'), [], x, TODAY)
    const c = card(d, 'c-bank')
    expect(c.status).toEqual({ tone: 'warning', label: 'À confirmer par un code' })
    expect(c.entered).toEqual({ blockId: 'b-entered' })
    expect(c.checking).toBe(undefined)
    expect(c.items[0]?.from?.icon).toBe('mail')
    expect(flat(String(c.items[0]?.from?.text))).toBe(
      'Saisi par 1vest le 01/12/2026, d’après le RIB reçu par courrier · il remplace le compte se terminant par 0233',
    )
    expect(flat(d.entered?.title ?? '')).toBe(
      'Un nouveau compte bancaire attend votre confirmation',
    )
    expect(
      flat(d.entered?.body ?? '').startsWith(
        '1vest l’a saisi le 01/12/2026, d’après le RIB reçu par courrier.',
      ),
    ).toBe(true)
    // « vos cinq autres blocs »: the account apart.
    expect(flat(d.bar)).toBe(
      `« Tout est exact » confirme de nouveau vos ${['', '', 'deux', 'trois', 'quatre', 'cinq', 'six'][d.cards.length - 1]} autres blocs, ensemble. Le compte bancaire se confirme à part, avec un code.`,
    )
    // By e-mail (D1 v234 `DossierCompteSaisiEmail`), and no account replaced named.
    const mailed = dossierOf(entered('backoffice_from_email', { replacesIban: null }), [], x, TODAY)
    expect(flat(String(card(mailed, 'c-bank').items[0]?.from?.text))).toBe(
      'Saisi par 1vest le 01/12/2026, d’après le RIB reçu par e-mail',
    )
    expect(flat(mailed.entered?.body ?? '').includes('reçu par e-mail')).toBe(true)
    // Confirmed: « En cours de contrôle », the mark kept (D1 v233 `DossierCompteSaisiConfirme`).
    const confirmed = dossierOf(
      entered('backoffice_from_post', {
        awaitsCode: false,
        confirmedByHolderAt: '2026-12-01T10:00:00Z',
      }),
      [],
      x,
      TODAY,
    )
    const k = card(confirmed, 'c-bank')
    expect(k.status).toEqual({ tone: 'info', label: 'En cours de contrôle' })
    expect(flat(k.doneText ?? '')).toBe('Confirmé par vous le 01/12/2026, avec un code')
    expect(String(k.items[0]?.from?.text).includes('Saisi par 1vest')).toBe(true)
    expect(confirmed.entered).toBe(null)
  })

  it('words the debit a change of account suspends, and the account it replaces', () => {
    const d = dossierOf(FILE, [], x, TODAY)
    expect(d.debit && flat(d.debit.body)).toBe(
      '20 400,00 € le mardi 01/12/2026, pour votre souscription à 1vest Capital Europe 3. Si vous changez de compte, ce prélèvement est suspendu. Une fois votre nouveau compte vérifié, vous signerez un nouveau mandat.'.replace(
        / /g,
        ' ',
      ),
    )
    expect(d.iban).toBe('FR7600000000000000000000017')
    expect(dossierOf({ ...FILE, plannedDebit: null }, [], x, TODAY).debit).toBe(null)
  })
})

describe('#345 an account 1vest entered', () => {
  it('is labelled « (fictif) » though it passes mod 97, as D1 v233 draws it', () => {
    const blocks = BLOCKS.map((b) =>
      b.kind === 'bank_details'
        ? {
            ...b,
            status: 'pending_validation',
            source: 'backoffice_from_post',
            confirmedByHolderAt: null,
            awaitsCode: true,
            data: { ...b.data, iban: 'FR5100000000000000000000741' },
          }
        : b,
    )
    const c = card(dossierOf({ ...FILE, blocks }, [], x, TODAY), 'c-bank')
    expect(c.items[0]?.label).toBe('IBAN (fictif)')
    // Hers, typed by her and passing mod 97, is shown as it is.
    const hers = blocks.map((b) =>
      b.kind === 'bank_details' ? { ...b, source: 'holder', awaitsCode: false } : b,
    )
    expect(card(dossierOf({ ...FILE, blocks: hers }, [], x, TODAY), 'c-bank').items[0]?.label).toBe(
      'IBAN',
    )
  })

  it('leaves « Tout est exact » on for the other blocks while it waits, or is checked', () => {
    const ok = { status: { tone: 'success' as const, label: '' } }
    const waiting = { status: { tone: 'warning' as const, label: '' }, entered: { blockId: 'b' } }
    const checked = { status: { tone: 'info' as const, label: '' }, checking: true }
    const other = { status: { tone: 'warning' as const, label: '' } }
    expect(canConfirmAll([ok, waiting, checked])).toBe(true)
    expect(canConfirmAll([ok, other])).toBe(false)
  })
})

// #938: while 1vest holds the file, one banner says why, and the cards offer nothing (D1 suite
// v11 `DossierEnRevue`).
describe('#938 a file 1vest holds', () => {
  const SENT = '2026-12-01T09:30:00Z'
  const inReview = { ...FILE, status: 'in_review', submittedAt: SENT, approvedAt: null }
  const refused = {
    ...FILE,
    status: 'rejected',
    rejectedAt: '2026-12-03T15:00:00Z',
    approvedAt: null,
  }
  const adviser = { name: 'Julien Abadie' }

  it('in review: the facts, « En revue » and « Envoyé pour revue le … » on every card', () => {
    for (const status of ['submitted', 'in_review']) {
      const d = dossierOf({ ...inReview, status }, [], x, TODAY, adviser)
      expect(d.facts.map((f) => [f.label, f.value, f.small && flat(f.small)])).toEqual([
        ['Votre dossier', 'En revue par 1vest', 'envoyé le 01/12/2026'],
        ['Dernière confirmation', '12/03/2026', 'par vous, à l’envoi de votre dossier'],
        ['Ensuite', 'La réponse de 1vest', 'vous êtes prévenue ici'],
      ])
      expect(d.cards.length).toBe(6)
      for (const c of d.cards) {
        expect(c.status).toEqual({ tone: 'info', label: 'En revue' })
        expect(c.confirmedOn).toBe('01/12/2026')
        expect(c.doneText && flat(c.doneText)).toBe('Envoyé pour revue le 01/12/2026')
      }
      expect(d.held && { ...d.held, title: flat(d.held.title) }).toEqual({
        kind: 'review',
        title: 'Votre dossier est en revue chez 1vest depuis le 01/12/2026',
        body: x.say('inv.dossier.held.body'),
        write: true,
      })
    }
  })

  it('in review: the piece keeps its mark, its banner waits; a man is « prévenu »', () => {
    const d = dossierOf(inReview, [], x, '2026-12-08', adviser)
    expect(d.expiring).toBe(null)
    expect(card(d, 'c-identity').items.at(-1)?.from?.text).toBe(x.say('inv.dossier.expiring.mark'))
    const man = BLOCKS.map((b) =>
      b.kind === 'identity' ? { ...b, data: { ...b.data, civility: 'M.' } } : b,
    )
    const m = dossierOf({ ...inReview, blocks: man }, [], x, TODAY, adviser)
    expect(m.facts.at(-1)?.small).toBe('vous êtes prévenu ici')
  })

  it('in review with no date from core: the banner and the feet fall back, never empty', () => {
    const d = dossierOf({ ...inReview, submittedAt: null }, [], x, TODAY, adviser)
    expect(d.held?.title).toBe(x.say('inv.dossier.held.title.undated'))
    expect(d.facts[0]?.small).toBe(undefined)
    // Her last confirmation, given when she sent it.
    expect(card(d, 'c-contact').doneText && flat(card(d, 'c-contact').doneText as string)).toBe(
      'Envoyé pour revue le 12/03/2026',
    )
  })

  it('refused, advised: no badge, the decision’s day, her adviser who explains', () => {
    const d = dossierOf(refused, [], x, TODAY, adviser)
    expect(d.facts.map((f) => [f.label, f.value, f.small && flat(f.small)])).toEqual([
      ['Votre dossier', 'Non validé', 'décision de 1vest du 03/12/2026'],
      ['Dernière confirmation', '12/03/2026', 'par vous, à l’envoi de votre dossier'],
      ['Ensuite', 'Votre conseiller', 'vous explique la suite'],
    ])
    for (const c of d.cards) expect(c.status.label).toBe('')
    expect(d.held && flat(d.held.body)).toBe(
      'Décision du 03/12/2026. Votre conseiller, Julien Abadie, vous explique la suite. Le dossier ne se modifie plus.',
    )
    expect(d.held?.write).toBe(false)
    expect(d.held?.title).toBe('1vest n’a pas validé votre dossier')
  })

  it('refused, a direct client: « écrivez à 1vest », its button, and so what follows (v12)', () => {
    const d = dossierOf(refused, [], x, TODAY, null)
    expect(d.facts.at(-1)).toEqual({
      label: 'Ensuite',
      value: 'Écrire à 1vest',
      small: 'pour en savoir plus',
    })
    expect(d.held && flat(d.held.body)).toBe(
      'Décision du 03/12/2026. Pour en savoir plus, écrivez à 1vest. Le dossier ne se modifie plus.',
    )
    expect(d.held?.write).toBe(true)
    // No decision's day from core: the sentence alone.
    const undated = dossierOf({ ...refused, rejectedAt: null }, [], x, TODAY, null)
    expect(undated.held?.body).toBe(x.say('inv.dossier.rejected.direct'))
    // An adviser core leaves unnamed: named by role only.
    const unnamed = dossierOf(refused, [], x, TODAY, { name: null })
    expect(unnamed.held?.body.endsWith(x.say('inv.dossier.rejected.adviser.unnamed'))).toBe(true)
  })

  it('INV-100 says since when it is in review, refused as before (D1 suite v12)', () => {
    const d = dossierOf(inReview, [], x, TODAY, adviser)
    expect(d.summary).toBe(
      `En revue chez 1vest depuis le\u00a0${x.day(inReview.submittedAt ?? '')}.`,
    )
    expect(dossierOf({ ...inReview, submittedAt: null }, [], x, TODAY, adviser).summary).toBe(
      'En revue chez 1vest.',
    )
    expect(dossierOf(refused, [], x, TODAY, adviser).summary.startsWith('Non validé')).toBe(true)
  })

  it('a file approved or in its update is not held', () => {
    for (const status of ['approved', 'update_due', 'restricted'])
      expect(dossierOf({ ...FILE, status }, [], x, TODAY, adviser).held).toBe(null)
  })
})

// #934: what 1vest asks on the file, on INV-101 (D1 suite v11 `DossierDemande`).
describe('#934 what 1vest asks on the file', () => {
  const requirement = (over: Partial<InvestorFile['requirements'][number]> = {}) => ({
    id: 'p-1',
    investorFileId: 'file-1',
    subscriptionId: null,
    kind: 'proof_of_address',
    addresseeRole: 'investor',
    status: 'requested',
    rejectionReason: null,
    expiresOn: null,
    documentId: null,
    createdAt: '2026-12-02T09:00:00Z',
    updatedAt: '2026-12-02T09:00:00Z',
    ...over,
  })
  const request = (over: Partial<InvestorFile['requests'][number]> = {}) => ({
    id: 'r-1',
    subscriptionId: null,
    requirementId: 'p-1',
    investorFileId: 'file-1',
    templateKey: null,
    subject: 'proof_of_address',
    addresseeUserId: 'u-1',
    addresseeRole: 'investor',
    dueOn: '2026-12-09',
    status: 'open' as const,
    answeredAt: null,
    createdAt: '2026-12-02T10:12:00Z',
    ...over,
  })
  const asked = {
    ...FILE,
    status: 'info_requested',
    approvedAt: null,
    requests: [request()],
    requirements: [requirement()],
  }

  it('an item asked during the review: the facts say since when, and by when', () => {
    const d = dossierOf(asked, [], x, TODAY)
    expect(d.facts.map((f) => [f.label, flat(f.value), f.small && flat(f.small)])).toEqual([
      ['Votre dossier', 'Un élément vous est demandé', 'depuis le 02/12/2026'],
      ['Dernière confirmation', '12/03/2026', 'par vous, à l’envoi de votre dossier'],
      ['Réponse attendue', 'Avant le 09/12/2026', 'la revue reprend dès votre réponse'],
    ])
    // No banner of the review: the ask's says it.
    expect(d.held).toBe(null)
    expect(d.asks.map((a) => [a.id, a.title, a.go?.href])).toEqual([
      ['r-1', 'Un élément vous est demandé', '/profil/dossier/demandes/r-1'],
    ])
  })

  it('the block asked keeps « Répondre »; the others are in review, with nothing', () => {
    const d = dossierOf(asked, [], x, TODAY)
    const contact = card(d, 'c-contact')
    expect(contact.status).toEqual({ tone: 'warning', label: 'Demandé' })
    expect(contact.ask).toEqual({
      // The frame names the piece (v11 `DossierDemande`).
      text: 'Un justificatif de domicile vous est demandé',
      icon: 'mail',
      href: '/profil/dossier/demandes/r-1',
      label: 'Répondre',
      variant: 'secondary',
    })
    expect(contact.doneText).toBe(contact.ask?.text)
    for (const c of d.cards.filter((c) => c.id !== 'c-contact')) {
      expect(c.status.label).toBe('En revue')
      expect(c.ask).toBe(undefined)
    }
  })

  it('asked of her adviser alone: in review, as it is, nothing asked of her', () => {
    const d = dossierOf(
      { ...asked, requests: [request({ addresseeRole: 'adviser' })], requirements: [] },
      [],
      x,
      TODAY,
    )
    expect(d.asks).toEqual([])
    expect(d.held?.kind).toBe('review')
    expect(d.facts[0]?.value).toBe('En revue par 1vest')
  })

  it('a piece asked with no request: since when it is asked, no date to answer by', () => {
    const d = dossierOf({ ...asked, requests: [] }, [], x, TODAY)
    expect(d.facts.map((f) => [f.label, f.small && flat(f.small)])[0]).toEqual([
      'Votre dossier',
      'depuis le 02/12/2026',
    ])
    expect(d.facts.some((f) => f.label === 'Réponse attendue')).toBe(false)
  })

  it('#985 every ask said sent by e-mail: in review, her answer, what 1vest does', () => {
    const d = dossierOf(
      { ...asked, requests: [request({ sentByEmailAt: '2026-12-04T08:00:00Z' })] },
      [],
      x,
      TODAY,
    )
    expect(d.facts.map((f) => [f.label, flat(f.value), f.small && flat(f.small)])).toEqual([
      ['Votre dossier', 'En revue par 1vest', 'un élément demandé le 02/12/2026'],
      ['Votre réponse', 'Envoyée par e-mail', 'indiqué par vous le 04/12/2026'],
      ['Ensuite', '1vest la joint', 'la revue reprend ensuite'],
    ])
    // Its card: « Envoyé par e-mail », neutral, « Voir la demande » in the back.
    const contact = card(d, 'c-contact')
    expect(contact.status).toEqual({ tone: 'info', label: 'Envoyé par e-mail' })
    expect(contact.ask).toEqual({
      text: 'Justificatif de domicile envoyé par e-mail le 04/12/2026',
      icon: 'mail',
      href: '/profil/dossier/demandes/r-1',
      label: 'Voir la demande',
      variant: 'tertiary',
    })
    // INV-101's banner is neutral, its link second.
    expect(d.asks.map((a) => [a.tone, a.title, a.go?.variant])).toEqual([
      ['info', 'Vous avez envoyé le document par e-mail', 'secondary'],
    ])
  })

  it('#985 one ask sent, another still owed: the date to answer by stays, of the other', () => {
    const d = dossierOf(
      {
        ...asked,
        requests: [
          request({ sentByEmailAt: '2026-12-04T08:00:00Z', dueOn: '2026-12-08' }),
          request({
            id: 'r-2',
            requirementId: null,
            subject: 'Votre versement',
            createdAt: '2026-12-03T10:00:00Z',
          }),
        ],
      },
      [],
      x,
      TODAY,
    )
    expect(d.facts[0]?.value).toBe('Un élément vous est demandé')
    expect(flat(d.facts.find((f) => f.label === 'Réponse attendue')?.value ?? '')).toBe(
      'Avant le 09/12/2026',
    )
    expect(d.facts.some((f) => f.label === 'Votre réponse')).toBe(false)
  })

  it('two asks on one block: the oldest on its card, the other keeps its banner’s button', () => {
    const d = dossierOf(
      {
        ...FILE,
        requirements: [
          requirement({
            id: 'p-b',
            kind: 'second_identity_document',
            status: 'rejected',
            updatedAt: '2026-12-03T09:00:00Z',
          }),
          requirement({ id: 'p-a', kind: 'identity_document', status: 'rejected' }),
        ],
      },
      [],
      x,
      TODAY,
    )
    expect(card(d, 'c-identity').ask?.href).toBe('/profil/dossier/demandes/p-a')
    expect(d.asks.map((a) => [a.id, a.go?.href ?? null])).toEqual([
      ['p-a', null],
      ['p-b', '/profil/dossier/demandes/p-b'],
    ])
  })

  it('a newer piece refused over an older question on one block: the card is the question’s alone', () => {
    const d = dossierOf(
      {
        ...asked,
        requests: [request({ requirementId: 'p-old', createdAt: '2026-12-01T09:00:00Z' })],
        requirements: [
          requirement({ id: 'p-old', kind: 'identity_document', status: 'requested' }),
          requirement({
            id: 'p-new',
            kind: 'identity_document',
            status: 'rejected',
            updatedAt: '2026-12-03T09:00:00Z',
          }),
        ],
      },
      [],
      x,
      TODAY,
    )
    const identity = card(d, 'c-identity')
    expect(identity.status.label).toBe('Demandé')
    // No « Refusée le … » under the question's badge.
    expect(identity.items.some((i) => i.from?.tone === 'error')).toBe(false)
  })

  it('in review, a piece to provide: its banner says the rest is not modified meanwhile', () => {
    const d = dossierOf(
      { ...FILE, status: 'in_review', approvedAt: null, requirements: [requirement()] },
      [],
      x,
      TODAY,
    )
    expect(flat(d.asks[0]?.body ?? '').endsWith('ne se modifie pas pendant la revue.')).toBe(true)
  })

  it('a refused piece asked again of her adviser: not hers, in review as it is', () => {
    const d = dossierOf(
      {
        ...asked,
        requests: [request({ addresseeRole: 'adviser' })],
        requirements: [requirement({ status: 'rejected' })],
      },
      [],
      x,
      TODAY,
    )
    expect(d.asks).toEqual([])
    expect(d.held?.kind).toBe('review')
  })

  it('her answer sent, the review resumed: « Votre réponse est envoyée »', () => {
    const d = dossierOf(
      {
        ...asked,
        status: 'in_review',
        submittedAt: '2026-12-01T09:30:00Z',
        requests: [request({ status: 'answered', answeredAt: '2026-12-04T08:00:00Z' })],
        requirements: [],
      },
      [],
      x,
      TODAY,
    )
    expect([d.held?.kind, d.held?.title]).toEqual(['answered', 'Votre réponse est envoyée'])
    expect(flat(d.held?.body ?? '').startsWith('Envoyée le 04/12/2026.')).toBe(true)
    expect(flat(d.held?.body ?? '').endsWith('Vous êtes prévenue du résultat.')).toBe(true)
    // An answer of an earlier review: the review's banner.
    const before = dossierOf(
      {
        ...asked,
        status: 'in_review',
        submittedAt: '2026-12-05T09:30:00Z',
        requests: [request({ status: 'answered', answeredAt: '2026-12-04T08:00:00Z' })],
        requirements: [],
      },
      [],
      x,
      TODAY,
    )
    expect(before.held?.kind).toBe('review')
    // Approved since, then reviewed again with no new submission: not this review's answer.
    const approvedSince = dossierOf(
      {
        ...asked,
        status: 'in_review',
        submittedAt: '2026-12-01T09:30:00Z',
        approvedAt: '2026-12-05T10:00:00Z',
        requests: [request({ status: 'answered', answeredAt: '2026-12-04T08:00:00Z' })],
        requirements: [],
      },
      [],
      x,
      TODAY,
    )
    expect(approvedSince.held?.kind).toBe('review')
  })

  it('an item asked with her update open, not sent: INV-106 stays hers, the file not held', () => {
    const open = { since: '2026-12-01', change: null, answerBy: null, sentAt: null }
    const d = dossierOf({ ...asked, update: open }, [], x, TODAY)
    expect(d.held).toBe(null)
  })

  it('« Tout est exact » is not offered over a block 1vest asks on', () => {
    const d = dossierOf(
      { ...FILE, requirements: [requirement({ kind: 'identity_document', status: 'rejected' })] },
      [],
      x,
      TODAY,
    )
    expect(canConfirmAll(d.cards)).toBe(false)
    expect(canConfirmAll(dossierOf(FILE, [], x, TODAY).cards)).toBe(true)
    // Not even on a card that would pass otherwise: entered, checked, or up to date.
    const ask: DossierCard['ask'] = {
      text: '',
      icon: 'mail',
      href: '/x',
      label: '',
      variant: 'primary',
    }
    const success = { tone: 'success' as const, label: '' }
    expect(canConfirmAll([{ status: success, ask }])).toBe(false)
    expect(canConfirmAll([{ status: success, entered: { blockId: 'b' }, ask }])).toBe(false)
    expect(canConfirmAll([{ status: success, checking: true, ask }])).toBe(false)
  })

  it('a question on the file as a whole: the banner alone', () => {
    const d = dossierOf(
      {
        ...asked,
        requests: [request({ requirementId: null, subject: 'Votre versement' })],
        requirements: [],
      },
      [],
      x,
      TODAY,
    )
    expect(d.cards.some((c) => c.ask)).toBe(false)
    expect(d.asks.length).toBe(1)
  })

  it('a piece refused on an approved file: « À remplacer », its reason on its line, its button', () => {
    const d = dossierOf(
      {
        ...FILE,
        requirements: [
          requirement({
            kind: 'identity_document',
            status: 'rejected',
            rejectionReason: 'la photo est illisible',
          }),
        ],
      },
      [],
      x,
      TODAY,
    )
    const identity = card(d, 'c-identity')
    expect(identity.status).toEqual({ tone: 'error', label: 'À remplacer' })
    const line = identity.items.at(-1)?.from
    expect([line?.icon, line?.tone, line?.text && flat(line.text as string)]).toEqual([
      'error',
      'error',
      'Refusée le 02/12/2026 : la photo est illisible',
    ])
    expect(identity.doneText).toBe('1vest vous demande une nouvelle photo de la pièce')
    expect([identity.ask?.label, identity.ask?.variant, identity.ask?.icon]).toEqual([
      'Envoyer une nouvelle pièce',
      'primary',
      'info',
    ])
    // The file stays approved: the other blocks keep their state.
    expect(card(d, 'c-contact').status.label).toBe('À jour')
    expect(d.asks.map((a) => [a.title, a.go])).toEqual([['Une pièce est à remplacer', null]])
  })

  it('a piece to provide on an approved file: its banner, the blocks as they are', () => {
    const d = dossierOf(
      { ...FILE, requirements: [requirement({ kind: 'wealth_origin_evidence' })] },
      [],
      x,
      TODAY,
    )
    expect(d.asks.map((a) => [a.title, a.go?.label])).toEqual([
      ['Une pièce est à fournir', 'Fournir la pièce'],
    ])
    expect(d.cards.some((c) => c.ask)).toBe(false)
    expect(card(d, 'c-situation').status.label).toBe('À jour')
  })
})
