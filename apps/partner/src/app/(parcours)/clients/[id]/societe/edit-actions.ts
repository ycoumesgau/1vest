'use server'

import { revalidatePath } from 'next/cache'
import {
  companies,
  LINK_ACTIONS,
  type LinkAction,
  type LinkBody,
  type NewPieceRead,
  type ProofLink,
} from '../../../../../lib/company-core'
import { companyBase } from '../../../../../lib/company-file'
import { partner } from '../../../../../lib/core'

/**
 * What the adviser enters in a client's company file (D2 v215 `PAR-22-societe-saisie`, #1290):
 * each write is one call of `core` with the session, by the company's holder; `core` decides
 * whether the firm may (the firm that follows it, the file still open) and checks every field.
 * Its refusal comes back as it is (a 400's fields under the panel's fields), never guessed here.
 */

const UUID = /^[0-9a-f-]{36}$/i
const ids = (...v: unknown[]) => v.every((x) => typeof x === 'string' && UUID.test(x))

export type Edited = { ok: boolean; status: number; fields?: Record<string, string> }

const refused: Edited = { ok: false, status: 400 }

function edited(answer: { status: number; body: unknown }): Edited {
  const fields = (answer.body as { fields?: Record<string, string> } | null)?.fields
  return {
    ok: answer.status === 200 || answer.status === 201,
    status: answer.status,
    ...(fields ? { fields } : {}),
  }
}

/** Every step of the file is read again: the graph feeds step 3, the people step 6. */
const again = (clientId: string, companyId: string) =>
  revalidatePath(companyBase(clientId, companyId), 'layout')

const isBody = (b: unknown): b is LinkBody =>
  typeof b === 'object' && b !== null && !Array.isArray(b)

/** « Ajouter au graphe » (state 1): the link declared « Saisi par vous ». */
export async function addCompanyLink(
  clientId: string,
  companyId: string,
  body: LinkBody,
): Promise<Edited> {
  if (!ids(clientId, companyId) || !isBody(body)) return refused
  const answer = await companies.addLink(companyId, body)
  again(clientId, companyId)
  return edited(answer)
}

/** « Enregistrer le lien », « Retirer du graphe », « Valider », « Écarter » on one link. */
export async function actOnCompanyLink(
  clientId: string,
  companyId: string,
  linkId: string,
  action: LinkAction,
  body: LinkBody = {},
): Promise<Edited> {
  if (!ids(clientId, companyId, linkId) || !isBody(body)) return refused
  if (!(LINK_ACTIONS as readonly string[]).includes(action)) return refused
  const answer = await companies.actOnLink(companyId, linkId, action, body)
  again(clientId, companyId)
  return edited(answer)
}

type Uploaded = { key: string; mimeType: string; title: string }

const fine = (v: unknown, max = 512): v is string =>
  typeof v === 'string' && v.length > 0 && v.length <= max

/**
 * A document the browser sent to `core`, filed on the company's file outside any item: the proof
 * of a link (« Ajouter un document »), or a new person's piece (state 6), read just after.
 */
async function fileOn(
  companyId: string,
  uploaded: unknown,
  category: 'ownership_proof' | 'identity_document',
): Promise<{ ok: true; id: string } | { ok: false; status: number }> {
  const u = (uploaded ?? {}) as Record<string, unknown>
  if (!fine(u.key) || !fine(u.mimeType, 64) || !fine(u.title)) return { ok: false, status: 400 }
  const file = await companies.file(companyId)
  if (!file?.fileId || !file.canFill) return { ok: false, status: 409 }
  const filed = await partner.addDocument({
    holderId: companyId,
    investorFileId: file.fileId,
    key: u.key,
    category,
    title: u.title.slice(0, 200),
    mimeType: u.mimeType,
  })
  return filed.status === 201 && filed.body.id
    ? { ok: true, id: filed.body.id }
    : { ok: false, status: filed.status }
}

/** « Ajouter un document » (state 1): filed, then read; nothing proposed in the graph. */
export async function fileCompanyProof(
  clientId: string,
  companyId: string,
  uploaded: Uploaded,
): Promise<{ ok: true; id: string } | { ok: false; status: number }> {
  if (!ids(clientId, companyId)) return { ok: false, status: 400 }
  const filed = await fileOn(companyId, uploaded, 'ownership_proof')
  if (filed.ok) again(clientId, companyId)
  return filed
}

/** The document chosen first, read: its links pre-fill the panel (« Lu sur … »). */
export async function readCompanyProof(
  clientId: string,
  companyId: string,
  documentId: string,
): Promise<{ ok: boolean; links: ProofLink[] }> {
  if (!ids(clientId, companyId, documentId)) return { ok: false, links: [] }
  const answer = await companies.readProof(companyId, documentId).catch(() => null)
  return answer?.status === 200 && Array.isArray(answer.body.links)
    ? { ok: true, links: answer.body.links }
    : { ok: false, links: [] }
}

/** State 6 « Je la dépose maintenant »: the new person's piece, filed then read. */
export async function fileCompanyNewPiece(
  clientId: string,
  companyId: string,
  uploaded: Uploaded,
): Promise<{ ok: true; id: string; read: NewPieceRead | null } | { ok: false; status: number }> {
  if (!ids(clientId, companyId)) return { ok: false, status: 400 }
  const filed = await fileOn(companyId, uploaded, 'identity_document')
  if (!filed.ok) return filed
  const read = await companies.readNewPiece(companyId, filed.id).catch(() => null)
  return { ok: true, id: filed.id, read: read?.status === 200 ? read.body : null }
}

/** The new piece taken back (« Remplacer », « Annuler »). */
export async function withdrawCompanyNewPiece(
  clientId: string,
  companyId: string,
  documentId: string,
): Promise<Edited> {
  if (!ids(clientId, companyId, documentId)) return refused
  return edited(await companies.withdrawNewPiece(companyId, documentId))
}

/** « Ajouter la personne » (state 6): the card, its roles, its piece or left to the representative. */
export async function addCompanyPerson(
  clientId: string,
  companyId: string,
  input: Record<string, unknown>,
): Promise<Edited> {
  if (!ids(clientId, companyId) || typeof input !== 'object' || input === null) return refused
  const answer = await companies.addPerson(companyId, input)
  again(clientId, companyId)
  return edited(answer)
}

/** « Enregistrer » on a card (state 5): the function; the roles of a person the adviser added. */
export async function saveCompanyCard(
  clientId: string,
  companyId: string,
  personId: string,
  input: Record<string, unknown>,
): Promise<Edited> {
  if (!ids(clientId, companyId, personId) || typeof input !== 'object' || input === null)
    return refused
  const answer = await companies.saveCard(companyId, personId, input)
  again(clientId, companyId)
  return edited(answer)
}

/** « Retirer » (state 7): the card and its roles; the graph's link stays (step 2). */
export async function removeCompanyPerson(
  clientId: string,
  companyId: string,
  personId: string,
): Promise<Edited> {
  if (!ids(clientId, companyId, personId)) return refused
  const answer = await companies.removePerson(companyId, personId)
  again(clientId, companyId)
  return edited(answer)
}

/**
 * « Règle de signature » (state 8): one signatory or two together, with what proves it (a clause
 * of the articles, a delegation dropped and read) or « Saisi par vous » without, its proof then
 * owed at step 6.
 */
export async function saveCompanyRule(
  clientId: string,
  companyId: string,
  input: {
    kind: 'one_of_n' | 'two_of_n'
    people: string[]
    proof:
      | { kind: 'clause'; documentId: string; article: string }
      | { kind: 'delegation'; documentId: string }
      | null
  },
): Promise<Edited> {
  if (!ids(clientId, companyId) || typeof input !== 'object' || input === null) return refused
  if (!Array.isArray(input.people)) return refused
  const proof = input.proof
  const body = {
    kind: input.kind,
    people: input.people.filter((p) => typeof p === 'string' && UUID.test(p)),
    ...(proof?.kind === 'clause'
      ? { proof: { kind: 'clause', documentId: proof.documentId, article: proof.article } }
      : proof?.kind === 'delegation'
        ? { proof: { kind: 'delegation', documentId: proof.documentId } }
        : {}),
  }
  const answer = await companies.saveRule(companyId, body)
  again(clientId, companyId)
  return edited(answer)
}

/**
 * A delegation of powers dropped in the rule's window (state 8): filed on the item « Pouvoirs des
 * signataires », its id given to the rule as its proof.
 */
export async function fileCompanyDelegation(
  clientId: string,
  companyId: string,
  uploaded: Uploaded,
): Promise<{ ok: true; id: string } | { ok: false; status: number }> {
  if (!ids(clientId, companyId)) return { ok: false, status: 400 }
  const u = (uploaded ?? {}) as Record<string, unknown>
  if (!fine(u.key) || !fine(u.mimeType, 64) || !fine(u.title)) return { ok: false, status: 400 }
  const file = await companies.file(companyId)
  const item = file?.sections.flatMap((s) => s.items).find((i) => i.kind === 'signatory_powers')
  if (!file?.fileId || !file.canFill || !item) return { ok: false, status: 409 }
  const filed = await partner.addDocument({
    holderId: companyId,
    investorFileId: file.fileId,
    requirementId: item.id,
    key: u.key,
    category: 'signatory_powers',
    title: u.title.slice(0, 200),
    mimeType: u.mimeType,
  })
  return filed.status === 201 && filed.body.id
    ? { ok: true, id: filed.body.id }
    : { ok: false, status: filed.status }
}
