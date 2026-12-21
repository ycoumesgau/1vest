/**
 * BO-70 « Documents » and BO-71 « Dépôt en masse » (#437 step 4, #867): the library's reads, its
 * holders, and an open deposit of three files, one generic and one personal accepted, one
 * removed, so that the bare route stands at step 3 (« Qui verra quoi ») and `?etape=1|2` show
 * the files sent and assigned. Invented names only (rule 9); the fund and its class are the
 * audit's own.
 */
const FUND = { id: '9d675f72-3fec-49c4-a04c-f4195305cee5', name: '1vest Capital Europe 3' }
const CLASS_A = { id: '1d0f69f3-89f9-41f6-a43f-5ed6931fb23a', code: 'A' }
const HOLDER = { id: '845c9315-e0c9-4e43-a084-9874f07ab426', name: 'Jeanne Laborderie' }
const SUBSCRIPTION = { id: '95c2a137-6332-4490-a0bd-0c249932a021', reference: 'SOUS-590EFBDB' }
export const DEPOSIT_ID = '0b7d3e51-6a2c-4f84-9d1e-3c5a7b9e2f40'

const proposed = (value) => ({ value, page: 1, confidence: 'clear' })
const generic = {
  category: 'periodic_report',
  title: 'Rapport semestriel',
  fundId: FUND.id,
  shareClassId: null,
  holderId: null,
  subscriptionId: null,
  periodEnd: '2026-06-30',
  language: 'fr',
}
const personal = {
  category: 'statement',
  title: 'Relevé de portefeuille',
  fundId: null,
  shareClassId: null,
  holderId: HOLDER.id,
  subscriptionId: SUBSCRIPTION.id,
  periodEnd: '2026-09-30',
  language: 'fr',
}
const proposalOf = (f, klass) => ({
  class: proposed(klass),
  category: proposed(f.category),
  title: proposed(f.title),
  fundId: f.fundId ? proposed(f.fundId) : null,
  shareClassId: null,
  holderId: f.holderId ? proposed(f.holderId) : null,
  subscriptionId: f.subscriptionId ? proposed(f.subscriptionId) : null,
  periodEnd: proposed(f.periodEnd),
  language: proposed(f.language),
})
const file = (over) => ({
  mimeType: 'application/pdf',
  sizeBytes: 182_000,
  pageCount: 2,
  proposal: null,
  confidence: null,
  assignment: null,
  accepted: false,
  asProposed: null,
  ...over,
})

const DEPOSIT = {
  id: DEPOSIT_ID,
  status: 'open',
  createdAt: '2026-11-12T08:12:00.000Z',
  files: [
    file({
      id: 'c1e2a3b4-0001-4d5e-8f60-7a8b9c0d1e21',
      fileName: 'VCE3_rapport_semestriel_30-06-2026.pdf',
      pageCount: 38,
      state: 'read',
      proposal: proposalOf(generic, 'generic'),
      confidence: 'clear',
      assignment: { ...generic, class: 'generic' },
      accepted: true,
      asProposed: true,
    }),
    file({
      id: 'c1e2a3b4-0002-4d5e-8f60-7a8b9c0d1e22',
      fileName: 'releve_2026T3_LABORDERIE.pdf',
      state: 'read',
      proposal: proposalOf(personal, 'personal'),
      confidence: 'fair',
      assignment: { ...personal, class: 'personal' },
      accepted: true,
      asProposed: false,
    }),
    file({
      id: 'c1e2a3b4-0003-4d5e-8f60-7a8b9c0d1e23',
      fileName: 'note.pdf',
      state: 'removed',
    }),
  ],
}

const LINES = [
  {
    id: '7e4c2a10-5b3d-4f68-9a01-2c3d4e5f6a71',
    class: 'generic',
    category: 'periodic_report',
    title: 'Rapport semestriel',
    fileName: 'VCE3_rapport_semestriel_30-06-2026.pdf',
    fund: FUND,
    shareClass: null,
    holder: null,
    subscription: null,
    firm: null,
    periodEnd: '2026-06-30',
    language: 'fr',
    visibility: 'fund_holders',
    publishedAt: '2026-11-10T09:00:00.000Z',
    publishedBy: 'Camille Rochebrune',
    publishedByMe: false,
  },
  {
    id: '7e4c2a10-5b3d-4f68-9a01-2c3d4e5f6a72',
    class: 'personal',
    category: 'statement',
    title: 'Relevé de portefeuille',
    fileName: 'releve_2026T3_LABORDERIE.pdf',
    fund: null,
    shareClass: null,
    holder: HOLDER,
    subscription: null,
    firm: null,
    periodEnd: '2026-09-30',
    language: 'fr',
    visibility: 'holder',
    publishedAt: '2026-10-15T09:00:00.000Z',
    publishedBy: 'Camille Rochebrune',
    publishedByMe: false,
  },
]

/** Adds BO-70's and BO-71's reads to the back office's. */
export function withDocumentReads(reads) {
  reads['documents/library'] = { lines: LINES }
  reads['documents/library/holders'] = [
    {
      ...HOLDER,
      subscriptions: [{ ...SUBSCRIPTION, fund: FUND.name, shareClass: CLASS_A.code }],
    },
  ]
  reads['documents/deposits'] = { deposit: DEPOSIT }
  reads[`documents/deposits/${DEPOSIT_ID}/audience`] = {
    files: [
      {
        id: DEPOSIT.files[0].id,
        audience: { kind: 'report', fund: FUND.name, shareClass: null, holders: 31, advisers: 16, notified: 47 },
      },
      {
        id: DEPOSIT.files[1].id,
        audience: {
          kind: 'personal',
          holder: HOLDER.name,
          civility: 'Mme',
          firm: 'Hélianthe Patrimoine',
          advisers: 2,
          notified: 3,
        },
      },
    ],
  }
  return reads
}
