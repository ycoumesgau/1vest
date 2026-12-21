import { createHash } from 'node:crypto'
import type {
  clientReview,
  document,
  holder,
  household,
  householdMember,
  person,
  qualityAttestation,
  relationship,
} from '../db/schema'
import { seedId } from './ids'
import { ADVISER_FIRM, aliasAddress, CLIENT_1 } from './personas'

type Insert<T extends { $inferInsert: unknown }> = T['$inferInsert']

const holderKey = (key: string) => seedId('holder', key)
const personKey = (key: string) => seedId('person', key)

/**
 * Anne Santerre (« Foyer Santerre », D2 PAR-62): Olivier's wife, a client through Alcyon Invest,
 * whose officer she is, with no holding in her own name. Screened on 2026-12-01 against
 * OpenSanctions: no candidate; the closest (0.57) share the last name only.
 */
export const ANNE_SANTERRE = {
  key: 'client-anne-santerre',
  civility: 'Mme',
  firstNames: 'Anne',
  lastName: 'Santerre',
  alias: 'client-anne-santerre',
}

/**
 * The households the canvases draw (D2 PAR-62): the subscribers of one household, by key. Every
 * other subscriber of a firm is a household of one, named by its client.
 */
const GROUPS: readonly {
  key: string
  name: string
  holders: string[]
  extra?: string[]
  /** A member's tie to the main contact, the first holder's person (« Épouse », D2 v148). */
  ties?: Record<string, 'spouse' | 'partner' | 'child' | 'parent'>
}[] = [
  {
    key: 'mercadier',
    name: 'Foyer Mercadier',
    holders: ['client-antoine-mercadier', 'client-corentin-mercadier'],
  },
  {
    key: 'santerre',
    name: 'Foyer Santerre',
    holders: [
      'client-olivier-santerre',
      'company-santerre-participations',
      'company-alcyon-invest',
    ],
    extra: [ANNE_SANTERRE.key],
    ties: { [ANNE_SANTERRE.key]: 'spouse' },
  },
]

/**
 * The reviews of 2026 recorded before the attestation began (D2 PAR-62, step 1: 8 done, 1
 * declined, 1 with no answer, 2 with none), by the client's key.
 */
const REVIEWS: readonly {
  clients: string[]
  on: string
  outcome: 'done' | 'offered_declined' | 'offered_no_answer'
  channel: 'meeting' | 'video' | 'phone' | 'mail'
  /** A report kept at the firm (D2 v148 `PAR-62-liste`: « Gardé au cabinet »). */
  report?: boolean
}[] = [
  { clients: ['client-lescure'], on: '2026-10-02', outcome: 'offered_no_answer', channel: 'mail' },
  { clients: ['client-ravier'], on: '2026-09-05', outcome: 'offered_declined', channel: 'phone' },
  {
    clients: ['client-antoine-mercadier', 'client-corentin-mercadier'],
    on: '2026-09-18',
    outcome: 'done',
    channel: 'meeting',
  },
  {
    clients: ['client-olivier-santerre', ANNE_SANTERRE.key],
    on: '2026-06-23',
    outcome: 'done',
    channel: 'video',
    report: true,
  },
  { clients: [CLIENT_1.key], on: '2026-11-09', outcome: 'done', channel: 'meeting', report: true },
  { clients: ['client-barthes'], on: '2026-11-24', outcome: 'done', channel: 'meeting' },
  { clients: ['client-vetelay'], on: '2026-06-30', outcome: 'done', channel: 'video' },
  { clients: ['client-quintrel'], on: '2026-05-19', outcome: 'done', channel: 'phone' },
  { clients: ['client-lestrade'], on: '2026-04-14', outcome: 'done', channel: 'meeting' },
  { clients: ['client-jaouen'], on: '2026-01-14', outcome: 'done', channel: 'video' },
]

/** « Commencée le 28/11/2026 », « Enregistré à 09:40 » (Paris): the head's draft of 2026. */
const ATTESTATION_STARTED = new Date('2026-11-28T08:20:00.000Z')
const ATTESTATION_SAVED = new Date('2026-11-28T08:40:00.000Z')

/**
 * The households of every firm's subscribers (foundations 4.6), their clients, Hélianthe's
 * reviews of 2026 and its attestation 2026 begun (D2 PAR-62 and PAR-60). Sets `householdId` on
 * the holders it groups: they are inserted after the households.
 */
export function householdRows(input: {
  holders: Insert<typeof holder>[]
  box: { local: string; domain: string }
}) {
  const firm = seedId('organisation', ADVISER_FIRM.key)
  const head = seedId('user', ADVISER_FIRM.admin.key)
  const persons: Insert<typeof person>[] = [
    {
      id: personKey(ANNE_SANTERRE.key),
      civility: ANNE_SANTERRE.civility,
      firstNames: ANNE_SANTERRE.firstNames,
      lastName: ANNE_SANTERRE.lastName,
      email: aliasAddress(ANNE_SANTERRE.alias, input.box),
      nationalities: ['FR'],
    },
  ]
  // She runs Alcyon Invest, a relationship the back office validated (8.2): what makes her a
  // client of the household (4.6). It writes no grant.
  const relationships: Insert<typeof relationship>[] = [
    {
      id: seedId('relationship', `${ANNE_SANTERRE.key}:company-alcyon-invest`),
      fromPersonId: personKey(ANNE_SANTERRE.key),
      toOrganisationId: seedId('organisation', 'company-alcyon-invest'),
      type: 'legal_representative',
      startsOn: '2021-03-01',
      status: 'validated',
      validatedBy: seedId('user', 'staff-compliance'),
      validatedAt: new Date('2026-03-12T09:00:00.000Z'),
    },
    // Olivier presides Santerre Participations; who owns what (D2 v148 PAR-21-foyer): it is 60 %
    // his and 40 % hers, Alcyon Invest hers in full. Validated as hers above.
    ...(
      [
        [
          'client-olivier-santerre',
          'company-santerre-participations',
          'legal_representative',
          null,
        ],
        ['client-olivier-santerre', 'company-santerre-participations', 'beneficial_owner', 6000],
        [ANNE_SANTERRE.key, 'company-santerre-participations', 'beneficial_owner', 4000],
        [ANNE_SANTERRE.key, 'company-alcyon-invest', 'beneficial_owner', 10_000],
      ] as const
    ).map(([from, to, type, bp]) => ({
      id: seedId('relationship', `${from}:${to}:${type}`),
      fromPersonId: personKey(from),
      toOrganisationId: seedId('organisation', to),
      type,
      percentageBp: bp,
      startsOn: '2021-03-01',
      status: 'validated' as const,
      validatedBy: seedId('user', 'staff-compliance'),
      validatedAt: new Date('2026-03-12T09:00:00.000Z'),
    })),
  ]
  const households: Insert<typeof household>[] = []
  const members: Insert<typeof householdMember>[] = []
  const byHolder = new Map<string, string>()
  const grouped = new Map(GROUPS.flatMap((g) => g.holders.map((h) => [holderKey(h), g] as const)))

  for (const h of input.holders) {
    if (!h.id || !h.adviserFirmId) continue
    const group = grouped.get(h.id)
    const id = group
      ? seedId('household', `${h.adviserFirmId}:${group.key}`)
      : seedId('household', h.id)
    byHolder.set(h.id, id)
    if (households.some((x) => x.id === id)) continue
    const people = group
      ? [
          ...group.holders
            .map((k) => input.holders.find((x) => x.id === holderKey(k))?.personId)
            .filter((p): p is string => Boolean(p)),
          ...(group.extra ?? []).map(personKey),
        ]
      : h.personId
        ? [h.personId]
        : []
    households.push({
      id,
      adviserFirmId: h.adviserFirmId,
      name: group?.name ?? null,
      referentAdviserId: h.referentAdviserId ?? null,
      mainContactPersonId: people[0] ?? null,
      createdBy: h.referentAdviserId ?? null,
      createdAt: new Date('2026-03-12T09:00:00.000Z'),
    })
    for (const p of people)
      members.push({
        id: seedId('household_member', `${id}:${p}`),
        householdId: id,
        adviserFirmId: h.adviserFirmId,
        personId: p,
        startedOn: '2026-03-12',
        tie: Object.entries(group?.ties ?? {}).find(([k]) => personKey(k) === p)?.[1] ?? null,
      })
  }
  for (const h of input.holders) if (h.id && byHolder.has(h.id)) h.householdId = byHolder.get(h.id)

  // The reports the firm kept: a row each, under the firm's key. PAR-62 shows them kept and opens
  // none, so the seed puts no bytes behind them.
  const reports: Insert<typeof document>[] = REVIEWS.filter((r) => r.report).map((r) => {
    const sha256 = createHash('sha256')
      .update(`${firm}:${r.clients.join(',')}:${r.on}`)
      .digest('hex')
    return {
      id: seedId('document', `${firm}:review-report:${r.clients[0]}`),
      class: 'firm' as const,
      // `FIRM_REVIEW_REPORT_CATEGORY` (remuneration/billing.ts).
      category: 'client_review_report',
      title: `compte-rendu-revue-${r.on}.pdf`,
      adviserFirmId: firm,
      visibility: 'holder' as const,
      storageKey: `firms/${firm}/seed/${sha256}.pdf`,
      mimeType: 'application/pdf',
      sizeBytes: 0,
      sha256,
      source: 'in_app',
      uploadedBy: head,
      publishedAt: new Date(`${r.on}T16:00:00.000Z`),
      createdAt: new Date(`${r.on}T16:00:00.000Z`),
    }
  })
  const reportOf = new Map(
    REVIEWS.filter((r) => r.report).map((r, i) => [r, reports[i]?.id as string]),
  )
  const reviews: Insert<typeof clientReview>[] = REVIEWS.flatMap((r) =>
    r.clients.map((c) => {
      const personId = personKey(c)
      const member = members.find((m) => m.personId === personId && m.adviserFirmId === firm)
      if (!member) throw new Error(`seed: ${c} is in no household of the firm`)
      const referent = households.find((x) => x.id === member.householdId)?.referentAdviserId
      const recordedAt = new Date(`${r.on}T16:00:00.000Z`)
      return {
        id: seedId('client_review', `${firm}:${personId}:2026`),
        adviserFirmId: firm,
        householdId: member.householdId,
        personId,
        year: 2026,
        reviewedOn: r.on,
        outcome: r.outcome,
        channel: r.channel,
        reportDocumentId: reportOf.get(r) ?? null,
        recordedBy: referent ?? head,
        recordedAt,
        createdAt: recordedAt,
        updatedAt: recordedAt,
      }
    }),
  )

  const attestations: Insert<typeof qualityAttestation>[] = [
    {
      id: seedId('quality_attestation', `${ADVISER_FIRM.key}:2026:1`),
      adviserFirmId: firm,
      year: 2026,
      version: 1,
      status: 'draft',
      step: 1,
      startedBy: head,
      createdAt: ATTESTATION_STARTED,
      updatedAt: ATTESTATION_SAVED,
    },
  ]
  return { persons, relationships, households, members, reports, reviews, attestations }
}
