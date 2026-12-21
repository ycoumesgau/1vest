import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import type { EntityRecord, EntityRecordPerson } from '../../../../lib/entity-record'

// BO-33 « Fiche entité » (D3 v92, v226): the words its head, its ownership and its people say.
vi.mock('@1vest/portal/server', () => ({ callCore: vi.fn(), caller: vi.fn() }))

const { formatsOf } = await import('../../../../lib/formats')
const {
  EntityHead,
  EntitySummary,
  delegationSub,
  fileFact,
  pendingWhat,
  personCells,
  regulatedSub,
} = await import('./entity')

const w = formatsOf('fr') as unknown as Parameters<typeof fileFact>[1]
const at = '2026-11-06T10:00:00.000Z'
/** `Intl` writes « 48 % » with a narrow no-break space: compared as a plain one. */
const flat = <T>(v: T): T => JSON.parse(JSON.stringify(v).replace(/[\u00a0\u202f]/g, ' '))

const record = (over: Partial<EntityRecord> = {}): EntityRecord => ({
  holder: {
    id: 'h',
    name: 'Corbélie Participations SAS',
    legalForm: 'SAS',
    seat: { city: 'Lyon', country: 'FR' },
    channel: 'institutional',
    group: { id: 'g', name: 'Groupe Montclar' },
    contact: { name: 'Grégoire A.' },
    household: null,
    signature: { rule: 'two_of_n', limit: null, delegate: null },
    regulated: null,
    category: null,
  },
  file: { id: 'f', status: 'approved', since: at, by: 'Isabelle K.', nextReviewAt: null, asked: 0 },
  screening: { state: 'clear', at },
  identity: {
    source: 'register',
    consultedAt: at,
    registrationNumber: null,
    legalName: null,
    legalForm: null,
    seat: null,
    shareCapital: null,
    officers: [],
    beneficialOwners: [],
  },
  ownership: { state: 'empty' },
  people: [],
  ...over,
})

const head = (r: EntityRecord, groupHref: (id: string) => string | null = () => null) =>
  renderToStaticMarkup(createElement(EntityHead, { record: r, w, groupHref }))

describe('BO-33 « Fiche entité »', () => {
  it('says where the file stands and who has it (v226 1)', () => {
    const file = record().file as NonNullable<EntityRecord['file']>
    expect(fileFact(file, w)).toEqual({
      value: 'Validé le 06/11/2026',
      sub: 'Par Isabelle K., conformité',
    })
    expect(fileFact({ ...file, status: 'info_requested', asked: 2 }, w).sub).toBe(
      '2 éléments demandés à l’équipe',
    )
    expect(fileFact(null, w).value).toBe('Pas encore de dossier')
  })

  it('reads a late review in place of its date, and a match only as compliance may', () => {
    const late = head(
      record({
        file: {
          id: 'f',
          status: 'approved',
          since: at,
          by: null,
          nextReviewAt: '2026-01-02T00:00:00.000Z',
          asked: 0,
        },
        screening: { state: 'review', at, hits: null, first: null },
      }),
    )
    expect(late.includes('En retard depuis le 02/01/2026')).toBe(true)
    expect(late.includes('En cours de revue par la conformité')).toBe(true)
    expect(late.includes('correspondance')).toBe(false)
    const compliance = head(record({ screening: { state: 'review', at, hits: 1, first: 'x' } }))
    expect(compliance.includes('1 correspondance à revoir')).toBe(true)
    expect(compliance.includes('/conformite/correspondances/x?dossier=f')).toBe(true)
  })

  it('links the group only once its page exists', () => {
    expect(head(record()).includes('href=')).toBe(false)
    expect(
      head(record(), (id) => `/investisseurs/groupes/${id}`).includes('/investisseurs/groupes/g'),
    ).toBe(true)
  })

  it('counts what waits for compliance in words (v226 1)', () => {
    expect(pendingWhat(2, 1, w.say)).toBe('2 liens proposés et 1 déclaré par le client')
    expect(pendingWhat(0, 1, w.say)).toBe('1 lien déclaré par le client')
    expect(pendingWhat(1, 0, w.say)).toBe('1 lien proposé')
  })

  it('names a person’s link, access and powers (v92 « Personnes et rôles »)', () => {
    const p: EntityRecordPerson = {
      personId: 'p',
      name: 'Aurélie Montclar',
      civility: 'Mme',
      functions: ['chief_executive'],
      position: null,
      representative: true,
      owner: { shareBp: 4800, via: null },
      access: [
        {
          scope: 'subscription',
          reference: 'SOUS-1',
          role: 'preparer',
          endsAt: '2027-03-31T00:00:00.000Z',
        },
      ],
      powers: { validatedAt: at, document: 'Extrait Kbis' },
    }
    const cells = personCells(p, w)
    expect(flat(cells.link)).toEqual({
      value: 'Directrice générale, représentante légale',
      sub: 'Bénéficiaire effective, 48 %',
    })
    expect(cells.access[0]?.value).toBe('Une souscription, SOUS-1')
    expect(cells.access[0]?.sub).toBe('Préparateur, jusqu’au 31/03/2027')
    expect(cells.powers?.sub).toBe('Le 06/11/2026, sur Extrait Kbis')
    const owner = personCells(
      {
        ...p,
        functions: [],
        representative: false,
        civility: 'M.',
        owner: { shareBp: 3200, via: 'SC Montclar' },
        access: [],
        powers: null,
      },
      w,
    )
    expect(flat(owner.link)).toEqual({
      value: 'Bénéficiaire effectif, 32 %',
      sub: 'Par SC Montclar',
    })
    expect(owner.powers).toBe(null)
  })

  it('says the states D3 v239 adds: a draft, an update due, a delegation, block 5', () => {
    const file = (status: string) => ({
      id: 'f',
      status,
      since: at,
      by: null,
      nextReviewAt: at,
      asked: 0,
    })
    expect(fileFact(file('draft'), w)).toEqual({
      value: 'En préparation depuis le 06/11/2026',
      sub: 'Par l’équipe de l’entité. La revue commence à son envoi',
    })
    const due = head(record({ file: file('update_due') }))
    expect(due.includes('À mettre à jour depuis le 06/11/2026')).toBe(true)
    expect(due.includes('Atteinte : la mise à jour est demandée')).toBe(true)
    expect(due.includes('En retard')).toBe(false)
    const sig = (delegate: string | null) =>
      flat(
        head(
          record({
            holder: {
              ...record().holder,
              signature: { rule: 'delegation', limit: 100_000_000, delegate },
            },
          }),
        ),
      )
    expect(sig('Lucas Ferrandi').includes('Lucas Ferrandi, seul jusqu’à 1 000 000 €')).toBe(true)
    expect(sig(null).includes('Seul jusqu’à 1 000 000 €. Délégataire pas encore accepté')).toBe(
      true,
    )
    const reg = { value: 'aif', at, by: null }
    expect(regulatedSub({ ...reg, decision: 'confirmed' }, w)).toBe('Confirmé le 06/11/2026')
    expect(regulatedSub({ ...reg, decision: 'confirmed', by: 'Isabelle K.' }, w)).toBe(
      'Confirmé le 06/11/2026 par Isabelle K., conformité',
    )
    expect(regulatedSub({ ...reg, decision: 'not_retained' }, w)).toBe(
      'Déclaré par l’entité : Fonds d’investissement alternatif (FIA). Non retenu le 06/11/2026 : elle est traitée comme une société non régulée',
    )
  })

  it('to sales and admin: the declared head, no powers column, who reads the rest (v239 7)', () => {
    const r = record({
      file: { id: 'f', status: 'approved', since: null, by: null, nextReviewAt: null, asked: 0 },
      screening: null,
      ownership: { state: 'hidden' },
      holder: { ...record().holder, signature: null },
    })
    const h = head(r)
    expect(h.includes('Déclaré')).toBe(true)
    expect(h.includes('>Dossier<')).toBe(false)
    expect(h.includes('Signature')).toBe(false)
    const summary = renderToStaticMarkup(
      createElement(EntitySummary, { record: r, w, compliance: false }),
    )
    expect(summary.includes('Pouvoirs')).toBe(false)
    expect(summary.includes('Fonction déclarée')).toBe(true)
    expect(summary.includes('se lisent par la conformité et le middle office')).toBe(true)
    expect(summary.includes('Personne pour l’instant')).toBe(true)
  })
})

describe('BO-33 values that may be missing (D3 v239 3 and 4)', () => {
  it('says a delegation with no limit or no delegate, and a status not retained with no date', () => {
    expect(
      delegationSub({ rule: 'delegation', limit: null, delegate: 'Élodie Marchetti' }, w),
    ).toBe('Élodie Marchetti, seul')
    expect(delegationSub({ rule: 'delegation', limit: null, delegate: null }, w)).toBe(
      'Délégataire pas encore accepté',
    )
    const undated = regulatedSub({ value: 'aif', decision: 'not_retained', by: null, at: null }, w)
    expect(undated.includes('Non retenu :')).toBe(true)
  })
})
