/**
 * Whether an address is the demo mailbox or one of its "plus" aliases (foundations 12): the only
 * addresses the demo ever writes to, so that no e-mail reaches a real person (rule 9).
 */
export function insideDemoMailbox(address: string, mailbox: string): boolean {
  // Letters, digits, dots, dashes and underscores only: a comma, a quote, a bracket or a
  // semicolon could make one string hold a second recipient in a header.
  // Matched on the address as written, ASCII only: lowercasing first would let a letter such as
  // the Kelvin sign pass as a "k" and reach the transport unchanged.
  const box = /^([a-z0-9._-]+)@([a-z0-9.-]+)$/i.exec(mailbox.trim())
  const to = /^([a-z0-9._-]+)(?:\+[a-z0-9._+-]+)?@([a-z0-9.-]+)$/i.exec(address)
  return Boolean(
    box &&
      to &&
      box[1]?.toLowerCase() === to[1]?.toLowerCase() &&
      box[2]?.toLowerCase() === to[2]?.toLowerCase(),
  )
}

/**
 * Whether an address outside the demo mailbox may be written to at all (issue #160, point 2, as
 * the reading of 13:18 gives it): a local part of ASCII letters, digits, `.`, `_`, `+` and `-`,
 * one « @ », a domain of letters, digits, `.` and `-`. Anything a header could read as a second
 * recipient is refused.
 */
export function plainAddress(address: string): boolean {
  return address.length <= 254 && /^[a-z0-9._+-]+@[a-z0-9.-]+$/i.test(address)
}

/**
 * The inbox an address reaches (issue #160, foundations section 12): lowercased, its "+tag"
 * dropped on every domain; for gmail.com its dots dropped too, googlemail.com folded into
 * gmail.com. The variants of one inbox share its limits. Not for the demo mailbox, whose
 * aliases are personas of their own and are compared exactly (`insideDemoMailbox`).
 */
export function inboxOf(address: string): string {
  const at = address.lastIndexOf('@')
  if (at < 1) return address.trim().toLowerCase()
  let local = address.slice(0, at).trim().toLowerCase()
  let domain = address
    .slice(at + 1)
    .trim()
    .toLowerCase()
  local = local.split('+')[0] ?? local
  if (domain === 'googlemail.com') domain = 'gmail.com'
  if (domain === 'gmail.com') local = local.replaceAll('.', '')
  return `${local}@${domain}`
}

/**
 * An address as the back office may show it (issue #160, point 8): the demo mailbox and its
 * aliases in clear, any other address with nothing of what comes before the « @ ».
 */
export function shownAddress(address: string, mailbox: string | undefined): string {
  if (mailbox && insideDemoMailbox(address, mailbox)) return address
  const at = address.lastIndexOf('@')
  return at < 0 ? '•••' : `•••${address.slice(at)}`
}

/**
 * The demo mailbox's alias for a person (D1 (suite) v54 1 b, « Utiliser boite.demo+a.montclar@… »):
 * the first letter of the first name, a dot, the rest of the name, in ASCII lower case; null
 * without a mailbox or a name to make it from. An address the demo may write to (rule 9).
 */
export function demoAlias(name: string, mailbox: string): string | null {
  const box = /^([a-z0-9._-]+)@([a-z0-9.-]+)$/i.exec(mailbox.trim())
  const words = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .split(/\s+/)
    .map((w) => w.replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, ''))
    .filter(Boolean)
  const [first, ...rest] = words
  if (!box || !first) return null
  const alias = rest.length ? `${first[0]}.${rest.join('-')}` : first
  return `${box[1]}+${alias}@${box[2]}`
}
