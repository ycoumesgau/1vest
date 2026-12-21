import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'

// BO-41 on the proof of a new tax residence the adviser joined (D3 v196
// `BO-41-mise-a-jour-justificatif-etats`): `core` and the actions stood in for.
vi.mock('@1vest/portal/server', () => ({ callCore: vi.fn(), caller: vi.fn() }))
vi.mock('../../../actions', () => ({ requirementAction: vi.fn(), fileAction: vi.fn() }))

const { formatsOf } = await import('../../../../../lib/formats')
const { UpdateChanges } = await import('./update-parts')
const { showsChanges } = await import('../../../../../lib/update-review')

type Props = Parameters<typeof UpdateChanges>[0]
const w = {
  ...formatsOf('fr'),
  me: { user: { id: 'u-isabelle' }, staffRoles: ['compliance'] },
} as unknown as Props['w']
const names = new Map([['u-julien', { name: 'Julien Abadie', role: 'adviser' }]])

const FIELDS = {
  type: 'residence_certificate',
  country: 'BE',
  name: 'Albane Ravier',
  date: '2026-11-14',
}
const proof = (over: Record<string, unknown> = {}) => ({
  documentId: 'd-res',
  title: 'attestation-residence-ravier.pdf',
  pages: 1,
  source: 'meeting',
  receivedOn: '2026-12-02',
  joinedAt: '2026-12-02T13:05:00Z',
  fields: FIELDS,
  marks: { type: 'read', country: 'read', name: 'read', date: 'read' },
  read: FIELDS,
  declared: 'BE',
  matches: true,
  knowingly: false,
  by: { name: 'Julien Abadie', firm: 'Hélianthe Patrimoine' },
  ...over,
})
const tax = (over: Record<string, unknown>) => ({
  id: 'tax_residence',
  kind: 'tax_residence',
  version: 3,
  validUntil: null,
  status: 'pending_validation',
  source: 'holder',
  enteredBy: null,
  enteredByName: null,
  confirmedByHolderAt: '2026-12-03T09:12:00Z',
  validatedAt: null,
  createdAt: '2026-12-03T09:12:00Z',
  data: { residences: [{ country: 'BE' }], usPerson: false, selfCertification: true },
  previous: { residences: [{ country: 'FR' }], usPerson: false, selfCertification: true },
  ...over,
})
/**
 * Her block as `core` serves it once she declares (`reopenTax`): a new version with the
 * certification due, `up_to_date` and never validated, its previous version beside it.
 */
const reopened = () =>
  tax({
    status: 'up_to_date',
    confirmedByHolderAt: null,
    createdAt: '2026-11-19T09:00:00Z',
    data: { residences: [{ country: 'FR' }], usPerson: false, certificationDue: true },
    previous: { residences: [{ country: 'FR' }], usPerson: false, selfCertification: true },
    changedKeys: ['certificationDue'],
  })
const file = (over: Record<string, unknown> = {}) =>
  ({
    id: 'f-1',
    status: 'update_due',
    vigilanceLevel: 'standard',
    approvedAt: '2023-06-21T10:00:00Z',
    nextReviewAt: '2027-03-14',
    escalationState: 'none',
    updatedAt: '2026-12-03T10:00:00Z',
    screening: [],
    requests: [],
    requirements: [],
    blocks: [reopened()],
    update: {
      since: '2026-11-19T09:00:00Z',
      change: {
        kind: 'country',
        residenceCountry: 'BE',
        previousCountry: 'FR',
        declaredOn: '2026-11-19',
      },
      answerBy: null,
      sentAt: null,
      approvedAt: '2023-06-21T10:00:00Z',
    },
    residenceProof: proof(),
    reminded: { at: '2026-12-02T13:05:00Z', side: 'partner' },
    ...over,
  }) as unknown as Props['file']

/** Signed and sent: in review, as `core` serves it once she sends (states 2 and 3). */
const signed = {
  status: 'in_review',
  update: {
    ...(file() as unknown as { update: object }).update,
    sentAt: '2026-12-03T09:12:00Z',
  },
}

const text = (html: string) =>
  html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#x27;|’/g, "'")
    .replace(/&#x2F;/g, '/')
    .replace(/&quot;/g, '"')
    .replace(/ /g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
/** As compliance reads it: deciding on an update in review, asking on one due or in review. */
const changes = (f: Props['file'], canDecide = true, canAsk = true) =>
  renderToStaticMarkup(
    createElement(UpdateChanges, {
      file: f,
      name: 'Albane Ravier',
      she: true,
      here: '/conformite/dossiers/f-1?onglet=changements',
      canDecide,
      canAsk,
      compliance: true,
      piecesHref: '/conformite/dossiers/f-1?onglet=pieces',
      names,
      w,
    }),
  )

describe('the proof of a new tax residence the adviser joined', () => {
  it('reads beside her declaration while she has not signed (state 1)', () => {
    // Her update is due and not sent: `core` refuses to send it before her signature.
    const due = file({ status: 'update_due' })
    expect(showsChanges(due)).toBe(true)
    expect(showsChanges(file({ status: 'update_due', update: null }))).toBe(false)
    const html = changes(due, false)
    const said = text(html)
    expect(said).toContain('Chez la cliente')
    expect(said).toContain('Changement déclaré')
    expect(said).toContain('Résidence fiscale en Belgique, déclarée le 19/11/2026 dans son espace')
    expect(said).toContain('Signer la nouvelle auto-certification FATCA et CRS')
    expect(said).toContain('Par la cliente seule. Rappel envoyé par son conseiller le 02/12/2026.')
    // The piece, read automatically, with its origin and the day it was received.
    expect(said).toContain('Justificatif déposé par le conseiller')
    expect(said).toContain('attestation-residence-ravier.pdf')
    expect(said).toContain(
      '1 page · lue automatiquement · remise en rendez-vous, reçue le 02/12/2026',
    )
    expect(html).toContain('href="/piece/d-res"')
    // Each field with how it came, and the agreement with her declaration.
    expect(said).toContain('Type de justificatif Attestation de résidence Lu sur le justificatif')
    expect(said).toContain('Pays Belgique Lu sur le justificatif')
    expect(said).toContain('Au nom de Albane Ravier Lu sur le justificatif')
    expect(said).toContain('Date du justificatif 14/11/2026 Lu sur le justificatif')
    expect(said).toContain("Concorde avec ce qu'elle a déclaré : la Belgique.")
    expect(said).toContain(
      'Déposé par Julien Abadie, Hélianthe Patrimoine, le 02/12/2026, marqué « Saisi par le conseiller ». Il complète la déclaration ; il ne remplace pas le justificatif de domicile demandé à la cliente pour sa nouvelle adresse.',
    )
    // « Valider le bloc » waits for her signature; « Demander un élément » stays open.
    expect(said).toContain('Le bloc se valide une fois la nouvelle auto-certification signée')
    expect(html).toContain('aria-disabled="true"')
    expect(html).toContain('href="/conformite/dossiers/f-1/demande"')
    // Where compliance may not ask, « Demander un élément » is not offered.
    expect(changes(due, false, false).includes('/demande')).toBe(false)
    // Her reopened block reads as the card, never as a block « À jour » with a before and after;
    // the proof waits to be checked.
    expect(said.includes('Saisie par')).toBe(false)
    expect(said).toContain('Justificatif déposé par le conseiller À contrôler')
    expect(said).toContain('Pièces de la mise à jour 1 à contrôler')
    // Signed again (no certification due), her block carries the change: no card.
    expect(text(changes(file({ ...signed, blocks: [tax({})] }))).includes('Reste à faire')).toBe(
      false,
    )
    // Nothing of « aucun bloc modifié » while her declaration stands.
    expect(said).not.toContain('Aucun bloc')
  })

  it('reads under the block’s before and after once signed, a corrected field with what was read (state 2)', () => {
    const said = text(
      changes(
        file({
          ...signed,
          blocks: [tax({})],
          residenceProof: proof({
            fields: { ...FIELDS, date: '2026-11-14' },
            marks: { type: 'read', country: 'read', name: 'read', date: 'corrected' },
            read: { ...FIELDS, date: '2026-11-15' },
          }),
        }),
      ),
    )
    // The block's own table, then the proof's box inside the same card.
    expect(said).toContain('Pays de résidence fiscale France Belgique')
    expect(said).toContain('Justificatif déposé par le conseiller')
    expect(said).toContain(
      'Date du justificatif 14/11/2026 Corrigé par le conseiller Lu sur le justificatif : « 15/11/2026 »',
    )
    // Her declaration's card is not repeated once her block carries the change.
    expect(said).not.toContain('Résidence fiscale en Belgique, déclarée le 19/11/2026')
  })

  it('says a country read other than the one declared, on the line and in a banner (state 3)', () => {
    const said = text(
      changes(
        file({
          ...signed,
          blocks: [tax({})],
          residenceProof: proof({
            fields: { ...FIELDS, country: 'CH' },
            read: { ...FIELDS, country: 'CH' },
            matches: false,
            knowingly: true,
          }),
        }),
      ),
    )
    expect(said).toContain(
      'Le justificatif indique la Suisse ; Albane Ravier a déclaré la Belgique',
    )
    expect(said).toContain(
      "Le conseiller l'a joint en le sachant. Vérifiez la pièce : c'est sa signature qui fixe sa résidence. Si besoin, « Demander un élément ».",
    )
    expect(said).toContain('Pays Suisse Écart avec la déclaration')
    // On the country's line only.
    expect(said.split('Écart avec la déclaration').length - 1).toBe(1)
    expect(said).not.toContain('Concorde avec ce qu')
    // She declared again after the adviser joined it: the gap is hers, not the adviser's.
    const since = text(
      changes(
        file({
          ...signed,
          blocks: [tax({})],
          residenceProof: proof({ declared: 'CH', matches: false, knowingly: false }),
        }),
      ),
    )
    expect(since).toContain(
      'Le justificatif indique la Belgique ; Albane Ravier a déclaré la Suisse',
    )
    expect(since.includes('en le sachant')).toBe(false)
    expect(since).toContain("Vérifiez la pièce : c'est sa signature qui fixe sa résidence.")
  })

  it('counts the pieces left to check, and the proof until her block is validated', () => {
    const piece = (id: string, status: string) => ({
      id,
      investorFileId: 'f-1',
      subscriptionId: null,
      kind: 'proof_of_address',
      status,
      rejectionReason: null,
      waivedReason: null,
      expiresOn: null,
      documentId: `d-${id}`,
      decidedAt: null,
      createdAt: '2026-11-20T09:00:00Z',
      piece: { addedAt: '2026-11-20T09:00:00Z', addedBy: 'investor' },
    })
    const sent = (over: Record<string, unknown>) =>
      file({
        update: {
          ...(file() as unknown as { update: object }).update,
          sentAt: '2026-12-03T09:12:00Z',
        },
        requirements: [piece('a', 'received'), piece('b', 'in_review'), piece('c', 'accepted')],
        ...over,
      })
    expect(text(changes(sent({ blocks: [tax({})] })))).toContain(
      'Pièces de la mise à jour 3 à contrôler',
    )
    const validated = tax({ status: 'up_to_date', validatedAt: '2026-12-04T10:00:00Z' })
    const done = text(changes(sent({ blocks: [validated] })))
    expect(done).toContain('Pièces de la mise à jour 2 à contrôler')
    expect(done).toContain('Justificatif déposé par le conseiller Acceptée')
  })

  it('is a piece of the update, with its author and « Saisi par le conseiller » (state 4)', () => {
    const said = text(changes(file()))
    expect(said).toContain('Justificatif de la nouvelle résidence fiscale')
    expect(said).toContain(
      'Attestation de résidence du 14/11/2026. Complète la déclaration ; ne remplace pas le justificatif de domicile.',
    )
    expect(said).toContain(
      '02/12/2026, par Julien Abadie, Hélianthe Patrimoine Saisi par le conseiller',
    )
    expect(said).not.toContain("La mise à jour n'a demandé aucune pièce.")
    // The section's head counts what is left to check, the adviser's proof among them.
    expect(said).toContain('Pièces de la mise à jour 1 à contrôler')
    expect(text(changes(file({ residenceProof: null })))).not.toContain('à contrôler')
  })

  it('names the adviser alone when they belong to no firm any more', () => {
    const said = text(
      changes(file({ residenceProof: proof({ by: { name: 'Julien Abadie', firm: null } }) })),
    )
    expect(said).toContain(
      'Déposé par Julien Abadie le 02/12/2026, marqué « Saisi par le conseiller ».',
    )
    expect(said).toContain('02/12/2026, par Julien Abadie Saisi par le conseiller')
    expect(said.includes('Hélianthe')).toBe(false)
  })

  it('names her country with the preposition it takes', () => {
    const f = file()
    const update = (f as unknown as { update: { change: Record<string, unknown> } }).update
    const portugal = file({
      update: { ...update, change: { ...update.change, residenceCountry: 'PT' } },
    })
    expect(text(changes(portugal))).toContain(
      'Résidence fiscale au Portugal, déclarée le 19/11/2026 dans son espace',
    )
  })

  it('shows nothing of a proof while none is joined, and names no reminder from the schedule', () => {
    const said = text(changes(file({ residenceProof: null, reminded: null })))
    expect(said).toContain('Résidence fiscale en Belgique, déclarée le 19/11/2026 dans son espace')
    expect(said).toContain('Par la cliente seule.')
    expect(said).not.toContain('Justificatif déposé par le conseiller')
    expect(said).not.toContain('Rappel envoyé')
    const schedule = text(
      changes(file({ reminded: { at: '2026-12-02T13:05:00Z', side: 'system' } })),
    )
    expect(schedule).not.toContain('Rappel envoyé')
    const onevest = text(changes(file({ reminded: { at: '2026-12-02T13:05:00Z', side: 'staff' } })))
    expect(onevest).toContain('Rappel envoyé par 1vest le 02/12/2026.')
  })
})
