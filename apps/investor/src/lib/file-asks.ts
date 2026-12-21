import type { MessageKey } from '@1vest/i18n'
import type { Block, InvestorFile, Request, Requirement } from './core'
import type { Texts } from './text'

/**
 * What 1vest asks of her on her file (D1 suite v11 `DossierDemande`, #934), read from the file
 * as `core` serves it, outside a subscription and an update:
 * - `answer`: a request on the file (BO-24, N2), answered by a message, a document, or both;
 * - `provide`: a piece compliance added to the file (N2), with no request;
 * - `replace`: a piece refused, asked again (N3), by its request or, with nobody to ask, alone.
 * They read in two places: a line of the home's « Ce qui est attendu de vous », the top of INV-101.
 */
export type FileAsk = {
  /** The request's id, or the piece's when no request carries it: the answer page's. */
  id: string
  kind: 'answer' | 'provide' | 'replace'
  /** « Justificatif de domicile de moins de trois mois », or the request's subject. */
  title: string
  /** Asked (`answer`, `provide`) or refused (`replace`) on. */
  on: string
  dueOn: string | null
  /** The refusal's reason, written for her (`replace`). */
  reason: string | null
  /** The card of INV-101 it is about, else null (a question on the file as a whole). */
  card: string | null
  /** The piece's kind (`core`'s requirement), else null: what the card and the banner name. */
  piece: string | null
  /** The title's gender, for « refusée » or « demandé » (a request's subject: masculine). */
  g: 'f' | 'm'
  /**
   * An identity piece refused: its name inside a sentence (« Votre carte nationale d'identité a
   * été refusée … », v11), else null.
   */
  idName: string | null
  href: string
  /**
   * She said she sent it by e-mail (D1 suite v18 `DossierEnvoyeEmail`, #985): when; nothing is
   * owed by her meanwhile. Null otherwise.
   */
  emailedOn: string | null
  /** « Pièce introuvable »: the middle office found no such e-mail, the ask is hers again. */
  notFound: boolean
}

/** The answer page, of the shape of INV-56, back to « Mon dossier investisseur ». */
export const askPage = (id: string) => `/profil/dossier/demandes/${id}`

/** The pieces the screens name (`core`'s person requirements, files/requirements.ts). */
export const PIECE_KINDS: readonly string[] = [
  'proof_of_address',
  'identity_document',
  'second_identity_document',
  'bank_statement_header',
  'wealth_origin_evidence',
  'source_of_funds_statement',
]

/** The card of INV-101 a piece completes. */
const CARD_OF: Record<string, string> = {
  proof_of_address: 'c-contact',
  identity_document: 'c-identity',
  second_identity_document: 'c-identity',
  bank_statement_header: 'c-bank',
  wealth_origin_evidence: 'c-situation',
  source_of_funds_statement: 'c-situation',
}

/**
 * The statuses whose asks INV-101 and the home show: the file approved or in 1vest's hands. A
 * draft asks its pieces in its own steps, an update in INV-106, a refused file nothing more.
 */
const SHOWN = ['approved', 'submitted', 'in_review', 'info_requested']

/** The pieces named in the feminine (« Pièce d'identité … »). */
const FEMININE = ['identity_document', 'second_identity_document']

/** An identity piece: sent again as a new photo of the piece. */
export const isIdentity = (kind: string | null | undefined) =>
  kind === 'identity_document' || kind === 'second_identity_document'

/** The sentence of the card an ask is placed on, naming its piece when it has one (v11). */
export function askCardText(ask: FileAsk, x: Texts): string {
  if (ask.kind === 'replace')
    return x.say(isIdentity(ask.piece) ? 'inv.asks.card.replace.id' : 'inv.asks.card.replace')
  return ask.piece && PIECE_KINDS.includes(ask.piece)
    ? x.say(`inv.asks.card.answer.${ask.piece}` as MessageKey)
    : x.say('inv.asks.card.answer')
}

const named = (kind: string | undefined, x: Texts) =>
  kind && PIECE_KINDS.includes(kind) ? x.say(`inv.req.${kind}` as MessageKey) : null

/** The types of identity piece the identity block holds (`inv.file.identity.type.*`). */
const ID_TYPES = ['identity_card', 'passport', 'residence_permit']

/**
 * A refused identity piece, named as the frame names it: the type her identity block holds
 * (« Carte nationale d'identité · refusée le … », D1 suite v11 `DossierDemande`), its gender, and
 * its name inside a sentence; with no type known, « pièce d'identité ».
 */
function refusedId(
  kind: string,
  blocks: readonly Pick<Block, 'kind' | 'data'>[] | undefined,
  x: Texts,
): { title: string; g: 'f' | 'm'; idName: string } | null {
  if (!isIdentity(kind)) return null
  const doc = blocks?.find((b) => b.kind === 'identity')?.data.idDocument
  const type =
    kind === 'identity_document' && doc && typeof doc === 'object'
      ? (doc as { type?: unknown }).type
      : undefined
  if (typeof type !== 'string' || !ID_TYPES.includes(type)) {
    const title = named(kind, x) ?? x.say('inv.asks.piece')
    return { title, g: 'f', idName: x.say('inv.asks.id.any') }
  }
  const title = x.say(`inv.file.identity.type.${type}` as MessageKey)
  return {
    title,
    g: type === 'passport' ? 'm' : 'f',
    idName: title.charAt(0).toLocaleLowerCase(x.l) + title.slice(1),
  }
}

/**
 * Her asks on the file, the oldest first (D1 suite v11 `DossierDemande`). `me`: the user signed
 * in; a request addressed to someone else of the holder (another member of an entity's team) is
 * not hers. Null in a test that reads the file alone.
 */
export function fileAsks(
  file: Pick<InvestorFile, 'id' | 'status' | 'requests' | 'requirements'> & {
    blocks?: readonly Pick<Block, 'kind' | 'data'>[]
  },
  x: Texts,
  me: string | null,
): FileAsk[] {
  if (!SHOWN.includes(file.status)) return []
  const pieces = new Map(file.requirements.map((r) => [r.id, r]))
  const asked = new Set<string>()
  const asks: FileAsk[] = []
  for (const r of file.requests as Request[]) {
    if (r.status !== 'open' || r.investorFileId !== file.id) continue
    const piece = r.requirementId ? pieces.get(r.requirementId) : undefined
    // A piece asked again of whoever provided it (N3): her adviser's ask, or another
    // member's, is not hers.
    if (piece) asked.add(piece.id)
    if (r.addresseeRole !== 'investor') continue
    if (me !== null && r.addresseeUserId !== me) continue
    const refused = piece?.status === 'rejected'
    const id = refused && piece ? refusedId(piece.kind, file.blocks, x) : null
    asks.push({
      id: r.id,
      kind: refused ? 'replace' : 'answer',
      // A request on a piece carries its kind as subject (N3): the piece's name, never the code.
      title: id?.title ?? (piece ? (named(piece.kind, x) ?? x.say('inv.asks.piece')) : r.subject),
      on: refused && piece ? piece.updatedAt : r.createdAt,
      dueOn: r.dueOn,
      reason: refused ? (piece?.rejectionReason ?? null) : null,
      card: piece ? (CARD_OF[piece.kind] ?? null) : null,
      piece: piece?.kind ?? null,
      g: id?.g ?? (piece && named(piece.kind, x) && FEMININE.includes(piece.kind) ? 'f' : 'm'),
      idName: id?.idName ?? null,
      href: askPage(r.id),
      emailedOn: r.sentByEmailAt ?? null,
      notFound: !r.sentByEmailAt && Boolean(r.emailNotFoundAt),
    })
  }
  for (const p of file.requirements as Requirement[]) {
    if (asked.has(p.id) || p.investorFileId !== file.id || p.addresseeRole !== 'investor') continue
    if (p.status !== 'requested' && p.status !== 'rejected') continue
    const refused = p.status === 'rejected'
    const id = refused ? refusedId(p.kind, file.blocks, x) : null
    asks.push({
      id: p.id,
      kind: refused ? 'replace' : 'provide',
      title: id?.title ?? named(p.kind, x) ?? x.say('inv.asks.piece'),
      on: refused ? p.updatedAt : p.createdAt,
      dueOn: null,
      reason: refused ? p.rejectionReason : null,
      card: CARD_OF[p.kind] ?? null,
      piece: p.kind,
      // « Une pièce pour votre dossier » when its kind has no name here.
      g: id?.g ?? (!named(p.kind, x) || FEMININE.includes(p.kind) ? 'f' : 'm'),
      idName: id?.idName ?? null,
      href: askPage(p.id),
      emailedOn: null,
      notFound: false,
    })
  }
  return asks.sort((a, b) => a.on.localeCompare(b.on))
}

type Go = { href: string; label: string }

/** The line's second part on the home (D1 suite v11 `DossierDemande`, « Ce qui est attendu »). */
export function askMeta(ask: FileAsk, x: Texts): string {
  // « Pièce introuvable » (D1 suite v18): « … · nous n'avons pas retrouvé votre e-mail ».
  if (ask.notFound) return x.say('inv.asks.notfound.meta', { title: ask.title })
  if (ask.kind === 'replace') {
    const meta = x.say(`inv.asks.meta.refused.${ask.g}`, { title: ask.title, date: x.day(ask.on) })
    return ask.reason ? x.say('inv.asks.meta.reason', { meta, reason: ask.reason }) : meta
  }
  return ask.dueOn
    ? x.say('inv.asks.meta.asked.due', {
        title: ask.title,
        date: x.day(ask.on),
        due: x.day(ask.dueOn),
      })
    : x.say('inv.asks.meta.asked', { title: ask.title, date: x.day(ask.on) })
}

/** Each ask's icon, on the home's line and atop INV-101. */
const ICON = { answer: 'mail', provide: 'upload', replace: 'id-card' } as const

/** The home's line: its icon, its title, its meta and its button, which opens the answer page. */
export const askLine = (ask: FileAsk, x: Texts) => ({
  icon: ICON[ask.kind],
  title: x.say(`inv.asks.home.${ask.kind}`),
  meta: askMeta(ask, x),
  go: { href: ask.href, label: x.say(`inv.asks.go.${ask.kind}`) } satisfies Go,
})

/**
 * The banner at the top of INV-101 (D1 suite v11 `DossierDemande`). `held`: 1vest holds the
 * file, whose other blocks are not modified meanwhile. A piece to replace has its button in its
 * card, when it has one.
 */
export function askBanner(
  ask: FileAsk,
  held: boolean,
  x: Texts,
  /** The ask is the one its card carries, with its button: the banner leaves the button there. */
  onCard = false,
): {
  icon: 'mail' | 'upload' | 'id-card'
  /** Neutral once she said she sent it by e-mail: nothing is owed (D1 suite v18). */
  tone: 'warning' | 'info'
  title: string
  body: string
  go: (Go & { variant: 'primary' | 'secondary' }) | null
} {
  const date = x.day(ask.on)
  if (ask.emailedOn)
    return {
      icon: 'mail',
      tone: 'info',
      title: x.say('inv.asks.emailed.title'),
      body: x.say(held ? 'inv.asks.emailed.body' : 'inv.asks.emailed.body.free', {
        title: ask.title,
        date: x.day(ask.emailedOn),
      }),
      go: { href: ask.href, label: x.say('inv.asks.emailed.see'), variant: 'secondary' },
    }
  // « Pièce introuvable »: the fixed sentence in place of the dates (v18).
  if (ask.notFound)
    return {
      icon: 'mail',
      tone: 'warning',
      title: x.say('inv.asks.answer.title'),
      body: x.say(held ? 'inv.asks.notfound.body.held' : 'inv.asks.notfound.body', {
        title: ask.title,
        sentence: x.say('request.email_not_found'),
      }),
      go: { href: ask.href, label: x.say('inv.asks.go.answer'), variant: 'primary' },
    }
  if (ask.kind === 'answer')
    return {
      icon: 'mail',
      title: x.say('inv.asks.answer.title'),
      // « Le reste de votre dossier ne se modifie pas » only while 1vest holds it.
      body: ask.dueOn
        ? x.say(held ? 'inv.asks.answer.body.due' : 'inv.asks.answer.body.due.free', {
            title: ask.title,
            date,
            due: x.day(ask.dueOn),
          })
        : x.say(held ? 'inv.asks.answer.body' : 'inv.asks.answer.body.free', {
            title: ask.title,
            date,
          }),
      tone: 'warning',
      go: { href: ask.href, label: x.say('inv.asks.go.answer'), variant: 'primary' },
    }
  if (ask.kind === 'provide')
    return {
      icon: 'upload',
      tone: 'warning',
      title: x.say('inv.asks.provide.title'),
      body: x.say(held ? `inv.asks.provide.body.held.${ask.g}` : `inv.asks.provide.body.${ask.g}`, {
        title: ask.title,
        date,
      }),
      go: { href: ask.href, label: x.say('inv.asks.provide.go'), variant: 'primary' },
    }
  // An identity piece is sent again as a photo, both sides (D1 suite v11 `DossierDemande`):
  // « Votre carte nationale d'identité a été refusée le … ».
  const body = ask.idName
    ? ask.reason
      ? x.say(`inv.asks.replace.body.reason.id.${ask.g}`, {
          name: ask.idName,
          date,
          reason: ask.reason,
        })
      : x.say(`inv.asks.replace.body.id.${ask.g}`, { name: ask.idName, date })
    : ask.reason
      ? x.say(`inv.asks.replace.body.reason.${ask.g}`, {
          title: ask.title,
          date,
          reason: ask.reason,
        })
      : x.say(`inv.asks.replace.body.${ask.g}`, { title: ask.title, date })
  return {
    icon: 'id-card',
    tone: 'warning',
    title: x.say('inv.asks.replace.title'),
    body,
    go: onCard
      ? null
      : { href: ask.href, label: x.say('inv.asks.card.replace.go'), variant: 'primary' },
  }
}
