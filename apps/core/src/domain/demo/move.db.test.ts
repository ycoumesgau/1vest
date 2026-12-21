import { randomUUID } from 'node:crypto'
import { and, eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import { memoryStorage } from '../documents/storage'
import { declareChange } from '../files/update'
import { type Kit, openKit, value } from '../test-kit'
import { guidedRun, moveGuidedRun } from './guided'
import { pieceClientOf } from './run-file'
import { startJourneyAt } from './start'

/**
 * J6 « Déclarer un déménagement » (PRD 50, S-E): a start makes a client of the reserve, followed
 * by Julien Abadie, whose file is approved; step 1 is validated when they declare a new country
 * (`declareChange`), and from then the guide's sample proof bears the new address and its
 * example gives the tax residence there.
 */
const MAILBOX = 'demo.mailbox@example.test'
const NOW = new Date('2026-12-14T09:00:00Z')
let kit: Kit
const storage = memoryStorage()

beforeAll(async () => {
  kit = await openKit()
}, 180_000)
afterAll(async () => kit?.close())

const visitor = randomUUID()
const read = async (run: string) =>
  (await guidedRun(kit.db, visitor, run)) as NonNullable<Awaited<ReturnType<typeof guidedRun>>>

describe('a start of J6', () => {
  it('makes an approved file at step 1, validated once its client declares a new country', async () => {
    const run = value(
      await startJourneyAt(
        kit.db,
        visitor,
        { journey: 'J6', entry: 'client' },
        { mailbox: MAILBOX, storage, now: NOW },
      ),
    )
    expect(run.step).toBe(1)
    const [file] = await kit.db
      .select()
      .from(t.investorFile)
      .where(
        and(
          eq(t.investorFile.holderId, run.holderId as string),
          eq(t.investorFile.isCurrent, 'yes'),
        ),
      )
    expect(file?.status).toBe('approved')
    const before = await read(run.id)
    expect([before.validated, before.steps[0]?.at, before.steps.length]).toEqual([
      false,
      '/profil',
      4,
    ])
    // Nothing declared yet: the proof is of the address the file holds, in France.
    expect((await pieceClientOf(kit.db, run, NOW))?.address.country ?? 'FR').toBe('FR')
    expect(await moveGuidedRun(kit.db, visitor, run.id, { step: 2 })).toMatchObject({
      ok: false,
      fields: { step: 'not_done' },
    })

    // INV-100 « Je m'installe dans un autre pays », by the client in person.
    const client = await kit.as(before.file?.userId as string, 'investor', NOW)
    value(
      await declareChange(kit.db, client, file?.id as string, {
        change: 'country',
        residenceCountry: 'LU',
      }),
    )
    const after = await read(run.id)
    expect(after.validated).toBe(true)
    const piece = await pieceClientOf(kit.db, run, NOW)
    expect(piece?.address).toEqual({
      line1: '14, rue de la Démonstration',
      postalCode: 'L-1450',
      city: 'Luxembourg',
      country: 'LU',
    })
    value(await moveGuidedRun(kit.db, visitor, run.id, { step: 2 }))
    const update = (await read(run.id)).steps[1]?.examples?.find(
      (e) => e.page === '^/profil/dossier/mise-a-jour$',
    )
    expect(update?.blocks).toEqual([
      { kind: 'tax_residence', data: { residences: [{ country: 'LU', tin: 'LU0000000000017' }] } },
    ])
    // Step 2 waits for the update sent with the client's code.
    expect((await read(run.id)).validated).toBe(false)
  })
})
