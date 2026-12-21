/**
 * PAR-22 « Ajouter une société » (D2 v198 `PAR-22-societe`, `PAR-22-societe-etats`; #1245) in
 * the accessibility test: a company of the audit's client, its file filled by the adviser, with
 * invented data (names the seed does not use). `partnerRead` (`accessibility-partner.mjs`) asks it
 * the reads it does not answer itself.
 */

export const COMPANY_ID = 'holder-audit-company'
const FILE_ID = 'file-audit-company'
const SAVED = '2026-12-15T09:40:00.000Z'
const SUBJECT = 'org-audit-company'
const CLIENT = 'person-audit'
const PARTNER = 'person-audit-company-2'

/** Step 1's search: a company to add, and the one the firm already follows. */
const FOUND = {
  companies: [
    {
      origin: 'demo',
      registration: '900000017',
      name: 'Tramontane Conseil',
      legalForm: 'SAS',
      city: 'Nantes',
      registeredOn: '2019-03-04',
      president: { name: 'Élise Tramontane', personId: CLIENT },
      proposed: { kind: 'operating', from: null },
      selectable: true,
      reason: null,
      holderId: null,
    },
    {
      origin: 'demo',
      registration: '900000025',
      name: 'Tramontane Participations',
      legalForm: 'SAS',
      city: 'Nantes',
      registeredOn: '2021-06-14',
      president: { name: 'Élise Tramontane', personId: CLIENT },
      proposed: { kind: 'holding', from: 'holding_activity' },
      selectable: false,
      reason: 'in_firm',
      holderId: COMPANY_ID,
    },
  ],
  registerUnavailable: false,
}

const section = (key, items, state = 'open') => {
  const provided = items.filter((i) => i.status !== 'requested').length
  return {
    key,
    totals: { total: items.length, provided, toProvide: items.length - provided, refused: 0 },
    items,
    state,
  }
}
/** INV-61's read: identity done, a piece still to give on the ownership and on the people. */
const ENTITY_FILE = {
  holderId: COMPANY_ID,
  fileId: FILE_ID,
  status: 'draft',
  kind: 'holding',
  savedAt: SAVED,
  sections: [
    section('identity', [{ id: 'item-co-1', kind: 'registration_extract', status: 'received' }], 'complete'),
    section('ownership', [
      { id: 'item-co-2', kind: 'articles_of_association', status: 'received' },
      { id: 'item-co-3', kind: 'share_register', status: 'requested' },
    ]),
    section('people', [{ id: 'item-co-4', kind: 'people_identity_documents', status: 'requested' }]),
    section('tax', []),
    section('funds_and_account', [
      { id: 'item-co-5', kind: 'bank_statement_header', status: 'received' },
    ]),
  ],
  canFill: true,
}

const IDENTITY = {
  fileId: FILE_ID,
  status: 'draft',
  savedAt: SAVED,
  registry: {
    legalName: 'Tramontane Participations',
    legalForm: 'SAS',
    registrationNumber: '900000025',
    registeredOn: '2021-06-14',
    address: { line1: '3 rue de la Démonstration', postalCode: '44000', city: 'Nantes', country: 'FR' },
    officers: [{ name: 'Élise Tramontane', role: 'president', civility: 'Mme' }],
    consultedOn: '2026-12-15',
  },
  can: { fill: true, report: true },
}

/** Step 2: the client holds 70 %, a partner 30 %, one link still to validate. */
const OWNERSHIP = {
  subject: SUBJECT,
  nodes: [
    { id: SUBJECT, kind: 'organisation', name: 'Tramontane Participations', legalForm: 'SAS', subscriber: true },
    { id: CLIENT, kind: 'person', name: 'Élise Tramontane' },
    { id: PARTNER, kind: 'person', name: 'Gaspard Lorient' },
  ],
  links: [
    // In core's order (by creation): the representative's link is made with the company.
    { id: 'link-co-2', from: CLIENT, to: SUBJECT, type: 'legal_representative', percentBp: null, state: 'validated' },
    { id: 'link-co-1', from: CLIENT, to: SUBJECT, type: 'owns_capital', percentBp: 7_000, state: 'validated' },
    { id: 'link-co-3', from: PARTNER, to: SUBJECT, type: 'owns_capital', percentBp: 3_000, state: 'proposed' },
  ],
  candidates: [
    { personId: CLIENT, name: 'Élise Tramontane', shareBp: 7_000, linkIds: ['link-co-1'] },
    { personId: PARTNER, name: 'Gaspard Lorient', shareBp: 3_000, linkIds: ['link-co-3'] },
  ],
  canFill: true,
}

/** Step 3: the president, the client, and a partner whose identity piece is still to give. */
const PEOPLE = {
  persons: [
    {
      id: CLIENT,
      firstNames: 'Élise',
      lastName: 'Tramontane',
      office: 'president',
      entityFunction: null,
      representative: true,
      signatory: { pending: false },
      owner: { shareBp: 7_000, basis: 'capital', proposed: false },
      idDocument: { type: 'identity_card', number: 'X0000AUD1', expiresOn: '2031-05-02' },
      piece: { status: 'accepted' },
      publicFunction: { isPep: false, closeToPep: false },
    },
    {
      id: PARTNER,
      firstNames: 'Gaspard',
      lastName: 'Lorient',
      office: null,
      entityFunction: null,
      representative: false,
      signatory: null,
      owner: { shareBp: 3_000, basis: 'capital', proposed: true },
      idDocument: null,
      piece: { status: 'requested' },
      publicFunction: null,
    },
  ],
  rule: { kind: 'one_of_n', signatories: [CLIENT], reference: 'Statuts, art. 14' },
  canFill: true,
}

/** Step 4: a holding, passive by its accounts, not yet confirmed; its controlling persons. */
const TAX = {
  savedAt: SAVED,
  answers: { us: 'no' },
  register: { country: 'FR', tin: '900000025' },
  residences: [{ country: 'FR', tin: '900000025', tinFrom: 'register' }],
  questions: { financialInstitution: null, investmentIncome: null, investmentAssets: null },
  proposal: {
    answers: { financialInstitution: 'no', investmentIncome: 'yes', investmentAssets: 'yes' },
    activityCode: '64.20Z',
    year: 2025,
  },
  taxStatus: null,
  confirmed: null,
  controlling: {
    state: 'list',
    persons: [
      { personId: CLIENT, name: 'Élise Tramontane', shareBp: 7_000, basis: 'capital', country: 'FR' },
      { personId: PARTNER, name: 'Gaspard Lorient', shareBp: 3_000, basis: 'capital', country: 'FR' },
    ],
  },
  missing: [],
  can: { fill: true, edit: true, confirm: true },
}

/** Step 5: the RIB read, the company its holder, the account still to accept. */
const FUNDS = {
  savedAt: SAVED,
  rib: {
    itemId: 'item-co-5',
    status: 'received',
    document: { id: 'doc-audit-company-rib', name: 'RIB Tramontane Participations.pdf', receivedAt: SAVED },
  },
  account: {
    documentId: 'doc-audit-company-rib',
    mode: 'read',
    proposed: {
      iban: 'FR0000000000000000000000000',
      bic: null,
      accountHolder: 'Tramontane Participations',
    },
    iban: null,
    accountHolder: null,
    accepted: { iban: false, accountHolder: false },
    outside: null,
    fictitious: true,
    otherHolder: null,
    complete: false,
  },
  legalName: 'Tramontane Participations',
  can: { fill: true, edit: true },
}

/**
 * The reads of PAR-22's pages under `/v1/partner/` (the prefix taken off), or null. `client` is
 * the audit's client, whose firm the company follows.
 */
export function companyRead(p, client, file) {
  const ok = (body) => ({ status: 200, body })
  if (p === `holders/${client.id}/companies`) return ok(FOUND)
  if (p === `holders/${COMPANY_ID}`) {
    return ok({
      ...client,
      id: COMPANY_ID,
      type: 'legal_entity',
      person: null,
      organisation: { legalName: 'Tramontane Participations', legalForm: 'SAS' },
      file: { id: FILE_ID, status: 'draft' },
      directOrdersShownAt: null,
      personId: null,
      householdId: null,
    })
  }
  const base = `holders/${COMPANY_ID}/entity-file`
  if (p === base) return ok(ENTITY_FILE)
  if (p === `${base}/identity`) return ok(IDENTITY)
  if (p === `${base}/ownership`) return ok(OWNERSHIP)
  if (p === `${base}/people`) return ok(PEOPLE)
  if (p === `${base}/tax`) return ok(TAX)
  if (p === `${base}/funds`) return ok(FUNDS)
  // Step 2 compared with the register: the same owners, at the same shares (D2 v198 state 1).
  if (p === `${base}/register`) {
    return ok({
      owners: [
        { personId: CLIENT, name: 'Élise Tramontane', percentBp: 7_000 },
        { personId: PARTNER, name: 'Gaspard Lorient', percentBp: 3_000 },
      ],
    })
  }
  // PAR-31 by the company (D2 v211 `PAR-31-etats`): its classes, as a legal entity's.
  if (p === `holders/${COMPANY_ID}/start-options`) {
    return ok({ fileRestricted: false, restrictedAt: null, classes: [] })
  }
  // The sent state: the file as the legal representative received it.
  if (p === `files/${FILE_ID}`) {
    return ok({
      ...file,
      id: FILE_ID,
      status: 'draft',
      sentToHolderAt: '2026-12-15T10:05:00.000Z',
      // Step 5's origin of funds, as the file's block keeps it.
      blocks: [
        {
          id: 'block-audit-company-origin',
          kind: 'wealth_and_source_of_funds',
          status: 'pending_validation',
          validUntil: null,
          data: { sourceOfFunds: ['asset_sale'], sourceOfFundsDetail: 'Cession de locaux professionnels, mars 2026.' },
        },
      ],
    })
  }
  return null
}
