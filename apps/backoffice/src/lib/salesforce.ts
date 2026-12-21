/**
 * The address of an opportunity in the demo's Salesforce org (BO-22's head, D3 v174), or null.
 * The org's address is the team's shared variable `SALESFORCE_INSTANCE_URL` (the owner, 14
 * December 2026). Without it, or with an address or an id that does not look like Salesforce's,
 * no link: the head shows the id alone, never a link that would end in an error (#897).
 */
export function opportunityUrl(
  id: string | null | undefined,
  instance: string | undefined = process.env.SALESFORCE_INSTANCE_URL,
): string | null {
  // An opportunity's id: prefix 006, 15 or 18 characters.
  return recordUrl('Opportunity', '006', id, instance)
}

/** The address of an account (BO-32 « Ouvrir le compte », D3 v174), or null, as above. */
export function accountUrl(
  id: string | null | undefined,
  instance: string | undefined = process.env.SALESFORCE_INSTANCE_URL,
): string | null {
  return recordUrl('Account', '001', id, instance)
}

function recordUrl(
  object: 'Opportunity' | 'Account',
  prefix: string,
  id: string | null | undefined,
  instance: string | undefined,
): string | null {
  if (!id || !instance) return null
  if (!new RegExp(`^${prefix}[A-Za-z0-9]{12}(?:[A-Za-z0-9]{3})?$`).test(id)) return null
  let url: URL
  try {
    url = new URL(instance.trim())
  } catch {
    return null
  }
  if (url.protocol !== 'https:') return null
  if (!/\.(lightning\.force\.com|my\.salesforce\.com)$/.test(url.hostname)) return null
  return `${url.origin}/lightning/r/${object}/${id}/view`
}
