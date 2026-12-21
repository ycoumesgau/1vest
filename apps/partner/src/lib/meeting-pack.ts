import { callCore, caller } from '@1vest/portal/server'
import { CoreUnavailable } from './core'

/**
 * PAR-71 « Dossier de rendez-vous »: the partner portal's calls of `core` for a meeting pack
 * (`docs/adr/2026-12-02-meeting-pack.md`), from its server with the caller's session. A field
 * the screens do not use is left out of the types.
 */

export * from './meeting-pack-shape'

import type { Answer, Pack, PackLine, Purpose, Refusal } from './meeting-pack-shape'

async function call<T>(
  path: string,
  options: { method?: 'GET' | 'POST' | 'PATCH'; body?: unknown } = {},
): Promise<{ status: number; body: T }> {
  const response = await callCore(`partner/${path}`, { ...(await caller()), ...options })
  const text = await response.text()
  let body: unknown = {}
  try {
    body = text ? JSON.parse(text) : {}
  } catch {
    body = {}
  }
  return { status: response.status, body: body as T }
}

const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
/** An id in `core`'s path: anything else names nothing (404) rather than another path. */
export const idOf = (id: unknown) =>
  typeof id === 'string' && ID.test(id) ? id : '00000000-0000-0000-0000-000000000000'

async function write<T>(
  path: string,
  method: 'POST' | 'PATCH',
  body: unknown,
  okStatus: number[] = [200],
): Promise<Answer<T>> {
  const answer = await call<T & Partial<Refusal>>(path, { method, body })
  if (okStatus.includes(answer.status)) return { ok: true, value: answer.body as T }
  const b = answer.body as Partial<Refusal>
  return {
    ok: false,
    refusal: {
      status: answer.status,
      ...(b.error ? { error: b.error } : {}),
      ...(b.gate ? { gate: b.gate } : {}),
      ...(b.fields ? { fields: b.fields } : {}),
      ...(b.feature ? { feature: b.feature } : {}),
    },
  }
}

/** A read that must answer: null for a refusal, a failure of `core` thrown. */
async function read<T>(path: string): Promise<T | null> {
  const answer = await call<T>(path)
  if (answer.status >= 500) throw new CoreUnavailable(answer.status)
  return answer.status === 200 ? answer.body : null
}

export const meetingPacks = {
  get: (id: string) => read<Pack>(`meeting-packs/${idOf(id)}`),
  /** « Dossiers de rendez-vous » (D2 v164 state 7): `core` answers the lines as an array. */
  ofClient: (holderId: string) =>
    read<PackLine[]>(`clients/${encodeURIComponent(holderId)}/meeting-packs`),
  ofHousehold: (householdId: string) =>
    read<PackLine[]>(`households/${encodeURIComponent(householdId)}/meeting-packs`),
  create: (input: {
    holderId?: string
    householdId?: string
    purpose: Purpose
    purposeText?: string | null
    fundIds: string[]
  }) => write<{ id: string }>('meeting-packs', 'POST', input, [200, 201, 202]),
  edit: (
    id: string,
    input: {
      sections?: { key: string; kept: boolean; text?: string }[]
      note?: string
      purpose?: Purpose
      purposeText?: string | null
      fundIds?: string[]
      /** « Date du rendez-vous » (D2 v182): `YYYY-MM-DD`, or null for the day of the review. */
      meetingOn?: string | null
    },
  ) => write<{ id: string; reviewOn?: string | null }>(`meeting-packs/${idOf(id)}`, 'PATCH', input),
  assemble: (id: string) =>
    write<unknown>(`meeting-packs/${idOf(id)}/assemble`, 'POST', {}, [200, 202]),
  /** « J'ai relu ce document », ticked or not, on the version the page shows (409 `changed`). */
  validate: (id: string, validated: boolean, version: string) =>
    write<unknown>(`meeting-packs/${idOf(id)}/validate`, 'POST', { validated, version }),
  share: (id: string, holderIds?: string[]) =>
    write<{
      documents: { holderId: string; name: string; documentId: string }[]
      review: { householdId: string; personIds: string[] } | null
    }>(`meeting-packs/${idOf(id)}/share`, 'POST', holderIds ? { holderIds } : {}),
  /** The PDF, as `core` answers it, for the portal's route to pass on. */
  pdf: async (id: string) =>
    callCore(`partner/meeting-packs/${idOf(id)}/pdf`, { ...(await caller()) }),
}
