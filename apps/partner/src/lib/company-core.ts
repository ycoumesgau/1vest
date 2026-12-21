import { callCore, caller } from '@1vest/portal/server'
import type { EntityKind, TaxQuestion, TaxStatus, YesNo } from './company-terms'
import { type Answer, CoreUnavailable } from './core'

export {
  ENTITY_KINDS,
  type EntityKind,
  TAX_QUESTIONS,
  TAX_STATUSES,
  type TaxQuestion,
  type TaxStatus,
  type YesNo,
} from './company-terms'

/**
 * PAR-22 « Ajouter une société » (D2 v198 `PAR-22-societe`, `PAR-22-societe-etats`; #1245): the
 * reads and writes of `core` for a client's company, from the portal's server with the caller's
 * session. The shapes are `core`'s (`domain/clients/firm-companies.ts`,
 * `domain/institutional/entity-file*.ts`); a field the screens do not use is left out.
 */

async function call<T>(
  path: string,
  options: { method?: 'GET' | 'POST' | 'PUT' | 'DELETE'; body?: unknown } = {},
): Promise<Answer<T>> {
  const response = await callCore(`partner/${path}`, { ...(await caller()), ...options })
  const text = await response.text()
  let body: unknown = {}
  try {
    body = text ? JSON.parse(text) : {}
  } catch {
    body = {}
  }
  return { status: response.status, body: body as T }
}

/** A read that must answer: null for a refusal (403, 404); a failure of `core` is thrown. */
async function read<T>(path: string): Promise<T | null> {
  const answer = await call<T>(path)
  if (answer.status >= 500) throw new CoreUnavailable(answer.status)
  return answer.status === 200 ? answer.body : null
}

const at = (id: string) => encodeURIComponent(id)

export type FirmCompanyRefusal = 'real_company' | 'in_firm' | 'not_client_officer' | 'other_firm'

export type FirmCompany = {
  origin: 'demo' | 'register'
  registration: string | null
  name: string
  legalForm: string | null
  city: string | null
  registeredOn: string | null
  president: { name: string; personId: string | null } | null
  proposed: { kind: EntityKind; from: 'regulated' | 'holding_activity' | null }
  selectable: boolean
  reason: FirmCompanyRefusal | null
  holderId: string | null
  /** `in_firm` (D2 v215 state 12): the household, the adviser and the client who follow it. */
  followed?: {
    household: string | null
    adviser: { name: string; you: boolean } | null
    client: { holderId: string; name: string } | null
  } | null
}

export type FirmCompanies = { companies: FirmCompany[]; registerUnavailable: boolean }

export const SECTIONS = ['identity', 'ownership', 'people', 'tax', 'funds_and_account'] as const
export type Section = (typeof SECTIONS)[number]

export type CompanyFileSection = {
  key: Section
  totals: { total: number; provided: number; toProvide: number; refused: number }
  items: { id: string; kind: string; status: string }[]
  state: 'open' | 'in_review' | 'complete'
}

/** INV-61's read by the holder, as the following firm reads it (`GET …/entity-file`). */
export type CompanyFile = {
  holderId: string
  fileId: string | null
  status: string | null
  /** The nature the adviser chose (`entityKind`). */
  kind: EntityKind | null
  savedAt: string | null
  /** When the file went to 1vest, while it is there (« En vérification chez 1vest depuis le … »). */
  submittedAt?: string | null
  sections: CompanyFileSection[]
  canFill: boolean
}

/** INV-62's read (`GET …/entity-file/identity`): what the register holds, read only. */
export type CompanyIdentity = {
  fileId: string
  status: string
  savedAt: string | null
  registry: {
    legalName: string | null
    legalForm: string | null
    registrationNumber: string | null
    registeredOn: string | null
    address: { line1?: string; postalCode?: string; city?: string; country?: string } | null
    officers: { name: string; role: string; civility: string | null }[]
    consultedOn: string | null
  }
  can: { fill: boolean; report: boolean }
}

/** INV-65's answers, as `core` keeps them (`entity-tax-rules.ts`): a save sends them whole. */
export type TaxAnswers = {
  residences?: { country?: string; tin?: string; noTin?: { reason: string; text?: string } }[]
  us?: YesNo
  financialInstitution?: YesNo
  investmentIncome?: YesNo
  investmentAssets?: YesNo
  giin?: string
  controlling?: { personId: string; tin?: string; noTin?: { reason: string; text?: string } }[]
  signerId?: string
}

/** INV-65's read (`GET …/entity-file/tax`), the fields step 4 uses. */
export type CompanyTax = {
  savedAt: string | null
  answers: TaxAnswers
  register: { country: string | null; tin: string | null }
  residences: { country?: string; tin?: string; tinFrom: 'register' | 'typed' | null }[]
  questions: Record<TaxQuestion, YesNo | null>
  proposal:
    | { answers: Record<TaxQuestion, YesNo>; activityCode: string; year: number }
    | { reason: 'accounts_missing' | 'activity_missing' | 'accounts_unread' }
  taxStatus: TaxStatus | null
  confirmed: { at: string; by: { name: string; you: boolean } } | null
  controlling:
    | { state: 'graph_pending' | 'calculation_incomplete' }
    | {
        state: 'list'
        persons: {
          personId: string
          name: string
          shareBp: number | null
          basis: 'capital' | 'votes' | 'legal_representative'
          country: string | null
        }[]
      }
  missing: { key: string }[]
  can: { fill: boolean; edit: boolean; confirm: boolean }
}

/** A piece of INV-66's section: its item, and the document filed on it. */
export type FundsPiece = {
  itemId: string
  status: string
  document: { id: string; name: string; receivedAt: string } | null
}

/** The company's account (`bank_details`), its RIB first, read then accepted (INV-66). */
export type CompanyAccount = {
  documentId: string | null
  mode: 'none' | 'read' | 'unread'
  proposed: { iban: string | null; bic: string | null; accountHolder: string | null } | null
  iban: string | null
  accountHolder: string | null
  accepted: { iban: boolean; accountHolder: boolean }
  /** The account's country, outside the EU and the EEA. */
  outside: string | null
  fictitious: boolean
  /** The name on the account, when it is not the company's. */
  otherHolder: string | null
  complete: boolean
}

/**
 * INV-66's read by the holder (`GET …/entity-file/funds`): outside any order, the account alone
 * (#1176); the origin of funds is a subscription's.
 */
export type CompanyFunds = {
  savedAt: string | null
  rib: FundsPiece | null
  account: CompanyAccount
  legalName: string
  can: { fill: boolean; edit: boolean }
}

/** INV-63's read by the holder (`GET …/entity-file/ownership`): the fields step 2 draws. */
export type CompanyOwnership = {
  subject: string
  nodes: {
    id: string
    kind: 'person' | 'organisation'
    name: string
    firstNames?: string
    lastName?: string
    legalForm?: string | null
    subscriber?: boolean
  }[]
  links: {
    id: string
    from: string
    to: string
    type: string
    percentBp: number | null
    state: string
    startsOn?: string | null
    /** The document and page it was read on (« Lu sur les statuts, article 7 »). */
    source?: { documentId: string | null; page: number | null; title?: string | null } | null
    /** Who declared it: « Saisi par vous » when it is the reader (#1290). */
    declared?: { by: { name: string | null; you: boolean }; at: string } | null
    can?: { edit: boolean; remove: boolean; validate: boolean; correct: boolean }
  }[]
  /** The documents a link may be proved by (« D'abord, le document qui le prouve »). */
  documents?: {
    id: string
    title: string
    kind?: string
    category?: string | null
    at?: string | null
  }[]
  /** The links a reading proposed, still to validate. */
  proposals?: string[]
  candidates: {
    personId: string
    name: string | null
    shareBp: number | null
    linkIds: string[]
    /** Found on links still to validate only (dashed): not yet a beneficial owner of record. */
    toValidate?: boolean
  }[]
  canFill: boolean
}

/** What the register of beneficial owners holds for the company; null when nothing (#1245). */
export type CompanyRegister = {
  owners:
    | { personId: string; name: string; percentBp: number | null; registeredOn?: string | null }[]
    | null
}

/** INV-64's card of a person, the fields step 3 shows. */
export type CompanyPerson = {
  id: string
  firstNames: string
  lastName: string
  office: string | null
  entityFunction: string | null
  representative: boolean
  signatory: { pending: boolean } | null
  owner: { shareBp: number | null; basis: string; proposed: boolean } | null
  idDocument: {
    type: string
    number: string
    expiresOn: string | null
    source?: string | null
  } | null
  piece: {
    status: 'requested' | 'received' | 'in_review' | 'accepted' | 'refused'
    files?: { id: string; name: string }[]
  }
  publicFunction: { isPep: boolean; closeToPep: boolean } | null
  /** Added on this file by the team or the adviser (« Saisi par vous » when `byMe`). */
  added?: { at: string; byMe: boolean; by: string | null } | null
  identity?: { birthDate: string | null; nationalities: string[] }
  can?: { provide: boolean; edit: boolean; remove: boolean }
}

/** INV-64's read by the holder (`GET …/entity-file/people`). */
export type CompanyPeople = {
  persons: CompanyPerson[]
  rule: {
    kind: 'one_of_n' | 'two_of_n' | 'delegation'
    signatories: string[]
    reference: string | null
    /** The proof's piece, read (« Lu sur la délégation du … »); none: « Saisi par vous ». */
    document?: {
      id: string
      title?: string | null
      category?: string | null
      at?: string | null
    } | null
    /** The people the rule names, by id (two together). */
    people?: string[] | null
    /** « Saisi par vous »: the firm saved it; null, the register's or the seed's. */
    source?: 'team' | null
    /** The articles filed on the file, for « Une clause des statuts ». */
    articles?: { id: string; title: string }[]
    status?: string
    canEdit?: boolean
  }
  canFill: boolean
  canAdd?: boolean
}

/** What the link panel posts: who holds, what it holds, the proof (`core`'s `LinkInput`). */
export type LinkBody = {
  kind?: 'person' | 'organisation'
  firstNames?: string
  lastName?: string
  legalName?: string
  legalForm?: string | null
  country?: string | null
  registrationNumber?: string | null
  to?: string
  type?: string
  percentBp?: number | null
  startsOn?: string | null
  means?: string
  detail?: string
  sourceDocumentId?: string | null
  sourcePage?: number | null
}

export const LINK_ACTIONS = ['edit', 'remove', 'validate', 'correct', 'discard'] as const
export type LinkAction = (typeof LINK_ACTIONS)[number]

/** A link read on a document, for the panel to pre-fill. */
export type ProofLink = {
  holder:
    | { kind: 'person'; firstNames: string | null; lastName: string | null }
    | { kind: 'entity'; name: string | null }
  to: string | null
  nature: 'owns_capital' | 'owns_voting_rights' | 'usufruct' | 'bare_ownership'
  percentBp: number
  page: number | null
}

/** What a new card's piece read (`readNewPersonPiece`). */
export type NewPieceRead = {
  documentId: string
  read: number
  civility: string | null
  lastName: string | null
  firstNames: string | null
  birthDate: string | null
  birthPlace: string | null
  birthCountry: string | null
  nationality: string | null
  type: string | null
  number: string | null
  expiresOn: string | null
}

export const companies = {
  /** PAR-22 step 1's search: the demo register's companies of this client, then the real ones. */
  search: (clientId: string, q: string) =>
    call<FirmCompanies>(`holders/${at(clientId)}/companies?q=${encodeURIComponent(q)}`),
  /** « Continuer » of step 1: the company added, followed by the firm. */
  add: (clientId: string, body: { company: { registration: string }; entityKind: string }) =>
    call<{ holderId: string; fileId: string }>(`holders/${at(clientId)}/companies`, {
      method: 'POST',
      body,
    }),
  /** The company's file, as the adviser prepares it. */
  file: (companyId: string) => read<CompanyFile>(`holders/${at(companyId)}/entity-file`),
  identity: (companyId: string) =>
    read<CompanyIdentity>(`holders/${at(companyId)}/entity-file/identity`),
  /** INV-61's items of the file, made once when the adviser opens it (idempotent). */
  open: (companyId: string) =>
    call<{ fileId: string; items: number }>(`holders/${at(companyId)}/entity-file/open`, {
      method: 'POST',
    }),
  /** Step 2 « Détention et contrôle »: the graph. */
  ownership: (companyId: string) =>
    read<CompanyOwnership>(`holders/${at(companyId)}/entity-file/ownership`),
  /** Step 3 « Personnes »: one card per person, the signature rule. */
  people: (companyId: string) => read<CompanyPeople>(`holders/${at(companyId)}/entity-file/people`),
  /** Step 2, compared with the register of beneficial owners (simulated; the adviser's only). */
  register: (companyId: string) =>
    read<CompanyRegister>(`holders/${at(companyId)}/entity-file/register`),
  /** Step 4 « Auto-certification fiscale » (INV-65's section, read by the following firm). */
  tax: (companyId: string) => read<CompanyTax>(`holders/${at(companyId)}/entity-file/tax`),
  /** INV-65's answers, saved whole; the register's country stays the first residence's. */
  saveTax: (companyId: string, answers: TaxAnswers) =>
    call<CompanyTax>(`holders/${at(companyId)}/entity-file/tax`, {
      method: 'PUT',
      body: { answers },
    }),
  /** « Confirmé par vous »: the status the answers lead to, confirmed. */
  confirmTax: (companyId: string) =>
    call<CompanyTax>(`holders/${at(companyId)}/entity-file/tax/status`, { method: 'POST' }),
  /** Step 5 « Origine des fonds et compte »: the company's account (#1176: the account alone). */
  funds: (companyId: string) => read<CompanyFunds>(`holders/${at(companyId)}/entity-file/funds`),
  /** The RIB just filed on its item, read (« Pièce d'abord »); unread, the fields are typed. */
  readRib: (companyId: string, documentId: string) =>
    call<CompanyFunds>(`holders/${at(companyId)}/entity-file/funds/rib`, {
      method: 'POST',
      body: { documentId },
    }),
  /** A field read accepted (`{ accept }`), or the IBAN and the holder typed. */
  setAccount: (
    companyId: string,
    body: { accept: 'iban' | 'accountHolder' } | { iban: string; accountHolder: string },
  ) =>
    call<CompanyFunds>(`holders/${at(companyId)}/entity-file/funds/account`, {
      method: 'PUT',
      body,
    }),
  /** « Retirer » the RIB while 1vest has not accepted it: its account goes with it. */
  withdrawRib: (companyId: string) =>
    call<CompanyFunds>(`holders/${at(companyId)}/entity-file/funds/withdraw`, {
      method: 'POST',
      body: { piece: 'rib' },
    }),
  /** « Ajouter au graphe » (D2 v215 `PAR-22-societe-saisie` 1): a link declared by the adviser. */
  addLink: (companyId: string, body: LinkBody) =>
    call<CompanyOwnership>(`holders/${at(companyId)}/entity-file/ownership`, {
      method: 'POST',
      body,
    }),
  /** « Modifier », « Retirer », « Valider » on one link. */
  actOnLink: (companyId: string, linkId: string, action: LinkAction, body: LinkBody = {}) =>
    call<CompanyOwnership>(
      `holders/${at(companyId)}/entity-file/ownership/links/${at(linkId)}/${action}`,
      { method: 'POST', body },
    ),
  /** A document read for the panel to pre-fill (« Lu sur … »): nothing proposed in the graph. */
  readProof: (companyId: string, documentId: string) =>
    call<{ documentId: string; found: number | null; links: ProofLink[] }>(
      `holders/${at(companyId)}/entity-file/ownership-reading`,
      { method: 'POST', body: { documentId } },
    ),
  /** A chart or a table just filed on its item, read: its links proposed in the graph. */
  readOwnership: (companyId: string, requirementId: string) =>
    call<CompanyOwnership>(`holders/${at(companyId)}/entity-file/ownership-reading`, {
      method: 'POST',
      body: { requirementId },
    }),
  /** « Ajouter la personne » (D2 v215 6): the new card, its roles, its piece if dropped. */
  addPerson: (companyId: string, body: Record<string, unknown>) =>
    call<{ personId: string }>(`holders/${at(companyId)}/entity-file/people`, {
      method: 'POST',
      body,
    }),
  /** The new card's piece, read: its fields proposed (« Lu automatiquement »). */
  readNewPiece: (companyId: string, documentId: string) =>
    call<NewPieceRead>(`holders/${at(companyId)}/entity-file/people/new-piece/reading`, {
      method: 'POST',
      body: { documentId },
    }),
  /** The new card's piece taken back (« Annuler », « Remplacer »). */
  withdrawNewPiece: (companyId: string, documentId: string) =>
    call<{ documentId: string }>(`holders/${at(companyId)}/entity-file/people/new-piece/withdraw`, {
      method: 'POST',
      body: { documentId },
    }),
  /** « Enregistrer » on a card (D2 v215 5): the function, the roles of a person added. */
  saveCard: (companyId: string, personId: string, body: Record<string, unknown>) =>
    call<{ personId: string }>(`holders/${at(companyId)}/entity-file/people/${at(personId)}/card`, {
      method: 'POST',
      body,
    }),
  /** « Retirer » a card the adviser added: the card and its roles, not the graph's link. */
  removePerson: (companyId: string, personId: string) =>
    call<{ personId: string }>(
      `holders/${at(companyId)}/entity-file/people/${at(personId)}/remove`,
      { method: 'POST', body: {} },
    ),
  /** « Règle de signature » (D2 v215 8): one or two signatories, its proof if read. */
  saveRule: (companyId: string, body: Record<string, unknown>) =>
    call<{ kind: string }>(`holders/${at(companyId)}/entity-file/people/rule`, {
      method: 'POST',
      body,
    }),
  /** Step 6 « Envoyer à … »: the whole file to the company's legal representative. */
  send: (companyId: string, body: { message?: string; locale: 'fr' | 'en' }) =>
    call<{ fileId: string; sentToHolderAt: string }>(`holders/${at(companyId)}/entity-file/send`, {
      method: 'POST',
      body,
    }),
}
