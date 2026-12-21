import { cookies } from 'next/headers'

/**
 * A code `core` sent for this order, kept as a marker for its ten minutes: « Signer » goes to
 * `core` only after `core` itself answered that it sent one. While `core` serves no
 * `signature-code` (#68), no code is ever issued, so nothing is signed with digits `core` never
 * checks.
 */
const name = (id: string, purpose: 'sign' | 'mandate') =>
  `iv_inv_code_${purpose}_${id.replace(/[^0-9a-f]/g, '')}`

export async function markIssued(id: string, purpose: 'sign' | 'mandate') {
  ;(await cookies()).set(name(id, purpose), '1', {
    httpOnly: true,
    sameSite: 'strict',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 600,
  })
}

export async function wasIssued(id: string, purpose: 'sign' | 'mandate') {
  return (await cookies()).get(name(id, purpose))?.value === '1'
}

/** The order left the signature (`ask_change`): `core` spent its signature codes, so does the portal. */
export async function forgetIssued(id: string) {
  ;(await cookies()).delete(name(id, 'sign'))
}
