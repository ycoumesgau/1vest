import type { NewMember } from '../invitations/service'
import type { RightTo, TeamConfirmation } from './team'

/** The request's words, read as the team's domain takes them (INV-72, BO-34). */
type Input = Record<string, unknown>

const text = (input: Input, key: string): string | null =>
  typeof input[key] === 'string' ? (input[key] as string) : null

/** A member to invite, from a request's body (`POST …/invitations`, `…/team/code`). */
export function memberOf(input: Input): NewMember {
  const locale = text(input, 'locale')
  return {
    email: text(input, 'email') ?? '',
    name: text(input, 'name') ?? '',
    role: (text(input, 'role') ?? '') as NewMember['role'],
    clientGroupId: text(input, 'clientGroupId'),
    holderId: text(input, 'holderId'),
    subscriptionId: text(input, 'subscriptionId'),
    outside: input.outside === true,
    endsOn: text(input, 'endsOn'),
    personId: text(input, 'personId'),
    reason: text(input, 'reason'),
    evidenceDocumentId: text(input, 'evidenceDocumentId'),
    message: text(input, 'message'),
    position: text(input, 'position'),
    locale: locale === 'en' ? 'en' : 'fr',
  }
}

/** What a right becomes (`POST …/grants/{id}/actions/change`, `to`). */
export function rightTo(input: Input): RightTo {
  return {
    role: (text(input, 'role') ?? '') as RightTo['role'],
    clientGroupId: text(input, 'clientGroupId'),
    holderId: text(input, 'holderId'),
    subscriptionId: text(input, 'subscriptionId'),
    endsOn: text(input, 'endsOn'),
  }
}

/** How a change is confirmed: the code, or 1vest's reason and evidence. */
export function confirmationOf(input: Input): TeamConfirmation {
  return {
    method: 'email_code',
    code: input.code,
    reason: text(input, 'reason'),
    evidenceDocumentId: text(input, 'evidenceDocumentId'),
  }
}
