// PAR-31 by a company of the client (D2 v211 `PAR-31-etats`): what the banner, step 1's card and
// its note say of the company, its signatory and its beneficial owners.
import { describe, expect, it } from 'vitest'
import {
  type CompanyParty,
  companySendable,
  companySendProps,
  ownersText,
  partyFileText,
  signerNote,
  signerText,
  subscriberCard,
  subscriberMeta,
  subscriberText,
} from './subscriber-text'

const party = (over: Partial<CompanyParty> = {}): CompanyParty => ({
  holderId: 'co1',
  company: 'Rouvière Participations SAS',
  kind: 'family_holding',
  registration: '000000074',
  signer: { personId: 'p1', name: 'Étienne Rouvière', female: false, office: 'president' },
  owners: [{ name: 'Étienne Rouvière', shareBp: 10_000 }],
  ...over,
})
const plain = (s: string | null) => s?.replace(/\s/g, ' ')

describe('the banner of an order by a company', () => {
  it('names the company, its kind and its fictitious SIREN', () => {
    expect(plain(subscriberText(party(), 'fr'))).toBe(
      'Rouvière Participations SAS, holding patrimoniale · SIREN 000 000 074 (fictif)',
    )
    expect(subscriberText(party({ kind: null, registration: null }), 'fr')).toBe(
      'Rouvière Participations SAS',
    )
  })

  it('names the signatory with their office, in their gender; a signatory by name alone', () => {
    expect(signerText(party(), 'fr')).toBe('Étienne Rouvière, président')
    const anne = party({
      signer: { personId: 'p2', name: 'Anne Santerre', female: true, office: 'president' },
    })
    expect(signerText(anne, 'fr')).toBe('Anne Santerre, présidente')
    const signatory = party({
      signer: { personId: 'p2', name: 'Anne Santerre', female: true, office: null },
    })
    expect(signerText(signatory, 'fr')).toBe('Anne Santerre')
    expect(signerText(party({ signer: null }), 'fr')).toBeNull()
  })

  it('says one beneficial owner or several, with their share when known', () => {
    const one = ownersText(party(), 'fr')
    expect(one.label).toBe('Bénéficiaire effectif')
    expect(plain(one.value)).toBe('Étienne Rouvière, 100 %')
    const two = ownersText(
      party({
        owners: [
          { name: 'Étienne Rouvière', shareBp: 6_000 },
          { name: 'Iris Rouvière', shareBp: null },
        ],
      }),
      'fr',
    )
    expect(two.label).toBe('Bénéficiaires effectifs')
    expect(plain(two.value)).toBe('Étienne Rouvière, 60 % ; Iris Rouvière')
    expect(ownersText(party({ owners: [] }), 'fr').value).toBe(
      'À déclarer dans le dossier de la société',
    )
  })
})

describe('the company’s card at step 1', () => {
  it('reads its kind, its signatory and its file', () => {
    expect(plain(subscriberMeta(party(), 'Dossier validé', null, 'fr'))).toBe(
      'Holding patrimoniale · signataire Étienne Rouvière, président · dossier validé',
    )
  })

  it('says why it cannot subscribe now in place of its file', () => {
    expect(plain(subscriberMeta(party(), 'Dossier validé', { restrictedAt: null }, 'fr'))).toBe(
      'Holding patrimoniale · signataire Étienne Rouvière, président · opérations restreintes tant que la revue du dossier n’est pas faite',
    )
    expect(
      plain(subscriberMeta(party({ kind: null }), 'x', { rejectedOn: '2026-11-28' }, 'fr')),
    ).toBe('Signataire Étienne Rouvière, président · dossier refusé par 1vest le 28/11/2026')
  })

  it('says who will read and sign, in their gender', () => {
    expect(plain(signerNote(party(), 'fr'))).toBe(
      'Étienne Rouvière signe pour Rouvière Participations SAS : c’est lui qui lira les documents et signera ; le bulletin et les rappels lui sont adressés.',
    )
    const anne = party({
      company: 'Alcyon Invest SAS',
      signer: { personId: 'p2', name: 'Anne Santerre', female: true, office: 'president' },
    })
    expect(signerNote(anne, 'fr')).toContain('c’est elle qui lira')
    expect(signerNote(party({ signer: null }), 'fr')).toBeNull()
  })
})

describe('whether a company’s order can be sent to its signatory (#1245)', () => {
  it('a household’s company always; a company the firm prepared once 1vest validated it', () => {
    expect(
      [null, 'draft', 'submitted', 'in_review', 'approved', 'update_due'].map((s) =>
        companySendable(party({ firmFile: true }), s),
      ),
    ).toEqual([false, false, false, false, true, true])
    expect(companySendable(party(), 'draft')).toBe(true)
  })
})

describe('PAR-31 step 3 for a company: what the page gives the form (#1245)', () => {
  const held = (p: CompanyParty, status: string) =>
    companySendProps(p, { status, sentToHolderAt: '2026-11-28' }, 'fr')?.held ?? null
  it('holds a firm’s company until 1vest validated its file, never a household’s', () => {
    expect(held(party({ firmFile: true }), 'draft')).toBe(
      'Vous pourrez l’envoyer à Étienne Rouvière une fois le dossier de Rouvière Participations SAS validé par 1vest. La souscription reste enregistrée en attendant.',
    )
    expect(held(party({ firmFile: true }), 'approved')).toBeNull()
    expect(held(party(), 'draft')).toBeNull()
    expect(companySendProps(party({ firmFile: true }), null, 'fr')?.held).not.toBeNull()
  })

  it('puts a file never sent first, « À vous », and holds the send for it (D2 v215 15)', () => {
    const props = companySendProps(
      party({ firmFile: true }),
      { status: 'draft', sentToHolderAt: null },
      'fr',
      { step: 4, savedAt: '2026-12-14T09:00:00Z', href: '/clients/c/societe/co1/fiscalite' },
    )
    expect(props?.unsent).toEqual({
      meta: 'Étape 4 sur 6 · enregistré le 14/12/2026',
      href: '/clients/c/societe/co1/fiscalite',
    })
    expect(props?.held).toBe('Envoyez d’abord le dossier de la société.')
    expect(props?.done).toBeNull()
  })

  it('keeps a validated file’s two lines « Fait », dated, by whom', () => {
    const props = companySendProps(
      party({ firmFile: true }),
      {
        status: 'approved',
        submittedAt: '2026-11-30T10:00:00Z',
        approvedAt: '2026-12-03T10:00:00Z',
      },
      'fr',
    )
    expect(props?.done).toEqual({
      confirmed: 'Par Étienne Rouvière, le 30/11/2026',
      validated: 'Par 1vest, le 03/12/2026',
    })
    expect(props?.unsent).toBeNull()
    expect(props?.held).toBeNull()
  })

  it('keeps them « Fait » for a household’s company too, its file validated', () => {
    const props = companySendProps(
      party(),
      { status: 'approved', submittedAt: '2026-11-30T10:00:00Z', approvedAt: null },
      'fr',
    )
    expect(props?.done).toEqual({
      confirmed: 'Par Étienne Rouvière, le 30/11/2026',
      validated: null,
    })
  })

  it('is null for a person or a company with no one to sign', () => {
    expect(companySendProps(null, null, 'fr')).toBeNull()
    expect(companySendProps(party({ signer: null }), null, 'fr')).toBeNull()
  })
})

describe('the company’s card at step 1, as D2 v215 draws it (PAR-22-societe-cas 14)', () => {
  const choice = (over: Partial<Parameters<typeof subscriberCard>[0]> = {}) => ({
    company: party({ firmFile: true }),
    file: { status: 'approved' },
    sentToHolderAt: null,
    held: null,
    ...over,
  })
  it('greys a company with no signatory and links its step 3', () => {
    const card = subscriberCard(
      choice({
        company: party({ company: 'Alcyon Invest SAS', kind: 'family_holding', signer: null }),
      }),
      'Dossier validé',
      'fr',
    )
    expect(card.disabled).toBe(true)
    expect(plain(card.meta)).toBe(
      'Holding patrimoniale · signataire à désigner dans le dossier de la société',
    )
    expect(plain(card.complete)).toBe('Compléter le dossier d’Alcyon Invest SAS')
  })

  it('lets a draft sent to its representative be chosen, said « à confirmer »', () => {
    const card = subscriberCard(
      choice({ file: { status: 'draft' }, sentToHolderAt: '2026-11-28' }),
      'Dossier à compléter',
      'fr',
    )
    expect(card.disabled).toBe(false)
    expect(plain(card.meta)).toBe(
      'Holding patrimoniale · signataire Étienne Rouvière, président · dossier chez Étienne Rouvière, à confirmer : la souscription peut se préparer en parallèle',
    )
  })

  it('greys a company with an American person, « traitée avec l’équipe de 1vest »', () => {
    const card = subscriberCard(choice({ company: party({ firmFile: true, us: true }) }), 'x', 'fr')
    expect(card.disabled).toBe(true)
    expect(plain(card.meta)).toBe(
      'Holding patrimoniale · signataire Étienne Rouvière, président · traitée avec l’équipe de 1vest',
    )
  })

  it('greys a restricted or refused company, whatever else it is', () => {
    const card = subscriberCard(choice({ held: { restrictedAt: '2026-12-01' } }), 'x', 'fr')
    expect(card.disabled).toBe(true)
    expect(card.complete).toBeNull()
  })

  it('elides « de » before a vowel only', () => {
    const none = (company: string) =>
      plain(
        subscriberCard(choice({ company: party({ company, signer: null }) }), '', 'fr').complete,
      )
    expect(none('Rouvière Participations SAS')).toBe(
      'Compléter le dossier de Rouvière Participations SAS',
    )
    expect(none('Alcyon Invest SAS')).toBe('Compléter le dossier d’Alcyon Invest SAS')
  })
})

describe('the cards and the banner on a phone, as D2 v215 draws them (PAR-22-societe-cas 17)', () => {
  const choice = (over: Partial<Parameters<typeof subscriberCard>[0]> = {}) => ({
    company: party({ firmFile: true }),
    file: { status: 'draft' },
    sentToHolderAt: '2026-11-28',
    held: null,
    ...over,
  })
  it('shortens a card’s line: « dossier chez lui », « Signataire à désigner »', () => {
    expect(plain(subscriberCard(choice(), 'x', 'fr').short)).toBe(
      'Holding · signataire Étienne Rouvière · dossier chez lui, à confirmer',
    )
    const anne = party({
      firmFile: true,
      signer: { personId: 'p2', name: 'Anne Santerre', female: true, office: 'president' },
    })
    expect(plain(subscriberCard(choice({ company: anne }), 'x', 'fr').short)).toBe(
      'Holding · signataire Anne Santerre · dossier chez elle, à confirmer',
    )
    expect(
      subscriberCard(
        choice({ company: party({ company: 'Alcyon Invest SAS', signer: null }) }),
        '',
        'fr',
      ).short,
    ).toBe('Signataire à désigner')
  })

  it('repeats in the banner a file waiting on its representative (14), and nothing else', () => {
    expect(plain(partyFileText(choice(), 'fr'))).toBe('Chez Étienne Rouvière, à confirmer')
    expect(partyFileText(choice({ sentToHolderAt: null }), 'fr')).toBeNull()
    expect(partyFileText(choice({ company: party() }), 'fr')).toBeNull()
  })

  it('names the subscriber without its SIREN where the frame does (16)', () => {
    expect(subscriberText(party(), 'fr', { siren: false })).toBe(
      'Rouvière Participations SAS, holding patrimoniale',
    )
  })
})
