import { createHash } from 'node:crypto'
import { countryOf } from '@1vest/places'
import { type PageDocument, renderPdf } from '../documents/pdf'
import type { Storage } from '../documents/storage'
import { article, dayOf, pairs, paper, text } from './documents'

/**
 * The sample pieces of a journey's file (PRD 50, 6.4 [D], point 4 of the seven, 7 December 2026:
 * « OK, je suis d'accord »): an identity document, a proof of address, a bank statement and the
 * adviser's suitability report, made for the file's client and marked « Exemple de démonstration »
 * on every page, so that the automatic reading finds in them what the file holds. A bank
 * statement carries the visibly fictitious IBAN of the seed (rule 9). Their text is the papers'
 * own, in French as such papers are, never the interface's.
 */
export const PIECES = ['identity', 'address', 'bank', 'suitability'] as const
export type PieceKind = (typeof PIECES)[number]

/** What a piece says of the file's client, as their file holds it. */
export type PieceClient = {
  civility: 'M.' | 'Mme'
  firstNames: string
  lastName: string
  birthDate: string
  birthPlace: string
  /** Its country, when abroad (J6's new address): France unless said. */
  address: { line1: string; postalCode: string; city: string; country?: string }
  idNumber: string
  idIssuedOn: string
  idExpiresOn: string
  iban: string
  bic: string
  /** The identity document's type: an identity card unless said. */
  idType?: 'identity_card' | 'passport'
  /** The suitability report's order, when it has one. */
  order?: { fund: string; amount: string; fee: string }
}

/** The day in Paris, as a piece's dates are written. */
const parisDay = (at: Date) => at.toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' })

/**
 * The identity piece the client brings to renew one ended (journey J10, INV-106): the same
 * person, a new card issued twelve days before, valid ten years, with its own number. A piece
 * still valid is the file's own, unchanged.
 */
export function renewedPiece(c: PieceClient, at: Date): PieceClient {
  if (!c.idExpiresOn || c.idExpiresOn >= parisDay(at)) return c
  const issued = parisDay(new Date(at.getTime() - 12 * 86_400_000))
  // Ten years on; a card issued on 29 February runs to 28 February.
  const until = new Date(`${issued}T00:00:00Z`)
  until.setUTCFullYear(until.getUTCFullYear() + 10)
  return {
    ...c,
    idNumber: c.idNumber.replace(/^DEMO/, 'DEMR'),
    idIssuedOn: issued,
    idExpiresOn: new Date(until.getTime() - 86_400_000).toISOString().slice(0, 10),
  }
}

/** The document category each piece is filed under, as the portals file it. */
export const PIECE_CATEGORY: Record<PieceKind, string> = {
  identity: 'identity_document',
  address: 'proof_of_address',
  bank: 'bank_statement_header',
  suitability: 'suitability_report',
}

/** The piece's name in the guide card and its file name. */
export const PIECE_TITLE: Record<PieceKind, string> = {
  identity: 'Carte nationale d’identité',
  address: 'Justificatif de domicile',
  bank: 'Relevé d’identité bancaire',
  suitability: 'Rapport d’adéquation',
}

const frDay = (iso: string) => {
  const [y, m, d] = iso.split('-')
  return `${d}/${m}/${y}`
}
export const idTitle = (c: Pick<PieceClient, 'idType'>) =>
  c.idType === 'passport' ? 'Passeport' : 'Carte nationale d’identité'
/** « 14, rue de la Démonstration, L-1450 Luxembourg, Luxembourg »: its country when abroad. */
const addressOf = ({ address: a }: PieceClient) =>
  [
    a.line1,
    [a.postalCode, a.city].filter(Boolean).join(' '),
    a.country && a.country !== 'FR' ? (countryOf(a.country)?.name ?? a.country) : '',
  ]
    .filter(Boolean)
    .join(', ')
const full = (c: PieceClient) => `${c.civility} ${c.firstNames} ${c.lastName.toUpperCase()}`

const BUILDERS: Record<PieceKind, (c: PieceClient, at: Date) => PageDocument> = {
  identity: (c, at) =>
    paper(idTitle(c), at, 'République française (fictif)', [
      { kind: 'title', text: idTitle(c) },
      pairs([
        ['Nom', c.lastName.toUpperCase()],
        ['Prénoms', c.firstNames],
        ['Sexe', c.civility === 'Mme' ? 'F' : 'M'],
        ['Nationalité', 'Française'],
        ['Date de naissance', frDay(c.birthDate)],
        ['Lieu de naissance', c.birthPlace],
        ['N° du document', c.idNumber],
        [c.idType === 'passport' ? 'Délivré le' : 'Délivrée le', frDay(c.idIssuedOn)],
        ['Valable jusqu’au', frDay(c.idExpiresOn)],
      ]),
      text(
        c.idType === 'passport'
          ? 'Page d’identité du passeport, reproduite pour la démonstration.'
          : 'Recto et verso réunis sur une page pour la démonstration.',
      ),
    ]),
  address: (c, at) =>
    paper('Facture d’électricité', at, 'Énergie de la Démonstration (fictif)', [
      { kind: 'title', text: 'Facture d’électricité' },
      pairs([
        ['Titulaire', full(c)],
        ['Adresse de consommation', addressOf(c)],
        ['Date de la facture', dayOf(at, 12)],
        ['Période', 'Les deux derniers mois'],
        ['Montant', '84,20 €'],
      ]),
      text('Facture établie pour la démonstration : aucun contrat ne lui correspond.'),
    ]),
  bank: (c, at) =>
    paper('Relevé d’identité bancaire', at, 'Banque de la Démonstration (fictif)', [
      { kind: 'title', text: 'Relevé d’identité bancaire' },
      pairs([
        ['Titulaire du compte', full(c)],
        ['Adresse', addressOf(c)],
        ['IBAN', c.iban],
        ['BIC', c.bic],
        ['Domiciliation', 'Agence de la Démonstration'],
        ['Édité le', dayOf(at)],
      ]),
      text(
        'IBAN visiblement fictif : sa clé de contrôle 00 ne désigne aucun compte et aucun paiement ne peut y être fait.',
      ),
    ]),
  suitability: (c, at) =>
    paper('Rapport d’adéquation', at, 'Hélianthe Patrimoine · Lyon', [
      { kind: 'title', text: 'Rapport d’adéquation' },
      pairs([
        [
          'Client',
          `${full(c)}, né${c.civility === 'Mme' ? 'e' : ''} le ${frDay(c.birthDate)} à ${c.birthPlace}`,
        ],
        ['Conseiller', 'Julien Abadie, Hélianthe Patrimoine (CIF, ORIAS 00 000 000)'],
        ['Placement', c.order?.fund ?? '1vest Capital Europe 3, part A'],
        [
          'Montant',
          c.order
            ? `${c.order.amount}, frais d’entrée de ${c.order.fee}`
            : '20 000 €, frais d’entrée de 2 %',
        ],
        ['Date', dayOf(at)],
      ]),
      ...article(
        'Votre situation et vos objectifs',
        'Vous souhaitez placer une partie de votre épargne disponible sur un horizon long, en sachant qu’un fonds de marchés privés est peu liquide : vous n’êtes pas assuré de récupérer votre argent au moment où vous le souhaitez.',
        'Ce placement représente moins de 10 % de votre patrimoine financier. Vos besoins de liquidité à court terme sont couverts par ailleurs.',
      ),
      ...article(
        'Votre connaissance et votre expérience',
        'Vous détenez des fonds de capital-investissement depuis plusieurs années et vous avez lu le document d’informations clés du fonds avec votre conseiller.',
      ),
      ...article(
        'Notre recommandation',
        'Au regard de vos objectifs, de votre horizon et de votre capacité à supporter une perte, nous considérons que cette souscription vous est adaptée.',
        'Vous pouvez perdre tout ou partie du capital investi, et la performance passée ne préjuge pas de la performance future.',
      ),
      ...article('Signature', 'Julien Abadie, conseiller en investissements financiers.'),
    ]),
}

/** A piece laid out for the file's client, as of `at`. */
export const piecePaper = (kind: PieceKind, client: PieceClient, at: Date) =>
  BUILDERS[kind](client, at)

/**
 * A piece rendered, tagged (RGAA 13.3): its bytes, size, digest and pages; a seed piece's are the
 * ones `seed-pieces.json` pins by their digest.
 */
export async function piecePdf(kind: PieceKind, client: PieceClient, at: Date) {
  // In the clear, as a stand-in DIC: the investor portal counts the pages from the file's text
  // (`pagesOf`), and shows none it cannot count.
  const r = await renderPdf(piecePaper(kind, client, at), { objectStreams: false })
  const bytes = Buffer.from(r.bytes)
  return {
    bytes,
    sizeBytes: bytes.length,
    sha256: createHash('sha256').update(bytes).digest('hex'),
    pageCount: r.pages,
  }
}

/**
 * A piece filed in a journey's file, its bytes under the run's own key: what a document row of
 * it holds. Without a bucket, the row still says what it holds.
 */
/** How long a sample piece may take to reach the store. */
export const STORE_MS = 8_000

async function within<T>(ms: number, work: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([
      work,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('storage: too slow')), ms)
      }),
    ])
  } finally {
    clearTimeout(timer)
  }
}

export async function pieceFile(
  run: string,
  kind: PieceKind,
  client: PieceClient,
  at: Date,
  storage: Storage | null,
) {
  const pdf = await piecePdf(kind, client, at)
  const key = `demo/runs/${run}/${kind}.pdf`
  // Written under the chain's lock (the run's transaction): a store that hangs fails the start
  // instead of holding every write of the platform.
  if (storage) await within(STORE_MS, storage.write(key, pdf.bytes, 'application/pdf', true))
  return {
    storageKey: key,
    mimeType: 'application/pdf',
    sizeBytes: pdf.sizeBytes,
    sha256: pdf.sha256,
    pageCount: pdf.pageCount,
  }
}
