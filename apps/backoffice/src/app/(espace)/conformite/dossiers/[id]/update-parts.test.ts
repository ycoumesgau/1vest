import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'

// BO-41 on an update the holder sent (D3 v172 `BO-41-mise-a-jour`): `core` stood in for.
vi.mock('@1vest/portal/server', () => ({ callCore: vi.fn(), caller: vi.fn() }))
vi.mock('../../../actions', () => ({ requirementAction: vi.fn(), fileAction: vi.fn() }))

const { formatsOf } = await import('../../../../../lib/formats')
const { UpdateChanges, UpdateHead, UpdateTodo, blocksToValidate, reviewCounts } = await import(
  './update-parts'
)

type Props = Parameters<typeof UpdateChanges>[0]
const w = {
  ...formatsOf('fr'),
  me: { user: { id: 'u-isabelle' }, staffRoles: ['compliance'] },
} as unknown as Props['w']
const names = new Map([
  ['u-isabelle', { name: 'Isabelle Kervella', role: 'compliance' }],
  ['u-julien', { name: 'Julien Abadie', role: 'adviser' }],
  ['u-marc', { name: 'Marc Delorme', role: 'compliance' }],
])

const block = (over: Record<string, unknown>) => ({
  id: String(over.kind),
  version: 3,
  validUntil: null,
  status: 'up_to_date',
  source: 'holder',
  enteredBy: null,
  confirmedByHolderAt: '2026-11-11T17:38:00Z',
  validatedAt: '2024-03-14T10:00:00Z',
  createdAt: '2024-03-14T09:00:00Z',
  ...over,
})
const lyon = { line1: '22 quai Saint-Vincent', postalCode: '69001', city: 'Lyon', country: 'FR' }
const ixelles = { line1: 'Rue de la Vanne 12', postalCode: '1050', city: 'Ixelles', country: 'BE' }
const file = (over: Record<string, unknown> = {}) =>
  ({
    id: 'f-1',
    status: 'in_review',
    vigilanceLevel: 'standard',
    approvedAt: '2024-03-14T10:00:00Z',
    nextReviewAt: '2027-03-14',
    escalationState: 'none',
    updatedAt: '2026-11-12T08:00:00Z',
    screening: [],
    requests: [],
    update: {
      since: '2026-11-02T09:00:00Z',
      change: {
        kind: 'country',
        residenceCountry: 'BE',
        previousCountry: 'FR',
        declaredOn: '2026-11-02',
      },
      answerBy: null,
      sentAt: '2026-11-11T17:40:00Z',
    },
    requirements: [
      {
        id: 'r-old',
        kind: 'identity_document',
        status: 'accepted',
        createdAt: '2024-03-01T09:00:00Z',
      },
      {
        id: 'r-proof',
        kind: 'proof_of_address',
        status: 'received',
        createdAt: '2026-11-02T09:00:00Z',
        documentId: 'd-proof',
        piece: { addedAt: '2026-11-11T17:20:00Z', addedBy: 'investor' },
        reading: {
          state: 'proposed',
          at: '2026-11-11T17:21:00Z',
          decision: 'accept',
          rule: 'conform',
          facts: { type: 'utility_bill', documentDate: '2026-10-28' },
        },
      },
    ],
    blocks: [
      block({
        kind: 'contact',
        status: 'pending_validation',
        data: { address: ixelles, phone: '+33 6 00 00 00 01', email: 'h.m@exemple-demo.fr' },
        previous: { address: lyon, phone: '+33 6 00 00 00 01', email: 'h.m@exemple-demo.fr' },
        createdAt: '2026-11-11T17:30:00Z',
        confirmedByHolderAt: null,
        validatedAt: null,
      }),
      block({
        kind: 'tax_residence',
        status: 'pending_validation',
        source: 'adviser_on_behalf',
        enteredBy: 'u-julien',
        enteredByName: 'Julien Abadie, Hélianthe Patrimoine',
        data: {
          residences: [{ country: 'BE', tin: '00000000021' }],
          usPerson: false,
          selfCertification: true,
        },
        previous: {
          residences: [{ country: 'FR', tin: '0000000000021' }],
          usPerson: false,
          selfCertification: true,
        },
        createdAt: '2026-11-10T09:00:00Z',
        confirmedByHolderAt: '2026-11-11T17:38:00Z',
        validatedAt: null,
      }),
      block({ kind: 'identity', data: { lastName: 'Maréchal' } }),
      block({ kind: 'bank_details', data: {}, confirmedByHolderAt: null }),
    ],
    ...over,
  }) as unknown as Props['file']

const text = (html: string) =>
  html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#x27;|’/g, "'")
    .replace(/\s+/g, ' ')
    .trim()
const changes = (f: Props['file'], canDecide = true) =>
  renderToStaticMarkup(
    createElement(UpdateChanges, {
      file: f,
      name: 'Albane Ravier',
      she: true,
      here: '/conformite/dossiers/f-1?onglet=changements',
      canDecide,
      piecesHref: '/conformite/dossiers/f-1?onglet=pieces',
      names,
      w,
    }),
  )

describe('« Ce qui a changé » on an update the holder sent', () => {
  it('shows each changed block before and after, only what changed, and who entered it', () => {
    const html = changes(file())
    const t = text(html)
    expect(t.includes('1. Blocs modifiés 2 à valider')).toBe(true)
    expect(
      t.includes(
        'Adresse 22 quai Saint-Vincent, 69001 Lyon, France Rue de la Vanne 12, 1050 Ixelles, Belgique',
      ),
    ).toBe(true)
    expect(t.includes('Pays de résidence France Belgique')).toBe(true)
    // The phone and the e-mail did not change: no row, said unchanged.
    expect(t.includes('Téléphone +33')).toBe(false)
    // « Coordonnées » agree: « Saisies … Téléphone et e-mail inchangés. » (D3 v172).
    expect(
      t.includes(
        "Saisies par la cliente le 11/11/2026, l'adresse lue sur son justificatif de domicile. Téléphone et e-mail inchangés.",
      ),
    ).toBe(true)
    expect(t.includes('Numéro fiscal 0000000000021, France 00000000021, Belgique')).toBe(true)
    expect(
      t.includes(
        'Auto-certification FATCA et CRS Signée le 14/03/2024 Nouvelle, signée par la cliente le 11/11/2026',
      ),
    ).toBe(true)
    expect(
      t.includes(
        'Saisie par Julien Abadie, Hélianthe Patrimoine, pour la cliente, le 10/11/2026. Confirmée et signée par la cliente le 11/11/2026 à 18:38.',
      ),
    ).toBe(true)
    expect(t.includes('Numéros fictifs.')).toBe(true)
    // « Valider le bloc » names the block and the version read.
    expect(
      html.includes('<input type="hidden" name="kind" value="contact"/>') &&
        html.includes('<input type="hidden" name="version" value="3"/>') &&
        html.includes('<input type="hidden" name="action" value="validate_block"/>'),
    ).toBe(true)
    expect((html.match(/Valider le bloc/g) ?? []).length).toBe(2)
  })

  it('lists the blocks confirmed as they stood, and the pieces the update asked', () => {
    const t = text(changes(file()))
    expect(t.includes('Identité Confirmé le 11/11/2026 Par la cliente, inchangé')).toBe(true)
    expect(t.includes('Coordonnées bancaires Inchangé')).toBe(true)
    // The piece of the update, not the file's earlier ones.
    expect(
      t.includes(
        "Justificatif de domicile Facture d'énergie du 28/10/2026 11/11/2026, par la cliente À contrôler IA Lecture automatique : propose d'accepter",
      ),
    ).toBe(true)
    expect(t.includes("Pièce d'identité")).toBe(false)
    // D3 v181: the self-certification signed in her space, still to check, with what it says.
    const f = file()
    f.requirements?.push({
      id: 'r-cert',
      kind: 'tax_self_certification',
      status: 'received',
      createdAt: '2026-11-02T09:00:00Z',
      documentId: null,
      piece: { addedAt: '2026-11-11T17:38:00Z', addedBy: 'investor' },
    } as never)
    const ct = text(changes(f))
    expect(
      ct.includes(
        'Auto-certification FATCA et CRS Résidence fiscale en Belgique 11/11/2026, par la cliente À contrôler Signée dans son espace',
      ),
    ).toBe(true)
  })

  it('shows a validated block as such, with no button; nothing to validate for another reader', () => {
    const f = file()
    const [contact] = f.blocks
    Object.assign(contact as object, {
      status: 'up_to_date',
      validatedAt: '2026-11-12T09:00:00Z',
      validatedBy: 'u-isabelle',
    })
    const t = text(changes(f))
    expect(t.includes('1. Blocs modifiés 1 à valider')).toBe(true)
    expect(t.includes('Coordonnées Validé')).toBe(true)
    expect(t.includes('Validées par Isabelle K. (vous) le 12/11/2026.')).toBe(true)
    expect(blocksToValidate(f)).toBe(1)
    // Validated, still a changed block: never among the unchanged ones.
    expect(t.includes('Coordonnées Inchangé')).toBe(false)
    expect(changes(file(), false).includes('Valider le bloc')).toBe(false)
  })
})

describe('the head of an update', () => {
  it('says when it opened and why, when she sent it, and that the file stays valid', () => {
    const t = text(
      renderToStaticMarkup(
        createElement(UpdateHead, {
          file: file(),
          name: 'Hortense Maréchal',
          adviser: 'Julien Abadie, Hélianthe Patrimoine',
          order: null,
          orderWords: '',
          reviewer: 'u-marc',
          names,
          she: true,
          todo: null,
          w,
        }),
      ),
    )
    expect(t.includes('Hortense Maréchal Mise à jour en revue')).toBe(true)
    expect(
      t.includes(
        'Mise à jour du dossier, ouverte le 02/11/2026 après un déménagement en Belgique déclaré le même jour par la cliente, dans son espace.',
      ),
    ).toBe(true)
    expect(t.includes('Mise à jour envoyée le 11/11/2026 à 18:40, par la cliente')).toBe(true)
    expect(t.includes('Souscription liée Aucune')).toBe(true)
    // The reviewer is who started the review, never whoever reads.
    expect(t.includes('Conformité, Marc D., depuis le 12/11/2026')).toBe(true)
    expect(
      t.includes('Dossier validé le 14/03/2024, au niveau standard. Prochaine revue : 14/03/2027'),
    ).toBe(true)
    expect(t.includes('Il reste valide pendant la revue. Nouvelles opérations ouvertes')).toBe(true)
  })
})

describe('what remains before deciding on an update', () => {
  const todo = (f: Props['file'], open = { pending: 0, pieces: 1, requests: 0 }) =>
    text(
      renderToStaticMarkup(
        createElement(UpdateTodo, { file: f, open, piecesHref: '/p?onglet=pieces', names, w }),
      ),
    )

  it('locks the decision while a changed block waits, never for a piece to check', () => {
    expect(reviewCounts(file(), { pending: 0, pieces: 1, requests: 0 })).toEqual({
      toValidate: 2,
      owed: 0,
      points: 0,
      category: 0,
      ownership: 0,
      powers: 0,
      actions: 3,
      locked: true,
    })
    const done = file()
    for (const b of done.blocks) Object.assign(b, { status: 'up_to_date' })
    expect(reviewCounts(done, { pending: 0, pieces: 1, requests: 0 }).locked).toBe(false)
    // A first file's review counts no block.
    const first = file({ update: null })
    expect(reviewCounts(first, { pending: 0, pieces: 0, requests: 0 }).toValidate).toBe(0)
  })

  it('counts a screening owed as one action, which locks the decision (D3 v187)', () => {
    const owed = file({ update: null })
    owed.screeningOwed = { at: '2026-11-12T15:12:00.000Z', reason: 'quota' }
    expect(reviewCounts(owed, { pending: 0, pieces: 0, requests: 0 })).toMatchObject({
      owed: 1,
      actions: 1,
      locked: true,
    })
    const text = todo(Object.assign(file(), { screeningOwed: owed.screeningOwed }))
    expect(text.startsWith('Avant la décision : 4 actions. 1 criblage à refaire,')).toBe(true)
  })

  it('counts an entity’s open category points, which lock the decision (#889, #897)', () => {
    const entity = file({ update: null })
    entity.review = {
      clientGroup: null,
      preparedBy: [],
      category: null,
      open: { registers: 0, category: 2, ownership: 0 },
    }
    expect(reviewCounts(entity, { pending: 0, pieces: 0, requests: 0 })).toMatchObject({
      category: 2,
      actions: 2,
      locked: true,
    })
    entity.review.open.category = 0
    expect(reviewCounts(entity, { pending: 0, pieces: 0, requests: 0 }).locked).toBe(false)
  })

  it('counts an entity’s open ownership points, which lock the decision (#889)', () => {
    const entity = file({ update: null })
    entity.review = {
      clientGroup: null,
      preparedBy: [],
      category: null,
      open: { registers: 0, category: 0, ownership: 3 },
    }
    expect(reviewCounts(entity, { pending: 0, pieces: 0, requests: 0 })).toMatchObject({
      ownership: 3,
      actions: 3,
      locked: true,
    })
    entity.review.open.ownership = 0
    expect(reviewCounts(entity, { pending: 0, pieces: 0, requests: 0 }).locked).toBe(false)
  })

  it('counts an entity’s open register points, which lock the decision (D3 v174)', () => {
    const entity = file({ update: null })
    for (const b of entity.blocks) Object.assign(b, { status: 'up_to_date' })
    expect(reviewCounts(entity, { pending: 0, pieces: 0, requests: 0 }).locked).toBe(false)
    entity.registers = {
      consultedAt: '2026-11-12T15:12:00.000Z',
      registrationNumber: null,
      found: false,
      rows: [],
      gaps: [],
      open: 2,
    }
    expect(reviewCounts(entity, { pending: 0, pieces: 0, requests: 0 })).toMatchObject({
      points: 2,
      actions: 2,
      locked: true,
    })
  })

  it('links the pieces to check to « Pièces », then says what was done once nothing remains', () => {
    const html = renderToStaticMarkup(
      createElement(UpdateTodo, {
        file: file(),
        open: { pending: 0, pieces: 1, requests: 0 },
        piecesHref: '/p?onglet=pieces',
        names,
        w,
      }),
    )
    expect(
      text(html).includes(
        'Avant la décision : 3 actions. 2 blocs modifiés à valider, plus bas, 1 pièce à contrôler dans Pièces .',
      ),
    ).toBe(true)
    expect(html.includes('<a class="iv-link" href="/p?onglet=pieces">Pièces</a>')).toBe(true)
    const f = file()
    for (const b of f.blocks.slice(0, 2)) {
      Object.assign(b, {
        status: 'up_to_date',
        validatedAt: '2026-11-12T09:00:00Z',
        validatedBy: 'u-isabelle',
      })
    }
    Object.assign(f.requirements[1] as object, {
      status: 'accepted',
      decidedAt: '2026-11-12T09:30:00Z',
      decidedBy: 'u-isabelle',
    })
    expect(
      todo(f, { pending: 0, pieces: 0, requests: 0 }).includes(
        'Reste la décision. Les 2 blocs modifiés sont validés et la pièce acceptée, par Isabelle K. (vous), le 12/11/2026.',
      ),
    ).toBe(true)
  })
})

describe('a block whose fields staff read masked', () => {
  it('shows a masked phone that changed, never « inchangé »', () => {
    const f = file()
    Object.assign(f.blocks[0] as object, {
      data: { address: ixelles, phone: '•••78', email: '•••@exemple-demo.fr' },
      previous: { address: ixelles, phone: '•••78', email: '•••@exemple-demo.fr' },
      changedKeys: ['phone'],
    })
    const t = text(changes(f))
    expect(t.includes('Téléphone •••78 •••78')).toBe(true)
    expect(t.includes('Inchangé : Téléphone')).toBe(false)
    expect(t.includes('Adresse, pays de résidence et e-mail inchangés.')).toBe(true)
  })

  it('names a changed field no row shows, never « rien à comparer »', () => {
    const f = file()
    const wealth = { incomeBand: 'b2', netWealthBand: 'b3', sourceOfFunds: ['salary'] }
    Object.assign(f.blocks[0] as object, {
      kind: 'wealth_and_source_of_funds',
      data: {
        ...wealth,
        professionalStatus: 'retired',
        profession: 'Ingénieure',
        sector: 'energy',
      },
      previous: { ...wealth, professionalStatus: 'employee', profession: 'Cadre', sector: 'it' },
      changedKeys: ['profession', 'professionalStatus', 'sector'],
    })
    const t = text(changes(f))
    expect(
      t.includes(
        "Autres informations Version validée Modifiées : profession, situation professionnelle, secteur d'activité",
      ),
    ).toBe(true)
    expect(t.includes('rien à comparer')).toBe(false)
    // Saved again with nothing to validate (a phone only): up to date, never « Validé ».
    Object.assign(f.blocks[0] as object, { status: 'up_to_date', validatedAt: null })
    const u = text(changes(f))
    expect(u.includes('Patrimoine et origine des fonds À jour')).toBe(true)
    expect(u.includes('Patrimoine et origine des fonds Validé')).toBe(false)
  })

  it('offers no validation while an item asked waits, and says when every block changed', () => {
    const f = file({ status: 'info_requested' })
    expect(changes(f).includes('Valider le bloc')).toBe(false)
    const all = file()
    all.blocks.splice(2)
    expect(text(changes(all)).includes('2. Blocs inchangés Aucun : chaque bloc a changé.')).toBe(
      true,
    )
  })
})
