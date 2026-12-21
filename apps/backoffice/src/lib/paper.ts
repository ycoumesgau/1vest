import type { Subscription, TimelineLine } from './core'
import type { Words } from './formats'

/** What the head and the banner read of the order, and the words they say it with. */
type PaySubscription = Pick<Subscription, 'amount' | 'currency' | 'entryFeeBp' | 'answers'>
type Formats = Omit<Words, 'me'>

/**
 * A form signed on paper, filed by the adviser, that the middle office records (#243; D3 v107
 * `BO-21-papier`, `-papier-enregistrer`, `-papier-annule`). `core` serves `paperSignature` while
 * the filing waits; the story around it (who filed, when the order was attested, what voided it)
 * is read from the order's timeline. Kept apart from the page so that it is tested without a
 * server.
 */

/** What `core` serves on every read of the order while a filing waits (#280). */
export type PaperSignature = {
  formDocumentId: string
  mandateDocumentId: string | null
  /** The day the form arrived, a Paris day (`YYYY-MM-DD`). */
  receivedAt: string
  filedAt: string
  /** The reading kept at the filing (core, after #280): what was read, its checks and pages. */
  reading?: PaperReading | null
}

type Check = 'conform' | 'differs' | 'missing'

export type PaperReading = {
  form: {
    subscriber: string | null
    fund: string | null
    shareClass: string | null
    /** In cents. */
    amount: number | null
    entryFeeBp: number | null
    signed: boolean | null
    signedOn: string | null
    receivedOn: string | null
  }
  formChecks: Record<'subscriber' | 'fundAndClass' | 'amountAndFees' | 'signature', Check>
  formPages: Partial<
    Record<
      'subscriber' | 'fundAndClass' | 'amountAndFees' | 'signature' | 'receivedOn',
      number | null
    >
  >
  formPageCount: number | null
  /** The mandate's pages, null with no mandate (core, after #280). */
  mandatePageCount?: number | null
  mandate: { holder: string | null; signed: boolean | null; signedOn: string | null } | null
  mandateChecks: Record<'holder' | 'account' | 'signature', Check> | null
}

/** How many points of a reading are conform: « Bulletin : 4 points conformes ». */
export const conformCount = (checks: Record<string, Check> | null | undefined) =>
  checks ? Object.values(checks).filter((c) => c === 'conform').length : 0

export const PAPER_FILED = 'subscription.paper_form_filed'
export const PAPER_VOIDED = 'subscription.paper_form_voided'
/** `core`'s line once 1vest refused the holder's file while the form waited (#1009). */
export const PAPER_HELD = 'subscription.paper_form_held'
/** The online signature closed by the holder's refused file, no form waiting (D3 v217, #1061). */
export const SIGNATURE_CLOSED = 'subscription.online_signature_closed'

type Who = { id: string | null; name: string | null }

export type PaperFiling = {
  by: Who
  at: string
  receivedAt: string
  /**
   * The day of receipt is the reading's, kept as read (foundations 11.1, point 3); `false`, typed
   * by the adviser; `null`, unknown (no filing line read).
   */
  dayRead: boolean | null
  formDocumentId: string
  mandateDocumentId: string | null
  reading: PaperReading | null
  /**
   * Filed with no mandate on an order paid by direct debit (D3 v109 `BO-21-papier-sans-mandat`):
   * the adviser said none was signed, so the order turns to a transfer.
   */
  toTransfer: boolean
  /**
   * When the turn is `core`'s line `payment_method_changed` (cause `paper_without_mandate`): at
   * the filing, as `core` does today (#280, the paper-form ADR), so the screen says it is done;
   * none yet, the turn is due when the signature is recorded (D3 v109, core's coming change).
   */
  turnedAt: string | null
}

/** How the middle office gave the day of signature: as read, corrected, or typed with none read. */
export type SignedOn = { day: string; as: 'read' | 'corrected' | 'entered' }

/** The signature recorded from the filing (D3 v109 `BO-21-papier-enregistree`). */
export type PaperRecording = {
  by: Who
  at: string
  reason: string | null
  signedOn: SignedOn | null
  filing: PaperFiling | null
}

export type PaperVoiding = {
  by: Who
  at: string
  filing: PaperFiling | null
  /** The correction that voided it: the fields it changed, before and after, and its reason. */
  changes: { field: string; before: unknown; after: unknown }[]
  reason: string | null
}

/** The filing held, never recorded, once the holder's file was refused (D3 v211, #1009). */
export type PaperHolding = {
  /** Who refused the file (`core`'s line is written by the refusal), and when. */
  by: Who
  at: string
  filing: PaperFiling | null
}

export type PaperStory = {
  /** The adviser's attestation, the day from which a paper form may be signed. */
  attested: { by: Who; at: string } | null
  /** The filing still waiting (`paperSignature` is set). */
  waiting: PaperFiling | null
  /** The filing a correction voided, while the order still waits for a signature. */
  voided: PaperVoiding | null
  /** The order's latest signature, when the middle office recorded it from a paper form. */
  recorded: PaperRecording | null
  /** The filing held by the file's refusal, while the order still waits (#1009). */
  held?: PaperHolding | null
  /** The online signature closed by the file's refusal, no form filed (D3 v217, #1061). */
  closed?: { by: Who; at: string } | null
}

export const NO_PAPER: PaperStory = {
  attested: null,
  waiting: null,
  voided: null,
  recorded: null,
  held: null,
  closed: null,
}

const who = (l: TimelineLine): Who => ({ id: l.actorUserId, name: l.actorName })
const after = (l: TimelineLine) => (l.after ?? {}) as Record<string, unknown>

const time = (l: TimelineLine) => Date.parse(l.occurredAt)
const byTime = (a: TimelineLine, b: TimelineLine) => time(a) - time(b)

/** « Signé le » of a `signed_offline` line (#243): a way `core` does not name is not said. */
export function signedOnOf(l: TimelineLine): SignedOn | null {
  const given = after(l).signedOn as { day?: unknown; as?: unknown } | null | undefined
  if (typeof given?.day !== 'string') return null
  if (given.as !== 'read' && given.as !== 'corrected' && given.as !== 'entered') return null
  return { day: given.day, as: given.as }
}

function filingOf(
  l: TimelineLine,
  turned: (l: TimelineLine) => { pending: boolean; line: TimelineLine | null },
): PaperFiling | null {
  const a = after(l)
  if (typeof a.formDocumentId !== 'string') return null
  const mandateDocumentId = typeof a.mandateDocumentId === 'string' ? a.mandateDocumentId : null
  return {
    by: who(l),
    at: l.occurredAt,
    receivedAt: String(a.receivedAt ?? ''),
    dayRead: l.source === 'ai_proposal_accepted',
    formDocumentId: a.formDocumentId,
    mandateDocumentId,
    reading: (a.reading as PaperReading | undefined) ?? null,
    ...transferOf(!mandateDocumentId && a.paymentMethod === 'transfer', turned(l)),
  }
}

/**
 * When a form without a mandate turns the order to a transfer (D3 v109, v110): `due` at the
 * recording, no line yet; done at the `filing` (core before its payment change), its line written
 * with the filing; done at the `recording`, its line written after. None for any other form.
 */
export function turnOf(f: Pick<PaperFiling, 'toTransfer' | 'turnedAt' | 'at'> | null | undefined) {
  if (!f?.toTransfer) return null
  if (!f.turnedAt) return 'due' as const
  return Date.parse(f.turnedAt) <= Date.parse(f.at) ? ('filing' as const) : ('recording' as const)
}

const transferOf = (
  noMandate: boolean,
  turn: { pending: boolean; line: TimelineLine | null },
): Pick<PaperFiling, 'toTransfer' | 'turnedAt'> =>
  noMandate && turn.line
    ? { toTransfer: true, turnedAt: turn.line.occurredAt }
    : { toTransfer: noMandate && turn.pending, turnedAt: null }

/**
 * The paper form's story on this order since it last came to « À signer »: lines older than the
 * status's change belong to another round (a filing voided stays void; the adviser files again).
 */
export function paperStory(
  s: Pick<Subscription, 'status' | 'statusChangedAt'> & {
    paperSignature?: PaperSignature | null
    answers?: Record<string, unknown> | null
  },
  timeline: TimelineLine[],
): PaperStory {
  const since = Date.parse(s.statusChangedAt)
  const all = [...timeline].sort(byTime)
  const round = all.filter((l) => time(l) >= since)
  // A filing with no mandate on a debit order says « transfer »: `core` turns the order when the
  // signature is recorded (D3 v109), or turned it at the filing (#280), with its own line; until
  // then the order still pays by direct debit. A transfer chosen from the start has neither.
  const turned = (filing: TimelineLine) => {
    // A turn written at or after this filing: one of an earlier filing, voided since, is not it.
    const line =
      all.find(
        (l) =>
          l.action === 'subscription.payment_method_changed' &&
          after(l).cause === 'paper_without_mandate' &&
          time(l) >= time(filing),
      ) ?? null
    return { pending: s.answers?.paymentMethod === 'direct_debit', line }
  }
  const filingOfLine = (l: TimelineLine | undefined) => (l ? filingOf(l, turned) : null)
  const attestLine = [...timeline]
    .filter((l) => l.action === 'subscription.attest')
    .sort((a, b) => Date.parse(b.occurredAt) - Date.parse(a.occurredAt))[0]
  const attested = attestLine ? { by: who(attestLine), at: attestLine.occurredAt } : null
  const paper = round.filter(
    (l) =>
      l.action === PAPER_FILED ||
      l.action === PAPER_VOIDED ||
      l.action === PAPER_HELD ||
      l.action === SIGNATURE_CLOSED,
  )
  const last = paper.at(-1)
  const filingLine = [...paper].reverse().find((l) => l.action === PAPER_FILED)
  const filing = filingOfLine(filingLine)
  // `core` alone says a filing waits: its read checks the order's fingerprint and the scans.
  const waiting =
    s.paperSignature && filing && filing.formDocumentId === s.paperSignature.formDocumentId
      ? { ...filing, reading: s.paperSignature.reading ?? filing.reading }
      : s.paperSignature
        ? {
            by: { id: null, name: null },
            at: s.paperSignature.filedAt,
            receivedAt: s.paperSignature.receivedAt,
            dayRead: null,
            formDocumentId: s.paperSignature.formDocumentId,
            mandateDocumentId: s.paperSignature.mandateDocumentId,
            reading: s.paperSignature.reading ?? null,
            toTransfer: false,
            turnedAt: null,
          }
        : null
  let voided: PaperVoiding | null = null
  if (!s.paperSignature && s.status === 'awaiting_signature' && last?.action === PAPER_VOIDED) {
    // The correction is the order's change written in the same step, just before the voiding.
    const fill = [...round]
      .reverse()
      .find(
        (l) =>
          l.action === 'subscription.filled' &&
          Date.parse(l.occurredAt) <= Date.parse(last.occurredAt),
      )
    const before = (fill?.before ?? {}) as Record<string, unknown>
    const changed = after(fill ?? last)
    voided = {
      by: who(last),
      at: last.occurredAt,
      filing,
      changes: fill
        ? Object.keys(changed)
            .filter(
              (k) => k !== 'reading' && JSON.stringify(before[k]) !== JSON.stringify(changed[k]),
            )
            .map((field) => ({ field, before: before[field], after: changed[field] }))
        : [],
      reason: fill?.reason ?? null,
    }
  }
  // Recorded: the order's latest signature is the middle office's from a paper form, and the order
  // has moved on from « À signer ». The filing is the latest before it, unless voided since.
  let recorded: PaperRecording | null = null
  const signing = all
    .filter((l) => l.action === 'subscription.signed' || l.action === 'subscription.signed_offline')
    .at(-1)
  if (
    signing?.action === 'subscription.signed_offline' &&
    s.status !== 'awaiting_signature' &&
    !s.paperSignature
  ) {
    recorded = {
      by: who(signing),
      at: signing.occurredAt,
      reason: signing.reason,
      signedOn: signedOnOf(signing),
      // The form recorded is the last filed before it, unless a correction voided it since.
      filing: filingOfLine(
        (() => {
          const before = all.filter(
            (l) =>
              (l.action === PAPER_FILED || l.action === PAPER_VOIDED) && time(l) <= time(signing),
          )
          const lastPaper = before.at(-1)
          return lastPaper?.action === PAPER_FILED ? lastPaper : undefined
        })(),
      ),
    }
  }
  const held =
    !s.paperSignature && s.status === 'awaiting_signature' && last?.action === PAPER_HELD
      ? { by: who(last), at: last.occurredAt, filing }
      : null
  const closed =
    !s.paperSignature && s.status === 'awaiting_signature' && last?.action === SIGNATURE_CLOSED
      ? { by: who(last), at: last.occurredAt }
      : null
  return { attested, waiting, voided, recorded, held, closed }
}

/**
 * The banner of a voided filing (D3 v107 `BO-21-papier-annule`, v109 `-annule-montant` and
 * `-annule-autre`): a correction of the entry fee or of the amount alone says what it became and
 * what the form showed; any other says the order was corrected, and « sans motif » when no reason
 * was given. Said to the person who corrected it as « Vous ».
 */
export function voidedSaid(v: PaperVoiding, meId: string | null | undefined) {
  const me = !!v.by.id && v.by.id === meId
  const [only] = v.changes
  const single =
    v.changes.length === 1 &&
    typeof only?.before === 'number' &&
    typeof only.after === 'number' &&
    only.before !== only.after
      ? { field: only.field, before: only.before, after: only.after }
      : null
  const fee = single?.field === 'entryFeeBp' ? { before: single.before, after: single.after } : null
  const amount = single?.field === 'amount' ? { before: single.before, after: single.after } : null
  const moved = fee ?? amount
  const base = moved
    ? `bo.paper.voided.text.${fee ? 'fee' : 'amount'}.${moved.after < moved.before ? 'down' : 'up'}`
    : v.reason
      ? 'bo.paper.voided.text'
      : 'bo.paper.voided.text.noreason'
  return { key: me ? `${base}.me` : base, fee, amount, me }
}

/** « 30/11/2026 » as typed, to the Paris day `core` takes (`2026-11-30`); null when not a day. */
export function parisDay(typed: string): string | null {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(typed.trim())
  if (!m) return null
  const [day, month, year] = [Number(m[1]), Number(m[2]), Number(m[3])]
  const at = new Date(Date.UTC(year, month - 1, day))
  if (at.getUTCFullYear() !== year || at.getUTCMonth() !== month - 1 || at.getUTCDate() !== day)
    return null
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

/** A Paris day `2026-11-30` as the field shows it, `30/11/2026`. */
export const typedDay = (day: string | null | undefined) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day ?? '')
  return m ? `${m[3]}/${m[2]}/${m[1]}` : ''
}

/**
 * What « Enregistrer la signature » posts (`record_offline_signature`), or why it posts nothing:
 * the scans and the day of receipt are the filing `core` serves as waiting, never the form's; a
 * filing that no longer waits, or another than the dialog showed, records nothing; a typed day
 * of signature that is not one is refused before `core`.
 */
export function paperBody(
  waiting: PaperSignature | null | undefined,
  posted: { form: string; signedOn: string; reason: string },
): { body: Record<string, string> } | { error: string } {
  const signedOn = posted.signedOn ? parisDay(posted.signedOn) : null
  if (posted.signedOn && !signedOn) return { error: 'invalid.signedOn.invalid' }
  if (!waiting || waiting.formDocumentId !== posted.form) return { error: 'paper.gone' }
  return {
    body: {
      documentId: waiting.formDocumentId,
      ...(waiting.mandateDocumentId ? { mandateDocumentId: waiting.mandateDocumentId } : {}),
      receivedAt: waiting.receivedAt,
      ...(signedOn ? { signedOn } : {}),
      reason: posted.reason,
    },
  }
}

/** What the order asks, the amount and its entry fee: the transfer a form without a mandate turns to. */
export const totalOf = (s: PaySubscription, w: Formats) =>
  s.amount === null
    ? ''
    : w.money(s.amount + Math.round((s.amount * (s.entryFeeBp ?? 0)) / 10_000), s.currency)

/**
 * « Paiement » in the head (D3 v107, v109): the order's method; on paper, the mandate signed by
 * hand, or, filed without one, the direct debit that turns to a transfer once recorded.
 */
export function payWords(s: PaySubscription, paper: PaperStory | undefined, w: Formats) {
  const at = (iso: string, f: Formats) => ({ date: f.date(iso), time: f.time(iso) })
  const { say } = w
  const method = typeof s.answers?.paymentMethod === 'string' ? s.answers.paymentMethod : null
  const filing = paper?.waiting ?? paper?.recorded?.filing ?? null
  // Drawn on the paper states only (D3 v107, v109): an order signed online has no such row.
  if (!paper || (!paper.waiting && !paper.voided && !paper.recorded)) return null
  const turn = turnOf(filing)
  if (turn === 'due')
    return { text: say('bo.sub.pay.nomandate'), sub: say('bo.sub.pay.nomandate.sub') }
  if (turn === 'filing')
    return { text: say('bo.sub.pay.transfer'), sub: say('bo.sub.pay.turned.sub') }
  if (turn === 'recording' && filing?.turnedAt)
    return {
      text: say('bo.sub.pay.recorded'),
      sub: say('bo.sub.pay.recorded.sub', at(filing.turnedAt, w)),
    }
  if (filing?.mandateDocumentId && method === 'direct_debit')
    return { text: say('bo.sub.pay.paper'), sub: null }
  if (!method) return null
  return { text: say(`bo.sub.pay.${method}`) || method, sub: null }
}

/** « Droits d'entrée 3 %, soit 1 050,00 €. Total 36 050,00 € » (D3 v107, v109), under the amount. */
export function feesWords(s: PaySubscription, w: Formats) {
  if (s.amount === null || !s.entryFeeBp) return null
  const fee = Math.round((s.amount * s.entryFeeBp) / 10_000)
  const n = new Intl.NumberFormat(w.locale === 'en' ? 'en-GB' : 'fr-FR', {
    maximumFractionDigits: 2,
  }).format(s.entryFeeBp / 100)
  return w.say('bo.sub.amount.fees', {
    fee: w.locale === 'en' ? `${n}%` : `${n}\u00a0%`,
    amount: w.money(fee, s.currency),
    total: w.money(s.amount + fee, s.currency),
  })
}

/**
 * Why a recording cannot be sent: a filing gone while the holder's file is refused is the form
 * `core` held (#1009), said as its own refusal (`file_rejected`), never as a filing gone.
 */
export const paperRefusal = (error: string, fileGate: string | null | undefined) =>
  error === 'paper.gone' && fileGate === 'refused' ? 'conflict.wrong_status.file_rejected' : error
