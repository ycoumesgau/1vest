import { and, eq, inArray, isNull } from 'drizzle-orm'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import type { Tx } from '../write'
import { entityPersons, personsOnFile } from './entity-persons'
import { FIELDS_OF, type PersonField, piecesFor, type RegistryReport } from './registry-reports'

/**
 * What BO-42 reads of a person's card beside a report on it (D3 v221 `BO-42-signalement-personne-
 * etats`): « Sur la fiche », the value of each field the correction may set and where it comes
 * from (which names the third gesture: « La pièce fait foi », « Le registre fait foi », « Garder la
 * valeur »), the identity document written on the card, and the pieces « Sur quelle pièce » offers.
 * Compliance's, on the open reports only; nothing written.
 */
export type CardSource = 'document' | 'register' | 'team'
export type ReportCard = {
  fields: { field: PersonField; value: string | null; source: CardSource | null }[]
  /** The identity document written on the card: « Lu sur sa carte d'identité, acceptée le … ». */
  piece: { type: string; acceptedAt: Date | null } | null
  /** Where the card's identity was read: « Fiche lue au registre des sociétés » (D3 v225 5). */
  identity: CardSource | null
  /** « Sur quelle pièce »: the card's piece first, then the file's accepted ones of no other person. */
  pieces: { id: string; title: string; acceptedAt: Date | null }[]
}

export async function reportCards(
  db: Database | Tx,
  file: { id: string; holderId: string },
  reports: RegistryReport[],
  now: Date,
): Promise<Map<string, ReportCard>> {
  const out = new Map<string, ReportCard>()
  const open = reports.filter((r) => r.person && r.state === 'open')
  if (open.length === 0) return out
  const ids = [...new Set(open.map((r) => r.person?.id as string))]
  const seen = await personsOnFile(db, file.id, ids)
  // The function as the card shows it: the register's office first.
  const offices = new Map(
    (await entityPersons(db, file.holderId, now)).persons.map((p) => [p.personId, p.office]),
  )
  const pieceIds = new Map<string, string[]>()
  for (const r of open) {
    const p = seen.get(r.person?.id as string)
    const doc = p?.idDocument
    const own = doc ? [doc.documentId, doc.backDocumentId].filter((d): d is string => !!d) : []
    pieceIds.set(r.id, [...new Set([...own, ...(await piecesFor(db, file.id, file.holderId, r))])])
  }
  const all = [...new Set([...pieceIds.values()].flat())]
  const docs = all.length
    ? await db
        .select({ id: t.document.id, title: t.document.title })
        .from(t.document)
        .where(and(inArray(t.document.id, all), isNull(t.document.deletedAt)))
    : []
  const accepted = all.length
    ? await db
        .select({ documentId: t.requirement.documentId, at: t.requirement.decidedAt })
        .from(t.requirement)
        .where(
          and(
            eq(t.requirement.investorFileId, file.id),
            eq(t.requirement.status, 'accepted'),
            inArray(t.requirement.documentId, all),
          ),
        )
    : []
  const acceptedAt = (id: string) => accepted.find((a) => a.documentId === id)?.at ?? null
  for (const r of open) {
    const person = r.person as NonNullable<RegistryReport['person']>
    const p = seen.get(person.id)
    if (!p) continue
    const doc = p.idDocument
    const office = offices.get(person.id) ?? null
    const read: CardSource | null = doc ? 'document' : null
    // Where each part came from, as the card says it (`file_person.sources`).
    const of = (s: string | undefined): CardSource | null =>
      s === 'document' || s === 'register' ? s : s === 'team' || s === 'cap_table' ? 'team' : read
    const shownOf = (field: PersonField): string | null =>
      ({
        last_name: p.lastName,
        first_names: p.firstNames,
        birth_date: p.birthDate,
        birth_place: p.birthPlace,
        birth_country: p.birthCountry,
        nationality: p.nationalities.join(', ') || null,
        id_number: doc?.number ?? null,
        id_expires_on: doc?.expiresOn ?? null,
        entity_function: office ?? p.entityFunction,
      })[field] ?? null
    const sourceOf = (field: PersonField): CardSource | null => {
      if (field === 'id_number' || field === 'id_expires_on') return read
      if (field === 'entity_function') return office ? 'register' : p.entityFunction ? 'team' : null
      if (field.startsWith('birth_')) return of(p.sources.birth ?? p.sources.identity)
      return of(p.sources.identity)
    }
    const fields = (person.field ? [person.field] : FIELDS_OF[person.info]).map((field) => {
      const value = shownOf(field)
      return { field, value, source: value === null ? null : sourceOf(field) }
    })
    out.set(r.id, {
      fields,
      piece: doc ? { type: doc.type, acceptedAt: acceptedAt(doc.documentId) } : null,
      identity: of(p.sources.identity),
      pieces: (pieceIds.get(r.id) ?? []).flatMap((id) => {
        const d = docs.find((x) => x.id === id)
        return d ? [{ id, title: d.title, acceptedAt: acceptedAt(id) }] : []
      }),
    })
  }
  return out
}

/**
 * The piece a correction was made on, as the closed point says it (D3 v221 state 3: « 14/03/1962,
 * sur sa carte d'identité acceptée le 04/11/2026 »): the kind of the identity document when it is
 * the person's, and the day it was accepted. Compliance's; nothing written.
 */
export type KeptPiece = { type: string | null; acceptedAt: Date | null }

export async function keptPieces(
  db: Database | Tx,
  fileId: string,
  reports: RegistryReport[],
): Promise<Map<string, KeptPiece>> {
  const out = new Map<string, KeptPiece>()
  const kept = reports.filter((r) => r.person && r.personCorrection)
  if (kept.length === 0) return out
  const seen = await personsOnFile(db, fileId, [
    ...new Set(kept.map((r) => r.person?.id as string)),
  ])
  const ids = [...new Set(kept.map((r) => r.personCorrection?.documentId as string))]
  const accepted = await db
    .select({ documentId: t.requirement.documentId, at: t.requirement.decidedAt })
    .from(t.requirement)
    .where(
      and(
        eq(t.requirement.investorFileId, fileId),
        eq(t.requirement.status, 'accepted'),
        inArray(t.requirement.documentId, ids),
      ),
    )
  for (const r of kept) {
    const id = r.personCorrection?.documentId as string
    const doc = seen.get(r.person?.id as string)?.idDocument
    out.set(r.id, {
      type: doc && (doc.documentId === id || doc.backDocumentId === id) ? doc.type : null,
      acceptedAt: accepted.find((a) => a.documentId === id)?.at ?? null,
    })
  }
  return out
}
