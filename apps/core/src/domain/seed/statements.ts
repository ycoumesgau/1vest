import { createHash } from 'node:crypto'
import type { document, holder, operation } from '../db/schema'
import {
  PORTFOLIO_STATEMENT_CATEGORY,
  STATEMENT_DATES,
  statementTitle,
} from '../documents/portfolio-statement'
import { seedStatementKey } from '../documents/seed-documents'
import { seedId } from './ids'

type Insert<T extends { $inferInsert: unknown }> = T['$inferInsert']

const HELD: Partial<Record<string, 1 | -1>> = {
  subscription: 1,
  capital_call: 1,
  transfer: 1,
  redemption: -1,
}

/**
 * The portfolio statements of each person the seed holds units for, at each quarter end the
 * demonstration keeps (D1 suite v11 `DocReleve`, « Relevé de portefeuille » in « Mes documents »):
 * a personal document of the holder, in French, dated the day it was issued, its period the
 * quarter's end. The row holds no bytes: the store renders the statement at its first read
 * (`seed-documents.ts`), from the ledger up to that date. Whether her firm reads it is decided at
 * each request (`authorize`, #253).
 */
export function statementRows(input: {
  holders: Insert<typeof holder>[]
  operations: Insert<typeof operation>[]
}): Insert<typeof document>[] {
  const people = input.holders.filter((h) => h.personId && h.id)
  return STATEMENT_DATES.flatMap(({ asOf, issuedOn }) =>
    people.flatMap((h) => {
      const holderId = h.id as string
      const ops = input.operations.filter((o) => o.holderId === holderId && o.valueDate <= asOf)
      const units = new Map<string, number>()
      for (const o of ops) {
        const sign = HELD[o.type] ?? 0
        units.set(o.shareClassId, (units.get(o.shareClassId) ?? 0) + sign * o.unitsScaled)
      }
      if (![...units.values()].some((n) => n > 0)) return []
      const storageKey = seedStatementKey(holderId, asOf)
      const issued = new Date(`${issuedOn}T08:00:00Z`)
      return [
        {
          id: seedId('document', `statement:${holderId}:${asOf}`),
          class: 'personal' as const,
          category: PORTFOLIO_STATEMENT_CATEGORY,
          title: statementTitle(asOf, 'fr'),
          holderId,
          periodEnd: asOf,
          language: 'fr',
          visibility: 'holder' as const,
          storageKey,
          mimeType: 'application/pdf',
          sizeBytes: 0,
          sha256: createHash('sha256').update(storageKey).digest('hex'),
          source: 'generated',
          publishedAt: issued,
          createdAt: issued,
        },
      ]
    }),
  )
}
