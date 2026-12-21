'use server'

import { revalidatePath } from 'next/cache'
import { oneLine } from '@/lib/invitation'
import { sayer } from '@/lib/text'
import { chooseVehicle, ENTITY_KINDS, type EntityKind, readVehicle } from '@/lib/tunnel'
import {
  type AddedEntity,
  addVehicle,
  type Searched,
  type SearchView,
  searchCompanies,
  searchView,
} from '@/lib/vehicle'

/**
 * Why « Continuer » did not write (D1 v271 `VehiculeEtats`): someone chose first (`taken`, with
 * the sentence that names them), the reader may no longer choose (`lost`), or anything else
 * (`failed`, « Réessayez dans un instant »).
 */
export type Chosen =
  | { ok: true }
  | { ok: false; why: 'taken'; body: string }
  | { ok: false; why: 'lost' | 'failed' }

/**
 * INV-60's « Continuer »: the entity chosen and its kind, one call of `core` with the session,
 * which decides whether the reader may. Refused, the step read again says why: chosen by someone
 * else, or no longer the reader's to choose.
 */
export async function choose(
  id: string,
  holderId: string,
  kind: string,
  fundType: string | null = null,
): Promise<Chosen> {
  if (!ENTITY_KINDS.includes(kind as EntityKind)) return { ok: false, why: 'failed' }
  const answer = await chooseVehicle(id, holderId, kind as EntityKind, fundType)
  if (answer.status === 200 || answer.status === 201) {
    revalidatePath(`/engagement/${id}`, 'layout')
    return { ok: true }
  }
  // Only a refusal of the order (gone, not the reader's, no longer `invited`) is read again; a
  // session ended, a field refused or a failure of `core` is retried.
  if (![403, 404, 409].includes(answer.status)) return { ok: false, why: 'failed' }
  return refusedOf(id, holderId)
}

/**
 * Why a write of the step was refused, from the step read again: chosen by someone else
 * (`taken`, the sentence that names them), no longer the reader's (`lost`), else `failed`. The
 * reader's own choice, saved by an earlier try or another tab, is a success (`holderId`, when
 * known, must be the one saved).
 */
async function refusedOf(id: string, holderId: string | null): Promise<Chosen> {
  const after = await readVehicle(id).catch(() => undefined)
  if (after === undefined) return { ok: false, why: 'failed' }
  if (after === null) return { ok: false, why: 'lost' }
  // The reader's own choice, saved by an earlier try or another tab: never « juste avant vous ».
  if (after.chosenByYou) {
    if (holderId !== null && after.chosen !== holderId) return { ok: false, why: 'failed' }
    revalidatePath(`/engagement/${id}`, 'layout')
    return { ok: true }
  }
  if (after.chosen) {
    const entity = after.entities.find((e) => e.holderId === after.chosen)
    if (!entity || !after.chosenBy || !after.chosenAt) return { ok: false, why: 'failed' }
    const x = await sayer()
    const by = oneLine(after.chosenBy)
    return {
      ok: false,
      why: 'taken',
      body: x.say('inv.vehicle.taken.body', {
        by,
        entity: entity.name,
        time: x.hour(after.chosenAt),
      }),
    }
  }
  return { ok: false, why: after.choosing ? 'failed' : 'lost' }
}

/** The search's answer, worded for the step; or why it shows nothing. */
export type Found = { ok: true; view: SearchView } | Exclude<Searched, { ok: true }>

/** « Rechercher », or « Voir les sociétés de la démonstration » with no query (#721 point 27). */
export async function search(id: string, q: string): Promise<Found> {
  if (typeof q !== 'string' || q.length > 100) return { ok: false, why: 'failed' }
  const searched = await searchCompanies(id, q.trim())
  if (!searched.ok) return searched
  return { ok: true, view: searchView(searched.q, searched.found, await sayer()) }
}

/**
 * INV-60's « Continuer » on « Une autre société »: the company found, or the foreign entity
 * typed, added to the group and chosen with its kind, one call of `core`. Refused because the
 * group holds it already (`in_group`): the step selects that entity instead. Otherwise as
 * `choose`.
 */
export type Added = Chosen | { ok: false; why: 'in_group'; holderId: string }

export async function add(
  id: string,
  entity: AddedEntity,
  kind: string,
  fundType: string | null = null,
): Promise<Added> {
  if (!ENTITY_KINDS.includes(kind as EntityKind)) return { ok: false, why: 'failed' }
  const answer = await addVehicle(id, entity, kind as EntityKind, fundType)
  if (answer.status === 200 || answer.status === 201) {
    revalidatePath(`/engagement/${id}`, 'layout')
    return { ok: true }
  }
  const fields = answer.body.fields
  if (answer.status === 409 && fields?.company === 'in_group' && fields.holderId) {
    revalidatePath(`/engagement/${id}`, 'layout')
    return { ok: false, why: 'in_group', holderId: fields.holderId }
  }
  if (![403, 404, 409].includes(answer.status)) return { ok: false, why: 'failed' }
  // The entity is new: the reader's own choice saved is whatever entity the step holds now.
  return refusedOf(id, null)
}
