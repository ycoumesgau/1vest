import { and, eq as eqCol, inArray } from 'drizzle-orm'
import { holderScope, type Rights } from '../access/authorize'
import { partnerCategoryOf, staffCategoryOf } from '../account/categories'
import type { Executor } from '../auth/signIn'
import * as t from '../db/schema'

type Row = { code: string; subjectType: string | null; subjectId: string | null }

/**
 * What PAR-11 writes on an adviser's line (D2 v144), and BO-10 on a staff member's (D3 v238): its
 * category, the client, the fund.
 */
export type NotificationLabel = {
  group: string | null
  client: string | null
  fund: string | null
}

const unique = (values: (string | null | undefined)[]) => [
  ...new Set(values.filter((v): v is string => typeof v === 'string')),
]

/**
 * PAR-11's lines name the client and the fund (« Parts émises pour Florent Vételay, 1vest
 * Capital Europe 3 »): read once for a page, from what each notification is about. A client
 * is named only while the adviser may read them (`holderScope`): a client who left the firm is no
 * longer named. A fund is named as published. An investor's lines get no label: INV-11 writes
 * each code's sentence alone.
 */
export async function notificationLabels(
  db: Executor,
  rights: Rights,
  rows: readonly Row[],
): Promise<(row: Row) => NotificationLabel> {
  const none = { client: null, fund: null }
  if (rights.audience === 'investor' || rows.length === 0) {
    return (row) => ({ group: groupOf(rights, row.code), ...none })
  }
  const of = (type: string) =>
    unique(rows.filter((r) => r.subjectType === type).map((r) => r.subjectId))
  const pick = async <K extends string>(
    ids: string[],
    read: (ids: string[]) => Promise<({ id: string } & Record<K, string | null>)[]>,
  ) => (ids.length === 0 ? [] : await read(ids))

  const payments = await pick(of('payment'), (ids) =>
    db
      .select({ id: t.payment.id, subscriptionId: t.payment.subscriptionId })
      .from(t.payment)
      .where(inArray(t.payment.id, ids)),
  )
  const requests = await pick(of('request'), (ids) =>
    db
      .select({
        id: t.request.id,
        subscriptionId: t.request.subscriptionId,
        investorFileId: t.request.investorFileId,
      })
      .from(t.request)
      .where(inArray(t.request.id, ids)),
  )
  const requirements = await pick(of('requirement'), (ids) =>
    db
      .select({
        id: t.requirement.id,
        subscriptionId: t.requirement.subscriptionId,
        investorFileId: t.requirement.investorFileId,
      })
      .from(t.requirement)
      .where(inArray(t.requirement.id, ids)),
  )
  const documents = await pick(of('document'), (ids) =>
    db
      .select({ id: t.document.id, holderId: t.document.holderId, fundId: t.document.fundId })
      .from(t.document)
      .where(inArray(t.document.id, ids)),
  )
  const introductions = await pick(of('adviser_introduction'), (ids) =>
    db
      .select({ id: t.adviserIntroduction.id, holderId: t.adviserIntroduction.holderId })
      .from(t.adviserIntroduction)
      .where(inArray(t.adviserIntroduction.id, ids)),
  )
  const subscriptionIds = unique([
    ...of('subscription'),
    ...payments.map((p) => p.subscriptionId),
    ...requests.map((r) => r.subscriptionId),
    ...requirements.map((r) => r.subscriptionId),
  ])
  const subscriptions = await pick(subscriptionIds, (ids) =>
    db
      .select({
        id: t.subscription.id,
        holderId: t.subscription.holderId,
        fundId: t.subscription.fundId,
      })
      .from(t.subscription)
      .where(inArray(t.subscription.id, ids)),
  )
  const fileIds = unique([
    ...of('investor_file'),
    ...requests.map((r) => r.investorFileId),
    ...requirements.map((r) => r.investorFileId),
  ])
  const files = await pick(fileIds, (ids) =>
    db
      .select({ id: t.investorFile.id, holderId: t.investorFile.holderId })
      .from(t.investorFile)
      .where(inArray(t.investorFile.id, ids)),
  )
  const holderIds = unique([
    ...of('holder'),
    ...subscriptions.map((s) => s.holderId),
    ...files.map((f) => f.holderId),
    ...documents.map((d) => d.holderId),
    ...introductions.map((i) => i.holderId),
  ])
  // Only the clients the adviser reads now are named.
  const holders = new Map(
    (
      await pick(holderIds, (ids) =>
        db
          .select({
            id: t.holder.id,
            first: t.person.firstNames,
            last: t.person.lastName,
            legal: t.organisation.legalName,
          })
          .from(t.holder)
          .leftJoin(t.person, eqCol(t.person.id, t.holder.personId))
          .leftJoin(t.organisation, eqCol(t.organisation.id, t.holder.organisationId))
          .where(and(inArray(t.holder.id, ids), holderScope(rights))),
      )
    ).map((h) => [h.id, h.legal ?? ([h.first, h.last].filter(Boolean).join(' ') || null)]),
  )
  const fundIds = unique([...subscriptions.map((s) => s.fundId), ...documents.map((d) => d.fundId)])
  const funds = new Map(
    (
      await pick(fundIds, (ids) =>
        db.select({ id: t.fund.id, name: t.fund.name }).from(t.fund).where(inArray(t.fund.id, ids)),
      )
    ).map((f) => [f.id, f.name]),
  )
  const byId = <T extends { id: string }>(list: T[]) => new Map(list.map((x) => [x.id, x]))
  const sub = byId(subscriptions)
  const file = byId(files)
  const payment = byId(payments)
  const request = byId(requests)
  const requirement = byId(requirements)
  const document = byId(documents)
  const introduction = byId(introductions)

  const where = (row: Row): { holderId?: string | null; fundId?: string | null } => {
    const ofSub = (id: string | null | undefined) => (id ? sub.get(id) : undefined)
    const ofFile = (id: string | null | undefined) => (id ? file.get(id) : undefined)
    const via = (link?: { subscriptionId: string | null; investorFileId: string | null }) =>
      ofSub(link?.subscriptionId) ?? { holderId: ofFile(link?.investorFileId)?.holderId }
    if (!row.subjectId) return {}
    const subjectId = row.subjectId
    switch (row.subjectType) {
      case 'subscription':
        return ofSub(subjectId) ?? {}
      case 'payment':
        return ofSub(payment.get(subjectId)?.subscriptionId) ?? {}
      case 'request':
        return via(request.get(subjectId))
      case 'requirement':
        return via(requirement.get(subjectId))
      case 'investor_file':
        return { holderId: ofFile(subjectId)?.holderId }
      case 'holder':
        return { holderId: subjectId }
      case 'document':
        return document.get(subjectId) ?? {}
      case 'adviser_introduction':
        return { holderId: introduction.get(subjectId)?.holderId }
      default:
        return {}
    }
  }
  return (row) => {
    const at = where(row)
    return {
      group: groupOf(rights, row.code),
      client: (at.holderId && holders.get(at.holderId)) || null,
      fund: (at.fundId && funds.get(at.fundId)) || null,
    }
  }
}

/** PAR-11's category for an adviser, BO-10's for a staff member (D3 v238); none for an investor. */
const groupOf = (rights: Rights, code: string) =>
  rights.audience === 'partner'
    ? partnerCategoryOf(code)
    : rights.audience === 'backoffice'
      ? staffCategoryOf(code)
      : null
