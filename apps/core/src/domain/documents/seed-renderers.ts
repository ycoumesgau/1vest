import type { Database } from '../db/client'
import type { SeedRenderers } from './seed-documents'

/**
 * The renderers of the seed's documents on a database (`seed-documents.ts`): an order's signed
 * form, a holder's statement, an LP's notice and a simulated fund's report, rules and key information documents, loaded when first
 * needed.
 */
export const seedRenderers = (db: () => Database): SeedRenderers => ({
  form: async (holder, order) =>
    (await import('../signing/service')).renderSeededForm(db(), holder, order),
  statement: async (holder, asOf) =>
    (await import('./portfolio-statement')).renderPortfolioStatement(db(), holder, asOf),
  eventNotice: async (holder, entitlement) =>
    (await import('./simulated-fund-documents')).renderEventNotice(db(), holder, entitlement),
  fundReport: async (fund, asOf) =>
    (await import('./simulated-fund-documents')).renderFundReport(db(), fund, asOf),
  fundTerms: async (fund, shareClassId) =>
    (await import('./simulated-fund-terms')).renderFundTerms(
      db(),
      fund,
      shareClassId ? { kind: 'kid', shareClassId } : { kind: 'regulation' },
    ),
})
