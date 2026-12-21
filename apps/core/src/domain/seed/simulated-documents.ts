import { createHash } from 'node:crypto'
import type { document, eventEntitlement, fund, fundEvent, shareClass } from '../db/schema'
import { eventNoticeKey, fundReportKey, fundTermsKey } from '../documents/seed-documents'
import {
  CALL_NOTICE_CATEGORY,
  DISTRIBUTION_NOTICE_CATEGORY,
  eventNoticeTitle,
  FUND_REPORT_CATEGORY,
  fundReportTitle,
  isSimulatedInstitutional,
  reportIssuedOn,
} from '../documents/simulated-fund-documents'
import {
  KID_CATEGORY,
  REGULATION_CATEGORY,
  TERMS_AT,
  termsTitle,
} from '../documents/simulated-fund-terms'
import { seedId } from './ids'
import { lastQuarterEnd } from './institutional'

type Insert<T extends { $inferInsert: unknown }> = T['$inferInsert']

const hashOf = (key: string) => createHash('sha256').update(key).digest('hex')
const dayOf = (at: Date | string) => new Date(at).toISOString().slice(0, 10)

/**
 * The documents of the simulated institutional funds (the owner, 14 December 2026), as rows with
 * no bytes: the store renders each at its first read (`seed-documents.ts`), from what the
 * database holds then. Each LP gets the notice of every call or distribution of such a fund it is
 * entitled to, once the event is confirmed, dated that day; each such fund gets its report at the
 * quarter end it last communicated (`lastQuarterEnd`), for the fund's holders; and its rules and
 * each class's key information document, in the catalogue, which an LP team's commitment and its
 * signatories open (`simulated-fund-terms.ts`). A fund that is not
 * a simulated institutional one (`isSimulatedInstitutional`: not VYC nor VYO) gets none.
 */
export function simulatedDocumentRows(input: {
  today: string
  funds: Insert<typeof fund>[]
  shareClasses: Insert<typeof shareClass>[]
  events: Insert<typeof fundEvent>[]
  entitlements: Insert<typeof eventEntitlement>[]
}): Insert<typeof document>[] {
  const simulated = input.funds.filter(
    (f) =>
      f.id &&
      isSimulatedInstitutional(
        { simulated: f.simulated ?? false },
        input.shareClasses.filter((c) => c.fundId === f.id),
      ),
  )
  const ids = new Set(simulated.map((f) => f.id as string))
  const events = new Map(
    input.events
      .filter(
        (e) =>
          ids.has(e.fundId) &&
          (e.kind === 'capital_call' || e.kind === 'distribution') &&
          (e.status === 'confirmed' || e.status === 'paid') &&
          e.confirmedAt,
      )
      .map((e) => [e.id as string, e]),
  )
  const notices = input.entitlements.flatMap((n) => {
    const e = events.get(n.fundEventId)
    if (!e || !n.id) return []
    const kind = e.kind as 'capital_call' | 'distribution'
    const at = new Date(e.confirmedAt as Date)
    const storageKey = eventNoticeKey(n.holderId, n.id)
    return [
      {
        id: seedId('document', `event-notice:${n.id}`),
        class: 'personal' as const,
        category: kind === 'capital_call' ? CALL_NOTICE_CATEGORY : DISTRIBUTION_NOTICE_CATEGORY,
        title: eventNoticeTitle(kind, dayOf(at), 'fr'),
        fundId: e.fundId,
        shareClassId: n.shareClassId ?? e.shareClassId ?? null,
        holderId: n.holderId,
        fundEventId: n.fundEventId,
        language: 'fr' as const,
        visibility: 'holder' as const,
        storageKey,
        mimeType: 'application/pdf',
        sizeBytes: 0,
        sha256: hashOf(storageKey),
        source: 'generated',
        publishedAt: at,
        createdAt: at,
      },
    ]
  })
  const asOf = lastQuarterEnd(input.today)
  const issued = new Date(`${reportIssuedOn(asOf)}T08:00:00Z`)
  const reports = simulated.map((f) => {
    const storageKey = fundReportKey(f.id as string, asOf)
    return {
      id: seedId('document', `simulated-report:${f.id}:${asOf}`),
      class: 'generic' as const,
      category: FUND_REPORT_CATEGORY,
      title: fundReportTitle(asOf, 'fr'),
      fundId: f.id as string,
      periodEnd: asOf,
      language: 'fr' as const,
      visibility: 'fund_holders' as const,
      storageKey,
      mimeType: 'application/pdf',
      sizeBytes: 0,
      sha256: hashOf(storageKey),
      source: 'generated',
      publishedAt: issued,
      createdAt: issued,
    }
  })
  const terms = simulated.flatMap((f) => {
    const fundId = f.id as string
    const classes = input.shareClasses.filter((c) => c.fundId === fundId && c.id)
    return [null, ...classes].map((c) => {
      const storageKey = fundTermsKey(fundId, c ? (c.id as string) : null)
      return {
        id: seedId('document', `simulated-terms:${fundId}:${c ? c.id : 'regulation'}`),
        class: 'generic' as const,
        category: c ? KID_CATEGORY : REGULATION_CATEGORY,
        title: termsTitle(c ? 'kid' : 'regulation', c?.code ?? '', 'fr'),
        fundId,
        shareClassId: c ? (c.id as string) : null,
        language: 'fr' as const,
        visibility: 'catalogue' as const,
        storageKey,
        mimeType: 'application/pdf',
        sizeBytes: 0,
        sha256: hashOf(storageKey),
        source: 'generated',
        publishedAt: TERMS_AT,
        createdAt: TERMS_AT,
      }
    })
  })
  return [...notices, ...reports, ...terms]
}
