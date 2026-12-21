import type { MessageKey } from '@1vest/i18n'
import type { EntityFileSection } from '@/lib/entity-file'
import type { Texts } from '@/lib/text'

/**
 * INV-62's read (`GET /v1/investor/subscriptions/{id}/entity-file/identity`), as `core` serves it
 * in JSON: what the public register holds, read only; the team's answers; the thresholds as they
 * stand; what is still to answer; the category proposed; the section of INV-61.
 */
export const SIZE_KEYS = ['balanceSheet', 'turnover', 'equity'] as const
export type SizeKey = (typeof SIZE_KEYS)[number]
export type Band = 'below' | 'above'
export type YesNo = 'no' | 'yes'

export const REPORT_LINES = [
  'legal_name',
  'legal_form',
  'siren',
  'registered_on',
  'registered_office',
  'activity',
  'share_capital',
  'officers',
  'other',
] as const
export type ReportLine = (typeof REPORT_LINES)[number]

export type IdentityAnswers = {
  purpose?: string
  businessCountries?: string
  regulated?: YesNo
  regulator?: string
  authorisation?: string
  listed?: YesNo
  market?: string
  ticker?: string
  lei?: string
  balanceSheet?: Band
  turnover?: Band
  equity?: Band
  categoryRequest?: { text: string; documentIds: string[] }
}

export type AnswerKey =
  | 'purpose'
  | 'businessCountries'
  | 'regulated'
  | 'regulator'
  | 'authorisation'
  | 'listed'
  | 'market'
  | 'ticker'
  | 'lei'
  | SizeKey
  | 'requestText'

export type Proposal = {
  category: 'per_se_professional' | 'retail'
  basis: 'regulated' | 'size' | 'none'
  reached: SizeKey[]
}

/** INV-62's block « Nature de l'entité » as `core` reads it (#1298). */
export type EntityNature = {
  kind: string | null
  chosen: { at: string; by: { name: string; you: boolean } | null } | null
  fund: {
    type: 'aif' | 'ucits' | 'other' | null
    decision: {
      value: 'confirmed' | 'not_retained'
      at: string | null
      /** Set aside: the reason 1vest gave, shown as 3 b; none, 3 c. */
      reason: string | null
    } | null
    open: boolean
    /** 1vest's request about the fund type while the choice is reopened (1 c). */
    request?: string | null
  } | null
}

export type EntityIdentity = {
  subscriptionId: string
  fileId: string
  status: string
  savedAt: string | null
  registry: {
    legalName: string | null
    legalForm: string | null
    registrationNumber: string | null
    registeredOn: string | null
    address: {
      line1: string
      line2?: string
      postalCode: string
      city: string
      country: string
    } | null
    activityCode: string | null
    shareCapital: number | null
    officers: { name: string; role: string; civility: string | null }[]
    consultedOn: string | null
    reported: Partial<Record<ReportLine, string>>
    /** What 1vest did with each line reported (D3 v219 state 6); absent from an older `core`. */
    outcomes?: Partial<Record<ReportLine, LineOutcome>>
  }
  answers: IdentityAnswers
  answeredBy: { name: string; you: boolean } | null
  sizes: Record<SizeKey, Band | null>
  accounts: ({ year: number } & Partial<Record<SizeKey, Band>>) | null
  missing: AnswerKey[]
  proposal: Proposal | null
  requestPieces: { id: string; name: string }[]
  /**
   * 1vest's answer to the request to be treated as professional, once it has answered the file
   * (D1 (suite) v47, #1133); never who decided. Absent from an older `core`.
   */
  categoryDecision?: {
    value: 'per_se_professional' | 'elective_professional' | 'retail'
    request: 'refused' | 'accepted'
    reason: string | null
    at: string
    sentBy: string | null
    sentAt: string | null
  } | null
  section: EntityFileSection
  /** « Nature de l'entité » and, for a fund, its type (#1298, D1 (suite) v68). */
  nature?: EntityNature
  can: { fill: boolean; report: boolean }
}

/** `core`'s bounds of a text answer (`entity-identity-rules.ts`). */
export const SHORT_MAX = 120
export const LONG_MAX = 300
export const REQUEST_MAX = 2000

/**
 * ISO 17442, as `core` checks it: 20 letters and digits, the last two check digits (ISO 7064 mod
 * 97-10). The format and the check digits only: no lookup (the demo's entities are invented).
 */
export function validLei(raw: string): boolean {
  const lei = raw.trim().toUpperCase()
  if (!/^[0-9A-Z]{18}[0-9]{2}$/.test(lei)) return false
  let rest = 0
  for (const c of lei) {
    const digits = /[0-9]/.test(c) ? c : String(c.charCodeAt(0) - 55)
    for (const d of digits) rest = (rest * 10 + Number(d)) % 97
  }
  return rest === 1
}

/** The anchor of an answer on the page: the bar's locked button leads to it. */
export const anchorOf = (key: AnswerKey) => (key === 'requestText' ? 'ei-request' : `ei-${key}`)

const OFFICES = ['president', 'chief_executive', 'manager']
const NAF = ['6420Z', '7010Z', '6820B']

/** « 900 000 017 »: a SIREN in its three groups, with the screen's narrow spaces. */
const groups = (n: string) =>
  /^\d{9}$/.test(n) ? `${n.slice(0, 3)} ${n.slice(3, 6)} ${n.slice(6)}` : n

/** What became of a line reported, as `core` reads it (`registry-reports.ts`). */
export type LineOutcome =
  | { state: 'reported'; at: string }
  | { state: 'requested'; at: string; requestId: string }
  | { state: 'corrected'; at: string; value: string | number }
  | { state: 'retained'; at: string; answer: string }

/**
 * A line's mark: « Erreur signalée le … », then what 1vest did with it (D3 v219 state 6, D1's
 * words proposed on #1078): « Corrigé par 1vest le … » and the value retained, « Pièce demandée
 * le … » with the request, « Registre retenu par 1vest le … » and its answer.
 */
export type ReportMark = {
  text: string
  detail: string | null
  link: { href: string; label: string } | null
}

export type RegistryRow = {
  key: string
  label: string
  value: string
  reported: ReportMark | null
}

/** The mark of a line reported, or null when the team never reported it. */
export function reportMark(view: EntityIdentity, line: ReportLine, x: Texts): ReportMark | null {
  const r = view.registry
  const outcome = r.outcomes?.[line]
  const day = outcome?.at ?? r.reported[line]
  if (!day) return null
  const date = x.day(day)
  switch (outcome?.state) {
    case 'corrected':
      return {
        text: x.say('inv.ei.registry.corrected', { date }),
        detail: x.say('inv.ei.registry.corrected.value', {
          value:
            line === 'share_capital' && typeof outcome.value === 'number'
              ? x.money(outcome.value)
              : String(outcome.value),
        }),
        link: null,
      }
    case 'requested':
      return {
        text: x.say('inv.ei.registry.requested', { date }),
        detail: null,
        link: {
          href: `/demandes/${outcome.requestId}`,
          label: x.say('inv.ei.registry.request.see'),
        },
      }
    case 'retained':
      return {
        text: x.say('inv.ei.registry.retained', { date }),
        detail: x.say('inv.ei.registry.retained.answer', { text: outcome.answer }),
        link: null,
      }
    default:
      return { text: x.say('inv.ei.registry.reported', { date }), detail: null, link: null }
  }
}

/** « Repris du registre public »'s lines (D1 v269), each with its report's day if one was made. */
export function registryRows(view: EntityIdentity, x: Texts): RegistryRow[] {
  const r = view.registry
  const reported = (line: ReportLine) => reportMark(view, line, x)
  const rows: (RegistryRow | null)[] = [
    r.legalName
      ? {
          key: 'legal_name',
          label: x.say('inv.ei.registry.legal_name'),
          value: r.legalName,
          reported: reported('legal_name'),
        }
      : null,
    r.legalForm
      ? {
          key: 'legal_form',
          label: x.say('inv.ei.registry.legal_form'),
          value: r.legalForm,
          reported: reported('legal_form'),
        }
      : null,
    r.registrationNumber
      ? {
          key: 'siren',
          label: x.say('inv.ei.registry.siren'),
          value: x.say('inv.ei.registry.siren.value', { number: groups(r.registrationNumber) }),
          reported: reported('siren'),
        }
      : null,
    r.registeredOn
      ? {
          key: 'registered_on',
          label: x.say('inv.ei.registry.registered_on'),
          value: x.day(r.registeredOn),
          reported: reported('registered_on'),
        }
      : null,
    r.address
      ? {
          key: 'registered_office',
          label: x.say('inv.ei.registry.registered_office'),
          value: [r.address.line1, r.address.line2, `${r.address.postalCode} ${r.address.city}`]
            .filter(Boolean)
            .join(', '),
          reported: reported('registered_office'),
        }
      : null,
    r.activityCode
      ? {
          key: 'activity',
          label: x.say('inv.ei.registry.activity'),
          value: NAF.includes(r.activityCode.replace('.', ''))
            ? `${r.activityCode}, ${x.say(`inv.ei.naf.${r.activityCode.replace('.', '')}` as MessageKey)}`
            : r.activityCode,
          reported: reported('activity'),
        }
      : null,
    r.shareCapital !== null
      ? {
          key: 'share_capital',
          label: x.say('inv.ei.registry.share_capital'),
          value: x.money(r.shareCapital),
          reported: reported('share_capital'),
        }
      : null,
    r.officers.length > 0
      ? {
          key: 'officers',
          label: x.say('inv.ei.registry.officers'),
          value: r.officers
            .map((o) =>
              OFFICES.includes(o.role)
                ? `${o.name}, ${x.say(
                    `inv.vehicle.role.${o.role}.${o.civility === 'Mme' ? 'f' : 'm'}` as MessageKey,
                  )}`
                : o.name,
            )
            .join('. '),
          reported: reported('officers'),
        }
      : null,
  ]
  return rows.filter((row): row is RegistryRow => row !== null)
}

/** « Encore 1 réponse : pays d'activité » (v269's bar), and where its locked button leads. */
export function leftOf(view: EntityIdentity, x: Texts) {
  const [first] = view.missing
  if (!first) return null
  const name = x.say(`inv.ei.missing.${first}`)
  const n = view.missing.length
  return {
    n,
    say: n === 1 ? x.say('inv.ei.left.one', { name }) : x.say('inv.ei.left.other', { n, name }),
    href: `#${anchorOf(first)}`,
    name,
  }
}

/** The category box (v269): the category proposed and why, or what it waits for. */
export function categoryOf(view: EntityIdentity, x: Texts) {
  const p = view.proposal
  if (!p) return { value: null, why: x.say('inv.ei.cat.pending') }
  const why =
    p.basis === 'regulated'
      ? x.say('inv.ei.cat.why.regulated')
      : p.basis === 'size'
        ? p.reached.length >= 3
          ? x.say('inv.ei.cat.why.size.three')
          : x.say('inv.ei.cat.why.size.two', {
              a: x.say(`inv.ei.cat.threshold.${p.reached[0] ?? 'balanceSheet'}`),
              b: x.say(`inv.ei.cat.threshold.${p.reached[1] ?? 'equity'}`),
            })
        : p.reached.length === 1 && p.reached[0]
          ? x.say('inv.ei.cat.why.none.one', {
              threshold: x.say(`inv.ei.cat.threshold.${p.reached[0]}`),
            })
          : x.say('inv.ei.cat.why.none.zero')
  return {
    value: x.say(`inv.ei.cat.${p.category}`),
    why: `${why} ${x.say('inv.ei.cat.decides')}`,
  }
}

/** INV-62's box once 1vest has answered the request (D1 (suite) v47 states 2a to 2c). */
export type CategoryDecided = {
  rows: { label: string; value: string; mark?: string; badge?: string; sub?: string }[]
  foot: { before: string; help: string; after: string }
}

/**
 * « Catégorie d'investisseur » decided (D1 (suite) v47 `CategorieDemandeDecidee`, #1133): the
 * class retained, « Décidé par 1vest le … », never a name; the request, refused or accepted,
 * who sent it, when, with how many pieces and its text; 1vest's reason, only when given.
 */
export function decidedOf(view: EntityIdentity, x: Texts): CategoryDecided | null {
  const d = view.categoryDecision
  if (!d) return null
  const request = view.answers.categoryRequest
  const n = view.requestPieces.length
  const pieces =
    n === 0
      ? ''
      : n === 1
        ? x.say('inv.ei.dec.pieces.one')
        : x.say('inv.ei.dec.pieces.other', { n })
  // « Envoyée par … le … » as D1 draws it; without a sender or a text, the line is left out.
  const sub =
    request?.text && d.sentBy && d.sentAt
      ? x.say('inv.ei.dec.sent', {
          name: d.sentBy,
          date: x.day(d.sentAt),
          pieces,
          text: request.text,
        })
      : undefined
  const rows: CategoryDecided['rows'] = [
    {
      label: x.say('inv.ei.dec.retained'),
      value:
        d.value === 'elective_professional'
          ? x.say('inv.ei.dec.elective_professional')
          : x.say(`inv.ei.cat.${d.value}`),
      mark: x.say('inv.ei.dec.by', { date: x.day(d.at) }),
    },
    {
      label: x.say('inv.ei.dec.request'),
      value: x.say('inv.ei.dec.request.value'),
      badge: x.say(d.request === 'refused' ? 'inv.ei.dec.refused' : 'inv.ei.dec.accepted'),
      sub,
    },
  ]
  // 2b: the reason is optional, and its row is never empty.
  if (d.request === 'refused' && d.reason)
    rows.push({
      label: x.say('inv.ei.dec.reason'),
      value: x.say('inv.ei.dec.quoted', { text: d.reason }),
    })
  return {
    rows,
    foot: {
      before: x.say(
        d.request === 'accepted'
          ? 'inv.ei.dec.foot.accepted'
          : d.reason
            ? 'inv.ei.dec.foot.refused'
            : 'inv.ei.dec.foot.refused.bare',
      ),
      help: x.say('inv.ei.dec.help'),
      after: x.say('inv.ei.dec.after'),
    },
  }
}

const capital = (s: string, x: Texts) => s.charAt(0).toLocaleUpperCase(x.l) + s.slice(1)

/**
 * The answers as « Section envoyée pour revue » prints them (D1 v248, a `dl`; (suite) v29 states
 * 2 and 3). `unanswered`: a reader of the section in preparation reads « Pas encore répondu » for
 * each answer not given yet (v29 point 2); without it, an answer not given is left out.
 */
export function summaryOf(view: EntityIdentity, x: Texts, unanswered?: string) {
  const a = view.answers
  const rows: { label: string; value: string; missing?: boolean }[] = []
  const row = (label: string, value: string | null | undefined) => {
    if (value) rows.push({ label, value })
    else if (unanswered) rows.push({ label, value: unanswered, missing: true })
  }
  row(x.say('inv.ei.kv.purpose'), a.purpose)
  row(x.say('inv.ei.countries'), a.businessCountries)
  row(
    x.say('inv.ei.kv.regulated'),
    a.regulated &&
      (a.regulated === 'yes'
        ? x.say('inv.ei.kv.yes.regulated', {
            regulator: a.regulator ?? '',
            number: a.authorisation ?? '',
          })
        : x.say('inv.ei.no')),
  )
  row(
    x.say('inv.ei.kv.listed'),
    a.listed &&
      (a.listed === 'yes'
        ? x.say('inv.ei.kv.yes.listed', { market: a.market ?? '', ticker: a.ticker ?? '' })
        : x.say('inv.ei.no')),
  )
  rows.push({ label: x.say('inv.ei.kv.lei'), value: a.lei || x.say('inv.ei.kv.lei.none') })
  const sizes = SIZE_KEYS.flatMap((k) => {
    const band = view.sizes[k]
    return band ? [x.say(`inv.ei.kv.size.${k}.${band}`)] : []
  })
  row(x.say('inv.ei.kv.size'), sizes.length > 0 ? capital(sizes.join(', '), x) : null)
  row(
    x.say('inv.ei.kv.category'),
    view.proposal &&
      x.say('inv.ei.kv.category.value', {
        category: x.say(`inv.ei.cat.${view.proposal.category}`),
      }),
  )
  if (a.categoryRequest?.text)
    rows.push({ label: x.say('inv.ei.kv.request'), value: a.categoryRequest.text })
  return rows
}
