import type { Copilot } from './assistant/provider'
import type { Audience, Me } from './core'

/**
 * The copilot's name in the back office (D0 v103): by the person's role, the middle office first,
 * then compliance, then sales; an administrator alone keeps the assistant's own (no frame names an
 * administrator's copilot).
 */
export function copilotOf(audience: Audience, me: Pick<Me, 'staffRoles'>): Copilot | undefined {
  if (audience !== 'backoffice') return undefined
  return (['middle_office', 'compliance', 'sales'] as const).find((role) =>
    me.staffRoles.includes(role),
  )
}
