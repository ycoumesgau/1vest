/*
 * BO-51 « Historique » (D3 v201 `BO-51-historique`, `-lignes`; #572 step 3e): a firm's line as
 * `core` serves it (`GET backoffice/firms/:id/history`), and its words. The tab and the export's
 * workbook say a line the same: both read them here, with their own formats of a date and an
 * amount. Words the boards do not draw are proposed in #851.
 */

/** « Événement »: the filter's values, in the frame's order (D3 v201). */
export const FIRM_HISTORY_KINDS = [
  'agreement',
  'statements',
  'attestations',
  'advisers',
  'clients',
  'suspension',
  'profile',
] as const
export type FirmHistoryKind = (typeof FIRM_HISTORY_KINDS)[number]
/** « Par »: 1vest, the firm, or no one (« Automatique »). */
export const FIRM_HISTORY_BY = ['onevest', 'firm', 'auto'] as const
export type FirmHistoryBy = (typeof FIRM_HISTORY_BY)[number]
/** « Période »: the last 12 months (the default), the last 30 days, since the firm opened. */
export const FIRM_HISTORY_PERIODS = ['12m', '30d', 'all'] as const
export type FirmHistoryPeriod = (typeof FIRM_HISTORY_PERIODS)[number]

export type FirmHistoryActor =
  | {
      type: 'user'
      id: string
      name: string
      audience: 'investor' | 'partner' | 'backoffice'
      /** « Mme » or « M. » when known: « Dirigeante du cabinet », « Conseillère ». */
      civility: string | null
      /** A staff user's roles still held. */
      staffRoles: string[]
      /** Their role in this firm (a membership ended keeps it): `firm_admin`, `adviser`. */
      firmRole: string | null
    }
  | { type: 'system' }

/** A rate a version changed: the fund, the field, the value before and after (null: none). */
export type FirmHistoryRate = {
  fund: string
  field: 'retro' | 'entry'
  /** A retrocession in basis points of the management fee, rounded to the whole percent; an
   * entry fee cap in basis points of the amount. */
  from: number | null
  to: number | null
}

/** What a line says, besides its action: only the fields its words name. */
export type FirmHistoryDetail = {
  /** A statement's number, and the amount the line says (in cents). */
  number?: string
  amount?: number
  /** A repricing's amount with tax before; with `amountWithTax`, the one now. */
  previousAmount?: number
  /** A statement paid or repriced: its amount with tax (equal to `amount` without VAT). */
  amountWithTax?: number
  periodStart?: string
  periodEnd?: string
  /** A statement held at its issue, and why. */
  holdReasons?: string[]
  /** An approval's rank: the second one of a statement above the threshold. */
  approval?: number
  /** A statement resumed: what lifted its hold. */
  resumedBy?: 'attestation' | 'account'
  /** An invoice's file. */
  fileName?: string
  /** An agreement's version, the day it was signed and its first day. */
  version?: number
  signedOn?: string
  startsOn?: string
  /** The version a version replaced, and its last day; the first version of the firm. */
  previousVersion?: number
  previousEndsOn?: string
  first?: boolean
  /** The rates a version changed against the one it follows. */
  rates?: FirmHistoryRate[]
  /** A yearly attestation's year, and whether it is still to read now (« À lire »). */
  year?: number
  toRead?: boolean
  /** A corrected attestation: the reviews it adds to the version it replaces. */
  reviewsAdded?: number
  /** A billing account's first four characters (« FR76 ») and last four. */
  ibanStart?: string
  ibanEnd?: string
  /** A billing account changed with a code received by e-mail. */
  byCode?: boolean
  /** A person the line names, and the gender its words take: `f`, `m`, `x`. */
  name?: string
  gender?: 'f' | 'm' | 'x'
  /** A main contact before, a household member replaced, and the gender its words take. */
  previousName?: string
  previousGender?: 'f' | 'm' | 'x'
  /** An invited adviser's role in the firm. */
  role?: string
  /** A household's name, else its main contact's. */
  household?: string
  /** A holder moved to this firm (true) or away from it (false); the other firm, null for none. */
  joined?: boolean
  otherFirm?: string | null
  /** The fields of the firm's profile changed. */
  fields?: string[]
  /**
   * « Contrôler par sondage » (D3 v201): the requests sent and their date; at the close, what
   * came back; an answer's documents.
   */
  requests?: number
  dueOn?: string
  reports?: number
  messages?: number
  unanswered?: number
  /** The firm answered a sampling request with a document (1) or a message alone (0). */
  documents?: number
  /** A spot check's answer was the report recorded with the review. */
  report?: boolean
  /** A relaunch reopened its closed check (`spot_check.relaunched`). */
  reopened?: boolean
  pieces?: number
}

export type FirmHistoryLine = {
  id: string
  occurredAt: string
  /** False for a version's day of effect: a day, with no hour. */
  timed: boolean
  action: string
  kind: FirmHistoryKind | 'other'
  by: FirmHistoryBy
  /** The register's source (`in_app`, `backoffice`, `system`); `agreement` for a day of effect. */
  source: string
  actor: FirmHistoryActor
  /** The reason the line wrote: a refusal's, a suspension's. */
  reason: string | null
  subject: { type: string; id: string }
  detail: FirmHistoryDetail
  /** The client a firm's person acted for (« Conseiller, pour Anne Santerre »). */
  forClient?: string
}

/** The derived lines, no entry of the register: a version's day of effect, a statement resumed. */
export const IN_FORCE = 'distribution_terms.in_force'
export const RESUMED = 'retro_statement.resumed'

/**
 * A derived line: no one wrote it on the register, so its code is no action `core` records and
 * BO-91's journal never names it; the history alone shows it.
 */
export function derivedLine(
  code: typeof IN_FORCE | typeof RESUMED,
  line: Omit<FirmHistoryLine, 'action'>,
): FirmHistoryLine {
  return { ...line, action: code }
}

/** Where a piece of a line leads: a tab of the record, or a statement (BO-84). */
export type HistoryLink =
  | { tab: 'agreement' | 'remuneration'; query?: string }
  | { statement: string }
/** A piece of a line's words: plain text, or a link. */
export type HistoryPiece = string | { text: string; link: HistoryLink }

/** The formats a reader of the words gives: its language's. */
export type HistoryFormats = {
  locale: 'fr' | 'en'
  say: (key: string, values?: Record<string, string | number>) => string
  /** « 28/11/2026 ». */
  date: (at: string) => string
  /** An amount in cents: « 2 719,28 € ». */
  money: (minor: number) => string
}

/** A gender of the person, for « Dirigeante », « Conseiller ». */
export const genderOf = (civility: string | null | undefined): 'f' | 'm' | 'x' =>
  civility === 'Mme' ? 'f' : civility === 'M.' ? 'm' : 'x'

/** « Sarah B. »: the first name and the initial, as the canvas names a colleague. */
export function shortName(name: string): string {
  const [first, ...rest] = name.trim().split(/\s+/)
  const last = rest.at(-1)
  return last ? `${first} ${last[0]}.` : (first ?? '')
}

/**
 * « Par »: « Sarah B. » and their job, a firm's person and their role (none when unknown, D3
 * v202), « pour » the client they acted for; a client; « Automatique ».
 */
export function byLines(
  actor: FirmHistoryActor,
  say: HistoryFormats['say'],
  forClient?: string,
): { name: string; sub: string | null } {
  if (actor.type === 'system') return { name: say('bo.firm.hist.auto'), sub: null }
  if (actor.audience === 'backoffice') {
    const roles = actor.staffRoles.map((r) => say(`bo.mails.role.${r}`)).filter(Boolean)
    return {
      name: shortName(actor.name),
      sub: roles.join(', ') || say('bo.firm.hist.actor.staff'),
    }
  }
  if (actor.audience === 'partner') {
    const role =
      actor.firmRole === 'firm_admin' || actor.firmRole === 'adviser' ? actor.firmRole : null
    const said = role ? say(`bo.firm.hist.actor.${role}.${genderOf(actor.civility)}`) : null
    return {
      name: actor.name,
      sub: forClient
        ? said
          ? say('bo.firm.hist.actor.for', { role: said, name: forClient })
          : say('bo.firm.hist.actor.for.alone', { name: forClient })
        : said,
    }
  }
  return { name: actor.name, sub: say('bo.firm.hist.actor.investor') }
}

/** « Source »: where a person acted; for no one, the process (« Relevés », « Convention »). */
export function sourceText(line: FirmHistoryLine, say: HistoryFormats['say']): string {
  if (line.actor.type === 'user') {
    const side =
      line.actor.audience === 'backoffice'
        ? 'backoffice'
        : line.actor.audience === 'partner'
          ? 'partner'
          : 'investor'
    return say(`bo.firm.hist.source.${side}`)
  }
  if (line.action === IN_FORCE) return say('bo.firm.hist.source.agreement')
  if (line.subject.type === 'retro_statement') return say('bo.firm.hist.source.statements')
  return say('bo.firm.hist.source.system')
}

/** The order of a statement's reasons (D3 v198 `BO-51-retenues-suite`, « du cabinet au
 * relevé »): the firm (suspended, no longer registered), the agreement, the account, the
 * attestation. */
const HOLD_ORDER = [
  'agreement_suspended',
  'firm_not_registered',
  'agreement_not_in_force',
  'bank_details_unverified',
  'attestation_missing',
]
const holdRank = (r: string) => {
  const i = HOLD_ORDER.indexOf(r)
  return i === -1 ? HOLD_ORDER.length : i
}

const QUARTER_FIRST = ['01-01', '04-01', '07-01', '10-01']
const QUARTER_LAST = ['03-31', '06-30', '09-30', '12-31']

/** A statement's period, said when it is not a whole quarter (D3: « Du 15/01 au 31/03/2026 »). */
function partPeriod(d: FirmHistoryDetail, f: HistoryFormats): string | null {
  const { periodStart: from, periodEnd: to } = d
  if (!from || !to) return null
  const whole = QUARTER_FIRST.includes(from.slice(5)) && QUARTER_LAST.includes(to.slice(5))
  if (whole) return null
  // « Du 15/01 au 31/03/2026 »: the year once, at the end.
  const first = f.date(from).replace(/[/.\s]?\d{4}$/, '')
  return f.say('bo.firm.hist.detail.period', { from: first, to: f.date(to) })
}

/** « 45 % », « 4,00 % »: a retrocession as few decimals as it needs, an entry fee cap with two. */
export function rateText(field: FirmHistoryRate['field'], bp: number, locale: 'fr' | 'en') {
  const decimals = field === 'entry' ? 2 : Number.isInteger(bp / 100) ? 0 : 2
  const n = new Intl.NumberFormat(locale === 'en' ? 'en-GB' : 'fr-FR', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(bp / 100)
  return locale === 'fr' ? `${n} %` : `${n}%`
}

/** « 3 263,14 € TTC », or « 2 719,28 € sans TVA » when no VAT is added. */
const withTax = (withTax: number, beforeTax: number | undefined, f: HistoryFormats) =>
  f.say(withTax === beforeTax ? 'bo.firm.hist.detail.vat.none' : 'bo.firm.hist.detail.vat', {
    amount: f.money(withTax),
  })

/** « FR76 •••• 0042 », or « •••• 0042 » when its start is not known. */
const ibanSaid = (d: FirmHistoryDetail) =>
  d.ibanEnd ? `${d.ibanStart ? `${d.ibanStart} ` : ''}•••• ${d.ibanEnd}` : null

/** The rates a version changed: one said whole, several by their number and a link. */
function ratesSaid(d: FirmHistoryDetail, f: HistoryFormats): HistoryPiece[] {
  const rates = d.rates ?? []
  if (rates.length === 0) return [f.say('bo.firm.hist.detail.rates.none')]
  // Two rates said whole (v202 `-lignes-suite`, 2), three or more counted (v201 `-lignes`).
  if (rates.length > 2) {
    return [
      f.say('bo.firm.hist.detail.rates.many', { n: rates.length }),
      {
        text: f.say('bo.firm.hist.detail.rates.see', { version: d.version ?? '' }),
        link: { tab: 'agreement' },
      },
    ]
  }
  const one = (r: FirmHistoryRate) => {
    const rate = (bp: number | null) => (bp === null ? '' : rateText(r.field, bp, f.locale))
    const key =
      r.from === null
        ? 'bo.firm.hist.detail.rate.added'
        : r.to === null
          ? 'bo.firm.hist.detail.rate.removed'
          : 'bo.firm.hist.detail.rate'
    return f.say(`${key}.${r.field}`, { fund: r.fund, from: rate(r.from), to: rate(r.to) })
  }
  return [rates.map(one).join('. ')]
}

/** « Motif : … »: a refusal's or a suspension's reason. */
const motive = (reason: string | null, f: HistoryFormats) =>
  reason ? f.say('bo.firm.hist.detail.reason', { reason }) : null

/** The words of a line: its event and the grey line under it, each in pieces. */
export type LineWords = { event: HistoryPiece[]; detail: HistoryPiece[] }

const parts = (...pieces: (HistoryPiece | null | undefined | false)[]): HistoryPiece[] =>
  pieces.filter(
    (p): p is HistoryPiece =>
      (typeof p === 'object' && p !== null) || (typeof p === 'string' && p !== ''),
  )

/** The words of a line (D3 v201 `BO-51-historique-lignes`). */
export function lineWords(line: FirmHistoryLine, f: HistoryFormats): LineWords {
  const { say } = f
  const d = line.detail
  const g = d.gender ?? 'x'
  const money = d.amount !== undefined ? f.money(d.amount) : ''
  const number = d.number ?? ''
  // The number leads to BO-84 on the line that issued it alone (D3 v201 `BO-51-historique-lignes`).
  const statement: HistoryPiece =
    line.action === 'retro_statement.issued'
      ? { text: number, link: { statement: line.subject.id } }
      : number
  const named = (key: string, values: Record<string, string | number> = {}) =>
    d.name ? say(`${key}.${g}`, { name: d.name, ...values }) : say(`${key}.anonymous`)
  switch (line.action) {
    case 'distribution_terms.version_saved': {
      const signed =
        d.signedOn && d.startsOn
          ? say('bo.firm.hist.detail.version_saved', {
              signed: f.date(d.signedOn),
              starts: f.date(d.startsOn),
            })
          : null
      return {
        event: [say('bo.firm.hist.event.version_saved', { version: d.version ?? '' })],
        // The first version has no rate to compare.
        detail: d.first ? parts(signed) : parts(signed && `${signed} `, ...ratesSaid(d, f)),
      }
    }
    case IN_FORCE:
      return {
        event: [
          {
            text: say('bo.firm.hist.event.in_force', { version: d.version ?? '' }),
            link: { tab: 'agreement' },
          },
          say('bo.firm.hist.event.in_force.after'),
        ],
        detail: parts(
          d.first
            ? say('bo.firm.hist.detail.in_force.first')
            : d.previousVersion !== undefined && d.previousEndsOn
              ? say('bo.firm.hist.detail.in_force', {
                  version: d.previousVersion,
                  date: f.date(d.previousEndsOn),
                })
              : null,
        ),
      }
    case 'distribution_terms.suspended':
      return { event: [say('bo.firm.hist.event.suspended')], detail: parts(motive(line.reason, f)) }
    case 'retro_statement.issued': {
      const year = d.periodEnd?.slice(0, 4) ?? ''
      // One reason whole; two or more counted and named short, in BO-51-retenues-suite's order.
      const reasons = [...(d.holdReasons ?? [])].sort(
        (a, b) => holdRank(a) - holdRank(b) || a.localeCompare(b),
      )
      const held =
        reasons.length === 1
          ? say(`bo.firm.hist.held.${reasons[0]}`, { year })
          : reasons.length > 1
            ? say('bo.firm.hist.held.many', {
                n: reasons.length,
                reasons: reasons
                  .map((r) => say(`bo.firm.hist.held.short.${r}`, { year }))
                  .join(', '),
              })
            : ''
      return {
        event: [
          say('bo.firm.hist.event.statement'),
          statement,
          say('bo.firm.hist.event.issued', { amount: money }),
        ],
        detail: parts(held || partPeriod(d, f)),
      }
    }
    case 'retro_statement.repriced':
      return {
        event: [
          say('bo.firm.hist.event.statement'),
          statement,
          say('bo.firm.hist.event.repriced', { amount: money }),
        ],
        detail: parts(
          d.previousAmount !== undefined &&
            d.amountWithTax !== undefined &&
            say('bo.firm.hist.detail.repriced', {
              now: withTax(d.amountWithTax, d.amount, f),
              was: withTax(d.previousAmount, d.amount, f),
            }),
        ),
      }
    case RESUMED:
      return {
        event: [say('bo.firm.hist.event.statement'), statement, say('bo.firm.hist.event.resumed')],
        detail: parts(
          d.resumedBy === 'account'
            ? say('bo.firm.hist.detail.resumed.account')
            : say('bo.firm.hist.detail.resumed.attestation', { year: d.year ?? '' }),
        ),
      }
    case 'retro_statement.invoice_deposited':
    case 'retro_statement.invoice_validated':
    case 'retro_statement.invoice_refused':
      return {
        event: [
          say('bo.firm.hist.event.invoice'),
          statement,
          say(`bo.firm.hist.event.${line.action.split('.')[1]}`),
        ],
        detail: parts(
          line.action === 'retro_statement.invoice_deposited' && d.fileName,
          line.action === 'retro_statement.invoice_refused' && motive(line.reason, f),
        ),
      }
    case 'retro_statement.approved':
      return {
        event: [
          say('bo.firm.hist.event.statement'),
          statement,
          say(
            d.approval === 2 ? 'bo.firm.hist.event.approved.second' : 'bo.firm.hist.event.approved',
          ),
        ],
        detail: parts(d.approval === 2 && say('bo.firm.hist.detail.approved.second')),
      }
    case 'retro_statement.paid': {
      const iban = ibanSaid(d)
      return {
        event: [
          say('bo.firm.hist.event.statement'),
          statement,
          say('bo.firm.hist.event.paid', { amount: money }),
        ],
        // « Versé 3 147,62 € TTC sur FR76 •••• 0042 » (D3 v202).
        // Always « TTC »: the amount paid with tax, whatever the regime (the request).
        detail: parts(
          d.amountWithTax !== undefined
            ? say(iban ? 'bo.firm.hist.detail.paid' : 'bo.firm.hist.detail.paid.no_iban', {
                paid: say('bo.firm.hist.detail.vat', { amount: f.money(d.amountWithTax) }),
                iban: iban ?? '',
              })
            : iban && say('bo.firm.hist.detail.paid.iban', { iban }),
        ),
      }
    }
    case 'firm.billing_account_changed':
    case 'firm.billing_account_verified':
    case 'firm.billing_account_refused': {
      const key = line.action.replace('firm.billing_account_', 'account_')
      const iban = ibanSaid(d)
      const tail =
        key === 'account_changed' && d.byCode
          ? say('bo.firm.hist.detail.by_code')
          : key === 'account_refused'
            ? motive(line.reason, f)
            : null
      return {
        event: [say(`bo.firm.hist.event.${key}`)],
        detail: parts(iban && tail ? `${iban}. ${tail}` : (iban ?? tail)),
      }
    }
    case 'quality_attestation.sent': {
      const toRead: HistoryPiece | null = d.toRead
        ? { text: say('bo.firm.hist.detail.to_read'), link: { tab: 'remuneration' } }
        : null
      const corrected = d.version !== undefined && d.version > 1
      const head = corrected
        ? d.reviewsAdded && d.reviewsAdded > 0
          ? say(
              d.reviewsAdded === 1
                ? 'bo.firm.hist.detail.corrects.one'
                : 'bo.firm.hist.detail.corrects.many',
              { version: (d.version ?? 2) - 1, n: d.reviewsAdded },
            )
          : say('bo.firm.hist.detail.corrects', { version: (d.version ?? 2) - 1 })
        : say('bo.firm.hist.detail.attestation_sent')
      return {
        event: [
          corrected
            ? say('bo.firm.hist.event.attestation_sent.version', {
                year: d.year ?? '',
                version: d.version ?? '',
              })
            : say('bo.firm.hist.event.attestation_sent', { year: d.year ?? '' }),
        ],
        // « Signée avec un code. À lire »; « Signée avec un code » once read.
        detail: toRead ? [`${head}${corrected ? '' : '.'} `, toRead] : [head],
      }
    }
    case 'spot_check.sent':
      return {
        event: [
          say(
            d.requests === 1
              ? 'bo.firm.hist.event.spot_sent.one'
              : 'bo.firm.hist.event.spot_sent.many',
            { n: d.requests ?? 0 },
          ),
        ],
        detail: [
          `${say('bo.firm.hist.detail.spot_due', { date: d.dueOn ? f.date(d.dueOn) : '' })} `,
          {
            text: say('bo.firm.hist.detail.spot_see'),
            link: { tab: 'remuneration', query: 'sondage=demandes' },
          },
        ],
      }
    case 'spot_check.relaunched':
      return {
        event: [
          say(
            d.reopened ? 'bo.firm.hist.event.spot_reopened' : 'bo.firm.hist.event.spot_relaunched',
          ),
        ],
        detail: [
          `${say('bo.firm.hist.detail.spot_due', { date: d.dueOn ? f.date(d.dueOn) : '' })} `,
          {
            text: say('bo.firm.hist.detail.spot_see'),
            link: { tab: 'remuneration', query: 'sondage=demandes' },
          },
        ],
      }
    case 'spot_check.answered': {
      // « … : compte rendu reçu », « … : message reçu », the household, its pieces (#851 board).
      const pieces = d.report ? 0 : (d.documents ?? 0)
      return {
        event: [
          say(
            d.report
              ? 'bo.firm.hist.event.spot_answered.report'
              : 'bo.firm.hist.event.spot_answered.message',
          ),
        ],
        detail: [
          pieces === 0
            ? (d.household ?? '')
            : say(
                pieces === 1
                  ? 'bo.firm.hist.detail.spot_pieces.one'
                  : 'bo.firm.hist.detail.spot_pieces.many',
                { name: d.household ?? '', n: String(pieces) },
              ),
        ],
      }
    }
    case 'spot_check.closed': {
      const counted = (
        [
          ['reports', d.reports],
          ['messages', d.messages],
          ['unanswered', d.unanswered],
        ] as const
      ).flatMap(([key, n]) =>
        n ? [say(`bo.firm.hist.detail.spot_${key}.${n === 1 ? 'one' : 'many'}`, { n })] : [],
      )
      return {
        event: [say('bo.firm.hist.event.spot_closed')],
        detail: parts(counted.join(', ')),
      }
    }
    case 'quality_attestation.read':
      return {
        event: [say('bo.firm.hist.event.attestation_read', { year: d.year ?? '' })],
        detail: [],
      }
    case 'invitation.sent':
      return {
        event: [named('bo.firm.hist.event.invited')],
        detail: parts(d.role && say(`bo.firm.hist.role.${d.role}`)),
      }
    case 'invitation.accepted':
      return { event: [named('bo.firm.hist.event.joined')], detail: [] }
    case 'invitation.revoked':
      return { event: [named('bo.firm.hist.event.revoked')], detail: [] }
    case 'firm.member_removed':
      return { event: [named('bo.firm.hist.event.left')], detail: [] }
    case 'firm.updated': {
      const fields = (d.fields ?? []).map((k) => say(`bo.firm.hist.field.${k}`)).filter(Boolean)
      const list = fields.join(', ')
      return {
        event: [say('bo.firm.hist.event.firm_updated')],
        detail: parts(list && `${list[0]?.toUpperCase()}${list.slice(1)}`),
      }
    }
    case 'holder.firm_changed': {
      const name = d.name ?? ''
      if (d.joined) {
        return {
          event: [say(`bo.firm.hist.event.firm_joined.${g}`, { name })],
          detail: [
            d.otherFirm
              ? say('bo.firm.hist.detail.firm_from', { firm: d.otherFirm })
              : say('bo.firm.hist.detail.firm_from.none'),
          ],
        }
      }
      return d.otherFirm
        ? {
            event: [say(`bo.firm.hist.event.firm_left.${g}`, { name })],
            detail: [d.otherFirm],
          }
        : {
            event: [say(`bo.firm.hist.event.firm_none.${g}`, { name })],
            detail: [say('bo.firm.hist.detail.firm_to.none')],
          }
    }
    default:
      return householdWords(line, f)
  }
}

const HOUSEHOLD_KEY: Record<string, string> = {
  'household.created': 'household_created',
  'household.member_added': 'member_added',
  'household.member_left': 'member_left',
  'household.member_replaced': 'member_replaced',
  'household.main_contact_changed': 'main_contact',
}

function householdWords(line: FirmHistoryLine, f: HistoryFormats): LineWords {
  const { say } = f
  const key = HOUSEHOLD_KEY[line.action]
  const { household, name, previousName } = line.detail
  const g = line.detail.gender ?? 'x'
  if (key === 'member_replaced' && household && name && previousName) {
    // « Anne Santerre remplacée par Paul Santerre dans le foyer Santerre »: the names first.
    return {
      event: [
        say(`bo.firm.hist.event.member_replaced.${line.detail.previousGender ?? 'x'}`, {
          household,
          name,
          previous: previousName,
        }),
      ],
      detail: [],
    }
  }
  if (!key) return { event: [say('bo.firm.hist.event.other')], detail: [] }
  if (key === 'household_created') {
    return {
      event: [
        household
          ? say('bo.firm.hist.event.household_created', { household })
          : say('bo.firm.hist.event.household_created.anonymous'),
      ],
      detail: parts(name && say('bo.firm.hist.detail.main_contact', { name })),
    }
  }
  // A replacement whose replaced person is not known: « Membre du foyer … remplacé par … ».
  if (!household || !name) {
    return { event: [say('bo.firm.hist.event.household.anonymous')], detail: [] }
  }
  const gendered = key === 'member_added' || key === 'member_left' ? `.${g}` : ''
  return {
    event: [say(`bo.firm.hist.event.${key}${gendered}`, { household, name })],
    detail: parts(
      key === 'main_contact' &&
        previousName &&
        say('bo.firm.hist.detail.previous_contact', { name: previousName }),
    ),
  }
}

/** A line's words as text: the export's cells, the search's words. */
export const piecesText = (pieces: HistoryPiece[]) =>
  pieces.map((p) => (typeof p === 'string' ? p : p.text)).join('')
