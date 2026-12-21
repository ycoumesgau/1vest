import { and, desc, eq, gte, inArray, isNotNull, isNull, max, ne, or } from 'drizzle-orm'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { openTask, record, type Tx, type Writer } from '../write'
import { namesakeOf } from './namesakes'

/**
 * The screening provider is pluggable (foundations 8.2). A run screens the file's person or
 * organisation and its beneficial owners (declared or confirmed), one run each, and stores the
 * possible matches; a hit is never a decision: it waits for a compliance user to clear or
 * confirm it.
 */
export type ScreeningSubject = {
  kind: 'person' | 'organisation'
  id: string
  name: string
  birthDate?: string | null
}
export type ScreeningMatch = {
  providerEntityId: string
  name: string
  scoreBp: number
  topics: string[]
  /** What the list says of the entity (birth, nationality, position), for compliance to compare. */
  details?: Record<string, unknown>
}
export type ScreeningProvider = {
  name: string
  /** Fixed answers of the demonstration, with no outside call (BO-44 « Simulé »). */
  simulated?: boolean
  /** How long one query may take, when the provider cuts it sooner than `PROVIDER_TIMEOUT_MS`. */
  timeoutMs?: number
  match(subject: ScreeningSubject): Promise<ScreeningMatch[]>
  /** A live provider's ceilings as they stand now (BO-44, D3 v187 `BO-44-direct-etats`). */
  limits?(): Promise<ScreeningLimits>
  /**
   * When the lists the provider answers against were built (BO-44 « contre les listes du … »,
   * #808), read outside any transaction; null when it cannot say.
   */
  listsAsOf?(): Promise<Date | null>
}

/**
 * Where the live provider's ceilings stand: when the day's ceiling for every account was reached
 * (null while it is not), whether the calling account spent its own day's share, and whether the
 * total is spent.
 */
export type ScreeningLimits = {
  dailyReachedAt: Date | null
  mineReached: boolean
  totalReached: boolean
}

/** How long a provider may take to answer one subject (BO-44: « pas de réponse en 30 secondes »). */
export const PROVIDER_TIMEOUT_MS = 30_000

/** A file's subjects changed between the answers asked outside and the transaction. */
export class SubjectsChanged extends Error {
  constructor() {
    super('screening subjects changed')
  }
}

/** The provider did not answer, or answered with an error: nothing was screened. */
export class ScreeningUnavailable extends Error {
  /** `quota`: a ceiling of the live provider was reached, so nothing was sent (`live-screening.ts`). */
  constructor(readonly reason: 'timeout' | 'unavailable' | 'quota') {
    super(`screening provider ${reason}`)
  }
}

/** One subject asked of the provider, within its time; any failure is `ScreeningUnavailable`. */
async function ask(
  provider: ScreeningProvider,
  subject: ScreeningSubject,
  timeoutMs: number,
): Promise<ScreeningMatch[]> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new ScreeningUnavailable('timeout')), timeoutMs)
  })
  try {
    return await Promise.race([provider.match(subject), late])
  } catch (e) {
    throw e instanceof ScreeningUnavailable ? e : new ScreeningUnavailable('unavailable')
  } finally {
    clearTimeout(timer)
  }
}

export { SB_NAMESAKE } from './namesakes'

/**
 * The demonstration's provider: the seeded people were screened against OpenSanctions when they
 * were invented, and none matches; the persona of scenario S-B and journey J1's clients find
 * their invented namesakes (`namesakes.ts`). A live OpenSanctions connector replaces this one
 * behind the same interface.
 */
export const DEMO_PROVIDER: ScreeningProvider = {
  // Its own name, so that its runs and failures are never read as the live provider's.
  name: 'simulated',
  simulated: true,
  match: async (subject) => {
    const namesake = namesakeOf(subject)
    return namesake ? [namesake] : []
  },
}

/** What a run is tied to beyond its file (BO-44's « Déclencheur » column). */
export type ScreeningContext = {
  requestedBy?: string
  subscriptionId?: string
  passId?: string
  sinceDays?: number
  timeoutMs?: number
  /**
   * The provider's answers, asked before the transaction (`askSubjects`), so that a slow
   * provider never holds the file's and the register's locks; asked here only when absent.
   * Given for other subjects than the file's now, the run throws `SubjectsChanged`.
   */
  answers?: { ids: string[]; matches: ScreeningMatch[][]; listsAsOf?: Date | null }
}

/** Who a file screens: its holder, and for an entity its people, in a stable order. */
export async function subjectsOf(
  tx: Tx | Database,
  w: Writer,
  file: typeof t.investorFile.$inferSelect,
): Promise<(ScreeningSubject & { roles: string[] })[]> {
  const [holder] = await tx
    .select({
      personId: t.holder.personId,
      organisationId: t.holder.organisationId,
      first: t.person.firstNames,
      last: t.person.lastName,
      birthDate: t.person.birthDate,
      legalName: t.organisation.legalName,
    })
    .from(t.holder)
    .leftJoin(t.person, eq(t.person.id, t.holder.personId))
    .leftJoin(t.organisation, eq(t.organisation.id, t.holder.organisationId))
    .where(eq(t.holder.id, file.holderId))
  if (!holder) return []
  return holder.personId
    ? [
        {
          kind: 'person',
          id: holder.personId,
          name: `${holder.first} ${holder.last}`,
          birthDate: holder.birthDate,
          roles: [],
        },
      ]
    : [
        {
          kind: 'organisation',
          id: holder.organisationId as string,
          name: holder.legalName ?? '',
          roles: [],
        },
        ...(await entityPeople(tx, w.now, file, holder.organisationId as string)),
      ]
}

/** One subject screened: who, in which capacity, and the hits raised on them. */
export type ScreenedSubject = ScreeningSubject & { roles: string[]; hitIds: string[] }

/**
 * A run per subject: the holder, and for an entity its people (validated directors, signatories
 * and beneficial owners, and the owners its block declares). The provider is asked for every
 * subject before anything is written: if it fails, nothing is (`ScreeningUnavailable`).
 */
export async function screenFile(
  tx: Tx,
  w: Writer,
  file: typeof t.investorFile.$inferSelect,
  trigger: string,
  provider: ScreeningProvider = DEMO_PROVIDER,
  context: ScreeningContext = {},
): Promise<{ hits: number; subjects: ScreenedSubject[] }> {
  const subjects = await subjectsOf(tx, w, file)
  if (subjects.length === 0) return { hits: 0, subjects: [] }
  const given = context.answers
  // Answers asked before the transaction for other subjects (a link validated or ended between
  // the two reads): never asked again here, under the locks; the caller asks again outside.
  if (given && given.ids.join() !== subjects.map((x) => `${x.kind}:${x.id}`).join()) {
    throw new SubjectsChanged()
  }
  const answers = given
    ? given.matches
    : ASKED in provider
      ? fromAsked(provider as Asked, subjects)
      : await askAll(provider, subjects, context.timeoutMs)
  // When the lists answered were built (#808): asked outside with the answers. A direct call,
  // under the lock, asks no catalogue: its runs keep no date.
  const listsAsOf = given
    ? (given.listsAsOf ?? null)
    : ASKED in provider
      ? (provider as Asked)[ASKED].listsAsOf
      : null
  let hits = 0
  let known = 0
  const screened: ScreenedSubject[] = []
  for (const [i, subject] of subjects.entries()) {
    const found = answers[i] ?? []
    // An entity already raised on this subject, waiting or decided, is not raised again: a
    // namesake compliance cleared stays cleared at the next order and the next review.
    const seen = found.length
      ? await tx
          .select({ entity: t.screeningHit.providerEntityId })
          .from(t.screeningHit)
          .innerJoin(t.screeningRun, eq(t.screeningRun.id, t.screeningHit.runId))
          .where(
            and(
              eq(t.screeningRun.provider, provider.name),
              subject.kind === 'person'
                ? eq(t.screeningRun.personId, subject.id)
                : eq(t.screeningRun.organisationId, subject.id),
              inArray(
                t.screeningHit.providerEntityId,
                found.map((m) => m.providerEntityId),
              ),
            ),
          )
      : []
    const matches = found.filter((m) => !seen.some((s) => s.entity === m.providerEntityId))
    known += found.length - matches.length
    const [run] = await tx
      .insert(t.screeningRun)
      .values({
        personId: subject.kind === 'person' ? subject.id : null,
        organisationId: subject.kind === 'organisation' ? subject.id : null,
        investorFileId: file.id,
        provider: provider.name,
        trigger,
        ranAt: w.now,
        hitCount: matches.length,
        requestedBy: context.requestedBy ?? null,
        subscriptionId: context.subscriptionId ?? null,
        passId: context.passId ?? null,
        sinceDays: context.sinceDays ?? null,
        listsAsOf,
      })
      .returning({ id: t.screeningRun.id })
    const hitIds: string[] = []
    for (const m of matches) {
      const [hit] = await tx
        .insert(t.screeningHit)
        .values({ runId: run?.id as string, ...m })
        .returning({ id: t.screeningHit.id })
      if (hit) hitIds.push(hit.id)
    }
    screened.push({ ...subject, hitIds })
    hits += matches.length
  }
  await record(tx, w, {
    subjectType: 'investor_file',
    subjectId: file.id,
    holderId: file.holderId,
    action: 'file.screened',
    after: { provider: provider.name, trigger, hits, known, subjects: subjects.length },
    staffOnly: true,
  })
  if (hits > 0) {
    await openTask(tx, w, { kind: 'screening_hit', role: 'compliance', investorFileId: file.id })
  }
  return { hits, subjects: screened }
}

async function askAll(
  provider: ScreeningProvider,
  subjects: ScreeningSubject[],
  timeoutMs = PROVIDER_TIMEOUT_MS,
) {
  const answers: ScreeningMatch[][] = []
  for (const { kind, id, name, birthDate } of subjects) {
    answers.push(await ask(provider, { kind, id, name, birthDate }, timeoutMs))
  }
  return answers
}

/** The subjects of a file and the provider's answers, asked outside any transaction. */
export async function askSubjects(
  db: Tx | Database,
  w: Writer,
  file: typeof t.investorFile.$inferSelect,
  provider: ScreeningProvider = DEMO_PROVIDER,
  timeoutMs?: number,
  /** The subjects already read (`subjectsOf`), to know a file's queries before they are sent. */
  read?: Awaited<ReturnType<typeof subjectsOf>>,
): Promise<{ ids: string[]; matches: ScreeningMatch[][]; listsAsOf: Date | null }> {
  const subjects = read ?? (await subjectsOf(db, w, file))
  const matches = await askAll(provider, subjects, timeoutMs)
  return {
    ids: subjects.map((x) => `${x.kind}:${x.id}`),
    matches,
    listsAsOf: subjects.length > 0 ? ((await provider.listsAsOf?.()) ?? null) : null,
  }
}

/**
 * Subjects an act's transaction met unasked (#807): it rolls back, they are asked outside any
 * transaction, and the act runs again with their answers (`askedOutside`).
 */
export class AnswersNeeded extends Error {
  constructor(readonly subjects: ScreeningSubject[]) {
    super('screening answers needed')
  }
}

const ASKED = Symbol('asked outside')
type Asked = ScreeningProvider & {
  [ASKED]: {
    answers: Map<string, ScreeningMatch[] | ScreeningUnavailable>
    listsAsOf: Date | null
  }
}
const askedKey = (s: ScreeningSubject) => [s.kind, s.id, s.name, s.birthDate ?? ''].join('|')

/** The answers asked outside for these subjects; a failure kept is thrown, as `askAll` would. */
function fromAsked(provider: Asked, subjects: ScreeningSubject[]): ScreeningMatch[][] {
  const kept = subjects.map((s) => provider[ASKED].answers.get(askedKey(s)))
  const failure = kept.find((k) => k instanceof ScreeningUnavailable)
  if (failure instanceof ScreeningUnavailable) throw failure
  const missing = subjects.filter((_, i) => kept[i] === undefined)
  if (missing.length > 0) throw new AnswersNeeded(missing)
  return kept as ScreeningMatch[][]
}

/** The answers kept, then the provider itself for a subject none was kept for. */
function withKept(
  provider: ScreeningProvider,
  answers: Asked[typeof ASKED]['answers'],
): ScreeningProvider {
  return {
    ...provider,
    match: async (subject) => {
      const kept = answers.get(askedKey(subject))
      if (kept instanceof ScreeningUnavailable) throw kept
      return kept ?? provider.match(subject)
    },
  }
}

/**
 * An act that may screen within its transaction (a file sent, an order signed), run so that the
 * provider is never asked under the register's lock (#807): a first run meets its subjects and
 * rolls back (`AnswersNeeded`), after the act's checks that come before its screening, so an
 * act refused by them asks nothing;
 * they are asked outside, and the act runs again with their answers, asked again if its people
 * changed in between, three times at most, then within the last run. A provider that fails is not asked further: the act's run keeps the
 * failure (`screen`), and the act goes on, as before.
 */
export async function askedOutside<T>(
  provider: ScreeningProvider,
  act: (asked: ScreeningProvider) => Promise<T>,
  timeoutMs = PROVIDER_TIMEOUT_MS,
): Promise<T> {
  const kept: Asked[typeof ASKED] = { answers: new Map(), listsAsOf: null }
  const { answers } = kept
  let listsRead = false
  const asked: Asked = {
    ...provider,
    match: () => Promise.reject(new Error('asked outside the transaction only')),
    [ASKED]: kept,
  }
  for (let attempt = 1; ; attempt++) {
    try {
      return await act(asked)
    } catch (e) {
      if (!(e instanceof AnswersNeeded)) throw e
      // People who keep changing: the last run asks its newcomers within its transaction, as
      // before #807, so the act still goes (« Le dépôt passe, la validation attend »).
      if (attempt > 3) return act(withKept(provider, answers))
      for (const subject of e.subjects) {
        try {
          answers.set(askedKey(subject), await ask(provider, subject, timeoutMs))
        } catch (failure) {
          if (!(failure instanceof ScreeningUnavailable)) throw failure
          answers.set(askedKey(subject), failure)
          break
        }
      }
      // When the lists were built, read once per act, beside answers that came (#808).
      const answered = [...answers.values()].some((a) => !(a instanceof ScreeningUnavailable))
      if (!listsRead && answered) {
        listsRead = true
        kept.listsAsOf = (await provider.listsAsOf?.()) ?? null
      }
    }
  }
}

/**
 * A file screened within the act that calls for it (a file sent, an order signed); the number of
 * new hits. A provider that does not answer never stops that act: the failure is kept, as BO-44
 * shows it, nothing is screened, and the file cannot be approved until a screening runs
 * (`approveFile`), from « Relancer un criblage » or the night's pass.
 */
export async function screen(
  tx: Tx,
  w: Writer,
  file: typeof t.investorFile.$inferSelect,
  trigger: string,
  provider: ScreeningProvider = DEMO_PROVIDER,
  context: ScreeningContext = {},
): Promise<number> {
  try {
    return (await screenFile(tx, w, file, trigger, provider, context)).hits
  } catch (e) {
    if (!(e instanceof ScreeningUnavailable)) throw e
    await tx.insert(t.screeningFailure).values({
      provider: provider.name,
      at: w.now,
      trigger,
      holderId: file.holderId,
      reason: e.reason,
    })
    await record(tx, w, {
      subjectType: 'investor_file',
      subjectId: file.id,
      holderId: file.holderId,
      action: 'file.screening_failed',
      after: { provider: provider.name, trigger, reason: e.reason },
      staffOnly: true,
    })
    return 0
  }
}

/**
 * Why a file owes a screening, if it does: a file is never approved unscreened. BO-41's and
 * BO-42's head say it (« À refaire », D3 v187 `BO-44-direct-etats` state 3), the decision stays
 * closed (state 4), and the night's pass screens it first.
 * - `timeout`, `unavailable`, `quota`: the holder's last screening failed, with nothing screened
 *   on the file since.
 * - `added`: a person became one of the entity's people after the file's last screening (« Une
 *   personne a été ajoutée au dossier le …, après le criblage du … »): `at` is when (the link's
 *   validation, or the block that declared them), `since` the last screening, `people` who.
 *   A change of name is not told: no row keeps when a person's or a company's name changed.
 */
export type OwedScreening = {
  at: Date
  reason: string
  since?: Date
  people?: { personId: string; name: string; roles: string[] }[]
}

export async function owedScreening(
  tx: Tx | Database,
  file: Pick<typeof t.investorFile.$inferSelect, 'id' | 'holderId'>,
  now: Date = new Date(),
): Promise<OwedScreening | null> {
  const [failure] = await tx
    .select({ at: t.screeningFailure.at, reason: t.screeningFailure.reason })
    .from(t.screeningFailure)
    .where(eq(t.screeningFailure.holderId, file.holderId))
    .orderBy(desc(t.screeningFailure.at))
    .limit(1)
  const [run] = await tx
    .select({ at: max(t.screeningRun.ranAt) })
    .from(t.screeningRun)
    .where(eq(t.screeningRun.investorFileId, file.id))
  const last = run?.at ? new Date(run.at) : null
  if (failure && (!last || last < new Date(failure.at))) {
    return { at: new Date(failure.at), reason: failure.reason }
  }
  return last ? addedSince(tx, file, last, now) : null
}

/** The entity's people never screened on its file, which was screened last at `last`. */
async function addedSince(
  tx: Tx | Database,
  file: Pick<typeof t.investorFile.$inferSelect, 'id' | 'holderId'>,
  last: Date,
  now: Date,
): Promise<OwedScreening | null> {
  const [holder] = await tx
    .select({ organisationId: t.holder.organisationId })
    .from(t.holder)
    .where(eq(t.holder.id, file.holderId))
  if (!holder?.organisationId) return null
  const people = await entityPeople(tx, now, file, holder.organisationId)
  if (people.length === 0) return null
  const screened = new Set(
    (
      await tx
        .selectDistinct({ personId: t.screeningRun.personId })
        .from(t.screeningRun)
        .where(and(eq(t.screeningRun.investorFileId, file.id), isNotNull(t.screeningRun.personId)))
    ).map((r) => r.personId),
  )
  const fresh = people.filter((p) => !screened.has(p.id))
  if (fresh.length === 0) return null
  // When each joined: their link's validation, or the declaration that names them.
  const links = await tx
    .select({ personId: t.relationship.fromPersonId, at: t.relationship.validatedAt })
    .from(t.relationship)
    .where(
      and(
        inArray(
          t.relationship.fromPersonId,
          fresh.map((p) => p.id),
        ),
        eq(t.relationship.toOrganisationId, holder.organisationId),
        eq(t.relationship.status, 'validated'),
        inArray(t.relationship.type, [...SCREENED_ROLES]),
      ),
    )
  const [declared] = await tx
    .select({ at: t.fileBlock.createdAt, data: t.fileBlock.data, version: t.fileBlock.version })
    .from(t.fileBlock)
    .where(and(eq(t.fileBlock.investorFileId, file.id), eq(t.fileBlock.kind, 'beneficial_owners')))
    .orderBy(desc(t.fileBlock.version))
    .limit(1)
  const declares = (id: string) =>
    Array.isArray(declared?.data.owners) &&
    (declared.data.owners as unknown[]).some(
      (o) => o && typeof o === 'object' && (o as { personId?: unknown }).personId === id,
    )
  const joinedAt = (id: string) => {
    const times = [
      ...links.filter((l) => l.personId === id && l.at).map((l) => new Date(l.at as Date)),
      // A declaration changed since the file was first declared: a new version of its block.
      ...(declared && declared.version > 1 && declares(id) ? [new Date(declared.at)] : []),
    ]
    return times.length > 0 ? new Date(Math.max(...times.map((d) => d.getTime()))) : null
  }
  // Only who joined after the last screening is « ajoutée après le criblage »; a person who
  // joined before it with no run (the seed's files screen the holder alone) is not new.
  const added = fresh.flatMap((p) => {
    const at = joinedAt(p.id)
    return at && at > last ? [{ ...p, at }] : []
  })
  if (added.length === 0) return null
  const at = new Date(Math.max(...added.map((p) => p.at.getTime())))
  return {
    at,
    reason: 'added',
    since: last,
    people: added.map((p) => ({ personId: p.id, name: p.name, roles: p.roles })),
  }
}

/** Whether the file owes a screening (`owedScreening`). */
export async function screeningOwed(
  tx: Tx,
  file: Pick<typeof t.investorFile.$inferSelect, 'id' | 'holderId'>,
): Promise<boolean> {
  return (await owedScreening(tx, file)) !== null
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** The relationships that make a person one of an entity's people for screening (BO-44 state 2). */
const SCREENED_ROLES = ['legal_representative', 'authorised_signatory', 'beneficial_owner'] as const

/**
 * The graph's links into an entity, directly and through a company that holds it, not rejected
 * nor ended; `tied`, the people they name: the only people a block of the entity's may name.
 */
export async function linksInto(tx: Tx | Database, now: Date, organisationId: string) {
  const today = now.toISOString().slice(0, 10)
  const into = (ids: string[]) =>
    tx
      .select({
        to: t.relationship.toOrganisationId,
        person: t.relationship.fromPersonId,
        organisation: t.relationship.fromOrganisationId,
        type: t.relationship.type,
        status: t.relationship.status,
        endsOn: t.relationship.endsOn,
      })
      .from(t.relationship)
      .where(
        and(
          inArray(t.relationship.toOrganisationId, ids),
          ne(t.relationship.status, 'rejected'),
          or(isNull(t.relationship.endsOn), gte(t.relationship.endsOn, today)),
        ),
      )
  const direct = await into([organisationId])
  const holders = [...new Set(direct.flatMap((r) => (r.organisation ? [r.organisation] : [])))]
  const above = holders.length > 0 ? await into(holders) : []
  const tied = new Set([...direct, ...above].flatMap((r) => (r.person ? [r.person] : [])))
  return { direct, tied }
}

/** An id as the database holds it: a block's or a body's free text is checked before any query. */
export const isUuid = (id: unknown): id is string => typeof id === 'string' && UUID.test(id)

/**
 * An entity's people, screened with it (D3 v172 `BO-44-etats` state 2: « dirigeants, signataires
 * et bénéficiaires effectifs validés »): those compliance validated in the graph as its legal
 * representative, signatory or beneficial owner, whose link has not ended, and the owners the latest
 * version of its block declares. A declared person counts only when the graph ties them to the
 * entity, directly or through a company that holds it: a block's data never puts someone else's
 * person on this file. Each carries the capacities it is screened in.
 */
export async function entityPeople(
  tx: Tx | Database,
  now: Date,
  file: Pick<typeof t.investorFile.$inferSelect, 'id'>,
  organisationId: string,
): Promise<(ScreeningSubject & { roles: string[] })[]> {
  const { direct, tied } = await linksInto(tx, now, organisationId)
  const roles = new Map<string, Set<string>>()
  const add = (person: string, role: string) =>
    roles.set(person, (roles.get(person) ?? new Set()).add(role))
  for (const r of direct) {
    if (
      r.status === 'validated' &&
      r.person &&
      (SCREENED_ROLES as readonly string[]).includes(r.type)
    ) {
      add(r.person, r.type)
    }
  }
  // BO-42 block 2 (#889): a person compliance confirmed as owner, or as controlling the entity by
  // other means, by the latest decision on them (`beneficial_owner_decision`).
  const decided = await tx
    .select({
      person: t.beneficialOwnerDecision.personId,
      decision: t.beneficialOwnerDecision.decision,
    })
    .from(t.beneficialOwnerDecision)
    .where(eq(t.beneficialOwnerDecision.organisationId, organisationId))
    .orderBy(t.beneficialOwnerDecision.seq)
  const latest = new Map(decided.map((d) => [d.person, d.decision]))
  for (const [person, decision] of latest) {
    if (decision === 'confirmed' || decision === 'other_means') add(person, 'beneficial_owner')
  }
  const [declared] = await tx
    .select({ data: t.fileBlock.data })
    .from(t.fileBlock)
    .where(and(eq(t.fileBlock.investorFileId, file.id), eq(t.fileBlock.kind, 'beneficial_owners')))
    .orderBy(desc(t.fileBlock.version))
    .limit(1)
  const owners = Array.isArray(declared?.data.owners) ? (declared.data.owners as unknown[]) : []
  for (const o of owners) {
    const id = o && typeof o === 'object' ? (o as { personId?: unknown }).personId : null
    if (isUuid(id) && tied.has(id)) add(id, 'beneficial_owner')
  }
  const ids = [...roles.keys()]
  if (ids.length === 0) return []
  const people = await tx
    .select({
      id: t.person.id,
      first: t.person.firstNames,
      last: t.person.lastName,
      birthDate: t.person.birthDate,
    })
    .from(t.person)
    .where(inArray(t.person.id, ids))
  return people
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((p) => ({
      kind: 'person',
      id: p.id,
      name: `${p.first} ${p.last}`,
      birthDate: p.birthDate,
      roles: SCREENED_ROLES.filter((r) => roles.get(p.id)?.has(r)),
    }))
}
