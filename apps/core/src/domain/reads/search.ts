import { authorize, type Rights } from '../access/authorize'
import type { Database } from '../db/client'
import { invalid, notFound, ok } from '../outcome'
import { listSubscriptions } from '.'
import { type ClientLine, listClients } from './clients'
import { listStaffFirms } from './firms'
import { listFunds } from './funds'

/**
 * BO-11 « Recherche » (D3 v160 `BO-11-recherche`, `-etats`): one field over persons, entities,
 * client groups, adviser firms, subscriptions (by reference) and funds (by name or ISIN code).
 * Each kind is read by the read its list uses, so a role finds only what it may read; a kind
 * its role does not read is not searched, and the answer says which were.
 */
export const KINDS = ['person', 'entity', 'group', 'firm', 'subscription', 'fund'] as const
export type Kind = (typeof KINDS)[number]
/** At most three lines a kind; past them, « Voir les n … » opens its list. */
export const SHOWN = 3
/** Nothing is searched under two characters (« Saisissez au moins 2 caractères »). */
export const SHORTEST = 2
/** Ten pages of a hundred bound a kind's read (30 holders and 28 orders in the seed). */
const PAGES = 10

const fold = (s: string) =>
  s
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
const collator = new Intl.Collator('fr', { sensitivity: 'base' })

/** A name that starts with the text comes first, then the alphabetical order. */
function byName<T>(items: T[], name: (x: T) => string, wanted: string) {
  const starts = (x: T) => (fold(name(x)).startsWith(wanted) ? 0 : 1)
  return [...items].sort((a, b) => starts(a) - starts(b) || collator.compare(name(a), name(b)))
}

type Group<T> = { kind: Kind; total: number; items: T[] }
const group = <T>(kind: Kind, all: T[]): Group<T> => ({
  kind,
  total: all.length,
  items: all.slice(0, SHOWN),
})

export async function searchOffice(db: Database, rights: Rights, text: string, now = new Date()) {
  if (rights.audience !== 'backoffice') return notFound()
  const q = text.trim().slice(0, 100)
  if (q.length < SHORTEST) return invalid({ q: 'too_short' })
  const wanted = fold(q)
  const searched: Kind[] = []
  const groups: Group<unknown>[] = []

  // Persons and entities: the holders BO-30 lists, read whole (its pages), matched by name as
  // BO-30's `q` matches; a client group, by its own name, from every holder read.
  const holders: ClientLine[] = []
  let readsHolders = false
  let cursor: string | null = null
  for (let page = 0; page < PAGES; page++) {
    const read = await listClients(db, rights, { limit: 100, cursor, now })
    if (!read.ok) break
    readsHolders = true
    holders.push(...read.value.items)
    cursor = read.value.next
    if (!cursor) break
  }
  if (readsHolders) searched.push('person', 'entity', 'group')
  const named = holders.filter((h) => fold(h.name).includes(wanted))
  const people = byName(
    named.filter((h) => h.type === 'person'),
    (h) => h.name,
    wanted,
  ).map((h) => ({
    id: h.id,
    name: h.name,
    clientGroup: h.clientGroup?.name ?? null,
    firm: h.firm?.name ?? null,
    channel: h.channel,
    fileStatus: h.file?.status ?? null,
  }))
  const entities = byName(
    named.filter((h) => h.type === 'legal_entity'),
    (h) => h.name,
    wanted,
  ).map((h) => ({
    id: h.id,
    name: h.name,
    clientGroup: h.clientGroup?.name ?? null,
    fileStatus: h.file?.status ?? null,
  }))
  const groupsById = new Map<string, { id: string; name: string; entities: number }>()
  for (const h of holders) {
    if (!h.clientGroup || !fold(h.clientGroup.name).includes(wanted)) continue
    const known = groupsById.get(h.clientGroup.id)
    if (known) known.entities += h.type === 'legal_entity' ? 1 : 0
    else
      groupsById.set(h.clientGroup.id, {
        id: h.clientGroup.id,
        name: h.clientGroup.name,
        entities: h.type === 'legal_entity' ? 1 : 0,
      })
  }
  const clientGroups = byName([...groupsById.values()], (g) => g.name, wanted)
  groups.push(group('person', people), group('entity', entities), group('group', clientGroups))

  // Firms: BO-50's read, refused to a role that does not read them (compliance).
  const firms = await listStaffFirms(db, rights, now)
  if (firms.ok) {
    searched.push('firm')
    const found = firms.value.filter((f) => fold(f.name).includes(wanted))
    groups.push(
      group(
        'firm',
        byName(found, (f) => f.name, wanted).map((f) => ({
          id: f.id,
          name: f.name,
          city: f.city,
          agreement: f.agreement,
        })),
      ),
    )
  }

  // Subscriptions: by the start of their reference, the newest first (`core`'s order), every
  // page read for the total.
  type Order = {
    id: string
    reference: string
    status: string
    holderName: string | null
    fund: string | null
    classCode: string | null
  }
  const orders: Order[] = []
  let readsOrders = false
  let after: string | null = null
  for (let page = 0; page < PAGES; page++) {
    const read = await listSubscriptions(db, rights, { reference: q, limit: 100, cursor: after })
    if (!read.ok) break
    readsOrders = true
    for (const s of read.value.items) {
      // `Partial` by type only: the back office reads an order whole.
      if (!s.id || !s.reference || !s.status) continue
      orders.push({
        id: s.id,
        reference: s.reference,
        // « Lancée par le client » rather than « Invitation envoyée » (D3 v208, #910).
        status:
          rights.audience === 'backoffice' && s.status === 'invited' && s.startedBy?.by === 'client'
            ? 'lp_started'
            : s.status,
        holderName: s.holderName,
        fund: s.fund ? (s.fund.shortName ?? s.fund.name) : null,
        classCode: s.shareClass?.code ?? null,
      })
    }
    after = read.value.next
    if (!after) break
  }
  if (readsOrders) {
    searched.push('subscription')
    groups.push(group('subscription', orders))
  }

  // Funds: by name, short name, or the ISIN of one of their classes (BO-60's read).
  const funds = await listFunds(db, rights, { open: false, limit: 100 }, now)
  if (funds.ok) {
    searched.push('fund')
    const compact = wanted.replace(/\s+/g, '')
    const found = funds.value.items.flatMap((f) => {
      const byIsin = f.shareClasses.find((c) => c.isin && fold(c.isin).includes(compact))
      const byText =
        fold(f.name).includes(wanted) || (f.shortName ? fold(f.shortName).includes(wanted) : false)
      if (!byIsin && !byText) return []
      return [
        {
          id: f.id,
          name: f.name,
          // The line under it reads as BO-60's: the form, then where the fund stands (D3 v208).
          legalForm: f.legalForm ?? null,
          isEltif: f.isEltif === true,
          institutional: 'institutional' in f ? f.institutional === true : false,
          subscribing: 'subscribing' in f ? f.subscribing === true : false,
          status: f.status,
          isin: byText ? null : { code: byIsin?.code ?? '', isin: byIsin?.isin ?? '' },
        },
      ]
    })
    groups.push(
      group(
        'fund',
        byName(found, (f) => f.name, wanted),
      ),
    )
  }

  // What each line opens is checked here, so that no line leads to a refusal (#897).
  const opens = {
    fund: (await authorize(db, rights, 'fund.manage', { kind: 'house' })).allowed,
  }
  return ok({
    q,
    searched,
    groups: groups.filter((g) => g.total > 0),
    opens,
  })
}

export type SearchAnswer = Extract<Awaited<ReturnType<typeof searchOffice>>, { ok: true }>['value']
