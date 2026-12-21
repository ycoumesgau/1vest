/**
 * How the guide's script moves the browser (PRD 50, step G3). A route of the guide that may open a
 * profile's session (« Reprendre », « Rejouer ») takes a form posted to a portal's server, refused
 * by its `Origin` as every sign-in step is (portal sign-in ADR): never an address to open.
 */
export function postTo(action: string, fields: Record<string, string> = {}) {
  const form = document.createElement('form')
  form.method = 'post'
  form.action = action
  form.hidden = true
  for (const [name, value] of Object.entries(fields)) {
    const input = document.createElement('input')
    input.type = 'hidden'
    input.name = name
    input.value = value
    form.append(input)
  }
  document.body.append(form)
  form.submit()
}

/**
 * « Commencer » (DL-01, DL-03, DL-11): the run started from this portal, then its first step's
 * « Reprendre », in whichever application it is. Whether it started.
 */
export async function startJourney(journey: string, entry?: string): Promise<boolean> {
  try {
    const response = await fetch('/parcours/commencer', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ journey, entry }),
    })
    const body = response.ok ? ((await response.json()) as { href?: string }) : null
    if (!body?.href) return false
    postTo(body.href)
    return true
  } catch {
    return false
  }
}
