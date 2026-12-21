import { countryOf } from '@1vest/places'
import { and, eq } from 'drizzle-orm'
import { authorize } from '../access/authorize'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { isDay, parisDay } from '../files/fields'
import { atomically, forbidden, invalid, notFound, type Outcome, ok, wrongStatus } from '../outcome'
import { staffUsers } from '../subscriptions/people'
import { notify, record, type Tx, type Writer } from '../write'
import { currentFile, type FileOf, reach, TEXT_MAX } from './entity-file'
import { entityPersons, identityLocked, personsOnFile } from './entity-persons'
import { TEAM_OPEN } from './entity-update'
import {
  closeIfLast,
  decide,
  FIELDS_OF,
  openOn,
  openReportTask,
  PERSON_FIELDS,
  PERSON_INFOS,
  type PersonCorrection,
  type PersonField,
  type PersonInfo,
  piecesFor,
  REGISTRY_CORRECTED,
  REGISTRY_REPORTED,
  type RegistryReport,
  type Retained,
  registryReportsOf,
  reportIdOf,
  VALUE_MAX,
} from './registry-reports'

/**
 * « Signaler une erreur » on a person's card (INV-64, (suite) v31 10 c, #1095), and
 * « Corriger à la main » on it in BO-42 (D3 v221 `BO-42-signalement-personne-etats`). The report
 * is a report of the file as INV-62's (the same timeline row, task and gestures), naming the
 * person and the information; the card keeps its value until 1vest answers. A correction sets
 * the field on this file's card, with what it read before (`file_person.identity.retained`);
 * « La pièce fait foi » is `retainRegistry`, « Demander une pièce » is `requestFileInfo` with the
 * report.
 */

/**
 * `POST /v1/investor/subscriptions/{id}/entity-file/people/{personId}/report`: a member who may
 * fill reports what is wrong on one of the entity's people, while the file is the team's; only a
 * card the team cannot type over (read on a piece, or the register's), as its button.
 */
export async function reportPersonError(
  db: Database,
  w: Writer,
  of: FileOf,
  personId: unknown,
  input: { info?: unknown; field?: unknown; text?: unknown },
): Promise<Outcome<null>> {
  const reached = await reach(db, w.rights, of)
  if (!reached.ok) return reached
  const { holderId } = reached.value
  const known = await currentFile(db, holderId)
  if (!known) return notFound()
  const fill = await authorize(db, w.rights, 'file.fill', { kind: 'investor_file', id: known.id })
  if (!fill.allowed) return forbidden()
  if (typeof personId !== 'string') return notFound()
  const { persons } = await entityPersons(db, holderId, w.now)
  const person = persons.find((p) => p.personId === personId.toLowerCase())
  if (!person) return notFound()
  const refused: Record<string, string> = {}
  const info = (PERSON_INFOS as readonly unknown[]).includes(input.info)
    ? (input.info as PersonInfo)
    : null
  if (!info) refused.info = input.info === undefined ? 'required' : 'unknown_choice'
  // The data named (#1134, D1 (suite) v47): required for « Identité » and « Pièce d'identité ».
  const field =
    input.field === undefined || input.field === null
      ? null
      : (PERSON_FIELDS as readonly unknown[]).includes(input.field)
        ? (input.field as PersonField)
        : undefined
  // No second question for « Fonction » and « Autre » (v47).
  if (
    field === undefined ||
    (info &&
      field &&
      (!['identity', 'document'].includes(info) || !FIELDS_OF[info].includes(field)))
  )
    refused.field = 'unknown_choice'
  // « Quelle donnée ? » once « Identité » or « Pièce d'identité » is picked (D1 (suite) v47).
  else if (!field && (info === 'identity' || info === 'document')) refused.field = 'required'
  const text = typeof input.text === 'string' ? input.text.trim() : ''
  if (!text) refused.text = 'required'
  else if (text.length > TEXT_MAX) refused.text = 'too_long'
  if (Object.keys(refused).length > 0) return invalid(refused)
  return atomically(db, async (tx) => {
    const [file] = await tx
      .select()
      .from(t.investorFile)
      .where(eq(t.investorFile.id, known.id))
      .for('update')
    if (file?.isCurrent !== 'yes') return notFound()
    if (!TEAM_OPEN.includes(file.status)) return wrongStatus(file.status)
    // A card the team types is corrected by the team (D1 decision, point 10).
    const seen = (await personsOnFile(tx, file.id, [person.personId])).get(person.personId)
    if (!seen || !identityLocked(seen)) return invalid({ personId: 'typed_card' })
    // The timeline names the person and the information; what is right is the reason.
    await record(tx, w, {
      subjectType: 'investor_file',
      subjectId: file.id,
      holderId,
      action: REGISTRY_REPORTED,
      after: { lines: [], person: { id: person.personId, info, field } },
      reason: text,
    })
    await openReportTask(tx, w, file.id)
    await notify(tx, w, await staffUsers(tx, 'compliance'), {
      code: 'TASK',
      subjectType: 'investor_file',
      subjectId: file.id,
      target: `/conformite/entites/${file.id}`,
    })
    return ok(null)
  })
}

/** A field's value as a correction keeps it, or the refusal's code. */
function correctedValue(
  field: PersonField,
  raw: unknown,
  today: string,
): string | { error: string } {
  if (typeof raw !== 'string' || !raw.trim()) return { error: 'required' }
  const v = raw.trim()
  // The bounds of a reading of the piece (`savePersonIdentity`): a place of 100 characters, a
  // birth date before today.
  if (v.length > (field === 'birth_place' ? 100 : VALUE_MAX)) return { error: 'too_long' }
  if (field === 'birth_date' || field === 'id_expires_on') {
    if (!isDay(v)) return { error: 'invalid' }
    if (field === 'birth_date' && v >= today) return { error: 'future' }
  }
  if ((field === 'birth_country' || field === 'nationality') && !countryOf(v.toUpperCase()))
    return { error: 'invalid' }
  return field === 'birth_country' || field === 'nationality' ? v.toUpperCase() : v
}

/**
 * `POST /v1/backoffice/files/{id}/actions/correct_person_report {reportId, field, value,
 * documentId}` (« Corriger à la main », D3 v221 state 3): one field of the information the team
 * named (any field for « Autre »; the named one when the team named it), on the person's piece
 * written on the card or an accepted piece of the file that is no other person's. The value
 * replaces the card's on this file; the piece is unchanged.
 */
export async function correctPersonReport(
  db: Database,
  w: Writer,
  fileId: string,
  input: { reportId?: unknown; field?: unknown; value?: unknown; documentId?: unknown },
): Promise<Outcome<RegistryReport>> {
  const refusal = await decide(db, w, fileId)
  if (refusal) return refusal
  const reportId = reportIdOf(input.reportId)
  if (!reportId) return invalid({ reportId: 'required' })
  return atomically(db, async (tx) => {
    const found = await openOn(tx, fileId, reportId)
    if (!found.ok) return found
    const { file, report } = found.value
    if (!report.person) return invalid({ reportId: 'not_person' })
    const refused: Record<string, string> = {}
    const field = (PERSON_FIELDS as readonly unknown[]).includes(input.field)
      ? (input.field as PersonField)
      : null
    const allowed = report.person.field
      ? [report.person.field]
      : (FIELDS_OF[report.person.info] as readonly PersonField[])
    if (!field || !allowed.includes(field))
      refused.field = input.field === undefined ? 'required' : 'unknown_choice'
    const value = field ? correctedValue(field, input.value, parisDay(w.now)) : null
    if (value && typeof value === 'object') refused.value = value.error
    const documentId = reportIdOf(input.documentId)
    if (!documentId) refused.documentId = 'required'
    if (Object.keys(refused).length > 0 || !field || typeof value !== 'string' || !documentId)
      return invalid(refused)
    const seen = (await personsOnFile(tx, file.id, [report.person.id])).get(report.person.id)
    if (!seen) return notFound()
    const doc = seen.idDocument
    if ((field === 'id_number' || field === 'id_expires_on') && !doc)
      return invalid({ field: 'no_piece' })
    // « Sur quelle pièce »: the person's piece written on the card, or a piece of the file accepted
    // that is no other person's.
    const pieces = [
      ...(doc ? [doc.documentId, doc.backDocumentId].filter((d): d is string => !!d) : []),
      ...(await piecesFor(tx, file.id, file.holderId, report)),
    ]
    if (!pieces.includes(documentId)) return invalid({ documentId: 'unknown' })
    // The function as the card shows it: the register's office first (as the card's meta).
    const office =
      field === 'entity_function'
        ? ((await entityPersons(tx, file.holderId, w.now)).persons.find(
            (p) => p.personId === report.person?.id,
          )?.office ?? null)
        : null
    const before = {
      last_name: seen.lastName,
      first_names: seen.firstNames,
      birth_date: seen.birthDate,
      birth_place: seen.birthPlace,
      birth_country: seen.birthCountry,
      nationality: seen.nationalities.join(', ') || null,
      id_number: doc?.number ?? null,
      id_expires_on: doc?.expiresOn ?? null,
      entity_function: office ?? seen.entityFunction,
    }[field]
    const [own] = await tx
      .select()
      .from(t.filePerson)
      .where(
        and(eq(t.filePerson.investorFileId, file.id), eq(t.filePerson.personId, report.person.id)),
      )
    const KEY: Partial<Record<PersonField, string>> = {
      last_name: 'lastName',
      first_names: 'firstNames',
      birth_date: 'birthDate',
      birth_place: 'birthPlace',
      birth_country: 'birthCountry',
    }
    const key = KEY[field]
    const kept: Retained = { value, before }
    // A nationality corrected comes first; the person's others stay (as a reading writes them).
    const nationalities = [value, ...seen.nationalities.filter((n) => n !== value)]
    const identity = {
      ...(own?.identity ?? {}),
      ...(key ? { [key]: value } : field === 'nationality' ? { nationalities } : {}),
      retained: { ...(own?.identity?.retained ?? {}), [field]: kept },
    }
    const values = {
      identity,
      ...(field === 'entity_function' ? { entityFunction: value } : {}),
      ...(field === 'id_number' || field === 'id_expires_on'
        ? {
            idDocument: {
              ...(doc as NonNullable<typeof doc>),
              ...(field === 'id_number' ? { number: value } : { expiresOn: value }),
            },
          }
        : {}),
    }
    if (own)
      await tx
        .update(t.filePerson)
        .set({ ...values, updatedAt: w.now })
        .where(eq(t.filePerson.id, own.id))
    else
      await tx
        .insert(t.filePerson)
        .values({ investorFileId: file.id, personId: report.person.id, ...values })
    const correction: PersonCorrection = { field, documentId }
    await record(tx, w, {
      subjectType: 'investor_file',
      subjectId: file.id,
      holderId: file.holderId,
      action: REGISTRY_CORRECTED,
      after: { reportId, person: correction },
    })
    await closeIfLast(tx, w, file.id)
    const after = (await registryReportsOf(tx, file.id)).find((r) => r.id === reportId)
    return ok(after as RegistryReport)
  })
}

/** What the team reads of a report on a card ((suite) v33 `PersonnesSignalementReponse`). */
export type PersonReportView = {
  id: string
  state: 'reported' | 'corrected' | 'piece_requested' | 'kept'
  /** When the team reported (« Erreur signalée le … »). */
  at: Date
  /** When 1vest answered: the correction, the value kept, or the piece asked. */
  answeredAt: Date | null
  info: PersonInfo
  field: PersonField | null
  /** Who reported, by name (« par Paul Estève »). */
  by: string | null
  text: string
  /**
   * « Corrigé par 1vest le … »: the field, the value retained, the piece's title and whether it
   * is the identity document written on the card (« d'après la carte nationale d'identité n° … »).
   */
  correction: {
    field: PersonField
    value: string
    document: { title: string | null; onCard: boolean }
  } | null
  /** « Valeur gardée par 1vest le … » and the answer. */
  answer: string | null
  /** « Laissé non renseigné par 1vest le … » instead (D3 v225 4): the card held nothing. */
  leftEmpty: boolean
  /**
   * « Pièce demandée le … »: the request, which INV-61's thread lists too, the item it asks (the
   * need block's sentence) and whether a piece was given on it since (the card then shows it).
   */
  request: { id: string; kind: string | null; subject: string; given: boolean } | null
  /**
   * The line at the bottom of the card: while the report is open; once answered, until the
   * section « Personnes » is next sent for review. A correction keeps its mark on the field.
   */
  shown: boolean
}

/**
 * The persons whose piece 1vest asked from a report still open on the file: on a file given
 * back to the team (`info_requested`), only their cards take a piece and its reading.
 */
export async function piecesAskedOn(db: Database | Tx, fileId: string): Promise<Set<string>> {
  const out = new Set<string>()
  for (const r of await registryReportsOf(db, fileId))
    if (r.person && r.state === 'open' && r.request) out.add(r.person.id)
  return out
}

/**
 * The reports on the entity's people, by person, oldest first: the open ones of the current
 * file, and the answered ones still read (a correction's mark, a line not yet sent past).
 */
export async function personReportsOf(
  db: Database,
  holderId: string,
  fileId: string,
  peopleSentAt: Date | null,
): Promise<Map<string, PersonReportView[]>> {
  const out = new Map<string, PersonReportView[]>()
  // The pieces written on the current file's cards, by person.
  const onCards = new Map<string, string[]>()
  for (const own of await db
    .select({ personId: t.filePerson.personId, doc: t.filePerson.idDocument })
    .from(t.filePerson)
    .where(eq(t.filePerson.investorFileId, fileId)))
    if (own.doc)
      onCards.set(
        own.personId,
        [own.doc.documentId, own.doc.backDocumentId].filter((d): d is string => !!d),
      )
  const files = await db
    .select({ id: t.investorFile.id })
    .from(t.investorFile)
    .where(eq(t.investorFile.holderId, holderId))
  for (const f of files) {
    for (const r of await registryReportsOf(db, f.id)) {
      if (!r.person) continue
      const answeredAt = r.closed?.at ?? r.request?.at ?? null
      // Another file's open report is not this file's; its correction marks that file's card.
      if (f.id !== fileId && (!r.closed || r.state === 'corrected')) continue
      const shown = !r.closed || !peopleSentAt || peopleSentAt < r.closed.at
      const state = r.closed
        ? r.state === 'corrected'
          ? 'corrected'
          : 'kept'
        : r.request
          ? 'piece_requested'
          : 'reported'
      if (state === 'kept' && !shown) continue
      // A newer reading of the person's piece replaced the value retained: nothing left to read.
      if (state === 'corrected' && !r.personCorrection?.value) continue
      const view: PersonReportView = {
        id: r.id,
        state,
        at: r.at,
        answeredAt: state === 'reported' ? null : answeredAt,
        info: r.person.info,
        field: r.person.field ?? r.personCorrection?.field ?? null,
        by: r.by.name,
        text: r.text,
        correction: r.personCorrection?.value
          ? {
              field: r.personCorrection.field,
              value: r.personCorrection.value,
              document: {
                title: r.personCorrection.documentTitle,
                onCard: (onCards.get(r.person.id) ?? []).includes(r.personCorrection.documentId),
              },
            }
          : null,
        answer: r.answer,
        leftEmpty: r.leftEmpty,
        request:
          state === 'piece_requested' && r.request
            ? {
                id: r.request.id,
                kind: r.request.requirementKind,
                subject: r.request.subject,
                given: r.request.given,
              }
            : null,
        shown,
      }
      out.set(r.person.id, [...(out.get(r.person.id) ?? []), view])
    }
  }
  return out
}
