import { and, desc, eq, isNull } from 'drizzle-orm'
import { afterAll, beforeAll, expect, it } from 'vitest'
import * as t from '../domain/db/schema'
import { parisDay } from '../domain/files/fields'
import { seedId } from '../domain/seed/ids'
import { openRoutes, type RouteKit } from './route-kit'

/**
 * « Modifier » on « Résidence fiscale et statut » of a file « À jour » (#954, D1 suite v12
 * `MiseAJourFiscalite`): the holder in person opens her update for the tax block, which INV-106
 * edits in place with the PEP status; « Annuler mes changements » puts both blocks back.
 */
const FILE = seedId('investor_file', 'client-1')

let kit: RouteKit
let client: string

beforeAll(async () => {
  kit = await openRoutes()
  client = await kit.signIn('client1', 'investor')
}, 240_000)
afterAll(async () => kit?.close())

const action = (action: string, body: object = {}) =>
  kit.call(
    'POST',
    '[audience]/files/[id]/actions/[action]',
    { audience: 'investor', id: FILE, action },
    { token: client, body },
  )
const save = (kind: string, data: unknown) =>
  kit.call(
    'PUT',
    '[audience]/files/[id]/blocks/[kind]',
    { audience: 'investor', id: FILE, kind },
    { token: client, body: { data } },
  )
const current = async (kind: 'tax_residence' | 'pep_status') =>
  (
    await kit.db
      .select()
      .from(t.fileBlock)
      .where(
        and(
          eq(t.fileBlock.investorFileId, FILE),
          eq(t.fileBlock.kind, kind),
          isNull(t.fileBlock.supersededAt),
        ),
      )
  )[0]

it('opens for the tax block; « Annuler mes changements » puts it back with the PEP status', async () => {
  const opened = await action('open_update', { block: 'tax_residence' })
  expect(opened.status).toBe(200)
  const read = await kit.call(
    'GET',
    '[audience]/files/[id]',
    { audience: 'investor', id: FILE },
    { token: client },
  )
  expect(read.body.update).toMatchObject({ edit: 'tax_residence', sentAt: null, answerBy: null })

  const tax = await current('tax_residence')
  const pep = await current('pep_status')
  expect((await save('pep_status', { isPep: false, closeToPep: true, relative: {} })).status).toBe(
    200,
  )
  expect((await save('tax_residence', { ...(tax?.data as object) })).status).toBe(200)

  // Its review date come during it, her changes are put back, both blocks.
  await kit.db
    .update(t.investorFile)
    .set({ nextReviewAt: parisDay(new Date()) })
    .where(eq(t.investorFile.id, FILE))
  const back = await action('discard_block', { kind: 'tax_residence' })
  expect(back.status).toBe(200)
  expect(back.body.kind).toBe('tax_residence')
  expect((await current('pep_status'))?.data).toEqual(pep?.data)
  expect((await current('tax_residence'))?.data).toEqual(tax?.data)
  const lines = await kit.db
    .select({ after: t.timelineEvent.after })
    .from(t.timelineEvent)
    .where(
      and(eq(t.timelineEvent.subjectId, FILE), eq(t.timelineEvent.action, 'file.block_discarded')),
    )
    .orderBy(desc(t.timelineEvent.seq))
  expect(lines.map((l) => (l.after as { kind: string }).kind).sort()).toEqual([
    'pep_status',
    'tax_residence',
  ])
  // Only for the block she opened it for: the situation is not this update's.
  expect(
    (await action('discard_block', { kind: 'wealth_and_source_of_funds' })).body,
  ).toMatchObject({ fields: { kind: 'not_opened_for' } })
})
