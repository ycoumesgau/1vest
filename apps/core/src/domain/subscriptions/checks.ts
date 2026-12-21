import { createHash } from 'node:crypto'
import { and, desc, eq, inArray, isNotNull, isNull } from 'drizzle-orm'
import { authorize, COMPLIANCE_ONLY_BLOCKS, type Rights, readsBlock } from '../access/authorize'
import { STAFF_RIGHTS } from '../access/policy'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { awaitsCode } from '../files/awaits-code'
import { classAt, fundAt } from '../funds/as-of'
import {
  accessFloor,
  amountRefusal,
  anEntityTakes,
  conditionsWaived,
  distributionFeeRefusal,
  forRetailOrders,
  kindsOf,
  onThePlatform,
  refusal,
} from '../funds/eligibility'
import { entitiesOf } from '../funds/entities'
import {
  INSTITUTIONAL_FILE_CODES,
  INSTITUTIONAL_FILE_PARAMS,
  institutionalLines,
} from '../institutional/checks'
import { atomically, invalid, notFound, type Outcome, ok, Refused, wrongStatus } from '../outcome'
import { chosenMethod } from '../payments/expected'
import { accountIn, accountOf, compactIban, mandateInForce } from '../payments/mandate'
import { latestTest } from '../suitability/service'
import { REASON_MAX } from '../work/tasks'
import { record, type Tx, type Writer } from '../write'
import {
  bandBounds,
  CONCENTRATION_DEFAULT,
  CONCENTRATION_PARAMETER,
  latestAcceptance,
  numberParameter as parameter,
  readsFile,
} from './concentration'
import { fundDealing, fundOpen } from './dealing'
import { heldOf, minimumAndNav, unitsSubscribedInFund } from './held'
import { DECLARATION_GROUPS, gatePassed, type Subscription } from './service'

export { bandBounds, CONCENTRATION_DEFAULT, CONCENTRATION_PARAMETER }

/**
 * BO-21 « Contrôle »: the fourteen lines of the middle office's check of a retail order, each
 * computed from the order and its holder's file as they stand now (back-office PRD, BO-21; D3
 * v92, `BO-21-controle`). A line is `ok`, `block` (corrected or asked for, never ticked), `look`
 * (seen by the middle office, with an optional comment) or `info`. « Valider la souscription »
 * (`check`) is refused while a line blocks or a line to look at is not seen.
 *
 * `code` names what the line found, for the back office's sentence; `params` carry its values
 * raw: amounts in cents, fees in basis points, times in ISO 8601, for the screen to format.
 */
export type CheckResult = 'ok' | 'look' | 'block' | 'info'
export type Seen = { byName: string | null; at: string; comment: string | null; mine: boolean }
export type CheckLine = {
  n: number
  code: string
  result: CheckResult
  params: Record<string, string>
  seen: Seen | null
}
type Computed = Omit<CheckLine, 'seen'>
/**
 * What every « vu » of an order also covers, beyond what its line shows: the amount, the
 * account in full and the signature's time. A « vu » never outlives a new signature, a changed
 * amount or another account, even one that ends with the same four characters.
 */
type OrderBasis = {
  amount: number | null
  account: string | null
  signedAt: string | null
  /** An LP team's order: its class too, so a changed class voids a « vu » (#721 point 29). */
  shareClass?: string | null
}

/** The house parameters of the lines (BO-94), with their demo defaults. */
export const WEALTH_SHARE_PARAMETER = 'subscriptions.wealth_share_percent'
export const WEALTH_SHARE_DEFAULT = 10
export const SUITABILITY_RECENT_PARAMETER = 'subscriptions.suitability_recent_days'
export const SUITABILITY_RECENT_DEFAULT = 30

/**
 * The blocks INV-50's card shows the holder, so the blocks the holder confirms there (D1 v171:
 * the card adds « Personne politiquement exposée » and « Bénéficiaire effectif »), or outside
 * the journey for a paper order (D1 v171, `ConfirmerPapier`; #197).
 */
export const CONFIRMED_ON_THE_CARD = [
  'identity',
  'contact',
  'wealth_and_source_of_funds',
  'tax_residence',
  'bank_details',
  'pep_status',
  'beneficial_owners',
] as const
/**
 * The sources of data entered for the holder rather than by them (foundations 7.4, rule 3):
 * every source but her own and the two the platform reads, so a channel added is on her behalf.
 */
export const NOT_ON_BEHALF: readonly string[] = ['holder', 'registry', 'screening']
const ON_BEHALF = t.entrySource.enumValues.filter((s) => !NOT_ON_BEHALF.includes(s))

type Executor = Tx | Database

const iso = (d: Date | null | undefined) => (d ? d.toISOString() : '')
const line = (
  n: number,
  result: CheckResult,
  code: string,
  params: Record<string, string | number | null | undefined> = {},
): Computed => ({
  n,
  code,
  result,
  params: Object.fromEntries(
    Object.entries(params)
      .filter(([, v]) => v !== null && v !== undefined && v !== '')
      .map(([k, v]) => [k, String(v)]),
  ),
})

type Context = {
  sub: Subscription
  cls: typeof t.shareClass.$inferSelect
  fund: typeof t.fund.$inferSelect
  holderName: string
  /** The holder's kind and MiFID category, for the class's subscribers (#615). */
  holder: {
    type: string
    regulatedStatus: string | null
    /** What the entity declared itself, before compliance confirms it (BO-42 block 5). */
    declaredRegulatedStatus: string | null
    mifidCategory: string
  } | null
  blocks: (typeof t.fileBlock.$inferSelect)[]
  /** Accounts the back office entered on her approved file, awaiting her code (D3 v133). */
  awaiting: Set<string>
  now: Date
}

async function contextOf(tx: Executor, sub: Subscription, now: Date): Promise<Context> {
  if (!sub.shareClassId) throw new Error(`subscription ${sub.id} has no class`)
  const [current] = await tx
    .select()
    .from(t.shareClass)
    .where(eq(t.shareClass.id, sub.shareClassId))
  const [fundNow] = await tx.select().from(t.fund).where(eq(t.fund.id, sub.fundId))
  if (!current || !fundNow) throw new Error(`subscription ${sub.id} has no class or fund`)
  // BO-61: a change applies to new subscriptions only; the order is checked against its fund
  // and its class as they stood when it was opened.
  const cls = await classAt(tx, current, sub.createdAt)
  const fund = await fundAt(tx, fundNow, sub.createdAt)
  const [holder] = sub.holderId
    ? await tx
        .select({
          firstNames: t.person.firstNames,
          lastName: t.person.lastName,
          legalName: t.organisation.legalName,
          type: t.holder.type,
          mifidCategory: t.holder.mifidCategory,
          regulatedStatus: t.organisation.regulatedStatus,
          declaredRegulatedStatus: t.organisation.declaredRegulatedStatus,
        })
        .from(t.holder)
        .leftJoin(t.person, eq(t.person.id, t.holder.personId))
        .leftJoin(t.organisation, eq(t.organisation.id, t.holder.organisationId))
        .where(eq(t.holder.id, sub.holderId))
    : []
  const holderName =
    holder?.legalName ?? [holder?.firstNames, holder?.lastName].filter(Boolean).join(' ')
  const blocks = sub.holderId
    ? (
        await tx
          .select({ block: t.fileBlock })
          .from(t.fileBlock)
          .innerJoin(t.investorFile, eq(t.investorFile.id, t.fileBlock.investorFileId))
          .where(
            and(eq(t.investorFile.holderId, sub.holderId), eq(t.investorFile.isCurrent, 'yes')),
          )
      ).map((r) => r.block)
    : []
  const awaiting = sub.holderId
    ? (
        await tx
          .select({ id: t.fileBlock.id })
          .from(t.fileBlock)
          .innerJoin(t.investorFile, eq(t.investorFile.id, t.fileBlock.investorFileId))
          .where(
            and(
              eq(t.investorFile.holderId, sub.holderId),
              eq(t.investorFile.isCurrent, 'yes'),
              awaitsCode(),
            ),
          )
      ).map((r) => r.id)
    : []
  return {
    sub,
    cls,
    fund,
    holderName,
    holder: holder ?? null,
    blocks,
    awaiting: new Set(awaiting),
    now,
  }
}

const current = (c: Context, kind: (typeof t.fileBlock.$inferSelect)['kind']) =>
  c.blocks.find((b) => b.kind === kind && !b.supersededAt)

/** The latest signature of the form, and who signed it. */
async function formSignature(tx: Executor, sub: Subscription) {
  const [row] = await tx
    .select({
      method: t.signature.method,
      signedAt: t.signature.signedAt,
      userId: t.signature.signatoryUserId,
      name: t.appUser.displayName,
    })
    .from(t.signature)
    .leftJoin(t.appUser, eq(t.appUser.id, t.signature.signatoryUserId))
    .where(
      and(eq(t.signature.subscriptionId, sub.id), eq(t.signature.subject, 'subscription_form')),
    )
    .orderBy(desc(t.signature.signedAt))
    .limit(1)
  return row ?? null
}

/**
 * 8. The entry fee within the class's cap (advised, institutional), or the house's fee (direct);
 * none for a distributor on a class subscribed without one (VFC 3 E, #654).
 */
function feeLine(
  sub: Subscription,
  cls: typeof t.shareClass.$inferSelect,
  kinds: ReturnType<typeof kindsOf>,
): Computed {
  const fee = sub.entryFeeBp ?? 0
  const feeOk =
    sub.channel === 'direct'
      ? fee === (cls.entryFeeDirectBp ?? 0)
      : cls.entryFeeCapBp === null || fee <= cls.entryFeeCapBp
  const noFee = feeOk && sub.channel === 'advised' ? distributionFeeRefusal(cls, kinds, fee) : null
  return line(8, feeOk && !noFee ? 'ok' : 'block', noFee ?? (feeOk ? 'within' : 'above_cap'), {
    entryFeeBp: fee,
    capBp: sub.channel === 'direct' ? cls.entryFeeDirectBp : cls.entryFeeCapBp,
    class: cls.code,
    // A class subscribed without a distribution fee (VFC 3 E, D3 v186): the line says so, met or not.
    noDistributionFee: cls.noDistributionFee ? 'true' : undefined,
  })
}

/** The fourteen lines, as the order and the holder's file stand now. */
export async function computeLines(
  tx: Executor,
  sub: Subscription,
  now: Date,
  unread: readonly string[] = [],
): Promise<Computed[]> {
  const c = await contextOf(tx, sub, now)
  const { cls, fund } = c
  const signed = await formSignature(tx, sub)
  const signedNow = await gatePassed(tx as Tx, sub, 'signature')
  const paper = signedNow && signed?.method === 'offline_paper'
  const lines: Computed[] = []

  // 1. The amount at least the class's minimum on its basis (INV-52; #616), and the fund's
  // access's on a first subscription in the fund (#615).
  // A minimum in units is read at the class's last NAV (#617); none, the amount is unchecked.
  const amount = sub.amount ?? 0
  const floor = c.holder ? accessFloor(fund.investorAccess, c.holder.mifidCategory) : 0
  // A minimum in units says the NAV it was read at, and on the total subscribed, the units the
  // holder subscribed in the fund (#656, D3 v165 `BO-21-minimum-etats`).
  const { minimum, nav } = await minimumAndNav(tx, cls, now)
  const heldUnits =
    cls.minimumUnits && cls.minimumBasis === 'cumulated'
      ? await unitsSubscribedInFund(tx, sub.holderId, sub.fundId)
      : undefined
  const kinds = c.holder ? kindsOf(c.holder) : []
  const held = await heldOf(tx, sub.holderId, sub.fundId, cls.id, sub.id)
  const short =
    sub.amount && minimum !== null
      ? amountRefusal(amount, { ...cls, minimumAmount: minimum }, floor, held, kinds)
      : null
  // Met only because the class's rules waive its minimum for the holder (VFC 3 E's AIF, #654):
  // its basis would not have let the order through.
  const waived =
    !short &&
    minimum !== null &&
    conditionsWaived(cls, kinds) &&
    amountRefusal(
      amount,
      { ...cls, minimumAmount: minimum, conditionsWaivedFor: [] },
      floor,
      held,
      kinds,
    ) === 'below_minimum'
  // An AIF's waiver (D3 v186 `BO-21-plafond-etats`, states 3 and 4): met, the day compliance
  // confirmed the status in BO-42's block 5; under the minimum with the status declared and not
  // yet confirmed, the line says the waiver waits for that confirmation.
  const aifDeclared =
    short === 'below_minimum' &&
    (cls.conditionsWaivedFor ?? []).includes('aif') &&
    c.holder?.declaredRegulatedStatus === 'aif' &&
    c.holder.regulatedStatus !== 'aif'
  const [aifConfirmed] =
    waived && sub.holderId
      ? await tx
          .select({ at: t.timelineEvent.occurredAt })
          .from(t.timelineEvent)
          .where(
            and(
              eq(t.timelineEvent.holderId, sub.holderId),
              // BO-42's « Confirmer le statut » (files/category.ts).
              eq(t.timelineEvent.action, 'file.regulated_status_confirmed'),
            ),
          )
          .orderBy(desc(t.timelineEvent.seq))
          .limit(1)
      : []
  // Above the maximum, the class the fund's rules start where this one stops (VFO 3 A then C,
  // art. 6.2): same fund, same basis, its minimum one euro above this maximum. Read, not stored.
  const nextClass =
    short === 'above_maximum' && cls.maximumAmount != null
      ? (
          await tx
            .select({ code: t.shareClass.code, from: t.shareClass.minimumAmount })
            .from(t.shareClass)
            .where(
              and(
                eq(t.shareClass.fundId, cls.fundId),
                eq(t.shareClass.minimumAmount, cls.maximumAmount + 100),
                eq(t.shareClass.status, 'published'),
                cls.minimumBasis
                  ? eq(t.shareClass.minimumBasis, cls.minimumBasis)
                  : isNull(t.shareClass.minimumBasis),
              ),
            )
            .orderBy(t.shareClass.code)
            .limit(1)
        )[0]
      : undefined
  lines.push(
    line(
      1,
      sub.amount && !short && minimum !== null ? 'ok' : 'block',
      !sub.amount
        ? 'missing'
        : minimum === null
          ? 'minimum_unknown'
          : short === 'below_access_floor' || short === 'above_maximum'
            ? short
            : short
              ? 'below'
              : waived
                ? 'waived'
                : 'met',
      {
        amount: sub.amount,
        minimum: (short === 'below_access_floor' ? floor : minimum) || null,
        maximum: cls.maximumAmount,
        // With a maximum on the total subscribed in the fund, what the holder already subscribed
        // there, the orders signed and not issued included (D3 v186 `BO-21-plafond-etats`, #790).
        held:
          cls.maximumAmount != null && cls.minimumBasis === 'cumulated'
            ? held.subscribedInFund + (held.pendingInFund ?? 0)
            : undefined,
        units: cls.minimumUnits,
        basis: cls.minimumBasis,
        class: cls.code,
        nav: nav?.value,
        navDate: nav?.date,
        heldUnits,
        holderName: waived || aifDeclared ? c.holderName : undefined,
        aifSince: aifConfirmed ? aifConfirmed.at.toISOString().slice(0, 10) : undefined,
        aifDeclared: aifDeclared ? 'true' : undefined,
        nextClass: nextClass?.code,
        nextFrom: nextClass?.from ?? undefined,
      },
    ),
  )

  // 2. The class open to this holder, as the fund's rules define its subscribers (#615, #617):
  // one the platform takes an order on, the holder of a kind the class takes, a professional
  // client where the class is reserved; an adviser's or a direct order, on a class open to a
  // natural person (`forRetailOrders`). Before an LP team has chosen its entity, the class is one
  // of the group's entities may take.
  const refused = c.holder
    ? (refusal(cls, c.holder) ??
      (sub.channel !== 'institutional' && !forRetailOrders(cls) ? 'not_eligible' : null))
    : !onThePlatform(cls)
      ? 'not_on_the_platform'
      : !(sub.channel === 'institutional'
            ? anEntityTakes(cls, await entitiesOf(tx, sub.clientGroupId ? [sub.clientGroupId] : []))
            : forRetailOrders(cls))
        ? 'not_eligible'
        : null
  lines.push(
    line(2, refused ? 'block' : 'ok', refused ?? 'met', {
      class: cls.code,
      channel: sub.channel,
      /** The holder a person or an entity, for the line's words; none before it is chosen. */
      holder: c.holder?.type ?? null,
      subscribers: cls.subscriberKinds.join(','),
      /** The holding routes, for a class the platform takes no order on without the pure registered form (#656). */
      routes: cls.holdingRoutes.join(','),
    }),
  )

  // 3. The fund open to subscriptions, the end of its period when the calendar gives one, and
  // the next dealing date of its rule, where its documents set one (INV-52, `order.cut_off`).
  const { open, end } = fundOpen(fund, now)
  const next = fundDealing(fund, now)
  lines.push(
    line(3, open ? 'ok' : 'block', open ? (next ? 'open' : 'open_no_rule') : 'closed', {
      status: fund.status,
      subscriptionEnd: end,
      nextDealing: next?.cutOff,
      dealingDate: next?.dealingDate,
    }),
  )

  // BO-22 (#721 point 29): an LP team's order keeps lines 1 to 3 and 8, then its own three.
  if (sub.channel === 'institutional') {
    lines.push(feeLine(sub, cls, kinds), ...(await institutionalLines(tx as Tx, sub, now)))
    return lines
  }

  // 4. The documents read before the signature: the KID opened, then each document of INV-54 read
  // to its end by the signatory, before they signed. A paper form records no reading (BO-21).
  if (paper) {
    lines.push(line(4, 'ok', 'paper', { signedAt: iso(signed?.signedAt) }))
  } else if (!signedNow || !signed?.userId) {
    lines.push(line(4, 'block', 'not_signed', { kidOpenedAt: iso(sub.kidOpenedAt) }))
  } else {
    const readings = await tx
      .select()
      .from(t.documentReading)
      .where(
        and(
          eq(t.documentReading.subscriptionId, sub.id),
          eq(t.documentReading.userId, signed.userId),
        ),
      )
    const at = (category: string) =>
      readings
        .filter((r) => r.category === category && r.readAt && r.readAt <= signed.signedAt)
        .sort((a, b) => (b.readAt as Date).getTime() - (a.readAt as Date).getTime())[0]
    const kid = at('kid')
    const regulation = at('regulation')
    const form = at('subscription_form')
    // The fund's documents the signatory was given to read (a fund may publish no KID file: its
    // opening, INV-51, is then the KID's trace), each read before the signature, and the form.
    const given = ['kid', 'regulation'].filter((c) => readings.some((r) => r.category === c))
    const before =
      sub.kidOpenedAt !== null &&
      sub.kidOpenedAt <= signed.signedAt &&
      form !== undefined &&
      given.every((c) => at(c) !== undefined)
    // The regulation's edition, as D3 writes it (« Règlement, version de 10/2026 »): the month
    // of its publication, in Paris.
    const [edition] = regulation
      ? await tx
          .select({ publishedAt: t.document.publishedAt })
          .from(t.document)
          .where(eq(t.document.id, regulation.version))
      : []
    lines.push(
      line(4, before ? 'ok' : 'block', before ? 'read' : 'not_read', {
        orderAt: iso(sub.createdAt),
        given: given.join(','),
        kidOpenedAt: iso(sub.kidOpenedAt),
        kidVersion: sub.kidOpenedVersion ?? kid?.version,
        kidReadAt: iso(kid?.readAt),
        regulationVersion: regulation?.version,
        regulationEdition: edition?.publishedAt ? monthOf(edition.publishedAt) : null,
        regulationReadAt: iso(regulation?.readAt),
        formReadAt: iso(form?.readAt),
        signedAt: iso(signed.signedAt),
      }),
    )
  }

  // 5. The six groups of declarations accepted by the holder (INV-53).
  const missing = DECLARATION_GROUPS.filter(
    (g) => !sub.declarationsAccepted.some((d) => d.key === g),
  )
  const times = sub.declarationsAccepted.map((d) => d.acceptedAt).sort()
  // A paper form carries its declarations, signed with it (BO-21, « Enregistrer une signature
  // papier »): nothing is ticked online.
  lines.push(
    paper
      ? line(5, 'ok', 'paper', { signedAt: iso(signed?.signedAt) })
      : missing.length === 0
        ? line(5, 'ok', 'accepted', {
            count: DECLARATION_GROUPS.length,
            from: times[0],
            to: times[times.length - 1],
          })
        : line(5, 'block', 'missing', {
            count: DECLARATION_GROUPS.length - missing.length,
            missing: missing.join(','),
          }),
  )

  // 6. The signature, by the holder: its method and time, or the paper form.
  lines.push(
    signedNow
      ? line(6, 'ok', paper ? 'paper' : 'electronic', {
          method: signed?.method,
          signedAt: iso(signed?.signedAt),
          signatory: signed?.name,
        })
      : line(6, 'block', signed ? 'stale' : 'missing'),
  )

  // 7. The suitability evidence: the adviser's attestation and report (advised); the test and
  // its acknowledged warning, or an ELTIF's statement and express consent (direct).
  if (sub.channel === 'advised') {
    const [attested] = await tx
      .select({
        at: t.suitability.doneAt,
        report: t.suitability.reportDocumentId,
        by: t.appUser.displayName,
      })
      .from(t.suitability)
      .leftJoin(t.appUser, eq(t.appUser.id, t.suitability.doneBy))
      .where(
        and(
          eq(t.suitability.subscriptionId, sub.id),
          eq(t.suitability.type, 'adviser_attestation'),
        ),
      )
      .orderBy(desc(t.suitability.doneAt))
      .limit(1)
    lines.push(
      attested?.report
        ? line(7, 'ok', 'attested', { at: iso(attested.at), by: attested.by })
        : line(7, 'block', 'not_attested'),
    )
  } else {
    const test = await latestTest(tx as Tx, sub.id)
    // An ELTIF's suitability statement is filed with its result (ELTIF Regulation, 30(1)).
    const passed =
      (test?.result === 'appropriate' ||
        (test?.result === 'warning' && test.warningAcknowledgedAt)) &&
      (!fund.isEltif || test.reportDocumentId !== null)
    const regime = fund.isEltif ? 'eltif' : 'test'
    lines.push(
      passed && test
        ? line(7, 'ok', regime, {
            result: test.result,
            at: iso(test.doneAt),
            acknowledgedAt: iso(test.warningAcknowledgedAt),
            statement: test.reportDocumentId,
          })
        : line(7, 'block', `${regime}_missing`, {
            result: test?.result,
            statement: test?.reportDocumentId,
          }),
    )
  }

  // 8. The entry fee within the class's cap (see `feeLine`).
  lines.push(feeLine(sub, cls, kinds))

  // 9. The bank account in the holder's name, and the mandate with a direct debit: always looked
  // at, the account's own piece against the holder (D3 v92).
  const account = sub.holderId ? await accountOf(tx, sub.holderId) : null
  const debit = chosenMethod(sub) === 'direct_debit'
  const mandate = debit ? await mandateInForce(tx, sub.id) : null
  // The account's piece (D3, « La pièce »): the latest bank statement header of the holder's
  // file that holds a document compliance did not refuse (received, in review or accepted).
  const [piece] = sub.holderId
    ? await tx
        .select({ documentId: t.requirement.documentId, ribRead: t.document.ribRead })
        .from(t.requirement)
        .innerJoin(t.investorFile, eq(t.investorFile.id, t.requirement.investorFileId))
        .leftJoin(t.document, eq(t.document.id, t.requirement.documentId))
        .where(
          and(
            eq(t.investorFile.holderId, sub.holderId),
            eq(t.investorFile.isCurrent, 'yes'),
            eq(t.requirement.kind, 'bank_statement_header'),
            inArray(t.requirement.status, ['received', 'in_review', 'accepted']),
            isNotNull(t.requirement.documentId),
          ),
        )
        .orderBy(desc(t.requirement.createdAt))
        .limit(1)
    : []
  lines.push(
    line(
      9,
      'look',
      !account ? 'no_account' : debit ? (mandate ? 'mandate' : 'no_mandate') : 'transfer',
      {
        holderName: c.holderName,
        accountHolder: account?.holder,
        ibanEnd: account?.iban.replace(/\s+/g, '').slice(-4),
        iban: account ? compactIban(account.iban) : null,
        documentId: piece?.documentId,
        // What the automatic reading read on that piece (D3: « Titulaire du compte, lu sur le
        // RIB », « IBAN lu sur le RIB »), absent when it was never read.
        ribHolder: piece?.ribRead?.accountHolder ?? undefined,
        ribIban: piece?.ribRead?.iban ?? undefined,
        paymentMethod: chosenMethod(sub),
        mandate: mandate?.reference,
      },
    ),
  )

  // 10 and 11. The order against the declared financial investments (INV-43), as D3 writes both
  // lines (« patrimoine financier déclaré »): the concentration alert on the top of the band, as
  // the investor's alert reads it (INV-52, rule 7), and the amount against its bottom, the least
  // the holder declared, for the middle office only (rule 8).
  const wealth = current(c, 'wealth_and_source_of_funds')?.data ?? {}
  const assets = bandBounds(wealth.financialAssetsBand)
  const concentration = await parameter(tx, CONCENTRATION_PARAMETER, CONCENTRATION_DEFAULT)
  if (!assets || assets.high === null) {
    lines.push(
      line(10, assets ? 'ok' : 'look', assets ? 'no_top' : 'not_declared', {
        amount: sub.amount,
        threshold: concentration,
        band: assets ? (wealth.financialAssetsBand as string) : null,
      }),
    )
  } else {
    // Over the threshold, the holder accepted the alert for the amount they signed (INV-52,
    // rule 7: core asks it before the signature), and the line shows when (D3: « Alerte affichée
    // et acceptée le … »). A paper form carries its own warning (INV-53, group 1: « advised
    // ceiling of 10% of one's assets »). With no acceptance of this amount (the threshold or the
    // band changed since the signature, or an order signed before the alert was stored), the
    // line says so, still to look at: the holder can no longer accept a signed order.
    const over = amount * 100 > assets.high * concentration
    const accepted = over && !paper ? await latestAcceptance(tx, sub.id) : null
    const covers = accepted !== null && accepted.amount === sub.amount
    lines.push(
      line(
        10,
        over ? 'look' : 'ok',
        !over ? 'under' : paper ? 'paper' : covers ? 'accepted' : 'not_accepted',
        {
          amount: sub.amount,
          base: assets.high,
          threshold: concentration,
          band: wealth.financialAssetsBand as string,
          acceptedAt: covers ? accepted.at : null,
        },
      ),
    )
  }
  const net = assets
  const proportion = await parameter(tx, WEALTH_SHARE_PARAMETER, WEALTH_SHARE_DEFAULT)
  if (!net) {
    lines.push(line(11, 'look', 'not_declared', { threshold: proportion }))
  } else {
    const over = net.low === 0 || amount * 100 > net.low * proportion
    lines.push(
      line(11, over ? 'look' : 'ok', over ? 'over' : 'under', {
        amount: sub.amount,
        base: net.low,
        threshold: proportion,
        band: wealth.financialAssetsBand as string,
      }),
    )
  }

  // 12. The data entered for the holder, confirmed by them (INV-50, « Tout est exact »). An
  // account awaiting her code is no block of the card, and no order rests on it: its mandate
  // names the account she confirmed, and her code is the middle office's task (D3 v133).
  const entered = c.blocks.filter(
    (b) =>
      !b.supersededAt &&
      !c.awaiting.has(b.id) &&
      (ON_BEHALF as readonly string[]).includes(b.source) &&
      (CONFIRMED_ON_THE_CARD as readonly string[]).includes(b.kind) &&
      (b.kind !== 'bank_details' || accountIn(b.data) !== null),
  )
  // The line holds « Valider » on every entry, but counts and names only the blocks the
  // session reads: the PEP details, entered by the adviser on a « oui » only, would tell it.
  const blocks = entered.some((b) => !b.confirmedByHolderAt)
  const shown = entered.filter((b) => !unread.includes(b.kind))
  const unconfirmed = shown.filter((b) => !b.confirmedByHolderAt)
  const confirmedAt = shown
    .map((b) => b.confirmedByHolderAt as Date | null)
    .filter((d): d is Date => d !== null)
    .sort((a, b) => b.getTime() - a.getTime())[0]
  lines.push(
    blocks
      ? line(12, 'block', 'unconfirmed', {
          count: shown.length,
          unconfirmed: unconfirmed.length,
          kinds: unconfirmed.map((b) => b.kind).join(','),
        })
      : shown.length === 0
        ? line(12, 'ok', 'none')
        : line(12, 'ok', 'confirmed', { count: shown.length, confirmedAt: iso(confirmedAt) }),
  )

  // 13. The suitability block changed shortly before the order, or since (foundations 8.4, 4).
  const days = await parameter(tx, SUITABILITY_RECENT_PARAMETER, SUITABILITY_RECENT_DEFAULT)
  const since = new Date(sub.createdAt.getTime() - days * 86_400_000)
  const changed = c.blocks
    .filter((b) => b.kind === 'suitability' && b.version > 1 && b.createdAt >= since)
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0]
  lines.push(
    changed
      ? line(13, 'look', 'changed', { changedAt: iso(changed.createdAt), days })
      : line(13, 'ok', 'unchanged', { days }),
  )

  // 14. An ELTIF's withdrawal period: until when the investor may cancel (foundations 6.1). An
  // order the seed wrote signed, with no end of its own (QFC's, signed in 2021), had its days
  // from its signature.
  const until =
    sub.withdrawalEndsAt ??
    (sub.signedAt && fund.withdrawalPeriodDays
      ? new Date(sub.signedAt.getTime() + fund.withdrawalPeriodDays * 86_400_000)
      : null)
  lines.push(
    fund.isEltif
      ? line(14, 'info', until ? 'eltif' : 'eltif_not_signed', {
          until: iso(until),
          days: fund.withdrawalPeriodDays,
        })
      : line(14, 'info', 'not_eltif'),
  )
  return lines
}

async function orderBasis(tx: Executor, sub: Subscription): Promise<OrderBasis> {
  const account = sub.holderId ? await accountOf(tx, sub.holderId) : null
  const signed = await formSignature(tx, sub)
  return {
    amount: sub.amount,
    account: account ? `${compactIban(account.iban)}|${account.holder}` : null,
    signedAt: iso(signed?.signedAt) || null,
    ...(sub.channel === 'institutional' ? { shareClass: sub.shareClassId } : {}),
  }
}

/**
 * What a « vu » covers: the line as it was shown, and the order's basis. A line that says
 * something else, or an order changed or signed again, is seen again.
 */
export const lineBasis = (l: Computed, order: OrderBasis) =>
  createHash('sha256')
    .update(JSON.stringify({ n: l.n, code: l.code, result: l.result, params: l.params, order }))
    .digest('hex')

export const CHECK_SEEN = 'subscription.check_seen'

async function seenOf(tx: Executor, rights: Rights, sub: Subscription, lines: Computed[]) {
  const rows = await tx
    .select({
      after: t.timelineEvent.after,
      at: t.timelineEvent.occurredAt,
      userId: t.timelineEvent.actorUserId,
      name: t.appUser.displayName,
    })
    .from(t.timelineEvent)
    .leftJoin(t.appUser, eq(t.appUser.id, t.timelineEvent.actorUserId))
    .where(
      and(
        eq(t.timelineEvent.subjectType, 'subscription'),
        eq(t.timelineEvent.subjectId, sub.id),
        eq(t.timelineEvent.action, CHECK_SEEN),
      ),
    )
    .orderBy(desc(t.timelineEvent.occurredAt), desc(t.timelineEvent.seq))
  const order = await orderBasis(tx, sub)
  return lines.map((l): CheckLine => {
    const basis = lineBasis(l, order)
    const row = l.result === 'look' ? rows.find((r) => r.after?.line === l.n) : undefined
    const seen =
      row && row.after?.basis === basis
        ? {
            byName: row.name ?? null,
            at: row.at.toISOString(),
            comment: typeof row.after?.comment === 'string' ? row.after.comment : null,
            mine: row.userId === rights.userId,
          }
        : null
    return { ...l, seen }
  })
}

/** Whether a line blocks, or a line to look at is not seen: « Valider » waits (BO-21). */
/** The lines that hold « Valider »: a line that blocks, or a line to look at not seen. */
export async function openLines(tx: Tx, rights: Rights, sub: Subscription, now: Date) {
  const lines = await seenOf(tx, rights, sub, await computeLines(tx, sub, now))
  return lines
    .filter((l) => l.result === 'block' || (l.result === 'look' && !l.seen))
    .map((l) => l.n)
}

export async function checksOpen(tx: Tx, rights: Rights, sub: Subscription, now: Date) {
  return (await openLines(tx, rights, sub, now)).length > 0
}

async function readable(db: Database, rights: Rights, id: string) {
  if (rights.audience !== 'backoffice' || rights.staffRoles.length === 0) return false
  return (await authorize(db, rights, 'subscription.read', { kind: 'subscription', id })).allowed
}

const roleReadsFiles = (rights: Rights) =>
  rights.audience === 'backoffice' &&
  rights.staffRoles.some((role) => STAFF_RIGHTS[role].includes('file.read'))

async function hasCurrentFile(db: Database, holderId: string | null) {
  if (!holderId) return false
  const [file] = await db
    .select({ id: t.investorFile.id })
    .from(t.investorFile)
    .where(and(eq(t.investorFile.holderId, holderId), eq(t.investorFile.isCurrent, 'yes')))
  return file !== undefined
}

/** The params a line reads from the holder's file, for a session that reads it only. */
const FILE_PARAMS: Record<number, readonly string[]> = {
  9: ['iban', 'documentId', 'ribHolder', 'ribIban'],
  10: ['band', 'base'],
  11: ['band', 'base'],
  ...INSTITUTIONAL_FILE_PARAMS,
}

/** The month of an instant in Paris, `YYYY-MM`. */
export const monthOf = (at: Date) =>
  at.toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' }).slice(0, 7)

/**
 * GET checks: the fourteen lines of a retail order, or BO-22's seven of an institutional one
 * (#721 point 29), for the back office's staff only.
 */
export async function getChecks(
  db: Database,
  rights: Rights,
  id: string,
  now = new Date(),
): Promise<Outcome<{ lines: CheckLine[] }>> {
  if (!(await readable(db, rights, id))) return notFound()
  const [sub] = await db.select().from(t.subscription).where(eq(t.subscription.id, id))
  if (!sub) return notFound()
  // An LP team's order has no class until its entity is chosen (INV-60): nothing to check yet.
  if (sub.channel === 'institutional' && !sub.shareClassId)
    return invalid({ shareClass: 'not_chosen' })
  const unread = COMPLIANCE_ONLY_BLOCKS.filter((kind) => !readsBlock(rights, kind))
  const lines = await seenOf(db, rights, sub, await computeLines(db, sub, now, unread))
  if (await readsFile(db, rights, sub.holderId)) return ok({ lines })
  // With no current file, the role decides, as the entity record does (`file.read` among its
  // staff rights; `docs/adr/2026-12-15-entity-record-reads.md`).
  if (!(await hasCurrentFile(db, sub.holderId)) && roleReadsFiles(rights)) return ok({ lines })
  // Lines 9 to 11 and 15 to 17 read the holder's file: whoever does not read it (sales, the
  // administrator) reads the result and the amount, not the account, its piece, the band nor its
  // bounds, the category retained, the signature rule, the origins nor the payer.
  return ok({
    lines: lines.map((l) => {
      const hidden = FILE_PARAMS[l.n]
      if (!hidden) return l
      const code = INSTITUTIONAL_FILE_CODES[l.n]
      return {
        ...l,
        ...(code ? { code: code(l.result) } : {}),
        params: Object.fromEntries(Object.entries(l.params).filter(([k]) => !hidden.includes(k))),
      }
    }),
  })
}

/**
 * « Marquer comme vu » (BO-21): the middle office ticks a line to look at, with an optional
 * comment, while the order waits for its check. Seen again, the latest « vu » stands.
 */
export async function seeCheck(
  db: Database,
  w: Writer,
  id: string,
  n: number,
  comment: string | null,
): Promise<Outcome<CheckLine>> {
  if (!(await readable(db, w.rights, id))) return notFound()
  const may = await authorize(db, w.rights, 'subscription.check', { kind: 'subscription', id })
  if (!may.allowed) return notFound()
  const text = comment?.trim() || null
  if (text && text.length > REASON_MAX) return invalid({ comment: 'too_long' })
  return atomically(db, async (tx) => {
    const [sub] = await tx
      .select()
      .from(t.subscription)
      .where(eq(t.subscription.id, id))
      .for('update')
    if (!sub) return notFound()
    // The decision step: BO-21's check of a retail order, BO-22's acceptance of an LP's.
    if (sub.status !== (sub.channel === 'institutional' ? 'signed' : 'under_review'))
      return wrongStatus(sub.status)
    const computed = (await computeLines(tx, sub, w.now)).find((l) => l.n === n)
    if (!computed) return invalid({ line: 'unknown' })
    if (computed.result !== 'look') return invalid({ line: 'not_to_look_at' })
    await record(tx, w, {
      subjectType: 'subscription',
      subjectId: id,
      holderId: sub.holderId,
      action: CHECK_SEEN,
      after: { line: n, comment: text, basis: lineBasis(computed, await orderBasis(tx, sub)) },
      staffOnly: true,
    })
    const [seen] = await seenOf(tx, w.rights, sub, [computed])
    if (!seen?.seen) throw new Refused(invalid({ line: 'not_seen' }))
    return ok(seen)
  })
}

/**
 * Every line to look at marked seen, as the middle office does one by one: for the demo's
 * checkpoints and the tests, which check an order through the same services as the screen.
 */
export async function seeAll(db: Database, w: Writer, id: string): Promise<Outcome<null>> {
  const read = await getChecks(db, w.rights, id, w.now)
  if (!read.ok) return read
  for (const l of read.value.lines) {
    if (l.result !== 'look' || l.seen) continue
    const seen = await seeCheck(db, w, id, l.n, null)
    if (!seen.ok) return seen
  }
  return ok(null)
}
