'use server'

import { revalidatePath } from 'next/cache'
import { ID, write } from '@/lib/core'
import { type Done, done } from '@/lib/done'
import {
  NEW_FIELDS,
  type NewField,
  type NewPersonInput,
  PERSON_CARD_KEYS,
  PERSON_FIELDS,
  PERSON_REPORT_DATA,
  PERSON_REPORT_INFOS,
  type PersonCardInput,
  type PersonField,
  type PersonReportField,
  type PersonReportInfo,
} from '@/lib/entity-people'
import { readEntityPeople } from '@/lib/entity-people-read'
import { dossierPath, fileAt } from '@/lib/file-key'
import { readEntityFile } from '@/lib/tunnel'
import type { Refusal } from '../piece-actions'

export type { Done }

/**
 * INV-64's writes (D1 v269 `Personnes`, (suite) v29 point 11), each one call of `core` with the
 * session, which decides again on each. Where a person's piece goes is read again here, by the
 * person's id: the entity's file, its item « Pièces d'identité des personnes », and only for a
 * person whose card may take one. The portal never trusts a place the page would send.
 */

const dossier = (id: string) => revalidatePath(dossierPath(id), 'layout')

type Place = { holderId: string; fileId: string; itemId: string }

async function placeOf(id: string, personId: string, gesture: 'provide' | 'withdraw') {
  if (typeof id !== 'string' || typeof personId !== 'string') return null
  if (!ID.test(id) || !ID.test(personId)) return null
  const [file, people] = await Promise.all([readEntityFile(id), readEntityPeople(id)])
  const card = people?.persons.find((p) => p.id === personId)
  if (!file?.fileId || !people?.itemId || !card?.can[gesture]) return null
  return { holderId: file.holderId, fileId: file.fileId, itemId: people.itemId } satisfies Place
}

/** `core`'s refusal of the bytes (`checkUpload`), the day's cap, else a send cut short. */
function refusalOf(status: number, fields: Record<string, string> | undefined): Refusal {
  if (status === 429) return 'cap'
  const why = fields?.file ?? fields?.mimeType ?? fields?.sizeBytes
  if (why === 'type' || why === 'content' || why === 'not_accepted') return 'type'
  if (why === 'size' || why === 'too_large') return 'size'
  return 'cut'
}

/** Step 1 of a person's piece: `core` names the place in the bucket and signs its upload. */
export async function preparePersonPiece(
  id: string,
  personId: string,
  file: { mimeType: string; sizeBytes: number },
): Promise<{ ok: true; key: string; url: string } | { ok: false; refused: Refusal }> {
  const place = await placeOf(id, personId, 'provide')
  if (!place || typeof file?.mimeType !== 'string' || !Number.isFinite(file.sizeBytes))
    return { ok: false, refused: 'cut' }
  const answer = await write<{ key?: string; url?: string; fields?: Record<string, string> }>(
    'documents/uploads',
    {
      holderId: place.holderId,
      investorFileId: place.fileId,
      mimeType: file.mimeType,
      sizeBytes: file.sizeBytes,
    },
  )
  const { key, url, fields } = answer.body ?? {}
  if ((answer.status === 201 || answer.status === 200) && key && url) return { ok: true, key, url }
  return { ok: false, refused: refusalOf(answer.status, fields) }
}

/** Step 2: the bytes are in the bucket; `core` files them as the person's, on the item. */
export async function filePersonPiece(
  id: string,
  personId: string,
  piece: { key: string; mimeType: string; name: string },
): Promise<{ ok: true; id: string; name: string } | { ok: false; refused: Refusal }> {
  const place = await placeOf(id, personId, 'provide')
  if (!place || typeof piece?.key !== 'string' || typeof piece.mimeType !== 'string')
    return { ok: false, refused: 'cut' }
  const name = typeof piece.name === 'string' ? piece.name.trim().slice(0, 200) : ''
  const answer = await write<{ id?: string; title?: string; fields?: Record<string, string> }>(
    'documents',
    {
      holderId: place.holderId,
      investorFileId: place.fileId,
      requirementId: place.itemId,
      personId,
      key: piece.key,
      category: 'identity_document',
      title: name || 'identity_document',
      mimeType: piece.mimeType,
    },
  )
  dossier(id)
  const filed = answer.body?.id
  if ((answer.status === 201 || answer.status === 200) && filed)
    return { ok: true, id: filed, name: answer.body?.title ?? name }
  return { ok: false, refused: refusalOf(answer.status, answer.body?.fields) }
}

/** What the reading proposes, by field, as `core` keeps them; `count`, how many it gave. */
export type PersonReading =
  | { ok: true; values: Partial<Record<PersonField, string>>; count: number }
  | { ok: false }

/** The piece just filed, read (« Pièce d'abord »): nothing is written until accepted. */
export async function readPersonPiece(
  id: string,
  personId: string,
  documentId: string,
): Promise<PersonReading> {
  if (![id, personId, documentId].every((v) => typeof v === 'string' && ID.test(v)))
    return { ok: false }
  const answer = await write<Record<string, unknown>>(
    fileAt(id)`/people/${personId}/identity-reading`,
    { documentId },
  )
  if (answer.status !== 200) return { ok: false }
  const values: Partial<Record<PersonField, string>> = {}
  for (const k of PERSON_FIELDS) {
    const v = answer.body?.[k]
    if (typeof v === 'string' && v.trim()) values[k] = v
  }
  return { ok: true, values, count: Object.keys(values).length }
}

/** What the team accepted or typed, written on the person's card, with the faces it is read on. */
export async function savePersonPiece(
  id: string,
  personId: string,
  input: Partial<Record<PersonField, string>> & { documentId: string; backDocumentId?: string },
): Promise<Done> {
  if (typeof input !== 'object' || input === null) return { ok: false, status: 400 }
  const body: Record<string, string> = {}
  for (const k of PERSON_FIELDS) {
    const v = input[k]
    if (typeof v === 'string') body[k] = v
  }
  for (const k of ['documentId', 'backDocumentId'] as const) {
    const v = input[k]
    if (typeof v === 'string' && ID.test(v)) body[k] = v
  }
  const answer = await write(fileAt(id)`/people/${personId}/identity`, body)
  dossier(id)
  return done(answer)
}

/**
 * « Enregistrer la fiche », « Enregistrer les changements » ((suite) v31 points 10 and 12): what
 * the team typed on the card. Only the card's own keys go; `core` refuses what a piece or the
 * register gave, and says what is invalid.
 */
export async function savePersonCard(
  id: string,
  personId: string,
  input: PersonCardInput,
): Promise<Done> {
  if (typeof input !== 'object' || input === null) return { ok: false, status: 400 }
  if (typeof personId !== 'string' || !ID.test(personId)) return { ok: false, status: 400 }
  const body: Record<string, unknown> = {}
  for (const k of PERSON_CARD_KEYS) if (Object.hasOwn(input, k)) body[k] = input[k]
  const answer = await write(fileAt(id)`/people/${personId}/card`, body)
  dossier(id)
  return done(answer)
}

/** « Retirer » a file given and not yet written on the card. */
export async function withdrawPersonPiece(
  id: string,
  personId: string,
  documentId: string,
): Promise<Done> {
  if (typeof documentId !== 'string' || !ID.test(documentId)) return { ok: false, status: 400 }
  if (!(await placeOf(id, personId, 'withdraw'))) return { ok: false, status: 404 }
  const answer = await write(fileAt(id)`/people/${personId}/withdraw`, {
    documentId,
  })
  dossier(id)
  return done(answer)
}

/** What « Enregistrer la règle » sends ((suite) v31 point 14). */
export type SignatureRuleInput = {
  kind: 'one_of_n' | 'two_of_n' | 'delegation'
  people: string[]
  limit?: number
  proof:
    | { kind: 'clause'; documentId: string; article: string }
    | { kind: 'delegation'; documentId: string }
}

/**
 * « Enregistrer la règle »: who engages the entity, which signatories, and what proves it, on the
 * entity. Only the rule's own keys go; `core` checks the signatories, the piece and the limit.
 */
export async function saveSignatureRule(id: string, input: SignatureRuleInput): Promise<Done> {
  if (typeof input !== 'object' || input === null) return { ok: false, status: 400 }
  const { kind, people, limit, proof } = input
  if (!Array.isArray(people) || typeof proof !== 'object' || proof === null)
    return { ok: false, status: 400 }
  const body = {
    kind,
    people: people.filter((p) => typeof p === 'string' && ID.test(p)),
    ...(typeof limit === 'number' ? { limit } : {}),
    proof:
      proof.kind === 'clause'
        ? { kind: 'clause', documentId: proof.documentId, article: proof.article }
        : { kind: 'delegation', documentId: proof.documentId },
  }
  const answer = await write(fileAt(id)`/people/rule`, body)
  dossier(id)
  return done(answer)
}

/** « Envoyer pour revue »: the section goes to 1vest; `core` refuses it with its reason. */
export async function sendPeople(id: string): Promise<Done> {
  const answer = await write(fileAt(id)`/sections/people/review`, {})
  dossier(id)
  return done(answer)
}

/**
 * Where the new card's piece goes ((suite) v31 point 9): the entity's current file, for nobody
 * yet, only while the team may add a person. Read again here, never sent by the page.
 */
async function newPlaceOf(id: string) {
  if (typeof id !== 'string' || !ID.test(id)) return null
  const [file, people] = await Promise.all([readEntityFile(id), readEntityPeople(id)])
  if (!file?.fileId || !people?.canAdd) return null
  return { holderId: file.holderId, fileId: file.fileId }
}

/** Step 1 of the new card's piece: `core` names the place in the bucket and signs its upload. */
export async function prepareNewPiece(
  id: string,
  file: { mimeType: string; sizeBytes: number },
): Promise<{ ok: true; key: string; url: string } | { ok: false; refused: Refusal }> {
  const place = await newPlaceOf(id)
  if (!place || typeof file?.mimeType !== 'string' || !Number.isFinite(file.sizeBytes))
    return { ok: false, refused: 'cut' }
  const answer = await write<{ key?: string; url?: string; fields?: Record<string, string> }>(
    'documents/uploads',
    {
      holderId: place.holderId,
      investorFileId: place.fileId,
      mimeType: file.mimeType,
      sizeBytes: file.sizeBytes,
    },
  )
  const { key, url, fields } = answer.body ?? {}
  if ((answer.status === 201 || answer.status === 200) && key && url) return { ok: true, key, url }
  return { ok: false, refused: refusalOf(answer.status, fields) }
}

/** Step 2: the bytes are in the bucket; `core` files them on the file, for nobody yet. */
export async function fileNewPiece(
  id: string,
  piece: { key: string; mimeType: string; name: string },
): Promise<{ ok: true; id: string; name: string } | { ok: false; refused: Refusal }> {
  const place = await newPlaceOf(id)
  if (!place || typeof piece?.key !== 'string' || typeof piece.mimeType !== 'string')
    return { ok: false, refused: 'cut' }
  const name = typeof piece.name === 'string' ? piece.name.trim().slice(0, 200) : ''
  const answer = await write<{ id?: string; title?: string; fields?: Record<string, string> }>(
    'documents',
    {
      holderId: place.holderId,
      investorFileId: place.fileId,
      key: piece.key,
      category: 'identity_document',
      title: name || 'identity_document',
      mimeType: piece.mimeType,
    },
  )
  const filed = answer.body?.id
  if ((answer.status === 201 || answer.status === 200) && filed)
    return { ok: true, id: filed, name: answer.body?.title ?? name }
  return { ok: false, refused: refusalOf(answer.status, answer.body?.fields) }
}

/** What the new card's reading proposes, by field; `count`, how many it gave. */
export type NewReading =
  | { ok: true; values: Partial<Record<NewField, string>>; count: number }
  | { ok: false }

/** The new card's piece just filed, read (9 b): nothing is written until the card is saved. */
export async function readNewPiece(id: string, documentId: string): Promise<NewReading> {
  if (![id, documentId].every((v) => typeof v === 'string' && ID.test(v))) return { ok: false }
  const answer = await write<Record<string, unknown>>(fileAt(id)`/people/new-piece/reading`, {
    documentId,
  })
  if (answer.status !== 200) return { ok: false }
  const values: Partial<Record<NewField, string>> = {}
  for (const k of NEW_FIELDS) {
    const v = answer.body?.[k]
    if (typeof v === 'string' && v.trim()) values[k] = v
  }
  return { ok: true, values, count: Object.keys(values).length }
}

/** The new card's piece taken back (« Retirer », « Remplacer », « Annuler »). */
export async function withdrawNewPiece(id: string, documentId: string): Promise<Done> {
  if (![id, documentId].every((v) => typeof v === 'string' && ID.test(v)))
    return { ok: false, status: 400 }
  const answer = await write(fileAt(id)`/people/new-piece/withdraw`, {
    documentId,
  })
  return done(answer)
}

/** « Enregistrer la fiche » on the new card: `core` checks each part again. */
export async function addPerson(id: string, input: NewPersonInput): Promise<Done> {
  if (typeof id !== 'string' || !ID.test(id)) return { ok: false, status: 400 }
  if (typeof input !== 'object' || input === null) return { ok: false, status: 400 }
  const body: Record<string, unknown> = {
    roles: input.roles,
    civility: input.civility,
    lastName: input.lastName,
    firstNames: input.firstNames,
  }
  for (const k of PERSON_CARD_KEYS)
    if (k !== 'roles' && !Object.hasOwn(body, k) && Object.hasOwn(input, k)) body[k] = input[k]
  if (input.piece && ID.test(input.piece.documentId)) body.piece = input.piece
  const answer = await write(fileAt(id)`/people`, body)
  dossier(id)
  return done(answer)
}

/**
 * « Retirer cette personne » ((suite) v31 point 13), and « Annuler » in its toast (v34 state 3):
 * a card the team added taken off the file, or put back. `core` checks each again.
 */
export async function removePerson(id: string, personId: string): Promise<Done> {
  return membership(id, personId, 'remove')
}

export async function restorePerson(id: string, personId: string): Promise<Done> {
  return membership(id, personId, 'restore')
}

async function membership(id: string, personId: string, move: 'remove' | 'restore') {
  if (![id, personId].every((v) => typeof v === 'string' && ID.test(v)))
    return { ok: false, status: 400 } as const
  const answer = await write(
    move === 'remove'
      ? fileAt(id)`/people/${personId}/remove`
      : fileAt(id)`/people/${personId}/restore`,
    {},
  )
  dossier(id)
  return done(answer)
}

/**
 * « Signaler une erreur » on a person's card (10 c, #1095): the information and what is exact,
 * sent to 1vest, which answers in BO-42. The card keeps its value until then.
 */
export async function reportPerson(
  id: string,
  personId: string,
  report: { info: PersonReportInfo; field?: PersonReportField; text: string },
): Promise<Done> {
  if (![id, personId].every((v) => typeof v === 'string' && ID.test(v)))
    return { ok: false, status: 400 }
  if (!(PERSON_REPORT_INFOS as readonly string[]).includes(report?.info))
    return { ok: false, status: 400, fields: { info: 'unknown_choice' } }
  const data: readonly string[] =
    report.info === 'identity' || report.info === 'document' ? PERSON_REPORT_DATA[report.info] : []
  if (data.length > 0 && !data.includes(report.field as string))
    return { ok: false, status: 400, fields: { field: 'required' } }
  const text = typeof report.text === 'string' ? report.text.trim() : ''
  if (!text) return { ok: false, status: 400, fields: { text: 'required' } }
  const answer = await write(fileAt(id)`/people/${personId}/report`, {
    info: report.info,
    ...(data.length > 0 ? { field: report.field } : {}),
    text,
  })
  dossier(id)
  return done(answer)
}
