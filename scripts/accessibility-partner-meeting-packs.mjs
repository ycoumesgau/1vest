/**
 * PAR-71 « Dossier de rendez-vous » for the accessibility test (#437 step 3; D2 v153, v163, v164):
 * a pack prepared for the audit's client, assembled again since, as `GET meeting-packs/{id}`
 * answers it, each section with the figures the PDF prints. Invented data, the audit's fund and
 * client (`accessibility-partner.mjs`); the shape is `apps/partner/src/lib/meeting-pack-shape.ts`.
 */

export const PACK_ID = 'a71d0551-0000-4000-8000-000000000071'

const AT = '2026-11-30T09:40:00.000Z'
const CLASS = 'class-audit-1a'
const ADVISER = { id: 'user-adviser-admin', name: 'Antoine Bréval' }

const section = (over) => ({
  shareClassId: null,
  kept: true,
  text: null,
  textByHand: false,
  textFactsOn: null,
  factsChanged: false,
  figures: [],
  ...over,
})

/** The audit's pack: the cover, then a page per kept section, one text of the adviser's. */
export const PACK = (holderId, name) => ({
  id: PACK_ID,
  for: { kind: 'client', id: holderId, name },
  purpose: 'annual_review',
  purposeText: null,
  language: 'fr',
  funds: [{ shareClassId: CLASS, fundId: 'fund-audit-1', fund: 'Fonds Audit Croissance', shortName: 'FAC' }],
  sections: [
    section({
      key: 'portfolio',
      kind: 'portfolio',
      text: 'Votre portefeuille compte un fonds, valorisé à la dernière valeur publiée.',
      textByHand: true,
      textFactsOn: '2026-11-25',
      factsChanged: true,
      figures: [
        { kind: 'figures', items: [{ label: 'Valeur de vos parts', value: '25 400,00 €', note: '1 fonds' }] },
        {
          kind: 'table',
          columns: [
            { label: 'Fonds', width: 426 },
            { label: 'Parts', width: 100, align: 'right' },
          ],
          rows: [[{ text: 'Fonds Audit Croissance' }, { text: '160,0000' }]],
        },
      ],
    }),
    section({ key: 'fund_life', kind: 'fund_life', text: 'Un rapport trimestriel publié.' }),
    section({
      key: `fund_presented:${CLASS}`,
      kind: 'fund_presented',
      shareClassId: CLASS,
      figures: [{ kind: 'text', runs: [{ text: 'Part A du Fonds Audit Croissance.' }] }],
    }),
    section({ key: 'file', kind: 'file', kept: false, text: 'Votre dossier est à jour.' }),
    section({ key: 'next_steps', kind: 'next_steps', text: 'Aucune opération en cours.' }),
  ],
  note: 'Madame, voici le point de notre rendez-vous annuel.',
  noteByHand: true,
  assembly: 'done',
  assembledAt: AT,
  assembledBy: ADVISER,
  assemblyFailedAt: null,
  regenerated: true,
  meetingChangedAt: null,
  needsRegeneration: false,
  holdersChanged: false,
  validatedAt: null,
  validatedBy: null,
  createdBy: ADVISER,
  shared: null,
  share: { members: [] },
  version: 'audit-v2',
  // The PDF's cover and page 2's head, as `core` prints them from the pack's facts.
  cover: {
    firm: 'Ardéval Patrimoine',
    firmColor: null,
    kicker: 'Point annuel · 30/11/2026',
    title: 'Dossier de rendez-vous',
    forLine: `Préparé pour ${name}`,
    adviserLabel: 'Votre conseiller',
    adviser: [ADVISER.name, 'Conseiller, Ardéval Patrimoine', 'antoine.breval@example.test'],
    statusLabel: 'Statut réglementaire du cabinet',
    status: ['Conseiller en investissements financiers (CIF)'],
    risk: 'Investir dans le capital-investissement présente des risques de perte en capital et d’illiquidité.',
    footer: [
      'Document préparé par votre conseiller avec des données fournies par 1vest, avec l’aide d’une assistante d’intelligence artificielle.',
      'Démonstration. Données fictives, aucune opération réelle. 1vest est une société fictive.',
    ],
  },
  head: {
    title: `Dossier de rendez-vous de ${name}`,
    by: `Préparé par ${ADVISER.name}, le 30/11/2026`,
  },
})

/**
 * « Dossiers de rendez-vous » (D2 v164 `PAR-71-etats-suite` state 7) on the audit's client's and
 * household's « Documents » tab: the audit's pack, as `GET clients|households/{id}/meeting-packs`
 * lists it (`apps/partner/src/lib/meeting-pack-shape.ts`, `PackLine`).
 */
export const LINES = () => [
  {
    id: PACK_ID,
    purpose: 'annual_review',
    purposeText: null,
    funds: [],
    assembly: 'done',
    assembledAt: AT,
    assembledBy: ADVISER,
    validatedAt: null,
    // The badge of v168 13 c, « À régénérer », in the audit's colours.
    needsRegeneration: true,
    sharedAt: null,
  },
]
