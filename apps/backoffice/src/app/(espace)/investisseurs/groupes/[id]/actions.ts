'use server'

import { PATHS } from '@1vest/portal/server'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { withParam } from '../../../../../lib/answers'
import { dayOfInput } from '../../../../../lib/events'
import {
  type AccessRefusal,
  type ContactField,
  type ContactRefusal,
  contactRefusalOf,
  groupWrites,
  type RequestProposal,
  refusalOf,
  type ScopeKind,
} from '../../../../../lib/groups'
import { words } from '../../../../../lib/say'

/**
 * BO-32's row actions and BO-34's writes (D3 v174 `BO-34-modification`, v226 `BO-34-acces-etats`):
 * the LP's written request sent to `core`'s signed URL and read, then filed in the group's file;
 * an invitation, a change or a revocation by 1vest with its reason and, when it widens a right,
 * that request as its evidence. `core` decides every right (middle office and administrators,
 * `team.manage`) and every rule (the last administrator, the powers of a signatory).
 */

const page = (groupId: string) => `/investisseurs/groupes/${encodeURIComponent(groupId)}`
const accessTab = (groupId: string) => `${page(groupId)}?onglet=acces`

/** « Renvoyer l'invitation » from a row's menu: nothing to confirm, a new link sent. */
export async function resendInvitation(groupId: string, invitationId: string) {
  const answer = await groupWrites.invitation(invitationId, 'resend')
  if (answer.status === 401) redirect(PATHS.signIn)
  revalidatePath(page(groupId))
  redirect(
    withParam(
      accessTab(groupId),
      answer.status < 300 ? 'fait' : 'erreur',
      answer.status < 300 ? 'grp.resent' : 'grp.failed',
    ),
  )
}

/** Step 1: `core`'s signed URL for the request, counted among the day's uploads (#160). */
export async function prepareRequest(
  groupId: string,
  file: { mimeType: string; sizeBytes: number },
): Promise<{ key: string; url: string } | { error: string }> {
  const upload = await groupWrites.prepareRequest(groupId, file)
  if (upload.status === 401) redirect(PATHS.signIn)
  if (upload.status === 429) return { error: 'daily_cap' }
  if (upload.status === 400) return { error: 'content' }
  if (upload.status !== 201 || !upload.body.key || !upload.body.url) return { error: 'unavailable' }
  return { key: upload.body.key, url: upload.body.url }
}

/** Step 2: the request read, matched by `core` with the team. Nothing is filed yet. */
export async function readRequest(
  groupId: string,
  uploaded: { key: string; mimeType: string },
): Promise<RequestProposal | { error: 'unavailable' | 'daily_cap' | 'content' }> {
  const read = await groupWrites.readRequest(groupId, uploaded)
  if (read.status === 401) redirect(PATHS.signIn)
  if (read.status === 429) return { error: 'daily_cap' }
  if (read.status === 400) return { error: 'content' }
  if (read.status !== 200) return { error: 'unavailable' }
  return read.body as RequestProposal
}

/** What the form posts. */
export type AccessEntry = {
  groupId: string
  action: 'invite' | 'change' | 'revoke'
  grantId: string | null
  invitationId: string | null
  name: string
  email: string
  position: string
  outside: boolean
  /** `kind:id`. */
  scope: string
  role: string
  /** As typed, `31/03/2027`, or ''. */
  endsOn: string
  reason: string
  request: { key: string; mimeType: string; title: string } | null
}

const targetOf = (scope: string) => {
  const [kind, id] = scope.split(':') as [ScopeKind, string]
  return {
    kind,
    to: {
      clientGroupId: kind === 'client_group' ? id : null,
      holderId: kind === 'holder' ? id : null,
      subscriptionId: kind === 'subscription' ? id : null,
    },
  }
}

/**
 * « Envoyer l'invitation », « Enregistrer la modification », « Révoquer l'accès »: the request
 * filed first (it is the evidence of a widening), then the write; then the record's « Personnes
 * et accès » with what happened. A refusal comes back to the form, which keeps its entry.
 */
export async function saveAccess(entry: AccessEntry): Promise<AccessRefusal | undefined> {
  const reason = entry.reason.trim()
  if (!reason) return { field: 'reason', code: 'reason' }
  const typedEnd = entry.endsOn.trim()
  const endsOn = typedEnd ? dayOfInput(typedEnd) : null
  if (typedEnd && !endsOn) return { field: 'end', code: 'end.format' }
  const { kind, to } = targetOf(entry.scope)
  let evidenceDocumentId: string | null = null
  if (entry.request) {
    const filed = await groupWrites.fileRequest(entry.groupId, {
      key: entry.request.key,
      mimeType: entry.request.mimeType,
      title:
        entry.request.title.replace(/\.[a-z0-9]{2,4}$/i, '').slice(0, 200) ||
        (await words()).say('bo.grp.edit.request.title'),
      holderId: kind === 'holder' ? to.holderId : null,
    })
    if (filed.status === 401) redirect(PATHS.signIn)
    if (filed.status !== 201 || !filed.body.documentId)
      return { field: 'request', code: filed.status === 400 ? 'request.other' : 'failed' }
    evidenceDocumentId = filed.body.documentId
  }
  const answer =
    entry.action === 'invite'
      ? await groupWrites.invite({
          email: entry.email.trim(),
          name: entry.name.trim(),
          position: entry.position.trim() || null,
          role: entry.role,
          ...to,
          outside: entry.outside,
          endsOn,
          reason,
          evidenceDocumentId,
        })
      : entry.action === 'change' && entry.grantId
        ? await groupWrites.change(entry.grantId, {
            to: { role: entry.role, ...to, endsOn },
            reason,
            evidenceDocumentId,
          })
        : entry.action === 'revoke' && entry.grantId
          ? await groupWrites.end(entry.grantId, { reason })
          : entry.action === 'revoke' && entry.invitationId
            ? await groupWrites.invitation(entry.invitationId, 'revoke', reason)
            : null
  if (!answer) return { field: 'person', code: 'person' }
  if (answer.status === 401) redirect(PATHS.signIn)
  if (answer.status >= 300) return refusalOf(answer.body.fields)
  revalidatePath(page(entry.groupId))
  const done =
    entry.action === 'invite'
      ? 'grp.invited'
      : entry.action === 'change'
        ? 'grp.changed'
        : entry.invitationId
          ? 'grp.invitationRevoked'
          : 'grp.revoked'
  // D3 v226 `BO-34-acces-etats` 5: the row changed is marked « Modifié à l'instant ».
  const back = withParam(accessTab(entry.groupId), 'fait', done)
  redirect(
    entry.action === 'change' && entry.grantId
      ? `${back}&modifie=${encodeURIComponent(entry.grantId)}`
      : back,
  )
}

const salesforceTab = (groupId: string) => `${page(groupId)}?onglet=salesforce`

/**
 * « Contact 1vest », « Enregistrer » (D3 v226 `BO-32-groupe-etats` 3): the contact the client's
 * card names. `core` decides who may (sales, middle office, administrators) and checks each
 * field; a refusal comes back to the form, under its field, which keeps what was typed.
 */
export async function saveContact(
  groupId: string,
  entry: Record<ContactField, string>,
): Promise<ContactRefusal | undefined> {
  const answer = await groupWrites.contact(groupId, {
    name: entry.name,
    position: entry.position,
    email: entry.email,
    phone: entry.phone,
  })
  if (answer.status === 401) redirect(PATHS.signIn)
  if (answer.status === 400) return contactRefusalOf(answer.body.fields)
  if (answer.status >= 300) return { fields: {}, failed: true }
  revalidatePath(page(groupId))
  redirect(withParam(salesforceTab(groupId), 'fait', 'grp.contact.saved'))
}

/** « Reprendre les valeurs » (v226 3, the dialog): the correction dropped, the account's back. */
export async function resetContact(groupId: string): Promise<{ failed: true } | undefined> {
  const answer = await groupWrites.resetContact(groupId)
  if (answer.status === 401) redirect(PATHS.signIn)
  if (answer.status >= 300) return { failed: true }
  revalidatePath(page(groupId))
  redirect(withParam(salesforceTab(groupId), 'fait', 'grp.contact.reset'))
}
