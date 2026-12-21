import { createMistral } from '@ai-sdk/mistral'
import { generateText, Output } from 'ai'
import { z } from 'zod'
import { TRANSCRIPTION_BASE_URL } from '../dictation/voxtral'
import type { ClientFormEngine, ClientFormRead, PrefillLists } from '../domain/clients/prefill'
import type { AddressEngine, AddressRead } from '../domain/files/address-reading'
import type { RibEngine, RibRead } from '../domain/files/bank-reading'
import { DOCUMENT_TYPES, PROOF_TYPES } from '../domain/files/fields'
import type { IdentityEngine, IdentityRead } from '../domain/files/identity-reading'
import { PIECE_TYPES, type PieceEngine, type PieceRead } from '../domain/files/piece-reading'
import type { RegistryEngine, RegistryRead } from '../domain/files/registry-reading'
import {
  RESIDENCE_PROOF_TYPES,
  type ResidenceEngine,
  type ResidenceRead,
} from '../domain/files/residence-reading'
import type { KidEngine, KidReading } from '../domain/funds/kid-reading'
import type { AccountsEngine, AccountsRead } from '../domain/institutional/entity-accounts'
import type {
  OwnershipEngine,
  OwnershipRead,
} from '../domain/institutional/entity-ownership-reading'
import type { TeamRequestEngine, TeamRequestRead } from '../domain/institutional/team-request'
import type { AgreementEngine, AgreementRead } from '../domain/remuneration/agreement-version'
import type { InstructionEngine, InstructionRead } from '../domain/remuneration/attributions'
import type { InvoiceEngine, InvoiceRead } from '../domain/remuneration/billing'
import {
  EVIDENCE_KINDS,
  type EvidenceEngine,
  type EvidenceRead,
} from '../domain/subscriptions/evidence-reading'
import type { FormRead, MandateRead } from '../domain/subscriptions/paper-checks'
import {
  type FormReading,
  type PaperEngine,
  ReadingUnavailable,
  type Scan,
} from '../domain/subscriptions/paper-reading'
import {
  IDENTITY_SIDES,
  RECEIVED_PARTS,
  type ReceivedEngine,
  type ReceivedLists,
  type ReceivedRead,
} from '../domain/subscriptions/received-reading'
import { SOURCES_OF_FUNDS } from '../domain/subscriptions/service'

/**
 * The engine of the automatic reading of a paper form and its mandate (#243, D2 PAR-33), and of
 * the evidence of the origin of the funds of « Remplir pour le client » (#239), of a message
 * received by the middle office (BO-21-saisir-envoye, D3 v128 to v132), of a file's RIB and
 * proof of address (« Pièce d'abord », `files/bank-reading.ts`, `files/address-reading.ts`), of
 * a new identity piece (`files/identity-reading.ts`), of a piece of a file (D3 v123, BO-41) and
 * of a client form read to pre-fill a new client (PAR-23, `clients/prefill.ts`):
 * Mistral, the
 * product owner's choice
 * of 30 November 2026, called through the AI SDK from `core` only (inference ADR).
 *
 * - The EU endpoint, the dictation's host (`TRANSCRIPTION_BASE_URL`): the closed list of hosts
 *   does not grow.
 * - A model zero data retention covers: Mistral Small 4 (26.03) is generally available (read on
 *   30 November 2026), pinned by its dated name. A change of model is a reviewed change of this
 *   line.
 * - The scan goes inline, as a data URL, never as a URL the provider would fetch.
 * - No telemetry: the AI SDK records nothing of the scan or of what was read. A failure gives
 *   nothing of the provider's message, which may quote the scan.
 */
export const READING_BASE_URL = TRANSCRIPTION_BASE_URL
export const READING_MODEL = 'mistral-small-2603'
/** How long the provider has to read one scan. */
export const READING_TIMEOUT_MS = 45_000
/** A subscription form has a handful of pages; a longer scan is not read past them. */
const PAGE_LIMIT = 8

const day = z.string().nullable().describe('A date as YYYY-MM-DD, or null.')

const FORM = z.object({
  subscriber: z.string().nullable().describe('The subscriber: first names and last name.'),
  fund: z.string().nullable().describe('The fund subscribed, as written.'),
  shareClass: z.string().nullable().describe('The share class (« part »), as written: A, B…'),
  amountEuros: z.number().nullable().describe('The amount subscribed, in euros.'),
  entryFeePercent: z.number().nullable().describe('The entry fee, in percent of the amount.'),
  signed: z.boolean().nullable().describe("Whether the subscriber's signature is on the form."),
  signedOn: day.describe("The date written beside the subscriber's signature."),
  receivedOn: day.describe('The date in the box « Réservé au conseiller », page 4.'),
  pageCount: z.number().nullable().describe('How many pages the scan has.'),
  pages: z
    .object({
      subscriber: z.number().nullable(),
      fundAndClass: z.number().nullable(),
      amountAndFees: z.number().nullable(),
      signature: z.number().nullable(),
      receivedOn: z.number().nullable(),
    })
    .describe(
      'The page, from 1, where each was read: the subscriber, the fund and class, the amount ' +
        "and fee, the subscriber's signature, the date of receipt; null when not found.",
    ),
})

const MANDATE = z.object({
  holder: z.string().nullable().describe("The account holder's name."),
  iban: z.string().nullable().describe('The IBAN, as written.'),
  signed: z.boolean().nullable().describe("Whether the holder's signature is on the mandate."),
  signedOn: day.describe("The date written beside the holder's signature."),
  pageCount: z.number().nullable().describe('How many pages the scan has.'),
})

/**
 * A code among a list, said in the description rather than as an enum: the provider does not hold
 * the model to a schema (`strictJsonSchema` is off), and one answer outside the list must not lose
 * the whole reading. The reading keeps a code of the list only (`received-reading.ts`).
 */
const codes = (list: readonly string[], text: string) =>
  z
    .string()
    .nullable()
    .describe(`${text} One of: ${list.join(', ')}; null when none fits.`)

/**
 * The evidence of the origin of the funds (#239): its codes said, not held as an enum, so that
 * one answer out of a list loses that answer only, never the reading (#336).
 */
const EVIDENCE = z.object({
  kind: codes(EVIDENCE_KINDS, 'The kind of document.'),
  sourceOfFunds: z
    .array(z.string())
    .nullable()
    .describe(
      `The origins of the funds the document shows. Each one of: ${SOURCES_OF_FUNDS.join(', ')}.`,
    ),
  sourceOfFundsDetail: z
    .string()
    .nullable()
    .describe('One or two French sentences on what the document shows: what, when, how much.'),
})

/**
 * What only helps the middle office check (the hour, the sentences, a notice's years, the pages):
 * a value of the wrong type is none, never the whole reading, which is charged before it is made.
 */
const loose = z.string().nullish().catch(null)
const whole = z.union([z.number(), z.string()]).nullish().catch(null)

/** A message received for a client: the day, the address, and D3 v128's other fields. */
const receivedSchema = (lists: ReceivedLists) =>
  z.object({
    sentOn: day.describe('The day the e-mail was sent or the letter dated.'),
    sentTime: loose.describe(
      'The hour the e-mail was sent, as HH:MM on 24 hours; null when none is written.',
    ),
    sentOffset: loose.describe(
      'The offset from UTC written with that hour, as +HH:MM or -HH:MM; null if none.',
    ),
    address: z
      .object({
        line1: z.string().nullable().describe('Number and street.'),
        line2: z.string().nullable().describe('Building, floor, or another line; null if none.'),
        postalCode: z.string().nullable(),
        city: z.string().nullable(),
        country: z
          .string()
          .nullable()
          .describe(
            'The country as an ISO 3166-1 alpha-2 code (FR, BE…); FR when none is written.',
          ),
      })
      .nullable()
      .describe('The new residence address the sender gives; null when none is given.'),
    phone: z.string().nullable().describe('The mobile phone number the sender gives, as written.'),
    situation: z
      .object({
        professionalStatus: codes(lists.professionalStatuses, 'The professional status.'),
        profession: z.string().nullable().describe('The profession, as written.'),
        sector: codes(
          lists.sectors,
          'The sector of activity (naf_a to naf_u: the sections of the NAF).',
        ),
        company: z.string().nullable().describe('The employer or the firm, as written.'),
        incomeBand: codes(lists.bands.income, 'The yearly income, as its band.'),
        netWealthBand: codes(lists.bands.netWealth, 'The net wealth, as its band.'),
        financialAssetsBand: codes(
          lists.bands.financialAssets,
          'The financial assets, as their band.',
        ),
        debtServiceBand: codes(
          lists.bands.debtService,
          'The yearly repayments of debts, as their band.',
        ),
        sourceOfFunds: z
          .array(z.string())
          .nullable()
          .describe(
            `Where the wealth mainly comes from, each one of: ${lists.origins.join(', ')}.`,
          ),
        sourceOfFundsDetail: z
          .string()
          .nullable()
          .describe('What the sender says of the origin of the wealth, in one or two sentences.'),
      })
      .nullable()
      .describe('The professional and financial situation the sender gives; null when none.'),
    proof: z
      .object({
        type: codes(PROOF_TYPES, 'The kind of proof of address.'),
        date: day.describe('The date of the bill, notice or certificate.'),
        name: z.string().nullable().describe('The name the proof is in, as written.'),
        line1: z.string().nullable().describe('Number and street of the address on the proof.'),
        postalCode: z.string().nullable(),
        city: z.string().nullable(),
      })
      .nullable()
      .describe('A proof of address enclosed (a bill, a tax notice…); null when none.'),
    residences: z
      .array(
        z.object({
          country: z.string().nullish().describe('The country as an ISO 3166-1 alpha-2 code.'),
          tin: z
            .union([z.string(), z.number()])
            .nullish()
            .describe('The tax identification number for that country, as written; null if none.'),
        }),
      )
      .nullish()
      .describe(
        'The countries of tax residence the piece gives (a tax notice, a message); null when none.',
      ),
    identity: z
      .object({
        type: codes(DOCUMENT_TYPES, 'The kind of identity piece.').optional(),
        number: z.string().nullish().describe("The piece's number, as written."),
        issuedOn: day.describe('The date of issue.').optional(),
        expiresOn: day.describe('The date of expiry (« valable jusqu’au »).').optional(),
        issuingCountry: z.string().nullish().describe('The issuing country, ISO 3166-1 alpha-2.'),
        sex: z.string().nullish().describe('The sex written on the piece: F or M.'),
        lastName: z.string().nullish().describe('The last name (« Nom »), as written.'),
        firstNames: z.string().nullish().describe('The first names (« Prénoms »), as written.'),
        birthDate: day.describe('The date of birth.').optional(),
        birthPlace: z.string().nullish().describe('The place of birth, as written.'),
        birthCountry: z.string().nullish().describe('The country of birth, ISO 3166-1 alpha-2.'),
        nationality: z.string().nullish().describe('The nationality, ISO 3166-1 alpha-2.'),
        sides: codes(IDENTITY_SIDES, 'The sides of the piece received.').optional().catch(null),
      })
      .nullish()
      .describe('An identity piece received (its front and back); null when none.'),
    rib: z
      .object({
        iban: z.string().nullish().describe('The IBAN, as written.'),
        bic: z.string().nullish().describe('The BIC (SWIFT code), as written.'),
        accountHolder: z.string().nullish().describe("The account holder's name, as written."),
      })
      .nullish()
      .describe('A RIB received; null when none.'),
    quotes: z
      .object({
        situation: loose.describe(
          'The sentence that gives the situation read, copied word for word.',
        ),
        origin: loose.describe(
          'The sentence that gives the origin of the wealth, copied word for word.',
        ),
      })
      .nullish()
      .catch(null)
      .describe('The sentences the situation and the origin are read in; null when none.'),
    taxNotice: z
      .object({
        noticeYear: whole.describe('The year of the notice.'),
        incomeYear: whole.describe('The year of the income it taxes.'),
      })
      .nullish()
      .catch(null)
      .describe('A tax notice enclosed (« Avis 2026 sur les revenus 2025 »); null when none.'),
    contents: z
      .object({
        pageCount: whole.describe('How many pages.'),
        parts: z
          .array(z.string().nullable().catch(null))
          .nullish()
          .catch(null)
          .describe(`What the pages hold, each one of: ${RECEIVED_PARTS.join(', ')}.`),
      })
      .nullish()
      .catch(null)
      .describe('What the piece holds; null when not read.'),
  })

/** A whole number written as a number or as digits; null otherwise. */
const wholeOrNull = (v: number | string | null | undefined) => {
  const n = typeof v === 'string' && /^\d+$/.test(v.trim()) ? Number(v) : v
  return typeof n === 'number' && Number.isInteger(n) ? n : null
}

const OWNERSHIP = z.object({
  links: z
    .array(
      z.object({
        holderKind: z
          .enum(['person', 'entity'])
          .describe('Whether the holder is a natural person or a company, a fund, a trust…'),
        firstNames: z.string().nullable().describe('A person’s first names, as printed.'),
        lastName: z.string().nullable().describe('A person’s last name, as printed.'),
        entityName: z.string().nullable().describe('An entity’s name, as printed.'),
        heldName: z
          .string()
          .nullable()
          .describe(
            'The entity held, as printed; null when it is the company the document is about.',
          ),
        nature: z
          .enum(['owns_capital', 'owns_voting_rights', 'usufruct', 'bare_ownership'])
          .nullable()
          .describe(
            'Capital in full ownership (owns_capital), voting rights alone, usufruct, or bare ownership.',
          ),
        percent: z.number().nullable().describe('The share held, in percent (0 to 100).'),
        page: z.number().nullable().describe('The page of the document where the link is read.'),
      }),
    )
    .describe(
      'Every link « X holds n % of Y » the document shows, one per holder and entity held.',
    ),
})

const ACCOUNTS = z.object({
  year: z
    .number()
    .nullable()
    .describe('The year the financial year closes (« exercice clos le … »), as printed.'),
  currency: z
    .string()
    .nullable()
    .describe('The currency the accounts are drawn up in, as an ISO 4217 code (EUR, USD…).'),
  balanceSheet: z
    .number()
    .nullable()
    .describe('The balance sheet total (« total du bilan », « total général »), in that currency.'),
  turnover: z
    .number()
    .nullable()
    .describe('The net turnover (« chiffre d’affaires net »), in that currency.'),
  equity: z.number().nullable().describe('The equity (« capitaux propres »), in that currency.'),
  operatingIncome: z
    .number()
    .nullable()
    .describe(
      'The total operating income (« total des produits d’exploitation »), in that currency.',
    ),
  financialIncome: z
    .number()
    .nullable()
    .describe(
      'The total financial income (« total des produits financiers »: dividends, interest), in that currency.',
    ),
  financialAssets: z
    .number()
    .nullable()
    .describe(
      'The net financial fixed assets (« immobilisations financières », net) plus the net marketable securities (« valeurs mobilières de placement »), in that currency.',
    ),
})

const RIB = z.object({
  iban: z.string().nullable().describe('The IBAN, as written.'),
  bic: z.string().nullable().describe('The BIC (SWIFT code), as written.'),
  accountHolder: z.string().nullable().describe("The account holder's name, as written."),
})

const INVOICE = z.object({
  number: z.string().nullable().describe('The invoice number, as written.'),
  amountWithTaxEuros: z
    .number()
    .nullable()
    .describe('The total amount including VAT (« toutes taxes comprises »), in euros.'),
  vatEuros: z.number().nullable().describe('The VAT amount (« TVA »), in euros.'),
  issuer: z.string().nullable().describe('Who issued the invoice, its name as written.'),
  addressee: z.string().nullable().describe('Who the invoice is addressed to, as written.'),
})

const INSTRUCTION = z.object({
  holderName: z
    .string()
    .nullable()
    .describe('The client who signs: first names and last name, or a company name.'),
  fund: z.string().nullable().describe('The fund whose units the instruction moves, as written.'),
  classCode: z.string().nullable().describe('The share class, as written (A, A1, B…).'),
  newFirm: z.string().nullable().describe('The adviser firm the client joins; null if none.'),
  formerFirm: z.string().nullable().describe('The adviser firm the client leaves.'),
  effectiveOn: day.describe('The day the change takes effect.'),
  signedOn: day.describe('The day the client signed the instruction.'),
  reason: z
    .string()
    .nullable()
    .describe('One short sentence in French saying why, drawn from the instruction.'),
  page: z
    .number()
    .int()
    .nullable()
    .catch(null)
    .describe('The page, from 1, where the instruction itself is written; null when unsure.'),
})

const TEAM_REQUEST = z.object({
  signer: z.string().nullable().describe('Who signs the request: first names and last name.'),
  signerTitle: z
    .string()
    .nullable()
    .describe('What the signer is, as written (« administrateur de l’équipe », « président »).'),
  action: z
    .enum(['invite', 'change', 'revoke'])
    .nullable()
    .catch(null)
    .describe(
      'What it asks: invite a new person, change the access of a person who has one, or end it.',
    ),
  person: z.string().nullable().describe('The person the request is about: first and last name.'),
  email: z.string().nullable().describe("That person's e-mail address, as written."),
  jobTitle: z.string().nullable().describe('What that person does, as written (« Trésorière »).'),
  external: z
    .boolean()
    .nullable()
    .catch(null)
    .describe('True for an outside adviser (a lawyer, an accountant), false for its own staff.'),
  role: z
    .enum(['viewer', 'preparer', 'signatory', 'team_admin'])
    .nullable()
    .catch(null)
    .describe(
      'The access asked: viewer (« lecteur », reads), preparer (« préparateur », prepares ' +
        'subscriptions), signatory (« signataire », signs), team_admin (« administrateur »).',
    ),
  scope: z
    .string()
    .nullable()
    .describe(
      'What the access covers, as written: the whole group, one entity (its name), or one ' +
        'subscription (its reference).',
    ),
  endsOn: day.describe('The day the access ends, when one is given.'),
  signedOn: day.describe('The day the request was signed.'),
  reason: z
    .string()
    .nullable()
    .describe('One short sentence in French saying why, drawn from the request.'),
  page: z
    .number()
    .int()
    .nullable()
    .catch(null)
    .describe('The page, from 1, where the request itself is written; null when unsure.'),
})

const PROOF = z.object({
  type: z
    .enum(PROOF_TYPES)
    .nullable()
    .describe('The kind of proof, among the codes given; null when none fits.'),
  date: day.describe('The date of the document (its issue or billing date).'),
  line1: z.string().nullable().describe('Number and street of the address it is sent to.'),
  line2: z.string().nullable().describe('Building, floor, or another line; null if none.'),
  postalCode: z.string().nullable(),
  city: z.string().nullable(),
  country: z
    .string()
    .nullable()
    .describe('The country as an ISO 3166-1 alpha-2 code (FR, BE…); null when none is written.'),
})

const RESIDENCE = z.object({
  type: z
    .enum(RESIDENCE_PROOF_TYPES)
    .nullable()
    .describe('The kind of proof, among the codes given; null when none fits.'),
  country: z
    .string()
    .nullable()
    .describe(
      'The country of the residence it proves, as an ISO 3166-1 alpha-2 code (BE, CH…); null when none is written.',
    ),
  name: z.string().nullable().describe('The person it is made out to, as written.'),
  date: day.describe('The date of the document (its issue date).'),
})

const REGISTRY = z.object({
  date: day.describe(
    'The date the extract was issued or is up to date at (« à jour au », « délivré le »).',
  ),
  legalName: z.string().nullable().describe('The company’s name (« Dénomination »), as written.'),
  registrationNumber: z
    .string()
    .nullable()
    .describe('The SIREN, nine digits, as written (in « RCS … » or « Immatriculation »).'),
  president: z
    .string()
    .nullable()
    .describe(
      'The person who heads it (président, gérant or directeur général): first names and last name, as written; null for a company.',
    ),
})

const IDENTITY_PIECE = z.object({
  type: z
    .enum(DOCUMENT_TYPES)
    .nullable()
    .describe('The kind of piece, among the codes given; null when none fits.'),
  number: z.string().nullable().describe("The document's number, as written."),
  issuedOn: day.describe('The date of issue.'),
  expiresOn: day.describe('The date of expiry (« valable jusqu’au »).'),
  issuingCountry: z
    .string()
    .nullable()
    .describe('The issuing country as an ISO 3166-1 alpha-2 code (FR, BE…).'),
  sex: z.enum(['F', 'M']).nullable().describe('The sex written on the piece.'),
  lastName: z.string().nullable().describe('The last name (« Nom »), as written.'),
  firstNames: z.string().nullable().describe('The first names (« Prénoms »), as written.'),
  birthDate: day.describe('The date of birth.'),
  birthPlace: z.string().nullable().describe('The place of birth (commune or city), as written.'),
  birthCountry: z
    .string()
    .nullable()
    .describe('The country of birth as an ISO 3166-1 alpha-2 code; null when none is written.'),
  nationality: z
    .string()
    .nullable()
    .describe('The nationality as an ISO 3166-1 alpha-2 code (FR for « Française »).'),
  sides: z
    .enum(IDENTITY_SIDES)
    .nullable()
    .catch(null)
    .describe('The sides of the piece the image shows: front, back or both; null when unsure.'),
})

// Each field falls to null on a shape out of place: one odd field never loses the reading.
const page = z
  .number()
  .nullable()
  .catch(null)
  .describe('The page it was read on, from 1; null when not read.')
const KID = z.object({
  shareClass: z
    .string()
    .nullable()
    .catch(null)
    .describe('The share class the document is for, as written (« Part A », « Part I »).'),
  isin: z.string().nullable().catch(null).describe('The ISIN code of the share class, as written.'),
  currency: z
    .string()
    .nullable()
    .catch(null)
    .describe('The currency of the share class, as an ISO 4217 code.'),
  minimumEuros: z
    .number()
    .nullable()
    .catch(null)
    .describe('The minimum initial subscription, in the currency of the share class.'),
  entryFeePercent: z
    .number()
    .nullable()
    .catch(null)
    .describe('The maximum entry fee (« droits d’entrée », « coûts d’entrée »), as a percentage.'),
  investors: z
    .array(z.enum(['natural_person', 'legal_person', 'insurer', 'financial_institution']))
    .nullable()
    .catch(null)
    .describe(
      'Who may subscribe the share class, as its subscription terms say (« Modalités de souscription », « souscrites par », « tout investisseur »), not the target market (« Investisseurs de détail visés »), which a KID gives alike for every class: natural_person for « personne physique », legal_person for « personne morale », insurer for insurance companies, financial_institution for banks and other financial institutions; « tout investisseur » is natural_person and legal_person; null when not said.',
    ),
  professionalOnly: z
    .boolean()
    .nullable()
    .catch(null)
    .describe(
      'True when the subscription terms reserve the share class to professional clients (« clients professionnels », « investisseurs professionnels »), false when they open it to investors who are not; not read from the target market (« Investisseurs de détail visés »); null when not said.',
    ),
  pages: z
    .object({
      shareClass: page,
      isin: page,
      currency: page,
      minimum: page,
      entryFee: page,
      investors: page,
    })
    .nullable()
    .catch(null),
  pageCount: z.number().nullable().catch(null).describe('How many pages the document has.'),
})

const PIECE = z.object({
  legible: z.boolean().nullable().describe('Whether the whole document can be read clearly.'),
  complete: z
    .boolean()
    .nullable()
    .describe('Whether every page, side and signature the document needs is there.'),
  type: z
    .enum(PIECE_TYPES)
    .nullable()
    .describe('The kind of document, among the codes given; null when none fits.'),
  name: z
    .string()
    .nullable()
    .describe('The name the document is in: first names and last name, or a company name.'),
  birthDate: day.describe('The date of birth written on an identity document.'),
  issuingCountry: z
    .string()
    .nullable()
    .describe('The State that issued an identity document, as an ISO 3166-1 alpha-2 code.'),
  issuedOn: day.describe('The date an identity document was issued.'),
  expiresOn: day.describe('The date an identity document expires.'),
  documentDate: day.describe(
    'The date of a bill, notice, receipt or statement, or the day a register extract was issued.',
  ),
  incomeYear: whole.describe(
    'The year of the income a tax notice is for, as printed on it; null otherwise.',
  ),
  postalCode: z
    .string()
    .nullable()
    .describe('The postal code of the address a proof of address gives; null otherwise.'),
})

/** A signed distribution agreement (BO-51 « Enregistrer une nouvelle version »). */
const AGREEMENT = z.object({
  signedOn: z
    .string()
    .nullable()
    .catch(null)
    .describe('The day the agreement was signed, next to the signatures, as YYYY-MM-DD.'),
  signedPage: z.number().nullable().catch(null).describe('The page of the signatures, from 1.'),
  startsOn: z
    .string()
    .nullable()
    .catch(null)
    .describe(
      'The day the agreement takes effect (« entre en vigueur », « date d’effet »), as YYYY-MM-DD.',
    ),
  startsArticle: z
    .string()
    .nullable()
    .catch(null)
    .describe('The number of the article that gives that day, as written (« 1 », « 2.1 »).'),
  annexPage: z
    .number()
    .nullable()
    .catch(null)
    .describe('The page of the annex that lists the rates by fund and share class, from 1.'),
  pageCount: z.number().nullable().catch(null).describe('The number of pages of the document.'),
  model: z
    .enum(['retrocession', 'no_retrocession'])
    .nullable()
    .catch(null)
    .describe(
      'How the firm is paid: « retrocession » when it receives a share of the management fee (and the entry fees), « no_retrocession » when it receives the entry fees only.',
    ),
  modelArticle: z.string().nullable().catch(null).describe('The article that says it, as written.'),
  frequency: z
    .enum(['quarterly'])
    .nullable()
    .catch(null)
    .describe('How often the statements are drawn up: « quarterly » when each quarter.'),
  frequencyArticle: z
    .string()
    .nullable()
    .catch(null)
    .describe('The article that says it, as written.'),
  minimumEuros: z
    .number()
    .nullable()
    .catch(null)
    .describe(
      'The least amount paid on a statement, in euros, below which it is carried to the next one; null when none is set.',
    ),
  minimumArticle: z
    .string()
    .nullable()
    .catch(null)
    .describe('The article that says it, as written.'),
  invoicing: z
    .enum(['self_billing', 'firm_invoice'])
    .nullable()
    .catch(null)
    .describe(
      'Who draws up the invoice: « self_billing » when 1vest draws it up in the firm’s name (autofacturation), « firm_invoice » when the firm sends its own.',
    ),
  invoicingArticle: z
    .string()
    .nullable()
    .catch(null)
    .describe('The article that says it, as written.'),
  rates: z
    .array(
      z.object({
        fund: z.string().nullable().catch(null).describe('The fund, as written.'),
        classCode: z
          .string()
          .nullable()
          .catch(null)
          .describe('The share class code, as written (A, A1, B…), without the word « Part ».'),
        entryFeePercent: z
          .number()
          .nullable()
          .catch(null)
          .describe(
            'The ceiling of the entry fee (« droits d’entrée ») for that class, as a percentage.',
          ),
        retrocessionPercentOfFee: z
          .number()
          .nullable()
          .catch(null)
          .describe(
            'The retrocession for that class as a percentage of the management fee (« des frais de gestion »); null when the annex gives none.',
          ),
      }),
    )
    .catch([])
    .describe('Each line of the annex of rates.'),
})

/**
 * One value of a client information form (PAR-23): the value, the page it was read on, and
 * whether it reads clearly (D0 ProposedField: « Lecture nette » or « Lecture incertaine »). A
 * value of the wrong shape is none, never the whole reading.
 */
const readOf = <T extends z.ZodTypeAny>(value: T, text: string) =>
  z
    .object({
      value: value.describe(text),
      page: z.number().nullable().catch(null).describe('The page, from 1, where it was read.'),
      clear: z
        .boolean()
        .nullable()
        .catch(null)
        .describe(
          'True when every character reads clearly; false when one is doubtful, crossed out or hard to read.',
        ),
    })
    .nullable()
    .catch(null)

/** An amount: one figure, or a range's two ends, and the words it is written in. */
const amountOf = () =>
  z
    .object({
      from: z
        .number()
        .nullable()
        .catch(null)
        .describe('The amount, or the low end of a range; null when only a high end is written.'),
      to: z
        .number()
        .nullable()
        .catch(null)
        .describe(
          'The high end of a range (« moins de 25 000 € » gives it alone); null for one amount.',
        ),
      above: z
        .boolean()
        .nullable()
        .catch(null)
        .describe('True when only a low end is written (« plus de 200 000 € »), given in from.'),
      written: z.string().nullable().catch(null).describe('The amount as written (« 180 000 € »).'),
      handwritten: z
        .boolean()
        .nullable()
        .catch(null)
        .describe('True when the amount is written by hand on a printed form.'),
    })
    .nullable()

/** A client form's schema, its situation read in the file's own origins. */
const clientFormOf = (lists: PrefillLists) =>
  z.object({
    sex: readOf(z.enum(['F', 'M']).nullable(), 'F for « Madame », M for « Monsieur ».'),
    lastName: readOf(z.string().nullable(), 'The last name, as written.'),
    firstNames: readOf(z.string().nullable(), 'The first names, as written.'),
    birthDate: readOf(z.string().nullable(), 'The date of birth as YYYY-MM-DD.'),
    birthPlace: readOf(
      z.string().nullable(),
      'The place of birth: the commune or city, as written.',
    ),
    birthCountry: readOf(
      z.string().nullable(),
      'The country of birth as an ISO 3166-1 alpha-2 code; FR for a French commune.',
    ),
    nationality: readOf(z.string().nullable(), 'The nationality as an ISO 3166-1 alpha-2 code.'),
    profession: readOf(z.string().nullable(), 'The profession, as written.'),
    address: readOf(
      z
        .object({
          line1: z.string().nullable().describe('Number and street.'),
          line2: z.string().nullable().describe('Building, floor, or another line; null if none.'),
          postalCode: z.string().nullable(),
          city: z.string().nullable(),
          country: z
            .string()
            .nullable()
            .describe('The country as an ISO 3166-1 alpha-2 code; FR when none is written.'),
        })
        .nullable(),
      'The residence address.',
    ),
    email: readOf(z.string().nullable(), 'The e-mail address, as written.'),
    mobilePhone: readOf(z.string().nullable(), 'The mobile phone number, as written.'),
    income: readOf(
      amountOf(),
      'The yearly income of the household (revenus annuels), as figures in euros.',
    ),
    netWealth: readOf(amountOf(), 'The net wealth (patrimoine net), as figures in euros.'),
    financialAssets: readOf(
      amountOf(),
      'The financial assets (patrimoine financier, placements), as figures in euros.',
    ),
    origins: readOf(
      z
        .object({
          codes: z
            .array(z.string())
            .nullable()
            .catch(null)
            .describe(
              `Each origin named, as one of: ${lists.origins.join(', ')}; a word that answers none is other.`,
            ),
          written: z.string().nullable().catch(null).describe('The origins as written.'),
        })
        .nullable(),
      'Where the wealth comes from (origine des fonds, du patrimoine).',
    ),
    pageCount: z.number().nullable().catch(null).describe('How many pages the document has.'),
    pages: z
      .array(
        z.object({
          page: z.number().catch(0),
          title: z.string().nullable().catch(null),
        }),
      )
      .nullable()
      .catch(null)
      .describe(
        'Each page, from 1, with its own heading as written (« Identité »…); null if none.',
      ),
  })

const ASK = {
  clientForm:
    'Voici un document rempli pour un client : la fiche de connaissance client d’un cabinet de ' +
    'conseil, ou un bulletin de souscription rempli pour un autre fonds. Relevez seulement ce qui ' +
    'y est écrit sur le client : sa civilité, son nom, ses prénoms, sa date et son lieu de ' +
    'naissance, son pays de naissance, sa nationalité, sa profession, son adresse de résidence, ' +
    'son e-mail et son téléphone mobile ; et sa situation financière quand elle y figure : ' +
    'ses revenus annuels, son patrimoine net et son patrimoine financier, chacun en chiffres ' +
    '(une fourchette avec ses deux bornes) et tel qu’il est écrit, et l’origine de son ' +
    'patrimoine parmi les codes proposés, telle qu’elle est écrite. Pour chacun, donnez la page où vous l’avez lu et dites ' +
    'si la lecture est nette ou si un caractère est douteux. Donnez aussi le nombre de pages et ' +
    'le titre de chaque page. Ce que vous ne lisez pas vaut null ; n’inventez rien.',
  kid:
    'Voici le document d’informations clés (DIC) d’une part d’un fonds. Relevez seulement ce qui ' +
    'y est écrit : la part, son code ISIN, sa devise, le minimum de souscription initiale, le ' +
    'plafond des droits d’entrée en pourcentage, et à qui la part est destinée ; le nombre de ' +
    'pages et la page où chacun a été lu. Ce que vous ne lisez pas avec certitude vaut null.',
  piece:
    'Voici une pièce justificative déposée pour un dossier client (pièce d’identité, ' +
    'justificatif de domicile, relevé d’identité bancaire, extrait Kbis…). Dites si elle se lit ' +
    'en entier, si elle est complète (toutes ses pages, ses deux faces, ses signatures), de quel ' +
    'type de document il s’agit parmi les codes proposés, au nom de qui elle est, et relevez ' +
    'les dates qui y figurent : naissance, délivrance et expiration d’une pièce d’identité (avec ' +
    'le pays qui l’a délivrée), date d’une facture, d’un avis ou d’un relevé, date à ' +
    'laquelle un extrait Kbis a été délivré, l’année des revenus sur laquelle porte un avis ' +
    'd’imposition, ainsi que ' +
    'le code postal de l’adresse d’un justificatif de domicile. Ce que vous ne lisez pas avec ' +
    'certitude vaut null.',
  identity:
    'Voici une face, ou les deux, d’une pièce d’identité (carte nationale d’identité, passeport ou titre de ' +
    'séjour). Relevez seulement ce qui y est écrit : le type de pièce parmi les codes proposés, ' +
    'son numéro, ses dates de délivrance et d’expiration, le pays qui l’a délivrée, le sexe, le ' +
    'nom, les prénoms, la date et le lieu de naissance, le pays de naissance et la nationalité, ' +
    'et dites quelle face l’image montre : le recto (front), le verso (back) ou les deux (both). ' +
    'Ce que vous ne lisez pas avec certitude vaut null.',
  address:
    'Voici un justificatif de domicile (facture d’énergie, d’eau, d’internet ou de téléphone ' +
    'fixe, avis d’imposition, attestation d’assurance habitation). Relevez seulement ce qui y est ' +
    'écrit : le type de document parmi les codes proposés, sa date, et l’adresse du destinataire ' +
    '(numéro et rue, complément, code postal, ville, pays). Ce que vous ne lisez pas avec ' +
    'certitude vaut null.',
  registry:
    'Voici un extrait d’immatriculation d’une société (extrait Kbis ou du registre national des ' +
    'entreprises). Relevez seulement ce qui y est écrit : la date de l’extrait, la dénomination, ' +
    'le numéro SIREN et la personne qui la dirige (président, gérant ou directeur général). Ce ' +
    'que vous ne lisez pas avec certitude vaut null.',
  residence:
    'Voici le justificatif d’une nouvelle résidence (avis d’imposition, attestation de ' +
    'résidence ou contrat de bail). Relevez seulement ce qui y est écrit : le type de document ' +
    'parmi les codes proposés, le pays de la résidence qu’il atteste, au nom de qui il est établi ' +
    'et sa date. Ce que vous ne lisez pas avec certitude vaut null.',
  received:
    'Voici un e-mail ou un courrier reçu d’un client. Relevez seulement ce qui y est écrit : la ' +
    'date d’envoi (ou la date du courrier) ; la nouvelle adresse de résidence que le client ' +
    'indique (numéro et rue, complément, code postal, ville, pays) ; son numéro de téléphone ' +
    'mobile ; sa situation professionnelle (statut, profession, secteur d’activité, entreprise) ; ses ' +
    'revenus annuels, son patrimoine net, ses actifs financiers et ses remboursements annuels ' +
    'de dettes, chacun dans la tranche qui le contient parmi les codes proposés ; l’origine ' +
    'principale de son patrimoine parmi les codes proposés, et ce qu’il en dit ; si un ' +
    'justificatif de domicile est joint (facture, avis d’imposition, attestation d’assurance), ' +
    'son type parmi les codes proposés, sa date, le nom et l’adresse qu’il porte ; ses pays ' +
    'de résidence fiscale (un avis d’imposition français donne la France) avec, pour chacun, le ' +
    'numéro fiscal s’il est écrit ; si une pièce d’identité est jointe (recto et verso), son ' +
    'type parmi les codes proposés, son numéro, ses dates de délivrance et d’expiration, le pays ' +
    'qui l’a délivrée, le sexe, le nom, les prénoms, la date, le lieu et le pays de naissance et ' +
    'la nationalité, et si vous en avez le recto, le verso ou les deux ; si un RIB est joint, ' +
    'l’IBAN, le BIC et le titulaire du compte ; l’heure d’envoi d’un e-mail et le décalage horaire ' +
    'écrit avec elle ; la phrase qui donne la situation, et celle qui donne l’origine du ' +
    'patrimoine, recopiées mot pour mot ; si un avis d’imposition est joint, l’année de l’avis ' +
    'et celle des revenus qu’il impose ; le nombre de pages et ce qu’elles contiennent parmi les ' +
    'codes proposés (lettre, facture, avis d’imposition, pièce d’identité, RIB, autre). Ce que vous ne ' +
    'lisez pas avec certitude vaut null ; une tranche que le texte ne permet pas de choisir ' +
    'sans hésiter vaut null.',
  ownership:
    'Voici l’organigramme de détention d’un groupe, ou la table de capitalisation d’une société. ' +
    'Relevez seulement les liens qui y sont écrits : pour chaque détenteur (une personne physique, ' +
    'avec ses prénoms et son nom, ou une entité, avec sa dénomination), l’entité qu’il détient ' +
    '(null pour la société dont parle le document), la nature (pleine propriété du capital, droits ' +
    'de vote seuls, usufruit, nue-propriété), le pourcentage et la page. Un lien dont vous ne lisez ' +
    'pas avec certitude le détenteur, la nature ou le pourcentage est laissé de côté.',
  accounts:
    'Voici les comptes annuels d’une société. Relevez seulement ce qui y est écrit pour le ' +
    'dernier exercice (jamais l’exercice précédent) : l’année de clôture, la devise, le total du ' +
    'bilan, le chiffre d’affaires net, les capitaux propres, le total des produits ' +
    'd’exploitation, le total des produits financiers, et les immobilisations financières nettes ' +
    'ajoutées aux valeurs mobilières de placement nettes, en unités de la devise (pas en ' +
    'milliers : multipliez si les comptes sont « en milliers d’euros »). Ce que vous ne lisez pas ' +
    'avec certitude vaut null.',
  rib:
    'Voici un relevé d’identité bancaire (RIB). Relevez seulement ce qui y est écrit : l’IBAN, ' +
    'le BIC et le nom du titulaire du compte. Ce que vous ne lisez pas avec certitude vaut null.',
  instruction:
    'Voici l’instruction écrite d’un client qui demande de rattacher ses parts d’un fonds à un ' +
    'autre cabinet de conseil, ou à aucun. Relevez seulement ce qui y est écrit : le nom du ' +
    'client, le fonds et la part, le cabinet qu’il quitte, celui qu’il rejoint, la date d’effet ' +
    'demandée et la date de sa signature, et dites en une phrase courte pourquoi il le demande. ' +
    'Ce que vous ne lisez pas avec certitude vaut null.',
  teamRequest:
    'Voici la demande écrite d’un investisseur institutionnel à 1vest au sujet des accès de ' +
    'son équipe à son espace : donner un accès à une nouvelle personne, modifier l’accès d’une ' +
    'personne, ou y mettre fin. Relevez seulement ce qui y est écrit : qui signe et en quelle ' +
    'qualité, ce qui est demandé, la personne concernée, son adresse e-mail, sa fonction, si ' +
    'c’est un conseil externe, le rôle demandé, ce que l’accès couvre, la date de fin d’accès, ' +
    'la date de signature, et dites en une phrase courte pourquoi. Ce que vous ne lisez pas avec ' +
    'certitude vaut null.',
  agreement:
    'Voici une convention de distribution signée entre 1vest et un cabinet de conseil. Relevez ' +
    'seulement ce qui y est écrit : la date de signature et la page des signatures, la date ' +
    'd’entrée en vigueur et l’article qui la donne, la page de l’annexe des taux, le nombre de ' +
    'pages, et pour chaque ligne de cette annexe le fonds, la part, le plafond des droits ' +
    'd’entrée en pourcentage et la rétrocession en pourcentage des frais de gestion. Relevez ' +
    'aussi ses termes, chacun avec l’article qui le dit : le mode de rémunération du cabinet, la ' +
    'fréquence des relevés, le montant minimal payé et qui établit la facture. Ce que vous ne ' +
    'lisez pas avec certitude vaut null.',
  invoice:
    'Voici une facture qu’un cabinet de conseil adresse à 1vest. Relevez seulement ce qui y est ' +
    'écrit : le numéro de la facture, son montant total toutes taxes comprises et le montant de ' +
    'sa TVA, en euros, le nom de qui l’émet et celui de son destinataire. Ce que vous ne lisez ' +
    'pas avec certitude vaut null.',
  evidence:
    'Voici un justificatif de l’origine des fonds d’un souscripteur. Dites de quel type de ' +
    'document il s’agit parmi les codes proposés (attestation de vente, acte notarié, acte de ' +
    'cession d’entreprise, acte de donation ou de succession, relevé bancaire, bulletin de ' +
    'salaire, avis d’imposition, autre), quelles origines il montre parmi les codes proposés (revenus ' +
    'professionnels, épargne, héritage ou donation, cession d’entreprise, vente immobilière, ' +
    'plus-values financières, autre), et résumez en une ou deux phrases ce qu’il établit. ' +
    'Ce que le document ne montre pas avec certitude reste vide.',
  form:
    'Voici le scan d’un bulletin de souscription signé à la main. Relevez seulement ce qui y est ' +
    'écrit : le souscripteur, le fonds, la part, le montant, les frais d’entrée, si le ' +
    'souscripteur a signé, la date à côté de sa signature, et la date dans le cadre « Réservé au ' +
    'conseiller » de la page 4 ; le nombre de pages du scan et la page où chacun a été lu. ' +
    'Ce que vous ne lisez pas avec certitude vaut null.',
  mandate:
    'Voici le scan d’un mandat de prélèvement SEPA signé à la main. Relevez seulement ce qui y est ' +
    'écrit : le titulaire du compte, l’IBAN, si le titulaire a signé et la date à côté de sa signature ; le nombre de pages du scan. Ce que vous ne lisez pas ' +
    'avec certitude vaut null.',
}

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/
const dayOrNull = (v: string | null) => (v && ISO_DAY.test(v) ? v : null)
const roundedOrNull = (v: number | null, by: number) =>
  v === null || !Number.isFinite(v) || v < 0 ? null : Math.round(v * by)

export function mistralPaperEngine(options: {
  apiKey: string
  fetch?: typeof fetch
  timeoutMs?: number
}): PaperEngine &
  AgreementEngine &
  EvidenceEngine &
  ReceivedEngine &
  RibEngine &
  InvoiceEngine &
  InstructionEngine &
  TeamRequestEngine &
  AddressEngine &
  IdentityEngine &
  ResidenceEngine &
  RegistryEngine &
  PieceEngine &
  KidEngine &
  ClientFormEngine &
  AccountsEngine &
  OwnershipEngine {
  const mistral = createMistral({
    apiKey: options.apiKey,
    baseURL: READING_BASE_URL,
    fetch: options.fetch,
  })
  async function read<T>(schema: z.ZodType<T>, ask: string, scan: Scan): Promise<T> {
    try {
      const result = await generateText({
        model: mistral(READING_MODEL),
        output: Output.object({ schema }),
        messages: [
          {
            role: 'user',
            content: [
              { type: 'text', text: ask },
              { type: 'file', data: new Uint8Array(scan.bytes), mediaType: scan.mimeType },
            ],
          },
        ],
        temperature: 0,
        maxRetries: 1,
        abortSignal: AbortSignal.timeout(options.timeoutMs ?? READING_TIMEOUT_MS),
        providerOptions: { mistral: { documentPageLimit: PAGE_LIMIT } },
        telemetry: { isEnabled: false, recordInputs: false, recordOutputs: false },
      })
      return result.output as T
    } catch {
      throw new ReadingUnavailable()
    }
  }
  return {
    async form(scan): Promise<FormReading> {
      const f = await read(FORM, ASK.form, scan)
      return {
        subscriber: f.subscriber,
        fund: f.fund,
        shareClass: f.shareClass,
        amount: roundedOrNull(f.amountEuros, 100),
        entryFeeBp: roundedOrNull(f.entryFeePercent, 100),
        signed: f.signed,
        signedOn: dayOrNull(f.signedOn),
        receivedOn: dayOrNull(f.receivedOn),
        pages: f.pages,
        pageCount: f.pageCount,
      }
    },
    async mandate(scan): Promise<MandateRead> {
      const m = await read(MANDATE, ASK.mandate, scan)
      return {
        holder: m.holder,
        iban: m.iban,
        signed: m.signed,
        signedOn: dayOrNull(m.signedOn),
        pageCount: m.pageCount,
      }
    },
    async received(scan, lists): Promise<ReceivedRead> {
      const r = await read(receivedSchema(lists), ASK.received, scan)
      return {
        sentOn: dayOrNull(r.sentOn),
        sentTime: r.sentTime ?? null,
        sentOffset: r.sentOffset ?? null,
        address: r.address,
        phone: r.phone,
        situation: r.situation
          ? { ...r.situation, sourceOfFunds: r.situation.sourceOfFunds ?? [] }
          : null,
        proof: r.proof ? { ...r.proof, date: dayOrNull(r.proof.date) } : null,
        // Nested keys an answer leaves out are none: one gap never loses the reading.
        residences:
          r.residences?.map((x) => ({
            country: x.country ?? '',
            tin: x.tin == null ? null : String(x.tin),
          })) ?? null,
        identity: r.identity
          ? {
              type: r.identity.type ?? null,
              number: r.identity.number ?? null,
              issuedOn: dayOrNull(r.identity.issuedOn ?? null),
              expiresOn: dayOrNull(r.identity.expiresOn ?? null),
              issuingCountry: r.identity.issuingCountry ?? null,
              civility: r.identity.sex === 'F' ? 'Mme' : r.identity.sex === 'M' ? 'M.' : null,
              lastName: r.identity.lastName ?? null,
              firstNames: r.identity.firstNames ?? null,
              birthDate: dayOrNull(r.identity.birthDate ?? null),
              birthPlace: r.identity.birthPlace ?? null,
              birthCountry: r.identity.birthCountry ?? null,
              nationality: r.identity.nationality ?? null,
              sides: r.identity.sides ?? null,
            }
          : null,
        rib: r.rib
          ? {
              iban: r.rib.iban ?? null,
              bic: r.rib.bic ?? null,
              accountHolder: r.rib.accountHolder ?? null,
            }
          : null,
        quotes: r.quotes
          ? { situation: r.quotes.situation ?? null, origin: r.quotes.origin ?? null }
          : null,
        taxNotice: r.taxNotice
          ? {
              noticeYear: wholeOrNull(r.taxNotice.noticeYear),
              incomeYear: wholeOrNull(r.taxNotice.incomeYear),
            }
          : null,
        contents: r.contents
          ? {
              pageCount: wholeOrNull(r.contents.pageCount),
              parts: (r.contents.parts ?? []).filter((x): x is string => x !== null),
            }
          : null,
      }
    },
    async address(scan): Promise<AddressRead> {
      const a = await read(PROOF, ASK.address, scan)
      return {
        type: a.type,
        date: dayOrNull(a.date),
        line1: a.line1,
        line2: a.line2,
        postalCode: a.postalCode,
        city: a.city,
        country: a.country,
      }
    },
    async residence(scan): Promise<ResidenceRead> {
      const r = await read(RESIDENCE, ASK.residence, scan)
      return { type: r.type, country: r.country, name: r.name, date: dayOrNull(r.date) }
    },
    async registry(scan): Promise<RegistryRead> {
      const r = await read(REGISTRY, ASK.registry, scan)
      return {
        date: dayOrNull(r.date),
        legalName: r.legalName,
        registrationNumber: r.registrationNumber,
        president: r.president,
      }
    },
    async identity(scan): Promise<IdentityRead> {
      const p = await read(IDENTITY_PIECE, ASK.identity, scan)
      return {
        type: p.type,
        number: p.number,
        issuedOn: dayOrNull(p.issuedOn),
        expiresOn: dayOrNull(p.expiresOn),
        issuingCountry: p.issuingCountry,
        civility: p.sex === 'F' ? 'Mme' : p.sex === 'M' ? 'M.' : null,
        lastName: p.lastName,
        firstNames: p.firstNames,
        birthDate: dayOrNull(p.birthDate),
        birthPlace: p.birthPlace,
        birthCountry: p.birthCountry,
        nationality: p.nationality,
        sides: p.sides ?? null,
      }
    },
    async accounts(scan): Promise<AccountsRead> {
      const a = await read(ACCOUNTS, ASK.accounts, scan)
      const n = (v: number | null | undefined) =>
        typeof v === 'number' && Number.isFinite(v) ? v : null
      return {
        year: n(a.year),
        currency: a.currency?.trim().toUpperCase() || null,
        balanceSheet: n(a.balanceSheet),
        turnover: n(a.turnover),
        equity: n(a.equity),
        operatingIncome: n(a.operatingIncome),
        financialIncome: n(a.financialIncome),
        financialAssets: n(a.financialAssets),
      }
    },
    async ownership(scan): Promise<OwnershipRead> {
      const o = await read(OWNERSHIP, ASK.ownership, scan)
      return {
        links: (o.links ?? []).map((l) => ({
          holder:
            l.holderKind === 'person'
              ? { kind: 'person' as const, firstNames: l.firstNames, lastName: l.lastName }
              : { kind: 'entity' as const, name: l.entityName },
          held: l.heldName,
          nature: l.nature,
          percent: l.percent,
          page: typeof l.page === 'number' && Number.isInteger(l.page) ? l.page : null,
        })),
      }
    },
    async rib(scan): Promise<RibRead> {
      const r = await read(RIB, ASK.rib, scan)
      return { iban: r.iban, bic: r.bic, accountHolder: r.accountHolder }
    },
    async kid(scan): Promise<KidReading> {
      const k = await read(KID, ASK.kid, scan)
      const n = (v: number | null | undefined) =>
        typeof v === 'number' && Number.isInteger(v) ? v : null
      return {
        code: k.shareClass?.trim() || null,
        isin: k.isin?.trim() || null,
        currency: k.currency?.trim() || null,
        minimumAmount: roundedOrNull(k.minimumEuros, 100),
        entryFeeCapBp: roundedOrNull(k.entryFeePercent, 100),
        subscriberKinds: k.investors && k.investors.length > 0 ? k.investors : null,
        professionalOnly: typeof k.professionalOnly === 'boolean' ? k.professionalOnly : null,
        pages: {
          code: n(k.pages?.shareClass),
          isin: n(k.pages?.isin),
          currency: n(k.pages?.currency),
          minimumAmount: n(k.pages?.minimum),
          entryFeeCapBp: n(k.pages?.entryFee),
          subscriberKinds: n(k.pages?.investors),
          professionalOnly: n(k.pages?.investors),
        },
        pageCount: n(k.pageCount),
      }
    },
    async agreement(scan): Promise<AgreementRead> {
      const r = await read(AGREEMENT, ASK.agreement, scan)
      const n = (v: number | null | undefined) =>
        typeof v === 'number' && Number.isInteger(v) && v > 0 ? v : null
      return {
        signedOn: dayOrNull(r.signedOn),
        signedPage: n(r.signedPage),
        startsOn: dayOrNull(r.startsOn),
        startsArticle: r.startsArticle?.trim() || null,
        annexPage: n(r.annexPage),
        pageCount: n(r.pageCount),
        terms: {
          model: r.model ?? null,
          modelArticle: r.modelArticle?.trim() || null,
          frequency: r.frequency ?? null,
          frequencyArticle: r.frequencyArticle?.trim() || null,
          minimumAmount: roundedOrNull(r.minimumEuros, 100),
          minimumArticle: r.minimumArticle?.trim() || null,
          invoicingMode: r.invoicing ?? null,
          invoicingArticle: r.invoicingArticle?.trim() || null,
        },
        rates: (r.rates ?? []).slice(0, 40).map((l) => ({
          fund: l.fund?.trim() || null,
          classCode: l.classCode?.trim() || null,
          entryFeeBp: roundedOrNull(l.entryFeePercent, 100),
          retrocessionShareBp: roundedOrNull(l.retrocessionPercentOfFee, 100),
        })),
      }
    },
    async invoice(scan): Promise<InvoiceRead> {
      const r = await read(INVOICE, ASK.invoice, scan)
      return {
        number: r.number?.trim().slice(0, 60) || null,
        amount: roundedOrNull(r.amountWithTaxEuros, 100),
        vat: roundedOrNull(r.vatEuros, 100),
        issuer: r.issuer?.trim() || null,
        addressee: r.addressee?.trim() || null,
      }
    },
    async instruction(scan): Promise<InstructionRead> {
      const r = await read(INSTRUCTION, ASK.instruction, scan)
      const text = (v: string | null) => v?.trim() || null
      return {
        holderName: text(r.holderName),
        fund: text(r.fund),
        classCode: text(r.classCode),
        newFirm: text(r.newFirm),
        formerFirm: text(r.formerFirm),
        effectiveOn: dayOrNull(r.effectiveOn),
        signedOn: dayOrNull(r.signedOn),
        reason: text(r.reason),
        page: typeof r.page === 'number' && r.page >= 1 ? r.page : null,
      }
    },
    async teamRequest(scan): Promise<TeamRequestRead> {
      const r = await read(TEAM_REQUEST, ASK.teamRequest, scan)
      const text = (v: string | null) => v?.trim() || null
      return {
        signer: text(r.signer),
        signerTitle: text(r.signerTitle),
        action: r.action ?? null,
        person: text(r.person),
        email: text(r.email),
        jobTitle: text(r.jobTitle),
        external: typeof r.external === 'boolean' ? r.external : null,
        role: r.role ?? null,
        scope: text(r.scope),
        endsOn: dayOrNull(r.endsOn),
        signedOn: dayOrNull(r.signedOn),
        reason: text(r.reason),
        page: typeof r.page === 'number' && r.page >= 1 ? r.page : null,
      }
    },
    async piece(scan): Promise<PieceRead> {
      const p = await read(PIECE, ASK.piece, scan)
      return {
        legible: p.legible,
        complete: p.complete,
        type: p.type,
        name: p.name,
        birthDate: dayOrNull(p.birthDate),
        issuingCountry: p.issuingCountry,
        issuedOn: dayOrNull(p.issuedOn),
        expiresOn: dayOrNull(p.expiresOn),
        documentDate: dayOrNull(p.documentDate),
        incomeYear: wholeOrNull(p.incomeYear),
        postalCode: p.postalCode,
      }
    },
    async clientForm(scan, lists): Promise<ClientFormRead> {
      const r = await read(clientFormOf(lists), ASK.clientForm, scan)
      const n = (v: number | null | undefined) =>
        typeof v === 'number' && Number.isInteger(v) && v >= 1 ? v : null
      // Each value with its page and clearness; the checks of what is kept are the domain's.
      const of = <T>(x: { value: T | null; page: number | null; clear: boolean | null } | null) =>
        x && x.value !== null ? { value: x.value, page: n(x.page), clear: x.clear } : null
      const sex = of(r.sex)
      return {
        civility: sex ? { ...sex, value: sex.value === 'F' ? 'Mme' : 'M.' } : null,
        lastName: of(r.lastName),
        firstNames: of(r.firstNames),
        birthDate: of(r.birthDate),
        birthPlace: of(r.birthPlace),
        birthCountry: of(r.birthCountry),
        nationality: of(r.nationality),
        profession: of(r.profession),
        address: of(r.address),
        email: of(r.email),
        mobilePhone: of(r.mobilePhone),
        income: of(r.income),
        netWealth: of(r.netWealth),
        financialAssets: of(r.financialAssets),
        origins: of(r.origins),
        pageCount: n(r.pageCount),
        pages: (r.pages ?? []).flatMap((p) =>
          n(p.page) ? [{ page: p.page, title: p.title }] : [],
        ),
      }
    },
    async evidence(scan): Promise<EvidenceRead> {
      const e = await read(EVIDENCE, ASK.evidence, scan)
      const kind = EVIDENCE_KINDS.find((k) => k === e.kind) ?? null
      return {
        kind,
        sourceOfFunds: (e.sourceOfFunds ?? []).flatMap((o) => {
          const known = SOURCES_OF_FUNDS.find((s) => s === o)
          return known ? [known] : []
        }),
        sourceOfFundsDetail: e.sourceOfFundsDetail,
      }
    },
  }
}
