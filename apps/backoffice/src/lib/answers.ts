/**
 * What a write's answer becomes on the page (issue #138): the code of `?erreur=` (its text is
 * `bo.error.{code}`), and the page's address with that one parameter, the overlays closed.
 */
export const withParam = (path: string, key: string, value: string) => {
  const [base, query = ''] = path.split('?')
  const params = new URLSearchParams(query)
  for (const k of ['fait', 'erreur', 'refuser', 'reassigner', 'simuler', 'decider', 'voir', 'vu'])
    params.delete(k)
  params.set(key, value)
  return `${base}?${params.toString()}`
}

/** The code a page shows for an answer of `core`. */
export function outcome(
  status: number,
  body: { error?: string; status?: string; gate?: string; fields?: Record<string, string> },
) {
  if (status >= 200 && status < 300) return null
  // A route `core` does not serve answers Next's page, with no error; a refusal or a missing
  // object answers `not_found` (the auth decision: a 404 tells nothing of what exists).
  if (status === 404) return body.error ? 'notfound' : 'unavailable'
  if (status === 401) return 'session'
  // A cap for the hour or the day (#897 lot E): not a fault to try again at once.
  if (status === 429) return 'limit'
  if (status === 403) return 'forbidden'
  if (status === 409) {
    if (!body.error) return 'conflict'
    // A wrong status names the one it found (`assigned`: a colleague took the task first), as
    // `core` answers it: `{ error: 'wrong_status', status }` (domain API ADR).
    if (body.error === 'wrong_status' && body.status) return `conflict.wrong_status.${body.status}`
    // A gate names itself (`checks`: a line blocks, or a line to look at is not seen).
    if (body.error === 'gate' && body.gate) return `conflict.gate.${body.gate}`
    return `conflict.${body.error}`
  }
  if (status === 400 || status === 422) {
    if (!body.error) return 'invalid'
    // An invalid form names its first field and why (`userId.not_in_team`); the page says the
    // generic text when it holds none for it.
    const [field] = Object.entries(body.fields ?? {})
    return body.error === 'invalid' && field
      ? `invalid.${field[0]}.${field[1]}`
      : `invalid.${body.error}`
  }
  return 'failed'
}

/** A colleague took the task first: `core` answers that it is already assigned (BO-10). */
export const takenFirst = (answer: { status: number; body: { error?: string; status?: string } }) =>
  answer.status === 409 && answer.body.error === 'wrong_status' && answer.body.status === 'assigned'
