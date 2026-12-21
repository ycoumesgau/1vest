import { SIGN_IN_HELP_CEILING, SIGN_IN_HELP_PER_ADDRESS } from '../auth/help-limits'
import { LIVE_DAILY, LIVE_NIGHTLY, LIVE_PER_ACCOUNT, LIVE_TOTAL } from '../files/live-screening'
import {
  EMAILS_DEFAULT,
  EMAILS_PARAMETER,
  OUTSIDE_EMAILS_DEFAULT,
  OUTSIDE_EMAILS_PARAMETER,
} from '../outbox/outside'
import { PUSHES_PER_DAY_DEFAULT, PUSHES_PER_DAY_PARAMETER } from '../outbox/push-parameters'
import { CAPS, type CappedFeature, CEILINGS } from './caps'
import type { DemoLimit } from './limit-value'
import { PREPARED_STARTS } from './start-cap'

/** A cap of the demo as the CMS lists it: its key, the code's value, and what it bounds. */
export type DemoLimitEntry = DemoLimit & { readonly description: string }

/** What each per-account (or per-visitor) cap of `CAPS` counts, for the builders. */
const FEATURES: Record<CappedFeature, string> = {
  uploads: 'Documents uploaded (each signed upload URL)',
  readings: 'Automatic readings of a document (paper form, evidence, piece)',
  assistant: 'Questions to Claire, the assistant (chat, copilot)',
  video_sessions: 'Video sessions with Claire',
  salesforce_resync: 'Salesforce resynchronisations (BO-93)',
  integration_resync: 'Resynchronisations of the screening, the register and push (BO-93)',
  translations: 'Translations of a holding’s activity (BO-63)',
  meeting_packs: 'Meeting packs assembled or regenerated (PAR-71)',
  site_readings: 'Readings of a firm’s site (PAR-61 « Relire le site »)',
  bulk_files: 'Files of a bulk deposit (BO-71), each signed upload URL',
  bulk_readings: 'Files of a bulk deposit (BO-71) read',
  contact_requests: 'Requests « Écrire à 1vest » (INV-105)',
  company_searches: 'Searches of the public company register at INV-60 « Une autre société »',
}

const per = (unit: string) => (feature: CappedFeature) =>
  `${FEATURES[feature]}, per ${unit} and per day (from midnight in Paris).`

/**
 * Every cap of the demo, in the order the CMS shows them (`cms/collections/DemoCaps.ts`): the
 * e-mails and the pushes, each feature's share, the day's ceilings over all visitors, the live
 * screening's. One key each, written once in the CMS by the seed (`ensureDemoCaps`), and read by
 * `limitOf` wherever the cap is enforced. A cap added to the code joins this list, or the CMS
 * cannot set it: `limits.test.ts` finds every key of a cap in the domain's code (`…_per_day`,
 * `…_per_night`, `…_total`) and refuses one missing here; a cap with no such key is held by review.
 */
export const DEMO_LIMITS: readonly DemoLimitEntry[] = [
  {
    parameter: EMAILS_PARAMETER,
    fallback: EMAILS_DEFAULT,
    description:
      'E-mails sent per day in all, the demo mailbox included, under the sending service’s plan (100 a day, 3,000 a month).',
  },
  {
    parameter: OUTSIDE_EMAILS_PARAMETER,
    fallback: OUTSIDE_EMAILS_DEFAULT,
    description:
      'E-mails per day to created accounts’ own addresses, outside the demo mailbox; counted within the e-mails in all.',
  },
  {
    parameter: PUSHES_PER_DAY_PARAMETER,
    fallback: PUSHES_PER_DAY_DEFAULT,
    description: 'Push notifications sent to the mobile app per day, in all.',
  },
  ...(Object.keys(CAPS) as CappedFeature[]).map((feature) => ({
    parameter: CAPS[feature].parameter,
    fallback: CAPS[feature].fallback,
    description: (feature in CEILINGS ? per('visitor (or account)') : per('account'))(feature),
  })),
  ...(Object.keys(CEILINGS) as (keyof typeof CEILINGS)[]).map((feature) => ({
    ...CEILINGS[feature],
    description: `${FEATURES[feature]}, all visitors together, per day (from midnight in Paris).`,
  })),
  {
    ...PREPARED_STARTS.visitor,
    description:
      'Starts of a guided journey that makes a file (a client, an account, pieces, an order), per visitor and per day.',
  },
  {
    ...PREPARED_STARTS.platform,
    description:
      'Starts of a guided journey that makes a file, all visitors together, per day; keeps a script from filling the database.',
  },
  {
    ...SIGN_IN_HELP_PER_ADDRESS,
    description:
      'Messages « Écrire à 1vest » of « Aide à la connexion », per address typed and per day (from midnight in Paris); they go to the demo mailbox only.',
  },
  {
    ...SIGN_IN_HELP_CEILING,
    description:
      'Messages « Écrire à 1vest » of « Aide à la connexion », all addresses together, per day.',
  },
  {
    ...LIVE_PER_ACCOUNT,
    description:
      'Live screening queries (OpenSanctions, paid) caused by one account per day; a person is one query, an entity three or four.',
  },
  {
    ...LIVE_DAILY,
    description: 'Live screening queries (OpenSanctions, paid) per day, all accounts together.',
  },
  {
    ...LIVE_NIGHTLY,
    description: 'Live screening queries the nightly pass may send per day.',
  },
  {
    ...LIVE_TOTAL,
    description:
      'Live screening queries in all, kept by the reset: under the credits left on the provider’s account (1,874 on 6 December 2026, never recharged). Past them, queries fail.',
  },
].map(({ parameter, fallback, description }) => ({ parameter, fallback, description }))

/** The keys of the caps: none is a house parameter of BO-94. */
export const DEMO_LIMIT_KEYS: ReadonlySet<string> = new Set(DEMO_LIMITS.map((l) => l.parameter))
