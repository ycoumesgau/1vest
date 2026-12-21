import type { MessageKey } from '@1vest/i18n'
import { phoneNumberOf, phoneProblem, phoneValueOf } from '@1vest/ui'

/** What INV-05 sends `core` once checked: the shape `auth/investor/code` takes in `signUp`. */
export type SignUp = {
  email: string
  firstNames: string
  lastName: string
  phone: string
  consent: true
}

export type SignUpField = 'email' | 'firstNames' | 'lastName' | 'phone' | 'consent'
/** What the form shows again after a refusal: what was typed, and one message per field. */
export type SignUpState = {
  values: Partial<Record<Exclude<SignUpField, 'consent'>, string>> & { consent?: boolean }
  errors: Partial<Record<SignUpField, MessageKey>>
  /**
   * A refusal of the whole request (D1 v182 `CreationCompteRefus`): the demo's sending limit of
   * the day, too many codes for the address in the hour, or `core` not answering.
   */
  banner?: 'daily' | 'codes' | 'unavailable'
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
/**
 * The plain form an address outside the demo mailbox needs to receive anything (foundations 12,
 * `core`'s `plainAddress`): a public rule, so the field says it rather than wait for a code.
 */
const PLAIN = /^[a-z0-9._+-]+@[a-z0-9.-]+$/i
/** `core`'s rule for the sign-up's phone (auth ADR): a plus, then 6 to 15 digits. */
const PHONE = /^\+\d{6,15}$/

/**
 * The number as `core` takes it (`+` and 6 to 15 digits), from what the form posted: the field's
 * hidden number (`+33600000042`), or, if only text came, what was typed (« 06 12 34 56 78 »,
 * France by default). The kit reads it (`libphonenumber-js`, mobile data): « 0033 » is « +33 », a
 * « (0) » or a national 0 after the code goes, and a number written without its code is France's.
 * A number that is not a mobile of its country (a landline, « 0692… » under France) comes back
 * as the kit has it and fails `phoneProblem`.
 */
export const phoneOf = (typed: string): string => phoneNumberOf(phoneValueOf(typed))

const text = (data: FormData, name: string) => {
  const value = data.get(name)
  return typeof value === 'string' ? value.trim() : ''
}

/**
 * The checks INV-05 runs before `core` (the same rules as `core`'s, so a refusal names its field):
 * each message says what to do (investor PRD 1.7).
 */
export function checkSignUp(
  data: FormData,
): { ok: true; value: SignUp; values: SignUpState['values'] } | ({ ok: false } & SignUpState) {
  const values = {
    email: text(data, 'email'),
    firstNames: text(data, 'firstNames'),
    lastName: text(data, 'lastName'),
    phone: text(data, 'phone'),
    consent: data.get('consent') === 'on',
  }
  const errors: SignUpState['errors'] = {}
  if (!EMAIL.test(values.email) || values.email.length > 254)
    errors.email = 'portal.signin.error.email'
  else if (!PLAIN.test(values.email)) errors.email = 'inv.signup.error.plain'
  if (!values.firstNames || values.firstNames.length > 120)
    errors.firstNames = 'inv.signup.error.first'
  if (!values.lastName || values.lastName.length > 120) errors.lastName = 'inv.signup.error.last'
  const phone = phoneOf(values.phone)
  // The kit's check (a mobile of the country the number names) and `core`'s own rule.
  if (phoneProblem(phoneValueOf(values.phone)) !== null || !PHONE.test(phone))
    errors.phone = 'inv.signup.error.phone'
  if (!values.consent) errors.consent = 'inv.signup.error.consent'
  if (Object.keys(errors).length > 0) return { ok: false, values, errors }
  return {
    ok: true,
    values,
    value: {
      email: values.email,
      firstNames: values.firstNames,
      lastName: values.lastName,
      phone,
      consent: true,
    },
  }
}
