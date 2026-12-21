import { formatPercent } from '@1vest/ui'
import type { Subscription } from './core'
import { short } from './formats'
import type { Words } from './say'
import type { StaffRole } from './staff'
import { ENDED } from './states'

/**
 * BO-50 « Cabinets » and BO-51 « Convention et taux » (D3 v145): the shapes `core` serves
 * (`GET /v1/backoffice/firms`, `…/firms/{id}`) and the words the pages make of them.
 */

export type AgreementState =
  | {
      status: 'in_force' | 'suspended' | 'upcoming'
      since: string
      endsOn: string | null
      version: number | null
    }
  | { status: 'ended'; since: string; endsOn: string; version: number | null }
  | { status: 'none' }

export type FirmLine = {
  id: string
  name: string
  city: string | null
  regulatoryNumber: string | null
  clients: number
  /** Its holders, persons and companies: the files compliance counts (D3 v230). */
  holders: number
  assets: { amount: number; currency: 'EUR'; navTo: string } | null
  inProgress: number
  agreement: AgreementState
  /** The middle office's: its statements on hold; null for another role. */
  held: number | null
  /** Its billing account to check, nothing else waiting on it (D3 v182 `BO-51-compte-seul`). */
  accountToCheck?: boolean | null
}

export type FirmRate = {
  shareClassId: string
  fund: { id: string; name: string; shortName: string | null }
  classCode: string
  open: boolean
  entryFeeBp: number | null
  entryFeeMaxBp: number | null
  retrocessionBp: number | null
  rule: {
    feeBp: number
    base: 'nav_share' | 'subscriptions_net' | 'min_subscriptions_nav' | 'nav_pro_rata_subscriptions'
    unit: 'pct_of_fee' | 'pct_of_nav'
    maxBp: number
    pureRegistered: boolean
    source: string
    article: string | null
  } | null
  check: 'below' | 'at' | 'above' | null
}

export type FirmVersion = {
  id: string
  version: number
  signedOn: string
  startsOn: string
  endsOn: string | null
  state: 'in_force' | 'suspended' | 'upcoming' | 'replaced' | 'ended' | 'draft'
}

export type StaffFirm = FirmLine & {
  /** Who runs the retrocessions: the tab's count is their task; sales reads it plainly. */
  runsRemuneration?: boolean
  profile: {
    legalForm: string | null
    registrationNumber: string | null
    regulatedStatus: string | null
    /** « E-mail du cabinet ». */
    email: string | null
    /** « Contact 1vest »: the staff user who owns the firm, while active, and the role it names. */
    contact: { name: string; civility: 'Mme' | 'M.' | null; role: StaffRole | null } | null
  }
  head: { name: string; civility: 'Mme' | 'M.' | null } | null
  advisers: number
  households: number
  terms: {
    version: number
    model: 'retrocession' | 'no_retrocession'
    frequency: string
    minimumAmount: number | null
    invoicingMode: 'self_billing' | 'firm_invoice'
  } | null
  versions: FirmVersion[]
  rates: FirmRate[]
}

/** BO-50's filter « Convention »: its values in the address. */
export const AGREEMENT_FILTER = ['in_force', 'suspended', 'ended'] as const

/** A percentage of basis points: « 4,00 % » with `fixed`, else as few decimals as it needs. */
export function pct(bp: number, w: Pick<Words, 'locale'>, fixed = false) {
  const value = bp / 100
  const decimals = fixed ? 2 : Number.isInteger(value) ? 0 : 2
  return formatPercent(value, { locale: w.locale, decimals })
}

/**
 * « 45 % », « 48 % » for 86 bp of a 1,80 % fee: the firm's rate of the NAV as a share of the
 * management fee, rounded to the whole percent; it explains the rate, kept in basis points.
 */
export function shareOfFee(retrocessionBp: number, feeBp: number, w: Pick<Words, 'locale'>) {
  return pct(Math.round((retrocessionBp * 100) / feeBp) * 100, w)
}

/** The firm's line matches « Nom ou numéro ORIAS », without regard to case, accents or spaces. */
export function matches(line: Pick<FirmLine, 'name' | 'regulatoryNumber'>, q: string) {
  const fold = (s: string) =>
    s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, '')
  const wanted = fold(q)
  if (!wanted) return true
  return fold(line.name).includes(wanted) || fold(line.regulatoryNumber ?? '').includes(wanted)
}

/** The badge tone of an agreement's state (D3 v145: in force green, ended plain). */
export const AGREEMENT_TONE = {
  in_force: 'success',
  upcoming: 'info',
  suspended: 'warning',
  ended: 'plain',
  none: 'plain',
} as const

/** The line under the agreement's badge on BO-50: since when, or the day it ended. */
export function agreementSub(a: AgreementState, w: Words): string {
  if (a.status === 'none' || a.status === 'suspended') return ''
  if (a.status === 'ended') return w.say('bo.firms.agreement.on', { date: w.date(a.endsOn) })
  if (a.status === 'upcoming') return w.say('bo.firms.agreement.from', { date: w.date(a.since) })
  return w.say('bo.firms.agreement.since', { date: w.date(a.since) })
}

/**
 * « Encours »: the units at the last published NAV; « 0 € » for a firm with no client, and
 * « Aucune valeur publiée » when its clients' classes have none (never an invented 0).
 */
export function assetsText(line: Pick<FirmLine, 'assets' | 'clients'>, w: Words) {
  if (line.assets) return w.money(line.assets.amount, line.assets.currency, 0)
  return line.clients === 0 ? w.money(0, 'EUR', 0) : w.say('bo.firms.assets.none')
}

/** « 1 relevé en attente », « 2 relevés en attente », « Aucun relevé en attente ». */
export function heldText(n: number, w: Words) {
  if (n === 0) return w.say('bo.firms.held.none')
  return w.say(n === 1 ? 'bo.firms.held.one' : 'bo.firms.held.many', { n })
}

/**
 * The version's period: « Depuis le … », « Du … au … », « À partir du … ». A version in force
 * that a saved one follows says its last day (D3 v176 `BO-51-version-enregistree`).
 */
export function versionPeriod(v: FirmVersion, w: Words, followed = false) {
  if (v.state === 'upcoming') return w.say('bo.firm.versions.from', { date: w.date(v.startsOn) })
  if (followed && v.endsOn)
    return w.say('bo.firm.versions.between', { from: w.date(v.startsOn), to: w.date(v.endsOn) })
  if (v.state === 'in_force' || v.state === 'suspended' || !v.endsOn)
    return w.say('bo.firm.versions.since', { date: w.date(v.startsOn) })
  return w.say('bo.firm.versions.between', { from: w.date(v.startsOn), to: w.date(v.endsOn) })
}

/** « Parts ouvertes au cabinet »: the open classes, then the closed funds still paid. */
export function openClasses(rates: readonly FirmRate[], w: Words) {
  const list = (items: string[]) =>
    new Intl.ListFormat(w.locale === 'en' ? 'en-GB' : 'fr-FR', {
      style: 'long',
      type: 'conjunction',
    }).format(items)
  const name = (r: FirmRate) => r.fund.shortName ?? r.fund.name
  const open = rates
    .filter((r) => r.open)
    .map((r) => w.say('bo.firm.terms.classes.item', { fund: name(r), code: r.classCode }))
  const closed = [...new Set(rates.filter((r) => !r.open).map(name))]
  return {
    open: open.length > 0 ? open.join(', ') : w.say('bo.firm.terms.classes.none'),
    closed:
      closed.length === 0
        ? null
        : w.say(closed.length === 1 ? 'bo.firm.terms.closed.one' : 'bo.firm.terms.closed.many', {
            funds: list(closed),
          }),
  }
}

type Value = { amount: number; currency: 'EUR'; navTo: string }

/** BO-51 « Conseillers » (D3 v176): a member of the firm (`GET …/firms/{id}/advisers`). */
export type FirmAdviser = {
  id: string
  name: string
  email: string | null
  civility: 'Mme' | 'M.' | null
  role: 'firm_admin' | 'adviser'
  head: boolean
  clients: number
  households: number
  assets: Value | null
  held: boolean
  inProgress: number
  lastSignInAt: string | null
  accountCreatedAt: string
}

/** BO-51 « Clients » (D3 v176): a holder of the firm (`GET …/firms/{id}/clients`). */
export type FirmClient = {
  id: string
  type: 'person' | 'legal_entity'
  name: string
  household: { id: string; name: string | null; holders: number } | null
  referent: { id: string; name: string } | null
  fileStatus?: string | null
  held: boolean
  assets: Value | null
  direct: Value | null
  inProgress: number
}
export type FirmClients = { readsFiles: boolean; clients: FirmClient[] }

/** BO-51 « Souscriptions », « Parts émises » (D3 v176): an issued order of the firm. */
export type FirmIssued = {
  subscriptionId: string
  reference: string
  holder: { id: string; name: string }
  adviser: string | null
  fund: { id: string; name: string; shortName: string | null }
  classCode: string
  amount: number
  currency: string
  unitsScaled: number
  unitDecimals: number
  nav: string | null
  issuedOn: string
}

/** The grammatical gender of a civility, for the words that take one. */
export const genderOf = (civility: 'Mme' | 'M.' | null | undefined) =>
  civility === 'Mme' ? 'f' : civility === 'M.' ? 'm' : 'x'

/** The legal forms the screen spells out (« Société par actions simplifiée »); else as given. */
export const LEGAL_FORMS = ['SAS', 'SASU', 'SARL', 'EURL', 'SA'] as const

/** « 14 clients en 13 foyers », « 1 client en 1 foyer ». */
export function clientsIn(clients: number, households: number, w: Words) {
  return w.say('bo.firm.count.in', {
    clients: w.say(clients === 1 ? 'bo.firm.count.clients.one' : 'bo.firm.count.clients.many', {
      n: clients,
    }),
    households: w.say(
      households === 1 ? 'bo.firm.count.households.one' : 'bo.firm.count.households.many',
      { n: households },
    ),
  })
}

/** The file filter of BO-51 « Clients »: BO-30's statuses, and no file yet. */
export const CLIENT_FILES = [
  'approved',
  'in_review',
  'info_requested',
  'update_due',
  'restricted',
  'none',
] as const

/** The client's line matches the filters « Client », « Conseiller » and « Dossier ». */
export function clientMatches(
  c: FirmClient,
  f: { q: string; adviser: string; file: string },
): boolean {
  const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim()
  const q = fold(f.q)
  if (q && !fold(c.name).includes(q) && !fold(c.household?.name ?? '').includes(q)) return false
  if (f.adviser && c.referent?.id !== f.adviser) return false
  if (f.file) {
    // « En revue » holds a file just submitted, as on BO-30.
    const status = c.fileStatus === 'submitted' ? 'in_review' : (c.fileStatus ?? 'none')
    if (status !== f.file) return false
  }
  return true
}

/**
 * The caption of a filtered « Clients » (D3 v179, 18): what is shown, out of the firm's clients,
 * then the filter in words. « 8 clients sur 16, en 7 foyers : ceux de Julien Abadie. »
 * `filter`: the filter's words, as « Aucun client ne correspond » says them (« de Julien
 * Abadie », « dont le dossier est « Validé » »).
 */
export function keptText(kept: FirmClient[], all: FirmClient[], filter: string, w: Words) {
  const persons = kept.filter((c) => c.type === 'person')
  const companies = kept.length - persons.length
  const total = all.filter((c) => c.type === 'person').length
  // Only companies kept (« Alcyon »): no client counted, the companies alone.
  if (persons.length === 0)
    return w.say(
      companies === 1 ? 'bo.firm.clients.kept.only.one' : 'bo.firm.clients.kept.only.many',
      { n: companies, total, filter },
    )
  const shown = w.say('bo.firm.clients.kept', {
    clients: w.say(
      persons.length === 1 ? 'bo.firm.count.clients.one' : 'bo.firm.count.clients.many',
      { n: persons.length },
    ),
    total,
    households: (() => {
      const n = new Set(persons.map((c) => c.household?.id ?? c.id)).size
      return w.say(n === 1 ? 'bo.firm.count.households.one' : 'bo.firm.count.households.many', {
        n,
      })
    })(),
  })
  const withCompanies =
    companies === 0
      ? shown
      : w.say(
          companies === 1
            ? 'bo.firm.clients.kept.companies.one'
            : 'bo.firm.clients.kept.companies.many',
          { shown, n: companies },
        )
  return w.say('bo.firm.clients.kept.of', { shown: withCompanies, filter })
}

/** « 250 parts à 158,14 € »: the units issued and the NAV they were issued at. */
export function unitsAt(i: FirmIssued, w: Words) {
  const units = new Intl.NumberFormat(w.locale === 'en' ? 'en-GB' : 'fr-FR', {
    maximumFractionDigits: i.unitDecimals,
  }).format(i.unitsScaled / 10 ** i.unitDecimals)
  if (!i.nav) return null
  return w.say('bo.firm.subs.units', {
    units,
    nav: w.money(Math.round(Number(i.nav) * 100), i.currency),
  })
}

/** An order as BO-51 « Souscriptions » files it: BO-20's list (`GET /v1/backoffice/subscriptions`). */
type Order = { adviserFirmId: string | null; channel: string; status: string; createdAt: string }

/**
 * The firm's orders, the latest first: « Toutes », « En cours » (neither a draft nor closed) and
 * « Refusées ou annulées ». A client's own order is never the firm's, whatever the row carries.
 */
export function firmOrders<T extends Order>(all: T[], firmId: string) {
  const mine = all
    .filter((s) => s.adviserFirmId === firmId && s.channel !== 'direct')
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  return {
    mine,
    open: mine.filter((s) => !ENDED.includes(s.status) && s.status !== 'draft'),
    ended: mine.filter((s) => s.status === 'rejected' || s.status === 'cancelled'),
  }
}

/**
 * « Contact 1vest » (D3 v176 `BO-51-profil`): « Grégoire A., commercial », a colleague named as
 * the canvas names one, by the role `core` chose (sales first); by name alone with none.
 */
export function contactSaid(contact: NonNullable<StaffFirm['profile']['contact']>, w: Words) {
  const name = short(contact.name)
  const role = contact.role
  if (!role) return name
  const g = contact.civility === 'Mme' ? 'f' : contact.civility === 'M.' ? 'm' : 'x'
  return w.say('bo.firm.profile.contact.value', {
    name,
    role: w.say(`bo.firm.profile.contact.${role}.${g}`),
  })
}

/**
 * A closed order's line under its status (D3 v179, 19 and 20): « Le 02/10/2026. Motif : … », the
 * reason as the firm received it; units issued: their day and amount. Null for an open order.
 */
export function closedLine(
  s: Pick<Subscription, 'id' | 'status' | 'statusChangedAt' | 'rejectionReasonShared'>,
  issued: FirmIssued[],
  w: Words,
) {
  if (s.status === 'units_issued') {
    const i = issued.find((x) => x.subscriptionId === s.id)
    return i
      ? {
          line: w.say('bo.firm.subs.issued.on', { date: w.date(i.issuedOn) }),
          amount: w.money(i.amount, i.currency),
        }
      : { line: w.say('bo.firm.subs.issued.on', { date: w.date(s.statusChangedAt) }) }
  }
  if (s.status !== 'rejected' && s.status !== 'cancelled') return undefined
  const on = w.date(s.statusChangedAt)
  const reason = s.rejectionReasonShared?.trim()
  return {
    line: reason
      ? w.say('bo.firm.subs.closed.reason', { date: on, reason })
      : w.say('bo.firm.subs.closed.on', { date: on }),
  }
}

/**
 * The caption's total of « Clients » (D3 v179, 16 and 18): the lines given, their assets summed
 * then rounded once; `unpublished` when none has a value though some hold units.
 */
export function captionTotal(lines: FirmClient[]) {
  const sum = lines.reduce<{ amount: number; any: boolean }>(
    (s, c) => (c.assets ? { amount: s.amount + c.assets.amount, any: true } : s),
    { amount: 0, any: false },
  )
  return { ...sum, unpublished: !sum.any && lines.some((c) => c.held) }
}

/** « Lignes 21 à 40 sur 57 » (D3 v179, 22): the lines a page shows, out of all. */
export const pageLines = (page: number, total: number, per: number) => ({
  from: (page - 1) * per + 1,
  to: Math.min(total, page * per),
  total,
})

/** « Clients »' caption counts and totals the lines shown under a filter, else the firm's. */
export const captionLines = <T>(filtered: boolean, all: T[], kept: T[]) => (filtered ? kept : all)

/** « Toutes » and « Parts émises » read the units issued, for their day and amount (v179, 20). */
export const readsIssued = (segment: string) => segment === 'emises' || segment === 'toutes'

/**
 * An adviser's « Encours » and « Souscriptions en cours » when it has no value (D3 v179, 15): with
 * no client, « Aucun » and « 0 »; otherwise as « Clients » says them.
 */
export function adviserEmpty(a: Pick<FirmAdviser, 'clients' | 'held' | 'inProgress'>) {
  return {
    assets:
      a.clients === 0
        ? 'bo.firm.advisers.assets.none'
        : a.held
          ? 'bo.firms.assets.none'
          : 'bo.firm.clients.position.none',
    ordersAsNumber: a.inProgress > 0 || a.clients === 0,
  } as const
}

/** « Parts ouvertes au cabinet » is not shown without an agreement (D3 v179, 12). */
export const showsParts = (f: Pick<StaffFirm, 'agreement'>) => f.agreement.status !== 'none'
