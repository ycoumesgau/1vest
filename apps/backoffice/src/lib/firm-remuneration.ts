import { short } from './formats'
import { type Billing, quarterOf, rowState, type StaffRow } from './retro'
import type { Words } from './say'
import type { FirmSpotChecks } from './spot-check'

/**
 * BO-51 « Rémunération » (D3 v145 `BO-51-remuneration`, `BO-51-compte`): what `core` serves
 * (`GET /v1/backoffice/firms/{id}/remuneration`) and the words the tab makes of it. Pure: the page
 * and its tests read the same sentences.
 */

export type ReviewOutcome = 'done' | 'offered_declined' | 'offered_no_answer'
export type ReviewChannel = 'meeting' | 'video' | 'phone' | 'mail'

type Review = { outcome: string; reviewedOn: string; channel: string }

export type AttestationHousehold = {
  householdId: string
  name: string
  sortName: string
  grouped: boolean
  clients: ({ personId: string; name: string } & Review)[]
  subscribers: number
  referent: string | null
  left?: string
  lines: ({ name: string; company: boolean; report: boolean } & Review)[]
  holderId: string | null
  people: { personId: string; firstNames: string; lastName: string }[]
  reportId: string | null
}

export type FirmAttestation = {
  id: string
  year: number
  version: number
  status: 'sent' | 'read'
  signedAt: string
  signer: { name: string | null; civility: 'Mme' | 'M.' | null }
  read: { at: string; name: string | null } | null
  services: { statement: boolean; range: boolean; other: string | null }
  correctionReason: string | null
  /** The version a correction replaced (D3 v180, state 3); null for a first version. */
  replaced: {
    version: number
    signedAt: string
    read: { at: string; name: string | null } | null
  } | null
  counts: {
    households: number
    clients: number
    subscribers: number
    done: number
    declined: number
    noAnswer: number
  }
  list: AttestationHousehold[]
  /** « Contrôler par sondage » (D3 v200): the year's checks, each household's latest request. */
  spotChecks: FirmSpotChecks
}

/** Why a statement waits, derived live by `core` (#770; D3 v182 `BO-51-remuneration-retenues`). */
export type HoldCode =
  | 'attestation_missing'
  | 'account_missing'
  | 'account_to_check'
  | 'account_refused'
  | 'agreement_ended'
  | 'agreement_suspended'
  | 'firm_not_registered'

export type Hold = {
  code: HoldCode
  since: string
  changedOn?: string | null
  endsOn?: string
  reason?: string | null
  year?: number
}

/** A statement of the tab: BO-84's row, its reasons, and the day its attestation released it. */
export type FirmRow = StaffRow & { holds: Hold[]; released: string | null }

export type FirmRemuneration = {
  firm: { id: string; name: string; vatRegime: 'standard' | 'franchise' | null }
  statements: FirmRow[]
  /** The banner's count and the day the oldest statement is held from; null when none is. */
  held: { count: number; since: string } | null
  /** Whether the caller acts here: sales reads the tab with no button (D3 v180, state 8). */
  acts: boolean
  paid: { year: number; amount: number }
  /** The year the attestation box is about, received or not (D3 v180, state 1); null with none. */
  year: number | null
  attestation: FirmAttestation | null
  previous: {
    year: number
    version: number
    signedAt: string
    read: { at: string; name: string | null } | null
  } | null
  billing: Billing
}

const RANK: Record<string, number> = { done: 0, offered_declined: 1, offered_no_answer: 2 }
export const OUTCOMES: ReviewOutcome[] = ['done', 'offered_declined', 'offered_no_answer']

/** The household's review: its clients' best outcome, the latest of them (as PAR-62's list). */
export function householdReview(h: Pick<AttestationHousehold, 'clients'>): Review | null {
  return (
    h.clients
      .filter((c) => c.outcome in RANK)
      .sort(
        (a, b) =>
          (RANK[a.outcome] ?? 9) - (RANK[b.outcome] ?? 9) ||
          b.reviewedOn.localeCompare(a.reviewedOn),
      )[0] ?? null
  )
}

/** Per result: its households, and their clients (« Revue faite · 10 foyers, 12 clients »). */
export function outcomeCounts(list: AttestationHousehold[]) {
  return OUTCOMES.map((outcome) => {
    const of = list.filter((h) => householdReview(h)?.outcome === outcome)
    return { outcome, households: of.length, clients: of.reduce((n, h) => n + h.clients.length, 0) }
  })
}

/**
 * The joined list's order (D3 v145): the reviews offered without a follow-up first, then by
 * name, as PAR-62 lists them.
 */
export function listOrder(list: AttestationHousehold[]) {
  const rank = (h: AttestationHousehold) => RANK[householdReview(h)?.outcome ?? ''] ?? 3
  return [...list].sort((a, b) => rank(b) - rank(a) || a.sortName.localeCompare(b.sortName, 'fr'))
}

const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim()

/**
 * The household matches the filters « Foyer ou client » (its name or a client's, ignoring case
 * and accents), « Résultat de la revue » and « Conseiller référent ».
 */
export function householdMatches(
  h: AttestationHousehold,
  f: { q: string; outcome: string; referent: string },
): boolean {
  const q = fold(f.q)
  if (q && ![h.name, ...h.clients.map((c) => c.name)].some((n) => fold(n).includes(q))) return false
  if (f.outcome && householdReview(h)?.outcome !== f.outcome) return false
  if (f.referent && h.referent !== f.referent) return false
  return true
}

/** « Antoine et Corentin Mercadier », « Olivier Santerre et Anne Dumas »: a household's clients. */
export function clientsOf(h: Pick<AttestationHousehold, 'people'>, w: Pick<Words, 'locale'>) {
  const list = new Intl.ListFormat(w.locale === 'en' ? 'en-GB' : 'fr-FR', {
    type: 'conjunction',
  })
  const last = new Set(h.people.map((p) => p.lastName))
  const [one] = last
  if (last.size === 1 && one) return `${list.format(h.people.map((p) => p.firstNames))} ${one}`
  return list.format(h.people.map((p) => `${p.firstNames} ${p.lastName}`))
}

/** « En nom propre », « 2 en nom propre », « En nom propre et 2 sociétés ». */
export function subscribersOf(h: Pick<AttestationHousehold, 'lines'>, w: Words) {
  const { say } = w
  const own = h.lines.filter((l) => !l.company).length
  const companies = h.lines.length - own
  const owned =
    own === 0
      ? null
      : say(own === 1 ? 'bo.firm.rem.list.own.one' : 'bo.firm.rem.list.own.many', { n: own })
  const firms =
    companies === 0
      ? null
      : say(
          companies === 1 ? 'bo.firm.rem.list.companies.one' : 'bo.firm.rem.list.companies.many',
          {
            n: companies,
          },
        )
  if (owned && firms) return say('bo.firm.rem.list.own.and', { own: owned, companies: firms })
  return owned ?? firms ?? ''
}

/** « Le 26/11/2026 », « Proposée le 02/10/2026 »: the review's day, as its result says it. */
export function reviewDay(r: Review, w: Words) {
  return w.say(r.outcome === 'done' ? 'bo.firm.rem.list.on.done' : 'bo.firm.rem.list.on.offered', {
    date: w.date(r.reviewedOn),
  })
}

/** « Services rendus »: the review, always offered, then what the firm ticked. */
export function servicesOf(s: FirmAttestation['services'], w: Words) {
  const parts = [w.say('bo.firm.rem.att.services.review')]
  if (s.statement) parts.push(w.say('bo.firm.rem.att.services.statement'))
  if (s.range) parts.push(w.say('bo.firm.rem.att.services.range'))
  if (s.other) parts.push(s.other)
  return parts.join(w.say('bo.firm.rem.att.services.and'))
}

/** « au nom d'Hélianthe Patrimoine », « au nom de Cabinet Vauclair Finance ». */
export function inNameOf(firm: string, w: Words) {
  if (w.locale === 'en') return w.say('bo.firm.rem.billing.name', { firm })
  const elided = /^[aeiouyhàâéèêëîïôöûüœ]/i.test(firm)
  return w.say(elided ? 'bo.firm.rem.billing.name.elided' : 'bo.firm.rem.billing.name', { firm })
}

/**
 * Paid before the firm changed its account: « sur l'ancien compte », and a row with no « Ouvrir »
 * (D3 v145 `BO-51-compte`, `-compte-verifie`).
 */
export function paidOnOldAccount(r: Pick<StaffRow, 'status' | 'paidOn' | 'billing'>) {
  const changed = r.billing.changedOn
  return r.status === 'paid' && !!r.paidOn && !!changed && changed > r.paidOn
}

const firstUp = (s: string) => s.charAt(0).toLocaleUpperCase('fr-FR') + s.slice(1)

/** A reason as a statement's line says it alone (D3 v180, v182): with its day. */
function reasonAlone(h: Hold, r: FirmRow, w: Words) {
  const { say } = w
  switch (h.code) {
    case 'attestation_missing':
      return say('bo.ret.row.why.attestation_missing', { year: h.year ?? r.period.year })
    case 'account_to_check':
      return say('bo.ret.row.why.bank_details_unverified', { date: w.date(h.changedOn ?? null) })
    case 'account_refused':
      return say('bo.ret.row.why.bank_details_refused', { date: w.date(h.since) })
    case 'agreement_ended':
      return h.endsOn
        ? say('bo.ret.row.why.agreement_ended', { date: w.date(h.endsOn) })
        : say('bo.ret.row.why.agreement_not_in_force')
    case 'agreement_suspended':
      return say('bo.firm.rem.why.suspended', { date: w.date(h.since) })
    case 'account_missing':
      return say('bo.firm.rem.why.account_missing')
    default:
      return say('bo.firm.rem.why.not_registered', { date: w.date(h.since) })
  }
}

/**
 * A reason among several, short and with no day (D3 v182, 3; v195, 5 c): « cabinet suspendu ;
 * compte de facturation à vérifier ». The attestation keeps its year.
 */
function reasonAmong(h: Hold, r: FirmRow, w: Words) {
  const { say } = w
  switch (h.code) {
    case 'agreement_suspended':
      return say('bo.firm.rem.why.suspended.short')
    case 'firm_not_registered':
      return say('bo.firm.rem.why.not_registered.short')
    case 'agreement_ended':
      return say('bo.firm.rem.why.ended.short')
    case 'account_to_check':
      return say('bo.firm.rem.why.account_to_check.short')
    case 'account_refused':
      return say('bo.firm.rem.why.refused.short')
    default:
      return reasonAlone(h, r, w)
  }
}

/** D3 v195's fixed order (#835): the firm, the agreement, the account, the attestation. */
const ORDER: Hold['code'][] = [
  'agreement_suspended',
  'firm_not_registered',
  'agreement_ended',
  'account_to_check',
  'account_refused',
  'account_missing',
  'attestation_missing',
]
const ordered = (holds: Hold[]) =>
  [...holds].sort((a, b) => ORDER.indexOf(a.code) - ORDER.indexOf(b.code))

/**
 * A statement's state on BO-51 (D3 v145, v180, v182): its badge, and a line that says it the
 * firm's way: paid « Le 20/08/2026 » (« sur l'ancien compte » when the firm changed it since);
 * held, every reason `core` derives, separated by « ; », then its step (« Approuvé le … »,
 * « Facture attendue du cabinet »); issued « Facture attendue du cabinet », with « Retenu du 15/10
 * au 28/11/2026, jusqu'à l'attestation » once its attestation released it; the other states as
 * BO-84 says them.
 */
export function firmRowState(r: FirmRow, w: Words, me: string | null, today: string) {
  const state = rowState({ ...r, holdReasons: [] }, w, me, today)
  const { say } = w
  if (r.status === 'paid' && r.paidOn) {
    const old = paidOnOldAccount(r)
    return {
      ...state,
      line: say(old ? 'bo.firm.rem.row.paid.old' : 'bo.firm.rem.row.paid', {
        date: w.date(r.paidOn),
      }),
    }
  }
  const approved = r.status === 'approved' ? (r.approvals.second ?? r.approvals.first) : null
  if (r.holds.length > 0) {
    const holds = ordered(r.holds)
    const [only] = holds
    const alone = holds.length === 1 && only
    const what = alone
      ? firstUp(reasonAlone(only, r, w))
      : firstUp(holds.map((h) => reasonAmong(h, r, w)).join(say('bo.firm.rem.why.and')))
    const step = approved
      ? alone && approved.name
        ? say('bo.firm.rem.row.approved.by', {
            date: w.date(approved.at),
            name: staffName(approved.name),
          })
        : say('bo.firm.rem.row.approved', { date: w.date(approved.at) })
      : r.status === 'issued'
        ? say('bo.firm.rem.row.issued')
        : null
    return {
      ...state,
      tone: 'warning' as const,
      badge: say('bo.ret.row.held'),
      line: step ? say('bo.firm.rem.row.then', { what, step }) : what,
    }
  }
  // BO-51 draws an issued statement in blue, where BO-84 draws it grey (D3 v145 `-compte-verifie`).
  if (r.status === 'issued')
    return {
      ...state,
      tone: 'info' as const,
      // No reason holds it: « Émis », whatever BO-84's stored account state says.
      badge: say('bo.ret.row.issued'),
      line: r.released
        ? say('bo.firm.rem.row.issued.released', {
            from: w.date(r.issuedOn).slice(0, 5),
            to: w.date(r.released),
          })
        : say('bo.firm.rem.row.issued'),
    }
  return state
}

const daysFrom = (from: string, to: string) =>
  Math.max(
    0,
    Math.round((Date.parse(to.slice(0, 10)) - Date.parse(from.slice(0, 10))) / 86_400_000),
  )

/** « 1 relevé retenu depuis 28 jours », « 2 relevés retenus, le plus ancien depuis 49 jours ». */
function bannerTitle(count: number, days: number, w: Words) {
  const one = count === 1
  const key = days === 0 ? 'today' : days === 1 ? 'day' : 'days'
  return w.say(
    `bo.firm.rem.banner.${one ? 'one' : 'many'}.${key}` as 'bo.firm.rem.banner.one.days',
    {
      n: days,
      count,
    },
  )
}

/** One statement held by one reason: the sentence of D3 v182, point 4. */
function bannerSentence(r: FirmRow, h: Hold, w: Words) {
  const { say } = w
  const quarter = quarterOf(r.period.start, w)
  const approved = r.status === 'approved' ? (r.approvals.second ?? r.approvals.first) : null
  const statement = approved
    ? say('bo.firm.rem.banner.statement.approved', { quarter, date: w.date(approved.at) })
    : say('bo.firm.rem.banner.statement', { quarter })
  switch (h.code) {
    case 'attestation_missing':
      return say('bo.firm.rem.banner.why.attestation_missing', {
        statement,
        year: h.year ?? r.period.year,
      })
    case 'account_missing':
      return say('bo.firm.rem.banner.why.account_missing', { statement })
    case 'account_to_check':
      return say('bo.firm.rem.banner.why.account_to_check', {
        statement,
        date: w.date(h.changedOn ?? null),
      })
    case 'account_refused':
      return say('bo.firm.rem.banner.why.account_refused', {
        statement,
        changed: w.date(h.changedOn ?? null),
        date: w.date(h.since),
      })
    case 'agreement_ended':
      // No version before the period (not drawn, #835): no end date to name.
      return h.endsOn
        ? say('bo.firm.rem.banner.why.agreement_ended', { statement, date: w.date(h.endsOn) })
        : say('bo.firm.rem.banner.why.agreement_none', { statement })
    case 'agreement_suspended':
      return h.reason
        ? say('bo.firm.rem.banner.why.agreement_suspended.reason', {
            statement,
            date: w.date(h.since),
            reason: h.reason,
          })
        : say('bo.firm.rem.banner.why.agreement_suspended', { statement, date: w.date(h.since) })
    default:
      return say('bo.firm.rem.banner.why.firm_not_registered', {
        statement,
        date: w.date(h.since),
      })
  }
}

/**
 * The banner over the tab (D3 v182 `BO-51-remuneration-retenues`, v195 `BO-51-retenues-suite`):
 * how many statements are held and since when; one statement held by one reason says it in a
 * sentence (v182, point 4), with « Voir la convention » for the agreement's reasons; from two
 * statements or two reasons, one line per reason in the fixed order, with the statements it
 * holds, closed from two reasons by « Un relevé reprend quand tous ses motifs sont levés. ».
 * None when nothing is held.
 */
export function heldBanner(
  r: Pick<FirmRemuneration, 'held' | 'statements'>,
  w: Words,
  today: string,
) {
  if (!r.held) return null
  const held = r.statements
    .filter((s) => s.holds.length > 0)
    .sort((a, b) => a.period.start.localeCompare(b.period.start))
  const title = bannerTitle(r.held.count, daysFrom(r.held.since, today), w)
  const [only] = held
  if (held.length === 1 && only && only.holds.length === 1 && only.holds[0]) {
    const h = only.holds[0]
    return {
      title,
      lines: [bannerSentence(only, h, w)],
      agreement: h.code === 'agreement_ended' || h.code === 'agreement_suspended',
    }
  }
  const list = new Intl.ListFormat(w.locale === 'en' ? 'en-GB' : 'fr-FR', { type: 'conjunction' })
  // One line per reason, in the fixed order; the attestation, per year (D3 v195, 5 a).
  const keyOf = (h: Hold) => (h.code === 'attestation_missing' ? `${h.code}:${h.year}` : h.code)
  const reasons = ordered(held.flatMap((s) => s.holds)).filter(
    (h, i, all) => all.findIndex((x) => keyOf(x) === keyOf(h)) === i,
  )
  const lines: string[] = []
  for (const h of reasons) {
    const of = held.filter((s) => s.holds.some((x) => keyOf(x) === keyOf(h)))
    const numbers = list.format(of.map((s) => s.number))
    const n = of.length === 1 ? '.one' : ''
    const say = (key: string, values: Record<string, string | number> = {}) =>
      w.say(`bo.firm.rem.banner.list.${key}${n}` as 'bo.firm.rem.banner.list.all', {
        numbers,
        ...values,
      })
    switch (h.code) {
      case 'agreement_suspended':
        lines.push(say('suspended', { date: w.date(h.since) }))
        break
      case 'firm_not_registered':
        lines.push(say('not_registered', { date: w.date(h.since) }))
        break
      case 'agreement_ended':
        lines.push(h.endsOn ? say('ended', { date: w.date(h.endsOn) }) : say('none'))
        break
      case 'account_to_check':
        lines.push(say('to_check', { date: w.date(h.changedOn ?? null) }))
        break
      case 'account_refused':
        lines.push(say('refused', { date: w.date(h.since) }))
        break
      case 'account_missing':
        lines.push(say('missing'))
        break
      default:
        lines.push(say('attestation', { year: h.year ?? (of[0] as FirmRow).period.year }))
    }
  }
  // Closed by « Un relevé reprend… » from two reasons; « Il reprend… » for one statement.
  if (reasons.length > 1)
    lines.push(
      w.say(held.length === 1 ? 'bo.firm.rem.banner.list.all.one' : 'bo.firm.rem.banner.list.all'),
    )
  return { title, lines, agreement: false }
}

/**
 * The note under « Relevés de rétrocession » (D3 v145, v182): the agreement in force since when,
 * ended on what day, or in force with the firm suspended since a day (`BO-51-remuneration-retenues`
 * 1 and 2).
 */
export function statementsNote(
  r: Pick<FirmRemuneration, 'statements'>,
  agreement: { status: string; since?: string; endsOn?: string | null } | null | undefined,
  w: Words,
) {
  const { say } = w
  if (agreement?.status === 'ended' && agreement.endsOn)
    return say('bo.firm.rem.statements.note.ended', { date: w.date(agreement.endsOn) })
  const suspended = r.statements
    .flatMap((s) => s.holds)
    .find((h) => h.code === 'agreement_suspended')
  if (agreement?.status === 'suspended' && agreement.since && suspended)
    return say('bo.firm.rem.statements.note.suspended', {
      since: w.date(agreement.since),
      date: w.date(suspended.since),
    })
  // D3 v195, 4: the firm no longer registered says it in place of the agreement.
  const gone = r.statements.flatMap((s) => s.holds).find((h) => h.code === 'firm_not_registered')
  if (gone) return say('bo.firm.rem.statements.note.not_registered', { date: w.date(gone.since) })
  if ((agreement?.status === 'in_force' || agreement?.status === 'suspended') && agreement.since)
    return say('bo.firm.rem.statements.note.since', { date: w.date(agreement.since) })
  return say('bo.firm.rem.statements.note')
}

/** The statement « Vérifier le compte » decides for: the one that waits for the account. */
export const accountStatement = (rows: FirmRow[]) =>
  rows.find((r) => r.holds.some((h) => h.code === 'account_to_check')) ?? null
/** A sentence closed once: « … par Sarah B. », never « Sarah B.. » after a short name. */
export const sentence = (s: string) => (/[.!?…]$/.test(s) ? s : `${s}.`)

/** « Grégoire A. »: a staff member as the tab names one. */
export const staffName = (name: string | null | undefined) => short(name)
