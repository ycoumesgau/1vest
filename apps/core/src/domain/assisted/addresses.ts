/**
 * The timeline holds no address (`2026-11-29-demo-guards.md`), and it is append-only: an e-mail
 * address or a phone number typed in a free text bound for it (her contact request's message,
 * the middle office's note) is masked before it is written. Her contact is in her file.
 *
 * A phone is a French number (0 and nine digits) or an international one (+ or 00, a country
 * code, then six to twelve digits), whatever separates the digits: spaces, dots, slashes,
 * dashes. A date, an amount or a company number does not start that way, and stays.
 */
const SEP = '[\\s./\\-\\u2010-\\u2015]{0,3}'
const PHONES = [
  new RegExp(`(?<![\\d+])0${SEP}[1-9](?:${SEP}\\d){8}(?!\\d)`, 'g'),
  new RegExp(`(?<!\\d)(?:\\+|00)${SEP}\\d{1,3}(?:${SEP}\\(0\\))?(?:${SEP}\\d){6,12}(?!\\d)`, 'g'),
]
const EMAIL = /[^\s@<>()[\]]+\s*(?:@|\(at\)|\[at\])\s*[^\s@<>()[\]]+\.[A-Za-z]{2,}/gi

export function withoutAddresses(text: string) {
  let out = text.replace(EMAIL, '[email]')
  for (const phone of PHONES) out = out.replace(phone, '[phone]')
  return out
}
