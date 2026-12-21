import type { Locale } from '@1vest/i18n'
import { and, asc, count, desc, eq, inArray, isNull, ne, notInArray, sql } from 'drizzle-orm'
import { authorize, type Rights } from '../access/authorize'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { visible } from '../demo/visitors'
import { renderPdf } from '../documents/pdf'
import { parisDay } from '../documents/received'
import type { Storage } from '../documents/storage'
import { notFound, type Outcome, ok } from '../outcome'
import { agreementDocument, agreementFileName } from '../remuneration/agreement-pdf'
import { signedAgreement } from '../remuneration/agreement-version'
import { articleOf, ruleCapBp, versionOnDay } from '../remuneration/compute'
import { factsOfTerms } from '../remuneration/firm-documents'
import { statementHolds } from '../remuneration/holds'
import { accountRefusal } from '../remuneration/refusals'
import { seedId } from '../seed/ids'
import { ADVISER_CIVILITY } from '../seed/introductions'
import { STAFF } from '../seed/personas'
import { RETRO_CASE_FIRMS } from '../seed/retro-cases'
import { CLOSED, heldPositions, rolledValue } from './dashboard'

/**
 * BO-50 « Cabinets » and BO-51, the firm's record (D3 v145 `BO-50-partenaires`,
 * `BO-51-convention`): the partner firms as the back office reads them. Sales, the middle office
 * and the administrator read them (the menu's « Partenaires », screen inventory BO-50 and
 * BO-51); every other caller reads 404, as if they did not exist. BO-50's count of statements on
 * hold is the middle office's (`retrocession.run`, BO-84); the record's is also read by sales, who
 * reads « Rémunération » with no button (`retrocession.read`, D3 v180 state 8), as a plain count.
 */

const READERS = ['sales', 'middle_office', 'admin'] as const

/**
 * The civility of the seed's firm heads whose accounts have no person (« Dirigeante »,
 * « Dirigeant »): as `ADVISER_CIVILITY` gives it, and the heads of the retrocession cases.
 */
export const HEAD_CIVILITY: ReadonlyMap<string, 'M.' | 'Mme'> = new Map([
  ...ADVISER_CIVILITY,
  ...RETRO_CASE_FIRMS.map((f) => [seedId('user', f.head.key), f.head.civility] as const),
])

/** The civility of the seed's staff, whose accounts have no person (« commercial », « commerciale »). */
const STAFF_CIVILITY: ReadonlyMap<string, 'M.' | 'Mme'> = new Map(
  STAFF.map((p) => [seedId('user', p.key), p.civility as 'M.' | 'Mme'] as const),
)

export const reads = (rights: Rights) =>
  rights.audience === 'backoffice' && rights.staffRoles.some((r) => READERS.includes(r as never))
/**
 * BO-51 « Rémunération »'s right: the statements are read by who runs the retrocessions, and by
 * sales with no button (D3 v180, state 8).
 */
const readsStatements = async (db: Database, rights: Rights) =>
  (await authorize(db, rights, 'retrocession.read', { kind: 'house' })).allowed
/** BO-50's count of statements held stays the middle office's (BO-84). */
const runsStatements = async (db: Database, rights: Rights) =>
  (await authorize(db, rights, 'retrocession.run', { kind: 'house' })).allowed

/**
 * The state of a firm's distribution agreement (« Convention de distribution »): from its terms
 * (`distribution_terms`, the version in force, else the latest), or, for a firm with rates and no
 * terms, from its rates' rows (`distribution_agreement`, the table « Être mis en relation »
 * reads): in force from the first day of the earliest row running today; ended on the last day
 * of the latest row when none runs. `none`: no agreement at all.
 */
export type AgreementState =
  | {
      status: 'in_force' | 'suspended'
      since: string
      endsOn: string | null
      version: number | null
    }
  | { status: 'ended'; since: string; endsOn: string; version: number | null }
  | { status: 'upcoming'; since: string; endsOn: string | null; version: number | null }
  | { status: 'none' }

export type FirmLine = {
  id: string
  name: string
  city: string | null
  /** The ORIAS number the firm gives (« 00 000 042 »), searched by « Nom ou numéro ORIAS ». */
  regulatoryNumber: string | null
  /**
   * The persons the firm follows. A company of theirs is a holder, not a client (D3 v176
   * `BO-51-clients`: « 16 clients en 14 foyers, et les 2 sociétés du foyer Santerre : 18
   * titulaires »); its units count in `assets`.
   */
  clients: number
  /** Its holders, persons and companies: the files compliance counts (D3 v230, its InfoTip). */
  holders: number
  /** Their units the firm reads, at the latest published NAV of each class; euros only. */
  assets: { amount: number; currency: 'EUR'; navTo: string } | null
  /** Its clients' orders neither closed nor a draft. */
  inProgress: number
  agreement: AgreementState
  /** The middle office's: its statements whose payment waits. Null for another role. */
  held: number | null
  /**
   * Its billing account changed by the firm and not checked yet, nor refused (« Compte à
   * vérifier », D3 v182 `BO-51-compte-seul`); null where `held` is, and for sales, who reads
   * it with no button (D3 v180, state 8).
   */
  accountToCheck: boolean | null
}

type TermsRow = typeof t.distributionTerms.$inferSelect
type RateRow = { startsOn: string; endsOn: string | null }

/** The agreement's state on `today` (a Paris day), from its terms, else from its rates' rows. */
export function agreementState(
  terms: readonly TermsRow[],
  rates: readonly RateRow[],
  today: string,
): AgreementState {
  const current = versionOnDay(terms, today)
  if (current) {
    if (current.status === 'ended' || (current.endsOn && current.endsOn < today))
      return {
        status: 'ended',
        since: current.startsOn,
        endsOn: current.endsOn ?? current.startsOn,
        version: current.version,
      }
    if (current.status === 'in_force' && current.startsOn > today)
      return {
        status: 'upcoming',
        since: current.startsOn,
        endsOn: current.endsOn,
        version: current.version,
      }
    return {
      status: current.status === 'suspended' ? 'suspended' : 'in_force',
      since: current.startsOn,
      endsOn: current.endsOn,
      version: current.version,
    }
  }
  if (rates.length === 0) return { status: 'none' }
  const running = rates.filter((r) => r.startsOn <= today && (!r.endsOn || r.endsOn >= today))
  if (running.length > 0) {
    const since = running.map((r) => r.startsOn).sort()[0] as string
    const ends = running.map((r) => r.endsOn)
    const endsOn = ends.includes(null) ? null : ([...ends].sort().at(-1) as string)
    return { status: 'in_force', since, endsOn, version: null }
  }
  const later = rates.filter((r) => r.startsOn > today)
  if (later.length > 0) {
    const since = later.map((r) => r.startsOn).sort()[0] as string
    return { status: 'upcoming', since, endsOn: null, version: null }
  }
  const last = rates.map((r) => r.endsOn as string).sort()
  return {
    status: 'ended',
    since: rates.map((r) => r.startsOn).sort()[0] as string,
    endsOn: last.at(-1) as string,
    version: null,
  }
}

/**
 * The value of a set of holders' units their firm reads, at the latest NAV of each class rolled
 * forward (foundations 4.4, `rolledValue`),
 * without the direct units a client shows it (D3 v176 `BO-51-clients`: « hors de l'encours du
 * cabinet »).
 */
async function assetsOf(db: Database, holderIds: string[]): Promise<FirmLine['assets']> {
  const rows = await heldPositions(db, holderIds, true, true)
  let amount = 0
  let navTo: string | null = null
  for (const r of rows) {
    const units = r.unitsScaled - r.directScaled
    if (units <= 0 || r.currency !== 'EUR' || !r.nav || !r.navDate) continue
    amount += rolledValue({ ...r, nav: r.nav }, units)
    if (!navTo || r.navDate > navTo) navTo = r.navDate
  }
  return navTo ? { amount, currency: 'EUR', navTo } : null
}

async function firmLine(
  db: Database,
  statements: boolean,
  firm: { id: string; name: string; address: t.Address | null; regulatoryNumber: string | null },
  today: string,
): Promise<FirmLine> {
  const holders = await db
    .select({ id: t.holder.id, type: t.holder.type })
    .from(t.holder)
    // The counts as the firm's tabs list them (PRD 50, 6.2).
    .where(and(eq(t.holder.adviserFirmId, firm.id), visible([t.holder.visitorId])))
  const holderIds = holders.map((h) => h.id)
  const [orders] =
    holderIds.length === 0
      ? [{ n: 0 }]
      : await db
          .select({ n: count() })
          .from(t.subscription)
          .where(
            and(
              inArray(t.subscription.holderId, holderIds),
              eq(t.subscription.adviserFirmId, firm.id),
              // A client's own order is never the firm's, though it carries the firm's id.
              ne(t.subscription.channel, 'direct'),
              notInArray(t.subscription.status, [...CLOSED, 'draft']),
              visible([t.subscription.visitorId]),
            ),
          )
  const terms = await db
    .select()
    .from(t.distributionTerms)
    .where(eq(t.distributionTerms.adviserFirmId, firm.id))
    // The latest version first, as BO-51 reads them: the state never depends on row order.
    .orderBy(desc(t.distributionTerms.version))
  const rates = await db
    .select({
      startsOn: t.distributionAgreement.startsOn,
      endsOn: t.distributionAgreement.endsOn,
    })
    .from(t.distributionAgreement)
    .where(eq(t.distributionAgreement.adviserFirmId, firm.id))
  let held: number | null = null
  let accountToCheck: boolean | null = null
  if (statements) {
    const [account] = await db
      .select({
        iban: t.organisation.billingIban,
        verifiedOn: t.organisation.billingIbanVerifiedOn,
      })
      .from(t.organisation)
      .where(eq(t.organisation.id, firm.id))
    accountToCheck =
      !!account?.iban && !account.verifiedOn && (await accountRefusal(db, firm.id)) === null
    // Every reason derived live, as the tab's banner counts them (#770).
    const unpaid = await db
      .select({
        id: t.retroStatement.id,
        periodEnd: t.retroStatement.periodEnd,
        issuedOn: t.retroStatement.issuedOn,
      })
      .from(t.retroStatement)
      .where(and(eq(t.retroStatement.adviserFirmId, firm.id), ne(t.retroStatement.status, 'paid')))
    const holds = await statementHolds(
      db,
      firm.id,
      unpaid.map((u) => ({ ...u, paid: false })),
      today,
    )
    held = holds.size
  }
  return {
    id: firm.id,
    name: firm.name,
    city: firm.address?.city ?? null,
    regulatoryNumber: firm.regulatoryNumber,
    clients: holders.filter((h) => h.type === 'person').length,
    holders: holders.length,
    assets: await assetsOf(db, holderIds),
    inProgress: orders?.n ?? 0,
    agreement: agreementState(terms, rates, today),
    held,
    accountToCheck,
  }
}

const firmColumns = {
  id: t.organisation.id,
  name: t.organisation.legalName,
  address: t.organisation.address,
  regulatoryNumber: t.organisation.regulatoryNumber,
}

/**
 * `GET /v1/backoffice/firms` (BO-50, D3 v145 `BO-50-partenaires`): every partner firm, by name,
 * with its clients, its assets, its orders in progress and its agreement's state.
 */
export async function listStaffFirms(
  db: Database,
  rights: Rights,
  now = new Date(),
): Promise<Outcome<FirmLine[]>> {
  if (!reads(rights)) return notFound()
  const firms = await db
    .select(firmColumns)
    .from(t.organisation)
    .where(eq(t.organisation.kind, 'adviser_firm'))
    .orderBy(asc(t.organisation.legalName), asc(t.organisation.id))
  const today = parisDay(now)
  const lines: FirmLine[] = []
  const statements = await runsStatements(db, rights)
  for (const firm of firms) lines.push(await firmLine(db, statements, firm, today))
  return ok(lines)
}

/** A rate of the agreement on a share class, checked against the fund's maximum. */
export type FirmRate = {
  shareClassId: string
  fund: { id: string; name: string; shortName: string | null }
  classCode: string
  /** Closed to subscription: the agreement keeps it for the retrocession on units held. */
  open: boolean
  /** The most of the entry fee the firm may take: the agreement's, else the published cap. */
  entryFeeBp: number | null
  /** The published cap on the class's entry fee (« Droits d'entrée, fiche publiée »). */
  entryFeeMaxBp: number | null
  /** The firm's yearly retrocession, in basis points of the NAV; null: « Aucune ». */
  retrocessionBp: number | null
  /** The fund rules' clause, when the class has one. */
  rule: {
    /** The management fee the retrocession is a share of. */
    feeBp: number
    base: 'nav_share' | 'subscriptions_net' | 'min_subscriptions_nav' | 'nav_pro_rata_subscriptions'
    /** Whether the maximum is a share of the fee or a rate of the NAV. */
    unit: 'pct_of_fee' | 'pct_of_nav'
    /** The maximum that applies, in basis points of `unit`: the pure registered one if set. */
    maxBp: number
    pureRegistered: boolean
    source: string
    /** The last article the source names (« Règlement, article 22.4 »), if it names one. */
    article: string | null
  } | null
  /**
   * The check: `below` or `at` the maximum, `above` it, or null when there is no maximum to
   * check against (no rate, or no rule).
   */
  check: 'below' | 'at' | 'above' | null
}

export type FirmVersion = {
  id: string
  version: number
  signedOn: string
  startsOn: string
  endsOn: string | null
  /** `replaced` by a later version, `ended` with none after it, `upcoming` before its day. */
  state: 'in_force' | 'suspended' | 'upcoming' | 'replaced' | 'ended' | 'draft'
}

export type StaffFirm = FirmLine & {
  /**
   * Who runs the retrocessions (`retrocession.run`): the tab's count is their task (« todo »);
   * sales reads it as a plain count.
   */
  runsRemuneration: boolean
  /** « Identité » (D3 v176 `BO-51-profil`): as the firm gave it, and its contact at 1vest. */
  profile: {
    /** « E-mail du cabinet »: the address 1vest writes to the firm at. */
    email: string | null
    /**
     * « Contact 1vest » (« Grégoire A., commercial »): the staff user who owns the firm, while
     * their account is active, and the one role the screen names them by: the first they hold
     * in the roles' order, so sales while held; null with none. Never their whole list.
     */
    contact: {
      name: string
      civility: 'M.' | 'Mme' | null
      role: 'sales' | 'middle_office' | 'compliance' | 'admin' | null
    } | null
    /** « SAS »: the screen spells out the forms it knows. */
    legalForm: string | null
    /** The SIREN. */
    registrationNumber: string | null
    /** « Conseiller en investissements financiers (CIF) ». */
    regulatedStatus: string | null
  }
  /** The firm head (« Dirigeante »), when it has exactly one. */
  head: { name: string; civility: 'Mme' | 'M.' | null } | null
  advisers: number
  households: number
  /** The terms of the version in force, else of the latest; null for a firm without terms. */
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

export { articleOf, versionOnDay }

/** The check of one rate against its maximum (D3 v145 « Contrôle »). */
export function rateCheck(rate: {
  entryFeeBp: number | null
  entryFeeMaxBp: number | null
  retrocessionBp: number | null
  rule: FirmRate['rule']
}): FirmRate['check'] {
  if (rate.retrocessionBp !== null && rate.rule) {
    // The rate is of the NAV: compared with the cap the run uses (`ruleCapBp`), so the screen
    // and BO-84's anomaly « taux au-dessus du maximum » never disagree.
    const cap = ruleCapBp({ ...rate.rule, pureRegisteredBp: null })
    return rate.retrocessionBp > cap ? 'above' : rate.retrocessionBp === cap ? 'at' : 'below'
  }
  if (rate.retrocessionBp === null && rate.entryFeeBp !== null && rate.entryFeeMaxBp !== null)
    return rate.entryFeeBp > rate.entryFeeMaxBp
      ? 'above'
      : rate.entryFeeBp === rate.entryFeeMaxBp
        ? 'at'
        : 'below'
  return null
}

/**
 * `GET /v1/backoffice/firms/{id}` (BO-51, D3 v145 `BO-51-convention`): the firm's line, its head,
 * advisers and households, the terms and versions of its agreement, and its rates on the day:
 * the classes of an open fund, then those of a closed fund whose retrocession is still due on
 * the units held, as the signed agreement lists them (`agreementFacts`).
 */
export async function getStaffFirm(
  db: Database,
  rights: Rights,
  id: string,
  now = new Date(),
): Promise<Outcome<StaffFirm>> {
  if (!reads(rights)) return notFound()
  const [firm] = await db
    .select({
      ...firmColumns,
      legalForm: t.organisation.legalForm,
      registrationNumber: t.organisation.registrationNumber,
      regulatedStatus: t.organisation.regulatedStatus,
      email: t.organisation.contactEmail,
      ownerUserId: t.organisation.ownerUserId,
    })
    .from(t.organisation)
    .where(and(eq(t.organisation.id, id), eq(t.organisation.kind, 'adviser_firm')))
  if (!firm) return notFound()
  const today = parisDay(now)
  // « Contact 1vest »: the owner, a staff account still active, never a portal's user.
  const [owner] = firm.ownerUserId
    ? await db
        .select({ id: t.appUser.id, name: t.appUser.displayName, civility: t.person.civility })
        .from(t.appUser)
        .leftJoin(t.person, eq(t.person.id, t.appUser.personId))
        .where(
          and(
            eq(t.appUser.id, firm.ownerUserId),
            eq(t.appUser.audience, 'backoffice'),
            isNull(t.appUser.disabledAt),
          ),
        )
    : []
  const ownerRoles = owner
    ? await db
        .select({ role: t.staffRole.role })
        .from(t.staffRole)
        .where(and(eq(t.staffRole.userId, owner.id), isNull(t.staffRole.revokedAt)))
        .orderBy(asc(t.staffRole.role))
    : []
  const ownerSaid = owner?.civility ?? STAFF_CIVILITY.get(owner?.id ?? '')
  const runs = await runsStatements(db, rights)
  const read = await firmLine(db, await readsStatements(db, rights), firm, today)
  // Sales reads the statements held, not as its own task: the account is checked by who runs.
  const line = runs ? read : { ...read, accountToCheck: null }
  const members = await db
    .select({
      id: t.appUser.id,
      name: t.appUser.displayName,
      role: t.firmMembership.role,
      civility: t.person.civility,
    })
    .from(t.firmMembership)
    .innerJoin(t.appUser, eq(t.appUser.id, t.firmMembership.userId))
    .leftJoin(t.person, eq(t.person.id, t.appUser.personId))
    .where(
      and(
        eq(t.firmMembership.adviserFirmId, id),
        isNull(t.firmMembership.revokedAt),
        isNull(t.appUser.disabledAt),
      ),
    )
    .orderBy(asc(t.appUser.displayName))
  const heads = members.filter((m) => m.role === 'firm_admin')
  const head = heads.length === 1 ? heads[0] : undefined
  const said = head?.civility ?? HEAD_CIVILITY.get(head?.id ?? '')
  const [households] = await db
    .select({ n: sql<number>`count(DISTINCT ${t.householdMember.householdId})`.mapWith(Number) })
    .from(t.householdMember)
    .where(and(eq(t.householdMember.adviserFirmId, id), isNull(t.householdMember.endedOn)))
  const terms = await db
    .select()
    .from(t.distributionTerms)
    .where(eq(t.distributionTerms.adviserFirmId, id))
    .orderBy(desc(t.distributionTerms.version))
  // A draft is never shown as the agreement: the version of the day (`versionOnDay`).
  const current = versionOnDay(terms, today)
  const versions: FirmVersion[] = terms.map((r) => {
    const after = terms.some((n) => n.version > r.version && n.status !== 'draft')
    // A version in force past its last day was ended by its dates (by the next, or its term).
    const past = r.endsOn !== null && r.endsOn < today
    const state: FirmVersion['state'] =
      r.status === 'draft'
        ? 'draft'
        : r.status === 'in_force' && r.startsOn > today
          ? 'upcoming'
          : r.status === 'in_force' && !past
            ? 'in_force'
            : r.status === 'suspended'
              ? 'suspended'
              : after
                ? 'replaced'
                : 'ended'
    return {
      id: r.id,
      version: r.version,
      signedOn: r.signedOn,
      startsOn: r.startsOn,
      endsOn: r.endsOn,
      state,
    }
  })
  const classes = await db
    .select({
      shareClassId: t.shareClass.id,
      fundId: t.fund.id,
      fundName: t.fund.name,
      fundShortName: t.fund.shortName,
      classCode: t.shareClass.code,
      open: t.fund.openForSubscription,
      retrocessionBp: t.distributionAgreement.retrocessionBp,
      agreementCapBp: t.distributionAgreement.entryFeeCapBp,
      classCapBp: t.shareClass.entryFeeCapBp,
      startsOn: t.distributionAgreement.startsOn,
      endsOn: t.distributionAgreement.endsOn,
      feeBp: t.shareClassRetroRule.feeBp,
      base: t.shareClassRetroRule.base,
      unit: t.shareClassRetroRule.unit,
      maxBp: t.shareClassRetroRule.maxBp,
      pureRegisteredBp: t.shareClassRetroRule.pureRegisteredBp,
      source: t.shareClassRetroRule.source,
    })
    .from(t.distributionAgreement)
    .innerJoin(t.shareClass, eq(t.shareClass.id, t.distributionAgreement.shareClassId))
    .innerJoin(t.fund, eq(t.fund.id, t.shareClass.fundId))
    .leftJoin(
      t.shareClassRetroRule,
      eq(t.shareClassRetroRule.shareClassId, t.distributionAgreement.shareClassId),
    )
    .where(eq(t.distributionAgreement.adviserFirmId, id))
    .orderBy(asc(t.fund.name), asc(t.shareClass.code))
  // The rows running on the day the version in force (else the latest) runs: today, or its
  // first day when it has not begun or has ended.
  const day = current
    ? current.startsOn > today || (current.endsOn && current.endsOn < today)
      ? current.startsOn
      : today
    : today
  const during = classes.filter((c) => c.startsOn <= day && (!c.endsOn || c.endsOn >= day))
  const asRate = (c: (typeof during)[number]): FirmRate => {
    const rule =
      c.feeBp !== null &&
      c.base !== null &&
      c.unit !== null &&
      c.maxBp !== null &&
      c.source !== null
        ? {
            feeBp: c.feeBp,
            base: c.base,
            unit: c.unit,
            maxBp: c.pureRegisteredBp ?? c.maxBp,
            pureRegistered: c.pureRegisteredBp !== null,
            source: c.source,
            article: articleOf(c.source),
          }
        : null
    const rate = {
      entryFeeBp: c.open ? (c.agreementCapBp ?? c.classCapBp) : null,
      entryFeeMaxBp: c.open ? c.classCapBp : null,
      retrocessionBp: c.retrocessionBp,
      rule,
    }
    return {
      shareClassId: c.shareClassId,
      fund: { id: c.fundId, name: c.fundName, shortName: c.fundShortName },
      classCode: c.classCode,
      open: c.open,
      ...rate,
      check: rateCheck(rate),
    }
  }
  const rates = [
    // An open fund's classes, those with a retrocession first, as the signed agreement lists
    // them (D2 v174 `PAR-51-convention-3`); then a closed fund's whose retrocession is due.
    ...during
      .filter((c) => c.open)
      .sort((a, b) => Number(a.retrocessionBp === null) - Number(b.retrocessionBp === null)),
    ...during.filter((c) => !c.open && c.retrocessionBp !== null),
  ].map(asRate)
  return ok({
    ...line,
    runsRemuneration: runs,
    profile: {
      legalForm: firm.legalForm,
      registrationNumber: firm.registrationNumber,
      regulatedStatus: firm.regulatedStatus,
      email: firm.email,
      contact: owner
        ? {
            name: owner.name,
            civility: ownerSaid === 'Mme' || ownerSaid === 'M.' ? ownerSaid : null,
            // The enum's order puts sales first (sales, middle office, compliance, admin).
            role: ownerRoles[0]?.role ?? null,
          }
        : null,
    },
    head: head
      ? { name: head.name, civility: said === 'Mme' || said === 'M.' ? said : null }
      : null,
    advisers: members.length,
    households: households?.n ?? 0,
    terms: current
      ? {
          version: current.version,
          model: current.model,
          frequency: current.frequency,
          minimumAmount: current.minimumAmount,
          invoicingMode: current.invoicingMode,
        }
      : null,
    versions,
    rates,
  })
}

/**
 * `GET /v1/backoffice/firms/{id}/agreements/{termsId}/pdf` (BO-51 « PDF signé »): a version of
 * the firm's agreement as the firm downloads it (PAR-51), under BO-51's rights. A version of
 * another firm reads 404.
 */
export async function staffAgreementPdf(
  db: Database,
  rights: Rights,
  firmId: string,
  termsId: string,
  locale: Locale = 'fr',
  storage: Storage | null = null,
  now: Date = new Date(),
): Promise<Outcome<{ fileName: string; bytes: Uint8Array }>> {
  if (!reads(rights)) return notFound()
  const [terms] = await db
    .select()
    .from(t.distributionTerms)
    .where(and(eq(t.distributionTerms.id, termsId), eq(t.distributionTerms.adviserFirmId, firmId)))
  if (!terms || terms.status === 'draft') return notFound()
  // The file the firm signed, once the middle office dropped it (step 3c): one of the firm's own
  // files, which on the staff side only those who run the retrocessions open (as the firm's
  // invoice, `documents/service`); the others read the agreement as rendered.
  const runs = await authorize(db, rights, 'retrocession.run', { kind: 'house' })
  const signed = runs.allowed ? await signedAgreement(db, storage, terms, { rights, now }) : null
  if (signed) return signed
  const facts = await factsOfTerms(db, terms, locale)
  if (!facts.ok) return facts
  const { bytes } = await renderPdf(agreementDocument(facts.value))
  return ok({ fileName: agreementFileName(facts.value), bytes })
}
