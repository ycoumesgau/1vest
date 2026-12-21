'use server'

import { PATHS } from '@1vest/portal/server'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { outcome, withParam } from '../../../../../lib/answers'
import { write } from '../../../../../lib/core'

/**
 * BO-51 « Rémunération »'s writes (D3 v145): « Marquer comme lue » on the attestation, « Valider
 * le compte » and « Refuser le compte » in the side panel. Each comes back to the tab with what
 * happened (`?fait=`) or what `core` refused (`?erreur=`); `core` decides every right and rule.
 */
const text = (form: FormData, name: string) => {
  const value = form.get(name)
  return typeof value === 'string' ? value.trim() : ''
}

const tabPath = (firm: string) => `/partenaires/${encodeURIComponent(firm)}/remuneration`

function settle(
  answer: { status: number; body: Parameters<typeof outcome>[1] },
  firm: string,
  ok: string,
  statement = '',
) {
  if (answer.status === 401) redirect(PATHS.signIn)
  const error = outcome(answer.status, answer.body)
  revalidatePath('/', 'layout')
  if (error) redirect(withParam(tabPath(firm), 'erreur', error))
  // The panel's toast names the statement it decided for (D3 v145 `BO-51-compte-verifie`).
  const done = withParam(tabPath(firm), 'fait', ok)
  redirect(statement ? withParam(done, 'releve', statement) : done)
}

export async function markAttestationRead(form: FormData) {
  const firm = text(form, 'firm')
  const answer = await write(
    `firms/${encodeURIComponent(firm)}/attestations/${encodeURIComponent(text(form, 'year'))}/actions/read`,
    { version: Number(text(form, 'version')) },
  )
  settle(answer, firm, 'firm.attestation_read')
}

export async function verifyFirmAccount(form: FormData) {
  const firm = text(form, 'firm')
  const answer = await write(`firms/${encodeURIComponent(firm)}/billing/actions/verify`, {
    iban: text(form, 'iban'),
  })
  settle(answer, firm, 'retro.verified', text(form, 'statement'))
}

export async function refuseFirmAccount(form: FormData) {
  const firm = text(form, 'firm')
  const answer = await write(`firms/${encodeURIComponent(firm)}/billing/actions/refuse`, {
    reason: text(form, 'reason'),
    iban: text(form, 'iban'),
  })
  settle(answer, firm, 'retro.account_refused', text(form, 'statement'))
}

/** What « Envoyer N demandes » tells the panel when `core` refuses: a field's error or none. */
export type SpotCheckRefusal = { field: 'households' | 'dueOn' | null; code: string }

/**
 * BO-51 « Contrôler par sondage » (D3 v200): sends the check. Called by the panel, which keeps
 * its choices when `core` refuses (state 5); sent, the tab shows its toast (state 6).
 */
export async function sendSpotCheck(form: FormData): Promise<SpotCheckRefusal> {
  const firm = text(form, 'firm')
  const year = text(form, 'year')
  const dueOn = text(form, 'dueOn')
  const households = form.getAll('household').filter((h): h is string => typeof h === 'string')
  const answer = await write(
    `firms/${encodeURIComponent(firm)}/attestations/${encodeURIComponent(year)}/spot-checks`,
    { version: Number(text(form, 'version')), householdIds: households, dueOn },
  )
  if (answer.status === 401) redirect(PATHS.signIn)
  const error = outcome(answer.status, answer.body)
  if (error) {
    const field = error.startsWith('invalid.dueOn.')
      ? 'dueOn'
      : error === 'invalid.householdIds.required'
        ? 'households'
        : null
    return { field, code: error }
  }
  revalidatePath('/', 'layout')
  const done = withParam(tabPath(firm), 'fait', 'firm.spot_check_sent')
  redirect(`${done}&n=${households.length}&avant=${encodeURIComponent(dueOn)}`)
}

/** « Clore le contrôle » (D3 v200 `BO-51-sondage-suivi-etats`, state 4). */
export async function closeSpotCheck(form: FormData) {
  const firm = text(form, 'firm')
  const answer = await write(
    `firms/${encodeURIComponent(firm)}/attestations/${encodeURIComponent(text(form, 'year'))}/spot-checks/${encodeURIComponent(text(form, 'check'))}/actions/close`,
    {},
  )
  settle(answer, firm, 'firm.spot_check_closed')
}

/**
 * « Envoyer » in a request's thread (D3 v202 `-suivi-etats-suite`, 3 and 4): 1vest writes to the
 * firm again; `core` reopens the request, and the check when it was closed.
 */
export async function relaunchSpotCheck(form: FormData) {
  const firm = text(form, 'firm')
  const path = [
    text(form, 'year'),
    'spot-checks',
    text(form, 'check'),
    'requests',
    text(form, 'request'),
  ]
    .map(encodeURIComponent)
    .join('/')
  const answer = await write(`firms/${encodeURIComponent(firm)}/attestations/${path}`, {
    body: text(form, 'body'),
  })
  settle(answer, firm, 'firm.spot_check_relaunched')
}
