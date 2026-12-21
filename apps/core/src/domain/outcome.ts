import type { Database } from './db/client'
import { lockRegister } from './register/lock'

/**
 * What a domain service answers: the value, or a refusal the routes turn into a status (domain
 * API ADR, "Answers"). 403 and 404 come from `authorize`; 409 says the action does not apply now.
 */
export type Refusal =
  | { ok: false; status: 404 }
  | { ok: false; status: 403; error: 'forbidden' }
  | { ok: false; status: 400; error: 'invalid'; fields: Record<string, string> }
  | {
      ok: false
      status: 409
      error: 'wrong_status'
      current: string
      /** What is pending, for a screen to show it without another read (her contact request). */
      request?: { requestedAt: Date; channel: string }
    }
  | { ok: false; status: 409; error: 'gate'; gate: string }
  /** A Salesforce id another row already holds (`salesforce/service.ts`, #390). */
  | { ok: false; status: 409; error: 'taken'; fields: Record<string, string> }
  /** A direct order its holder may not make online (`subscriptions/holder-case.ts`). */
  | { ok: false; status: 409; error: 'holder_case'; case: string }
  /**
   * A company's register extract that is another company's (D2 v216 `PAR-26-kbis` 1 b, #1312):
   * the register names the number's company. The only refusal of an extract's comparison.
   */
  | { ok: false; status: 422; error: 'other_company'; registrationNumber: string; company: string }
  /** A feature's daily cap of the demo is reached (issue #160, `demo/caps.ts`). */
  | { ok: false; status: 429; error: 'daily_cap'; feature: string }
  /** Too many asks in the hour, as sign-in's codes (a code to sign, `signing/service.ts`). */
  | { ok: false; status: 429; error: 'too_many_requests' }
  /** The screening provider did not answer: nothing was screened (BO-44 state 6). */
  | {
      ok: false
      status: 503
      error: 'provider_unavailable'
      reason: 'timeout' | 'unavailable' | 'quota'
    }

export type Outcome<T> = { ok: true; value: T } | Refusal

export const ok = <T>(value: T): Outcome<T> => ({ ok: true, value })
export const notFound = (): Refusal => ({ ok: false, status: 404 })
export const forbidden = (): Refusal => ({ ok: false, status: 403, error: 'forbidden' })
export const invalid = (fields: Record<string, string>): Refusal => ({
  ok: false,
  status: 400,
  error: 'invalid',
  fields,
})
export const wrongStatus = (current: string): Refusal => ({
  ok: false,
  status: 409,
  error: 'wrong_status',
  current,
})
/** D2 v216 `PAR-26-kbis` 1 b: the extract's number is another company's, the register says whose. */
export const otherCompany = (registrationNumber: string, company: string): Refusal => ({
  ok: false,
  status: 422,
  error: 'other_company',
  registrationNumber,
  company,
})
export const tooMany = (): Refusal => ({ ok: false, status: 429, error: 'too_many_requests' })
export const providerUnavailable = (reason: 'timeout' | 'unavailable' | 'quota'): Refusal => ({
  ok: false,
  status: 503,
  error: 'provider_unavailable',
  reason,
})
export const gateClosed = (gate: string): Refusal => ({
  ok: false,
  status: 409,
  error: 'gate',
  gate,
})

/** Thrown inside a transaction to roll it back and answer the refusal. */
export class Refused extends Error {
  constructor(readonly refusal: Refusal) {
    super(`refused: ${refusal.status}`)
  }
}

export async function refusable<T>(run: () => Promise<Outcome<T>>): Promise<Outcome<T>> {
  try {
    return await run()
  } catch (error) {
    if (error instanceof Refused) return error.refusal
    throw error
  }
}

/**
 * A write that answers an outcome, in one transaction that a refusal rolls back: a service may
 * `return invalid(...)` after writing, and nothing it wrote stays.
 */
export function atomically<T>(
  db: Database,
  run: (tx: Parameters<Parameters<Database['transaction']>[0]>[0]) => Promise<Outcome<T>>,
): Promise<Outcome<T>> {
  return refusable(() =>
    db.transaction(async (tx) => {
      await lockRegister(tx)
      const outcome = await run(tx)
      if (!outcome.ok) throw new Refused(outcome)
      return outcome
    }),
  )
}
