import { type Locale, type MessageKey, t } from '@1vest/i18n'
import { type ComboEntry, fill } from '@1vest/ui'
import { FILE_STEPS, type FileStepKey, stepHref } from './client-file'
import type { FileView, UpdateDue } from './core'
import { frenchDay, parisDay } from './file-blocks'
import { fileSummary } from './file-summary'

/** The address « Aider le client » opens on PAR-26, and the one « Modifier » comes back to. */
export const AID_PARAM = 'aider'
/** The line just sent for confirmation: its toast and « Envoyé à l'instant » (state 1). */
export const SENT_PARAM = 'envoye'
/** The sending refused: the drawer stays open and says so, its value new at each refusal. */
export const FAILED_PARAM = 'echec'
/**
 * The line the fiscal residence's drawer just helped (D2 v184 `PAR-26-aide` 19 c, 19 d): its
 * toast and « Envoyé à l'instant », worded by what `core` serves of it (`helped`).
 */
export const AIDED_PARAM = 'rappel'

/**
 * Which lines' « Aider le client » opens a drawer (D2 v173 `PAR-26-suite`, D2 v184 `PAR-26-aide`):
 * a person's file review, block by block (state 3), or a person's identity piece (`PAR-26-etats`
 * state 2, 18 a to 18 f), for a client who has an account to confirm it in, or a new country of
 * tax residence a person declared (state 4, 19 a to 19 d), or a company's file review, for its
 * legal representative (state 5, `aid-company.ts`). The other lines lead to PAR-24's step; a client
 * never invited, or whose invitation is not accepted, has no space to confirm in: they are
 * invited first (D2 v175).
 */
export const aidsInPanel = (line: UpdateDue) =>
  (line.holderType === 'legal_entity'
    ? line.what === 'review' && !!line.client?.personId && !!line.restriction
    : line.what === 'review' || line.what === 'identity' || line.change?.kind === 'country') &&
  !line.notInvited &&
  !line.invitation

/**
 * The drawer a line opens: a declared country's (state 4, 19 a to 19 d), which sends nothing to
 * confirm; the new identity piece until it is sent; once sent, « Voir l'envoi » shows the file as
 * the client will confirm it, as for a review (`PAR-26-suite` state 2).
 */
export const aidKindOf = (line: UpdateDue): 'identity' | 'residence' | 'review' =>
  line.sentToHolder
    ? 'review'
    : line.change?.kind === 'country'
      ? 'residence'
      : line.what === 'identity'
        ? 'identity'
        : 'review'

/**
 * What the identity drawer shows of the file (18 e): the piece it holds now (« Avant »), the
 * name it gives, and the lines of the steps it leaves as they are.
 */
export function identityAidOf(file: FileView, locale: Locale) {
  const block = (kind: string) => file.blocks?.find((b) => b.kind === kind)
  const identity = block('identity')
  const data = obj(identity?.data)
  const doc = obj(data.idDocument)
  const record = [str(data.firstNames), str(data.lastName)].filter(Boolean).join(' ')
  return {
    before: {
      type: str(doc.type) || null,
      until: str(doc.effectiveExpiresOn) || str(doc.expiresOn) || null,
    },
    record: record || null,
    others: [
      {
        label: t('partner.file.step.contact', locale),
        value: unchangedLine('contact', block('contact'), locale),
      },
      {
        label: t('partner.aid.id.others.situation', locale),
        value: unchangedLine('situation', block('wealth_and_source_of_funds'), locale),
      },
    ],
  }
}

/** The day a block was entered, in Paris, as `JJ/MM/AAAA`. */
const enteredOn = (b: Block) => {
  const at = Date.parse(str(b.createdAt))
  return Number.isNaN(at) ? '' : frenchDay(parisDay(new Date(at)))
}

type Block = NonNullable<FileView['blocks']>[number]

/** A card of the drawer: one step of the file (PAR-24), its status line and what it allows. */
export type AidCard = {
  /** A step of PAR-24, or of PAR-22 « Dossier de la société » for a company (`aid-company.ts`). */
  key: string
  title: string
  line: string
  /**
   * « Modifié par vous », « Réservé au client » (the tax step, no button), or « À mettre à jour »
   * (a company's extract to replace, D2 v181 `PAR-26-suite` state 5), or « À corriger » (the
   * step a sending `core` refused points to, D2 v218 `PAR-26-kbis-suite` 9).
   */
  badge: 'mine' | 'reserved' | 'due' | 'fix' | null
  /** « Modifier »: the step in adviser mode, back to the drawer once saved. */
  modify: string | null
  /** The button's words when « Modifier » would not say it (« Ajouter l'extrait », D2 v216 4). */
  modifyLabel?: string
  /** A block entered for the client: its rows after and before, and who entered it. */
  change: { rows: { label: string; after: string; before: string }[]; note: string } | null
}

const str = (v: unknown) => (typeof v === 'string' ? v : '')
const obj = (v: unknown): Record<string, unknown> =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {}

/** The rows of `fileSummary` a step shows: identity and its document, the address, the account. */
const ROWS: Partial<Record<FileStepKey, number[]>> = {
  identity: [0, 1],
  contact: [2],
  bank: [4],
}
/** The status line of a block entered for the client, by the first row that changed. */
const CHANGED: Record<number, MessageKey> = {
  1: 'partner.updates.aid.changed.document',
  2: 'partner.updates.aid.changed.address',
  4: 'partner.updates.aid.changed.bank',
}
/** Where the piece a block was entered from sits, and the words that name it. */
const PIECE: Partial<Record<FileStepKey, string>> = { identity: 'idDocument', contact: 'proof' }
const SOURCES = ['meeting', 'email', 'post', 'client_upload']

/**
 * « Aider le client » on a person's file review (D2 v173 `PAR-26-suite` state 3): one card per
 * step of PAR-24. A block the client has not confirmed since an adviser or the back office
 * entered it shows what changed beside « Avant » and who entered it; the tax step is the
 * client's alone. `back` is where « Modifier » returns once the step is saved.
 */
export function reviewCards(
  file: FileView,
  client: { name: string; female: boolean },
  me: string,
  countries: ComboEntry[],
  back: string,
  holderId: string,
  locale: Locale,
): AidCard[] {
  const block = (kind: string | null) => file.blocks?.find((b) => b.kind === kind)
  const summary = (blocks: FileView['blocks']) =>
    fileSummary({ ...file, blocks }, client.female, countries, locale)
  const after = summary(file.blocks)
  return FILE_STEPS.filter((s) => s.key !== 'send').map((step) => {
    const key = step.key as Exclude<FileStepKey, 'send'>
    const title = t(`partner.file.step.${key}` as MessageKey, locale)
    const b = block(step.block)
    if (key === 'tax') {
      return {
        key,
        title,
        line: t(
          client.female ? 'partner.updates.aid.reserved.tax.f' : 'partner.updates.aid.reserved.tax',
          locale,
        ),
        badge: 'reserved',
        modify: null,
        change: null,
      }
    }
    const modify = `${stepHref(holderId, key)}?retour=${encodeURIComponent(back)}`
    const change = b?.previous ? changeOf(b, key, after, summary, client.name, me, locale) : null
    return {
      key,
      title,
      line: change ? change.line : unchangedLine(key, b, locale),
      badge: change && b?.enteredBy === me ? 'mine' : null,
      modify,
      change: change && { rows: change.rows, note: change.note },
    }
  })
}

/**
 * « Pièce d'identité valable jusqu'au … », « Inchangée depuis le … »; a version 1vest has not
 * validated yet is « Modifiée le … », never « Inchangée ».
 */
function unchangedLine(key: FileStepKey, b: Block | undefined, locale: Locale) {
  if (!b) return t('partner.file.sum.missing', locale)
  if (b.status === 'pending_validation') {
    return fill(t('partner.updates.aid.changed', locale), { date: enteredOn(b) })
  }
  if (key === 'identity') {
    const doc = obj(b.data?.idDocument)
    const until = str(doc.effectiveExpiresOn) || str(doc.expiresOn) || str(b.validUntil)
    if (until) return fill(t('partner.updates.aid.valid_until', locale), { date: frenchDay(until) })
  }
  const since = enteredOn(b)
  return fill(
    t(
      key === 'contact' || key === 'bank'
        ? 'partner.updates.aid.unchanged.pl'
        : 'partner.updates.aid.unchanged',
      locale,
    ),
    { date: since },
  )
}

function changeOf(
  b: Block,
  key: FileStepKey,
  after: { label: string; value: string }[],
  summary: (blocks: FileView['blocks']) => { label: string; value: string }[],
  name: string,
  me: string,
  locale: Locale,
) {
  const before = summary([{ ...b, data: b.previous }])
  const rows = (ROWS[key] ?? [])
    .filter((i) => after[i] && before[i] && after[i].value !== before[i].value)
    .map((i) => ({
      label: after[i]?.label ?? '',
      after: after[i]?.value ?? '',
      before: before[i]?.value ?? '',
    }))
  const first = (ROWS[key] ?? []).find((i) => after[i]?.value !== before[i]?.value)
  const date = enteredOn(b)
  const line =
    first !== undefined && CHANGED[first]
      ? t(CHANGED[first], locale)
      : fill(t('partner.updates.aid.changed', locale), { date })
  const piece = PIECE[key] ? obj(b.data?.[PIECE[key]]) : {}
  const source = str(piece.source)
  const doc = SOURCES.includes(source)
    ? t(`partner.updates.aid.doc.${key}.${source}` as MessageKey, locale)
    : ''
  const mine = b.enteredBy === me
  const entered = fill(
    t(
      ((mine ? 'partner.updates.aid.entered.mine' : 'partner.updates.aid.entered.other') +
        (doc ? '.doc' : '')) as MessageKey,
      locale,
    ),
    // What the back office entered is 1vest's: its staff are not named to the adviser.
    {
      date,
      doc,
      name: str(b.source).startsWith('backoffice')
        ? t('partner.updates.aid.onevest', locale)
        : str(b.enteredByName),
    },
  )
  const note = `${entered} ${fill(t('partner.updates.aid.confirm_by', locale), { name })}`
  return { line, rows, note }
}

/**
 * « Enregistrer » in a drawer (18 f), as `core` answered: kept; the file no longer open to the
 * adviser, or no longer theirs to reach (403, 404, 409); `core`'s cap (429); or another failure,
 * which the drawer says in its own words (#897).
 */
export type DraftAnswer = true | 'closed' | 'limit' | false

export function draftAnswer(status: number | undefined): DraftAnswer {
  if (status === 200) return true
  if (status === 403 || status === 404 || status === 409) return 'closed'
  if (status === 429) return 'limit'
  return false
}
