import type { BadgeTone } from '@1vest/ui'
import type { ItemStatus } from './entity-file'

/**
 * INV-64 « Personnes » as `core` serves it (`GET …/entity-file/people`, D1 v269 `Personnes`,
 * (suite) v29 `FiscalitePersonnesEtats` points 11 and 15): one card per person of the entity,
 * and the entity's signature rule. Types only, and the words the page derives from them: the read
 * itself is in `entity-people-read.ts`, from the server.
 */

/** Where a part of a card came from (« Lu sur un document », « Saisi par vous »…). */
export type PersonSource = 'document' | 'cap_table' | 'register' | 'team'
export type PersonMissing =
  | 'id_document'
  | 'identity'
  | 'residence'
  | 'function'
  | 'public_function'
export type PersonPieceStatus = 'requested' | 'received' | 'in_review' | 'accepted' | 'refused'

/** One part of a holding: « usufruit de 60 % de SC Montclar Patrimoine ». */
export type HoldingLink = { type: string; percentBp: number | null; into: string | null }

export type PersonAddress = {
  line1: string
  line2?: string
  postalCode: string
  city: string
  country: string
}

export type EntityPersonCard = {
  id: string
  civility: string | null
  firstNames: string
  lastName: string
  office: string | null
  representative: boolean
  signatory: { pending: boolean } | null
  owner: {
    shareBp: number | null
    basis: 'capital' | 'votes' | 'legal_representative'
    links: HoldingLink[]
    proposed: boolean
  } | null
  /**
   * The team added the person (« Ajouter une personne »): when, and whether the reader did
   * (« Fiche ajoutée par vous le … », point 13 a); absent or null for the register's.
   */
  added?: { at: string; byMe?: boolean; by?: string | null } | null
  /** A card the team added that `core` keeps on the file, and why (v43 2, v45). */
  kept?: {
    reason: 'powers_validated' | 'signature_rule' | 'holding_validated' | 'control_validated'
    at: string
    inReview?: boolean
    capitalBp?: number | null
  } | null
  /** « Bénéficiaire effectif » checked by the team, before any link in « Détention et contrôle ». */
  declaredOwner?: boolean
  /** « 1 lien à déclarer » (v34 2): declared so, and no link of hers in the graph yet. */
  linkOwed?: boolean
  identity: {
    birthDate: string | null
    birthPlace: string | null
    birthCountry: string | null
    nationalities: string[]
    source: PersonSource | null
    /** The team typed the birth (« Saisi par vous »). */
    birthSource: PersonSource | null
    /** Read on a piece or taken from the register: read only in the form (D1, point 10). */
    readOnly: boolean
  }
  residence: { address: PersonAddress | null; source: PersonSource | null }
  entityFunction: string | null
  contact: boolean
  idDocument: {
    type: string
    number: string
    expiresOn: string | null
    source: PersonSource | null
  } | null
  piece: {
    status: PersonPieceStatus
    files: { id: string; name: string; at: string }[]
    /** When the piece written on the card was given (« Déposée le … », (suite) v32). */
    depositedAt?: string | null
    /** Given after 1vest refused the item: the refusal's date (« remplace la pièce refusée le … »). */
    replaces?: string | null
  }
  publicFunction:
    | (PersonPublicFunction & {
        source: PersonSource | null
      })
    | null
  missing: PersonMissing[]
  /**
   * `remove`: « Retirer cette personne » (point 13), on a card the team added only. `report`:
   * « Signaler une erreur » on a value read on a piece or taken from the register (10 c).
   */
  can: { provide: boolean; withdraw: boolean; edit: boolean; remove?: boolean; report?: boolean }
  /** The team's reports of an error on the card and 1vest's answers (#1095, D1 (suite) v33). */
  reports?: PersonReport[]
}

/** « Quelle information ? » of « Signaler une erreur » on a card (10 c). */
export const PERSON_REPORT_INFOS = ['identity', 'document', 'function', 'other'] as const
export type PersonReportInfo = (typeof PERSON_REPORT_INFOS)[number]
/** « Quelle donnée ? » once « Identité » or « Pièce d'identité » is picked (D1 (suite) v47). */
export const PERSON_REPORT_DATA = {
  identity: ['last_name', 'first_names', 'birth_date', 'birth_place', 'nationality'],
  document: ['id_number', 'id_expires_on'],
} as const satisfies Partial<Record<PersonReportInfo, readonly PersonReportField[]>>
/** The field a correction names (`core`'s `PERSON_FIELDS` of a report). */
export type PersonReportField =
  | 'last_name'
  | 'first_names'
  | 'birth_date'
  | 'birth_place'
  | 'birth_country'
  | 'nationality'
  | 'id_number'
  | 'id_expires_on'
  | 'entity_function'

/**
 * One report as `core` serves it: sent and waiting (state 0), corrected (1), a piece asked (2),
 * the value kept with 1vest's answer (3). `shown`: its line at the bottom of the card, until
 * the section is next sent for review once answered.
 */
export type PersonReport = {
  id: string
  state: 'reported' | 'corrected' | 'piece_requested' | 'kept'
  at: string
  answeredAt: string | null
  info: PersonReportInfo
  field: PersonReportField | null
  by: string | null
  text: string
  correction: {
    field: PersonReportField
    value: string
    /** Its title, and whether it is the identity document written on the card. */
    document: { title: string | null; onCard: boolean }
  } | null
  answer: string | null
  /** « Laissé non renseigné par 1vest le … » instead of « Valeur gardée » (D3 v225 4). */
  leftEmpty?: boolean
  /** The piece 1vest asked: its item's kind, its subject, and whether a piece was given since. */
  request: { id: string; kind: string | null; subject: string; given: boolean } | null
  shown: boolean
}

/** A public function held, the person's own or a relative's ((suite) v31 point 12). */
export type PepFunction = {
  function: string | null
  country: string | null
  startsOn: string | null
  endsOn: string | null
}
export type PepRelative = PepFunction & { name: string | null; link: string | null }
export type PersonPublicFunction = {
  isPep: boolean
  closeToPep: boolean
  own?: PepFunction | null
  relatives?: PepRelative[]
}

/** « Son lien avec … », `core`'s `RELATIVE_LINKS`, in D1's order. */
export const RELATIVE_LINKS = [
  'spouse',
  'child',
  'child_spouse',
  'parent',
  'sibling',
  'associate',
] as const

/** What the card's form sends (`POST …/people/{personId}/card`): a key left out stays. */
export type PersonCardInput = {
  /** A card the team added: its name and roles are its own ((suite) v31 point 9). */
  civility?: string | null
  lastName?: string
  firstNames?: string
  roles?: { representative: boolean; signatory: boolean; owner: boolean }
  birthDate?: string | null
  birthPlace?: string | null
  birthCountry?: string | null
  nationalities?: string[]
  address?: PersonAddress | null
  entityFunction?: string | null
  contact?: boolean
  publicFunction?: PersonPublicFunction | null
}
export const PERSON_CARD_KEYS = [
  'birthDate',
  'birthPlace',
  'birthCountry',
  'nationalities',
  'address',
  'entityFunction',
  'contact',
  'publicFunction',
  'civility',
  'lastName',
  'firstNames',
  'roles',
] as const satisfies readonly (keyof PersonCardInput)[]

/** « Enregistrer la fiche » on the new card: its roles, name, what a card takes, its piece. */
export type NewPersonInput = Omit<PersonCardInput, 'roles'> & {
  roles: { representative: boolean; signatory: boolean; owner: boolean; contact: boolean }
  civility: string | null
  lastName: string
  firstNames: string
  piece?: {
    documentId: string
    backDocumentId?: string
    type?: string
    number?: string
    expiresOn?: string
    /** The birth fields kept as read: « Lu sur un document »; the others typed. */
    read?: ('birthDate' | 'birthPlace' | 'nationality')[]
  }
}

/** The fields the new card's reading proposes (9 b): its name too; the piece's own kept aside. */
export const NEW_FIELDS = [
  'civility',
  'lastName',
  'firstNames',
  'birthDate',
  'birthPlace',
  'birthCountry',
  'nationality',
  'type',
  'number',
  'expiresOn',
] as const
export type NewField = (typeof NEW_FIELDS)[number]
/** The civilities a card takes, as `core` keeps them. */
export const CIVILITIES = ['M.', 'Mme'] as const

export type EntityPeople = {
  itemId: string | null
  persons: EntityPersonCard[]
  rule: {
    kind: 'one_of_n' | 'two_of_n' | 'delegation'
    limit: number | null
    signatories: string[]
    reference: string | null
    document: { id: string; title: string; at: string } | null
    status: ItemStatus | null
    /** The item « Pouvoirs des signataires »: a delegation is deposited on it ((suite) v31 14 b). */
    itemId: string | null
    /** The people it names, as the team chose them (point 14); null: every signatory. */
    people: string[] | null
    /** « Saisi par vous » (14 d): the team saved it. */
    source: 'team' | null
    /** « Règle de signature à revoir » (13 c): the people it named, taken off the file. */
    review?: string[]
    /** « Les statuts » (14 a): the articles deposited in « Identité de l'entité », newest first. */
    articles: { id: string; title: string }[]
    /** The commitment's amount, in cents: a delegation's limit under it does not sign it (14 b). */
    commitment: number | null
    /** « Modifier »: who fills the file, while the powers are not under review or decided. */
    canEdit: boolean
  }
  canFill: boolean
  /** « Ajouter une personne »: who fills the file, while the cards may be typed on. */
  canAdd?: boolean
  /** The refusal the team answers ((suite) v32, #1092): its reason, once, under the title. */
  refusal?: { at: string; code: string | null; message: string | null } | null
}

/** `core`'s kinds of identity document (`DOCUMENT_TYPES`), in D1's order. */
export const PERSON_DOCUMENT_TYPES = ['identity_card', 'passport', 'residence_permit'] as const

/** The fields a person's piece gives, as `core` reads and saves them. */
export const PERSON_FIELDS = [
  'type',
  'number',
  'expiresOn',
  'birthDate',
  'birthPlace',
  'nationality',
] as const
export type PersonField = (typeof PERSON_FIELDS)[number]

/** « Bastien Montclar ». */
export const nameOf = (p: Pick<EntityPersonCard, 'firstNames' | 'lastName'>) =>
  `${p.firstNames} ${p.lastName}`.trim()

/** Each card's own anchor on the page. */
export const cardAnchor = (personId: string) => `personne-${personId}`

/**
 * The rule's box: where the bar leads while the rule is to review (13 c). Here, not in the
 * client step, so that the server page reads the string and not a client reference.
 */
export const RULE_BOX = 'inv-ep-rule'

/** The refusal's banner ((suite) v32): « Lire la raison », INV-61's « Voir les personnes ». */
export const REFUSAL_ANCHOR = 'refus'

/** The badge of a piece once given: the item's state in INV-61's words and tones. */
export const PIECE_TONE: Record<Exclude<PersonPieceStatus, 'requested'>, BadgeTone> = {
  received: 'info',
  in_review: 'info',
  accepted: 'success',
  refused: 'error',
}
