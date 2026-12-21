import { and, eq, inArray } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { loadRights } from '../domain/access/authorize'
import {
  proposeDraft,
  SUGGESTION_ACCEPTED,
  SUGGESTION_DISMISSED,
} from '../domain/assistant/proposals'
import * as t from '../domain/db/schema'
import { seedId } from '../domain/seed/ids'
import { openRoutes, type RouteKit } from './route-kit'

/**
 * BO-46's routes as the back office calls them (`apps/backoffice/src/lib/copilot.ts`): a draft
 * the copilot wrote, read by its author, then taken up or dismissed once, each decision the line
 * its name says on the file's « Historique ».
 */

let kit: RouteKit
let fileId: string
beforeAll(async () => {
  kit = await openRoutes()
  const [file] = await kit.db
    .select({ id: t.investorFile.id })
    .from(t.investorFile)
    .where(
      and(
        eq(t.investorFile.isCurrent, 'yes'),
        inArray(t.investorFile.status, ['in_review', 'info_requested', 'approved', 'update_due']),
      ),
    )
    .limit(1)
  fileId = file?.id as string
}, 120_000)
afterAll(async () => kit?.close())

const COMPLIANCE = seedId('user', 'staff-compliance')

async function drafted() {
  const rights = await loadRights(kit.db, {
    sessionId: 'test',
    userId: COMPLIANCE,
    audience: 'backoffice',
  })
  const out = (await proposeDraft(
    { db: kit.db, rights, locale: 'fr', lexicon: async () => [], context: { file: fileId } },
    {
      subject: { kind: 'piece', piece: 'proof_of_address' },
      addressee: 'investor',
      summary: 'Demander un justificatif de domicile récent.',
      message: 'Bonjour, pourriez-vous déposer un justificatif de domicile récent ?',
    } as never,
  )) as { draft: { id: string } }
  return out.draft.id
}

const lineOf = async (proposalId: string) => {
  const lines = await kit.db
    .select({ action: t.timelineEvent.action, after: t.timelineEvent.after })
    .from(t.timelineEvent)
    .where(eq(t.timelineEvent.subjectId, fileId))
  return lines
    .filter((l) => (l.after as { proposalId?: string } | null)?.proposalId === proposalId)
    .map((l) => l.action)
}

const decide = (token: string, id: string, action: string) =>
  kit.call(
    'POST',
    '[audience]/assistant/proposals/[id]/actions/[action]',
    { audience: 'backoffice', id, action },
    { token },
  )

describe('the copilot’s draft through its routes (BO-46)', () => {
  it('is read by its author, and « Écarter » dismisses it, logged as dismissed', async () => {
    const token = await kit.signIn('bo-compliance', 'backoffice')
    const id = await drafted()
    const read = await kit.call(
      'GET',
      '[audience]/assistant/proposals/[id]',
      { audience: 'backoffice', id },
      { token },
    )
    expect(read.status).toBe(200)
    expect(read.body.status).toBe('proposed')
    const dismissed = await decide(token, id, 'dismiss')
    expect(dismissed.status).toBe(200)
    expect(dismissed.body.status).toBe('rejected')
    expect(await lineOf(id)).toEqual([SUGGESTION_DISMISSED])
    expect((await decide(token, id, 'accept')).status).toBe(409)
  })

  it('« Reprendre » takes it up, logged as accepted; another action is not found', async () => {
    const token = await kit.signIn('bo-compliance', 'backoffice')
    const id = await drafted()
    expect((await decide(token, id, 'approve')).status).toBe(404)
    const taken = await decide(token, id, 'accept')
    expect(taken.status).toBe(200)
    expect(taken.body.status).toBe('accepted')
    expect(await lineOf(id)).toEqual([SUGGESTION_ACCEPTED])
  })

  it('is no one else’s to read or decide', async () => {
    const id = await drafted()
    const other = await kit.signIn('bo-compliance2', 'backoffice')
    const read = await kit.call(
      'GET',
      '[audience]/assistant/proposals/[id]',
      { audience: 'backoffice', id },
      { token: other },
    )
    expect(read.status).toBe(404)
    expect((await decide(other, id, 'dismiss')).status).toBe(404)
  })
})
