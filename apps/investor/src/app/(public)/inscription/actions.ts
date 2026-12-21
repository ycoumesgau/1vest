'use server'

import { callerOf, cookieOptions, core, SIGNIN_COOKIE, SIGNUP_COOKIE } from '@1vest/portal/server'
import { cookies, headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { checkSignUp, type SignUpState } from '../../../lib/sign-up'

/** How long the address waits in its cookie for the code: the code's ten minutes. */
const CODE_SECONDS = 10 * 60

/**
 * INV-05's « Créer mon compte »: the four details and the consent to `core`, which keeps them
 * sealed until the code is used (the account is born then). The address goes to the sign-in
 * cookie, as INV-01's does, and the visitor to INV-02. A refusal comes back with what was typed.
 */
export async function signUp(_state: SignUpState, data: FormData): Promise<SignUpState> {
  const checked = checkSignUp(data)
  if (!checked.ok) return { values: checked.values, errors: checked.errors }
  const { email, ...rest } = checked.value
  const answer = await core.requestCode('investor', email, callerOf({ headers: await headers() }), {
    signUp: rest,
  })
  // A refusal shows the fields as typed, not as sent (« +33 6 00 00 00 42 »).
  const { values } = checked
  if (answer.status === 429) {
    return { values, errors: {}, banner: answer.body.error === 'daily_cap' ? 'daily' : 'codes' }
  }
  if (answer.status === 400 && answer.body.error === 'invalid_email') {
    return { values, errors: { email: 'inv.signup.error.plain' } }
  }
  if (answer.status !== 202) return { values, errors: {}, banner: 'unavailable' }
  const jar = await cookies()
  jar.set(SIGNIN_COOKIE, email, cookieOptions(CODE_SECONDS))
  jar.set(SIGNUP_COOKIE, '1', cookieOptions(CODE_SECONDS))
  redirect('/connexion/code')
}
