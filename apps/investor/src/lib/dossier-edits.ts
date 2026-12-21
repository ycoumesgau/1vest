import { expiresSoon, heldByOnevest } from './dossier'

/**
 * Where INV-101's buttons lead (#920 lot 5; the owner, 8 December 2026, PRD 9.7: on a file « À
 * jour », « Modifier » opens an update), and how INV-106 and INV-100 read the way they were
 * reached. Pure, so that the pages' wiring is tested.
 */

/** INV-106 « Mise à jour de vos informations ». */
export const UPDATE = '/profil/dossier/mise-a-jour'
/** INV-106 with the situation's editor open (D1 v228 `u-situation`). */
export const SITUATION = `${UPDATE}?modifier=situation#u-situation`
/** INV-106 with the tax and PEP editor open (#954, D1 suite v12 `MiseAJourFiscalite`). */
export const TAX = `${UPDATE}?modifier=fiscalite#u-tax`
/** INV-106 with the identity's editor open (INV-41 in place, D1 v228). */
export const IDENTITY = `${UPDATE}?modifier=identite#u-identity`
/** The contact step of the file opened on its own, back to INV-106 (its rest's « Modifier »). */
export const CONTACT_STEP = `/dossier/coordonnees?retour=${encodeURIComponent(UPDATE)}`
/** The tax step of the file opened on its own, back to INV-106 (its rest's « Modifier »). */
export const TAX_STEP = `/dossier/residence-fiscale?retour=${encodeURIComponent(UPDATE)}`
/** INV-105 « Écrire à 1vest », its subject « Mon dossier » (D1 suite v11 `DossierEnRevue`). */
export const WRITE = '/profil/aide?sujet=investor_file'
/** INV-100's « Modifier vos coordonnées », opened on arrival (D1 v228 `ProfilCoordonnees`). */
export const CONTACT = '/profil?coordonnees=1'

/**
 * The cards whose button changes her situation: the block's « Modifier », and « Ma situation a
 * changé » under her adviser's suitability or her own appropriateness test.
 */
export const SITUATION_CARDS: readonly string[] = [
  'c-situation',
  'c-suitability',
  'c-test',
  'c-eltif',
]

type FileState = {
  status: string
  update?: { sentAt: string | null; edit?: string | null; change?: unknown } | null
}

/**
 * INV-101's routes for a file:
 * - `opens`: the situation's buttons open the update in `core` first (a file « À jour »);
 * - `edits`: where a card's « Modifier » leads, by card id, when not INV-106 itself;
 * - `held`: the cards INV-101 offers no « Modifier » on, as `core` would refuse it;
 * - `frozen`: 1vest holds the file, and no card offers a button at all, the bank's included.
 *
 * `herself`: the session sends the update itself (`updatesHerself`): `core` takes an update from
 * the holder in person alone, so a preparer, a viewer or an entity's signatory is offered none.
 */
export function dossierRoutes(
  file: FileState,
  herself: boolean,
): { opens: boolean; edits: Record<string, string>; held: boolean; frozen: boolean } {
  // 1vest holds it: not a card offers a button, the bank's included.
  if (heldByOnevest(file)) return { opens: false, edits: {}, held: true, frozen: true }
  const fresh = file.status === 'approved' && !file.update
  if (fresh && !herself) return { opens: false, edits: {}, held: true, frozen: false }
  if (fresh) {
    // The address and the country of residence; the tax card opens the update (#954).
    return { opens: true, edits: { 'c-contact': CONTACT }, held: false, frozen: false }
  }
  // An update open and not sent: INV-106, at the situation's editor for her situation. Sent, the
  // file is in review, held above (`MiseAJourEnvoyee` says so on INV-106).
  // The address and the tax block open as INV-106's own « Modifier » opens them: their step of
  // the file, back to INV-106 once saved. INV-106 alone opened them closed (« Confirmer ·
  // Modifier » again), but in an update opened for the tax block, whose editor is `u-tax`.
  const open = file.update != null && file.update.sentAt === null
  return {
    opens: false,
    edits: open
      ? {
          ...Object.fromEntries(SITUATION_CARDS.map((id) => [id, SITUATION])),
          'c-identity': IDENTITY,
          'c-contact': CONTACT_STEP,
          'c-tax': file.update?.edit === 'tax_residence' ? TAX : TAX_STEP,
        }
      : {},
    held: false,
    frozen: false,
  }
}

type Query = Record<string, string | string[] | undefined>

/** INV-106 reached from the situation's, the identity's or the tax card's button: its editor. */
export const editFirstOf = (query: Query) =>
  query.modifier === 'situation'
    ? 'u-situation'
    : query.modifier === 'identite'
      ? 'u-identity'
      : query.modifier === 'fiscalite'
        ? 'u-tax'
        : undefined

/** INV-100 reached from « Modifier » on the address or the country: the change, open. */
export const arrivingOf = (query: Query) => query.coordonnees === '1'

/**
 * INV-100's « Modifier vos coordonnées »: a file approved, with no update open (one open has its
 * page), to the holder in person, as `core` takes a declaration. Also in an update she opened to
 * change her tax block, nothing declared nor sent: « Je m'installe dans un autre pays » leads there
 * from the tax block (#954, D1 suite v12 `MiseAJourFiscalite`), and `core` takes the move in it.
 */
export const offersContactChange = (file: FileState | null | undefined, herself: boolean) =>
  herself &&
  ((file?.status === 'approved' && !file.update) ||
    (file?.status === 'update_due' &&
      file.update?.edit === 'tax_residence' &&
      !file.update?.change &&
      file.update?.sentAt === null))

/**
 * Whether INV-106's review asks a new identity document (D1 v228 `MiseAJourRevue`): an update
 * opened by the review or by the piece asks it, as before; one she opened to change a block
 * (`edit`) asks it only when the piece has ended or ends within three months (PRD 9.7: nothing
 * else is reset).
 */
export function asksPiece(
  expiresOn: string | undefined,
  edit: string | null | undefined,
  today: string,
): boolean {
  if (!expiresOn) return false
  if (!edit) return true
  return expiresOn < today || expiresSoon(expiresOn, today)
}

/**
 * INV-106's review with no change declared (D1 v228 `MiseAJourRevue`):
 * - `piece`: the identity document is asked (its box, its head and lead, no « Tout est exact »);
 * - `banner`: « Votre dossier doit contenir une pièce d'identité valable » under the answer date,
 *   which is the piece's. A restricted file keeps its padlock banner (`late`). An update she
 *   opened to change a block shows none (#958, D1 suite v12 `MiseAJourSituation`), the piece
 *   joining it or not;
 * - `unchanged`: « Tout est exact » (`confirm_unchanged`) is offered: never in an update she
 *   opened to change a block, whose rest stays valid and is not asked again (#958), nor once she
 *   gave a new identity document, which goes with her code: « Tout est exact » then confirms the
 *   rest (the review of 16 December 2026).
 */
export function reviewOf(input: {
  expiresOn: string | undefined
  identityDone: boolean
  /** A new identity document given in this update: a change, sent with her code. */
  identityRenewed?: boolean
  edit: string | null | undefined
  late: boolean
  today: string
}): { piece: boolean; banner: boolean; unchanged: boolean } {
  const piece = !input.identityDone && asksPiece(input.expiresOn, input.edit, input.today)
  return {
    piece,
    banner: !input.edit || input.late,
    unchanged: !piece && !input.edit && !input.identityRenewed,
  }
}

/**
 * An update she opened herself to change a block (#958, D1 suite v12 `MiseAJourSituation`), no
 * change declared in it, not sent, not restricted: nothing is owed by a date. INV-10 shows its
 * to-do row with no date and no card « Mise à jour attendue avant le … », until #974 draws them.
 */
export const openedToEdit = (
  update:
    | {
        edit?: string | null
        change: unknown
        sentAt: string | null
        /** Served by `core` once owed: the review date come during it (#974). */
        answerBy?: string | null
      }
    | null
    | undefined,
  restricted: boolean,
) => Boolean(update?.edit && !update.change && !update.sentAt && !update.answerBy && !restricted)

/** The day in Paris of an instant, as `YYYY-MM-DD`. */
export const dayInParis = (at: string | Date) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(new Date(at))

/** Today in Paris, as `YYYY-MM-DD`. */
export const todayInParis = () => dayInParis(new Date())

/** The parts of her file an update she opened can name (#974), in INV-106's order. */
const EDIT_PARTS: readonly string[] = [
  'wealth_and_source_of_funds',
  'identity',
  'contact',
  'tax_residence',
  'bank_details',
]

/**
 * The part of INV-106 a block belongs to (#974): « Modifier » on « Résidence fiscale et statut »
 * saves the tax block and the PEP status apart (`tax-step`), one part for her.
 */
export const partOf = (kind: string) => (kind === 'pep_status' ? 'tax_residence' : kind)

/** Her own changes (#974): another's save, an adviser's or 1vest's, is not « vos changements ». */
export const hers = <C extends { source?: string }>(changes: readonly C[] | undefined): C[] =>
  (changes ?? []).filter((c) => c.source === 'holder')

/**
 * The parts an update she opened herself names on the home and on INV-106 (#974, D1 suite v16
 * `MiseAJourOuverte`): the block she opened it for, then each part she saved since, once.
 */
export function editParts(
  update:
    | { edit?: string | null; changes?: readonly { kind: string; source?: string }[] }
    | null
    | undefined,
): string[] {
  const kinds = [update?.edit, ...hers(update?.changes).map((c) => partOf(c.kind))]
  return [...new Set(kinds)].filter(
    (k): k is string => typeof k === 'string' && EDIT_PARTS.includes(k),
  )
}

/** « 10 h 42 » in French, « 10:42 » in English, in Paris (D1 suite v16 `MiseAJourOuverte`). */
export function hourSaid(at: string | Date, locale: string) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Paris',
    hour: '2-digit',
    minute: '2-digit',
  }).formatToParts(new Date(at))
  const of = (type: string) => parts.find((p) => p.type === type)?.value ?? ''
  return locale === 'en'
    ? `${of('hour')}:${of('minute')}`
    : `${of('hour')}\u00a0h\u00a0${of('minute')}`
}

/**
 * Whether her situation holds every field `core` requires of it (`fields.ts`, `required`): one
 * emptied puts its point back on INV-106's bar (D1 suite v16 `MiseAJourOuverte`).
 */
export function situationComplete(data: Record<string, unknown>) {
  const status = data.professionalStatus
  const origins = Array.isArray(data.sourceOfFunds) ? data.sourceOfFunds : []
  const required = [
    'professionalStatus',
    'profession',
    ...(status === 'not_working' || status === 'student' ? [] : ['sector']),
    ...(status === 'executive' ? ['company'] : []),
    'incomeBand',
    'netWealthBand',
    'financialAssetsBand',
    'debtServiceBand',
    ...(origins.includes('other') ? ['sourceOfFundsDetail'] : []),
  ]
  const given = (v: unknown) => v !== undefined && v !== null && v !== ''
  return required.every((f) => given(data[f])) && origins.length > 0
}

/**
 * How a changed contact block's line says it (#974): « Nouveau téléphone : … » for the number
 * alone, « Nouvelle adresse : … » for the address (with its proof), else its content as it reads.
 */
export function changeShape(fields: readonly string[]): 'phone' | 'address' | 'other' {
  if (fields.length > 0 && fields.every((f) => f === 'phone')) return 'phone'
  if (fields.includes('address') && fields.every((f) => f === 'address' || f === 'proof'))
    return 'address'
  return 'other'
}

/**
 * The home's expiring identity piece (D1 `Accueil`, suite v12 `DossierRevueAppels`, #963): its row
 * in « Ce qui est attendu de vous », and its card when no update's card takes its place: `offer`
 * with « Mettre à jour », `held` with the sentence alone while 1vest reviews the file, or none.
 * Once an update is sent nothing is left to do; once the file is refused it no longer changes.
 */
export function homePiece(o: {
  expiring: boolean
  /** An item requested holds the piece as a review does (#934 asks it on its own rows). */
  held: 'review' | 'requested' | 'rejected' | null
  updateState: 'due' | 'late' | 'sent' | null
  pieceUpdate: boolean
}): { row: boolean; card: 'offer' | 'held' | null } {
  return {
    row:
      o.expiring &&
      !o.held &&
      o.updateState !== 'sent' &&
      (o.updateState === null || o.pieceUpdate),
    card: !o.expiring || o.held === 'rejected' ? null : o.held ? 'held' : 'offer',
  }
}

/**
 * A request's answer page, where « Corriger mon adresse » leads back: a request on the file
 * (#934), or one on a subscription (INV-56, #920 INV-A4).
 */
const ANSWER =
  /^\/(?:profil\/dossier\/demandes\/[A-Za-z0-9_-]+|souscriptions\/[A-Za-z0-9_-]+\/demandes\/[A-Za-z0-9_-]+)$/

/**
 * Where « Corriger mon adresse » leads from a request's answer page (D1 suite v11; #920 INV-A4),
 * or nowhere: on an approved file, INV-100's « Modifier vos coordonnées »; while 1vest asks an
 * item of the file (`info_requested`, which `core` opens to the holder), the file's step
 * « Coordonnées », then back to `back`. A file in review, or sent, takes no change: the link is
 * not offered rather than lead to a block that cannot be changed (#897).
 */
export function addressFixOf(status: string | null | undefined, back: string): string | undefined {
  if (status === 'approved') return CONTACT
  if (status === 'info_requested') return `/dossier/coordonnees?retour=${encodeURIComponent(back)}`
  return undefined
}

/**
 * Where a step of the file opened on its own leads once saved, from its `?retour=` (#934, #974):
 * INV-106, from its « Modifier »; a request's answer page too, for the contact step's « Corriger
 * mon adresse » (`answer`). Anything else is not followed: the step goes on as in the journey.
 */
export function stepBack(retour: unknown, answer = false): string | null {
  if (typeof retour !== 'string') return null
  return retour === UPDATE || (answer && ANSWER.test(retour)) ? retour : null
}
