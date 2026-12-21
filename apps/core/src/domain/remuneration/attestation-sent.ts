import { and, eq } from 'drizzle-orm'
import type { Database } from '../db/client'
import * as t from '../db/schema'

/**
 * For the tests: a firm's yearly attestation draft signed and sent, as PAR-62 leaves it, with an
 * empty content. The statements' holds are derived from it (#770), so lifting the run's record
 * alone no longer lets a statement through.
 */
export async function attestationSent(
  db: Database,
  firmId: string,
  year: number,
  by: string,
  at = new Date('2026-11-28T15:00:00Z'),
) {
  await db
    .update(t.qualityAttestation)
    .set({
      status: 'sent',
      step: 3,
      signedBy: by,
      signedAt: at,
      content: {} as NonNullable<typeof t.qualityAttestation.$inferInsert.content>,
    })
    .where(
      and(
        eq(t.qualityAttestation.adviserFirmId, firmId),
        eq(t.qualityAttestation.year, year),
        eq(t.qualityAttestation.status, 'draft'),
      ),
    )
}
