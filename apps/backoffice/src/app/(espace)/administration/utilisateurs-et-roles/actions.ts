'use server'

import { PATHS } from '@1vest/portal/server'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { outcome, withParam } from '../../../../lib/answers'
import { write } from '../../../../lib/core'

const BACK = '/administration/utilisateurs-et-roles'

/**
 * « Enregistrer » of BO-90 « Modifier » (D3 v167): the roles ticked, the second approval and the
 * reason, to `core`, which checks them, refuses the last or one's own administration and logs
 * the change. Saved, the table says so in a toast; refused, the panel stays open with the reason.
 */
export async function saveRoles(form: FormData) {
  const id = String(form.get('id') ?? '')
  const roles = form.getAll('roles').map(String)
  const answer = await write(
    `staff-accounts/${encodeURIComponent(id)}/roles`,
    {
      roles,
      secondApproval: form.get('secondApproval') === '1',
      reason: String(form.get('reason') ?? ''),
    },
    'PUT',
  )
  if (answer.status === 401) redirect(PATHS.signIn)
  const error = outcome(answer.status, answer.body)
  if (error) redirect(withParam(withParam(BACK, 'modifier', id), 'erreur', error))
  revalidatePath('/', 'layout')
  redirect(withParam(BACK, 'enregistre', id))
}
