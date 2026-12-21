import type {
  appUser,
  distributionAgreement,
  distributionAttribution,
  distributionTerms,
  firmMembership,
  holder,
  holderParty,
  household,
  householdMember,
  operation,
  organisation,
  person,
  position,
  qualityAttestation,
} from '../db/schema'
import { shareClassId } from './funds'
import { seedId } from './ids'
import { HELIANTHE_RATES } from './introductions'
import { aliasAddress, type mailbox, OTHER_FIRM, type Persona } from './personas'

type Insert<T extends { $inferInsert: unknown }> = T['$inferInsert']

/**
 * Qorval Founders Club part A: a closed fund, so the two firms are offered in no
 * introduction (`introductions/service.ts` reads the agreements in force on an open class), and a
 * class with a retrocession clause (`remuneration.ts`). The units cost their published nominal.
 */
const QFC = 'qorval-founders-club'

/**
 * The cases BO-84 « Lancer un trimestre » draws in its preview (D3 v145 `BO-84-apercu`): two
 * partner firms whose statement will be held for another reason than Hélianthe's, and two
 * holdings whose units no firm is entitled to. Each firm's clients brought their QFC part A
 * units from a former firm on 06/07/2026 (a change of firm, as the Mercadiers'), so the cases
 * show in the 3rd and the 4th quarter 2026 alike and in no quarter before.
 *
 * The firms are D3's, invented; searched on the web on 2026-12-01: no firm of either name. The
 * clients are invented, with no account of their own; the firms' heads have an account and no
 * demo profile, so the issue's e-mail reaches the demo mailbox at their alias. The ten people of
 * this file screened on 2026-12-01 against OpenSanctions: no match but « Baptiste Rouvière »
 * (0,75 against a namesake by first name), renamed Thibault; the nearest others, namesakes by
 * surname only, at 0,57 to 0,67. Searched on the web the same day: no adviser of these names.
 */
const CAME_IN = '2026-07-06'

type Client = Persona & { units: number }

const TESSIER = {
  key: 'firm-tessier',
  legalName: 'Cabinet Tessier Conseil',
  legalForm: 'SARL',
  address: {
    line1: '8 quai de la Démonstration',
    postalCode: '44000',
    city: 'Nantes',
    country: 'FR',
  },
  head: {
    key: 'tessier-head',
    civility: 'M.',
    firstNames: 'Gaspard',
    lastName: 'Tessier',
    alias: 'cgp-tessier',
  } satisfies Persona,
  /** « Convention terminée le 30/06/2026 »: its agreement ended, not renewed. */
  terms: { startsOn: '2023-07-01', endsOn: '2026-06-30', status: 'ended' as const },
  billing: { iban: 'FR00 0000 0000 0000 0000 0000 043', changedOn: null, verifiedOn: '2023-07-10' },
  clients: [
    {
      key: 'client-tessier-1',
      civility: 'Mme',
      firstNames: 'Aurore',
      lastName: 'Paillard',
      alias: 'client-paillard',
      units: 300,
    },
    {
      key: 'client-tessier-2',
      civility: 'M.',
      firstNames: 'Thibault',
      lastName: 'Rouvière',
      alias: 'client-rouviere',
      units: 250,
    },
  ] satisfies Client[],
  loose: [] as Client[],
}

const VAUCLAIR = {
  key: 'firm-vauclair',
  legalName: 'Cabinet Vauclair Finance',
  legalForm: 'SAS',
  address: {
    line1: '3 cours de la Démonstration',
    postalCode: '33000',
    city: 'Bordeaux',
    country: 'FR',
  },
  head: {
    key: 'vauclair-head',
    civility: 'Mme',
    firstNames: 'Inès',
    lastName: 'Vauclair',
    alias: 'cgp-vauclair',
  } satisfies Persona,
  terms: { startsOn: '2025-03-01', endsOn: '2028-02-29', status: 'in_force' as const },
  /** « Compte de facturation non vérifié, changé le 02/10/2026 »: a new account, not checked. */
  billing: { iban: 'FR00 0000 0000 0000 0000 0000 044', changedOn: '2026-10-02', verifiedOn: null },
  clients: [
    {
      key: 'client-vauclair-1',
      civility: 'M.',
      firstNames: 'Lucien',
      lastName: 'Marsac',
      alias: 'client-marsac',
      units: 600,
    },
    {
      key: 'client-vauclair-2',
      civility: 'Mme',
      firstNames: 'Odile',
      lastName: 'Fenouillet',
      alias: 'client-fenouillet',
      units: 450,
    },
    {
      key: 'client-vauclair-3',
      civility: 'M.',
      firstNames: 'Gilles',
      lastName: 'Arnaudet',
      alias: 'client-arnaudet',
      units: 400,
    },
  ] satisfies Client[],
  /**
   * « 2 détentions n'ont pas de cabinet »: two clients of the firm whose units came in with no
   * attribution (D3 v145), so no statement counts them.
   */
  loose: [
    {
      key: 'client-castel',
      civility: 'Mme',
      firstNames: 'Honorine',
      lastName: 'Castel',
      alias: 'client-castel',
      units: 10,
    },
    {
      key: 'client-delcourt',
      civility: 'M.',
      firstNames: 'Firmin',
      lastName: 'Delcourt',
      alias: 'client-delcourt',
      units: 10,
    },
  ] satisfies Client[],
}

/**
 * Who gave the loose clients their units (D3 v172 « Donation de Maurice Castel, client d'… »):
 * a client of Cabinet Tessier Conseil who held them in his own name, and a direct holder who
 * sold them to him. Both bought at the fund's launch, as client 1 (`people.ts`), and kept
 * nothing after the transfer. Invented; screened on 2026-12-05 against OpenSanctions: no match,
 * the nearest namesakes by surname only (0,57 and 0,57) or by a fuzzy name (0,61).
 */
const GIVERS: Readonly<
  Record<string, Persona & { kind: 'donation' | 'succession' | 'sale'; firm: string | null }>
> = {
  'client-castel': {
    key: 'giver-castel',
    civility: 'M.',
    firstNames: 'Maurice',
    lastName: 'Castel',
    alias: 'client-maurice-castel',
    kind: 'donation',
    firm: 'firm-tessier',
  },
  'client-delcourt': {
    key: 'giver-delcourt',
    civility: 'Mme',
    firstNames: 'Lucienne',
    lastName: 'Delcourt',
    alias: 'client-lucienne-delcourt',
    kind: 'sale',
    firm: null,
  },
}

/** The day the givers bought, as client 1's QFC part A (`people.ts`). */
const GIVERS_BOUGHT = '2021-07-15'

/** The firms' rate on QFC part A, Hélianthe's (`introductions.ts`). */
const RATE_BP = 80

export const RETRO_CASE_FIRMS = [TESSIER, VAUCLAIR] as const

/**
 * S-G's split quarter (foundations 14: « one quarter split after a change of firm »; D3 v145
 * `BO-84-apercu`): the Mercadiers' units were Cabinet Lormel Conseil's until 15/08/2026, then
 * Hélianthe's from 16/08 (`people.ts`, `TRANSFERRED_IN`), 46 days each in 2026 Q3. Lormel's
 * entitlement is written from 01/07/2026, the first quarter the demo launches, so the quarters
 * issued before stay as seeded; its agreements on the two classes end the day its clients left,
 * so no introduction offers it VCE 3 today (`introductions/service.ts`). Its terms are in force,
 * its account checked and its attestation 2026 sent: its statement is « Prêt », as D3 draws it.
 * Its head has an account and no demo profile, as Tessier's and Vauclair's.
 */
const LORMEL = {
  head: {
    key: 'lormel-head',
    civility: 'Mme',
    firstNames: 'Sabine',
    lastName: 'Lormel',
    alias: 'cgp-lormel-direction',
  } satisfies Persona,
  terms: { startsOn: '2025-02-03', endsOn: '2028-02-02' },
  from: '2026-07-01',
  until: '2026-08-15',
  holders: ['client-antoine-mercadier', 'client-corentin-mercadier'],
}

/** The former firm's rows of S-G's split quarter: Lormel's head, terms, rates, entitlement. */
function formerFirmRows(people: {
  operations: readonly Insert<typeof operation>[]
  holders: readonly Insert<typeof holder>[]
  persons: readonly Insert<typeof person>[]
}) {
  const firm = seedId('organisation', OTHER_FIRM.key)
  const head = seedId('user', LORMEL.head.key)
  const holderIds = new Set(LORMEL.holders.map((k) => seedId('holder', k)))
  const transfers = people.operations.filter(
    (o) => o.type === 'transfer' && holderIds.has(o.holderId),
  )
  if (transfers.length !== LORMEL.holders.length)
    throw new Error('seed: the Mercadiers no longer come in by a transfer')
  const classIds = [...new Set(transfers.map((o) => o.shareClassId))]
  const agreements = classIds.map((classId) => {
    const key = Object.keys(HELIANTHE_RATES).find((k) => {
      const [fund, code] = k.split(':') as [string, string]
      return shareClassId(fund, code) === classId
    })
    if (!key) throw new Error(`seed: no rate for ${classId}`)
    return {
      id: seedId('distribution_agreement', `${OTHER_FIRM.key}:${classId}`),
      adviserFirmId: firm,
      shareClassId: classId,
      startsOn: LORMEL.terms.startsOn,
      endsOn: LORMEL.until,
      retrocessionBp: HELIANTHE_RATES[key],
    } satisfies Insert<typeof distributionAgreement>
  })
  const attributions = transfers.map(
    (o) =>
      ({
        id: seedId('distribution_attribution', `${OTHER_FIRM.key}:${o.id}`),
        holderId: o.holderId,
        shareClassId: o.shareClassId,
        adviserFirmId: firm,
        subscriptionId: null,
        unitsScaled: o.unitsScaled,
        amount: o.amount,
        startsOn: LORMEL.from,
        endsOn: LORMEL.until,
        reason: 'adviser_change',
      }) satisfies Insert<typeof distributionAttribution>,
  )
  const list: NonNullable<Insert<typeof qualityAttestation>['content']>['list'] = []
  for (const h of people.holders.filter((x) => holderIds.has(x.id as string))) {
    const p = people.persons.find((x) => x.id === h.personId)
    if (!p || !h.householdId) throw new Error('seed: a Mercadier has no person or household')
    const name = `${p.firstNames} ${p.lastName}`
    list.push({
      householdId: h.householdId,
      name,
      sortName: p.lastName,
      grouped: false,
      clients: [
        {
          personId: p.id as string,
          name,
          outcome: 'done',
          reviewedOn: '2026-05-12',
          channel: 'meeting',
        },
      ],
      subscribers: 1,
      referent: null,
      lines: [
        {
          name,
          company: false,
          outcome: 'done',
          reviewedOn: '2026-05-12',
          channel: 'meeting',
          report: false,
        },
      ],
    })
  }
  list.sort((a, b) => a.name.localeCompare(b.name, 'fr'))
  const signedAt = new Date('2026-06-02T09:00:00.000Z')
  return {
    head,
    user: {
      id: head,
      personId: null,
      audience: 'partner' as const,
      displayName: `${LORMEL.head.firstNames} ${LORMEL.head.lastName}`,
    },
    membership: {
      id: seedId('firm_membership', LORMEL.head.key),
      userId: head,
      adviserFirmId: firm,
      role: 'firm_admin',
    } satisfies Insert<typeof firmMembership>,
    terms: {
      id: seedId('distribution_terms', `${OTHER_FIRM.key}:1`),
      adviserFirmId: firm,
      version: 1,
      signedOn: LORMEL.terms.startsOn,
      startsOn: LORMEL.terms.startsOn,
      endsOn: LORMEL.terms.endsOn,
      status: 'in_force',
      model: 'retrocession',
      frequency: 'quarterly',
      invoicingMode: 'self_billing',
    } satisfies Insert<typeof distributionTerms>,
    agreements,
    attributions,
    // The yearly attestation 2026, sent before the clients left: the statement does not wait.
    attestation: {
      id: seedId('quality_attestation', `${OTHER_FIRM.key}:2026:1`),
      adviserFirmId: firm,
      year: 2026,
      version: 1,
      status: 'sent',
      step: 3,
      services: { statement: true, range: true, other: null },
      startedBy: head,
      signedBy: head,
      signedAt,
      content: {
        households: list.length,
        clients: list.length,
        subscribers: list.length,
        done: list.length,
        declined: 0,
        noAnswer: 0,
        computedOn: '2026-06-02',
        list,
      },
      createdAt: signedAt,
      updatedAt: signedAt,
    } satisfies Insert<typeof qualityAttestation>,
  }
}

export function retroCaseRows(
  box: ReturnType<typeof mailbox>,
  nominals: Map<string, { nominal: number | null; unitDecimals: number }>,
  people: Parameters<typeof formerFirmRows>[0],
) {
  const organisations: Insert<typeof organisation>[] = []
  const users: Insert<typeof appUser>[] = []
  const memberships: Insert<typeof firmMembership>[] = []
  const persons: Insert<typeof person>[] = []
  const households: Insert<typeof household>[] = []
  const members: Insert<typeof householdMember>[] = []
  const holders: Insert<typeof holder>[] = []
  const holderParties: Insert<typeof holderParty>[] = []
  const operations: Insert<typeof operation>[] = []
  const positions: Insert<typeof position>[] = []
  const agreements: Insert<typeof distributionAgreement>[] = []
  const terms: Insert<typeof distributionTerms>[] = []
  const attributions: Insert<typeof distributionAttribution>[] = []
  const attestations: Insert<typeof qualityAttestation>[] = []
  const classId = shareClassId(QFC, 'A')
  const share = nominals.get(classId)
  if (!share?.nominal) throw new Error(`seed: ${QFC} A has no published nominal`)
  const nominal = share.nominal
  const scale = 10 ** share.unitDecimals

  for (const f of RETRO_CASE_FIRMS) {
    const firm = seedId('organisation', f.key)
    const head = seedId('user', f.head.key)
    organisations.push({
      id: firm,
      kind: 'adviser_firm',
      legalName: f.legalName,
      legalForm: f.legalForm,
      jurisdiction: 'FR',
      address: f.address,
      billingIban: f.billing.iban,
      billingIbanChangedOn: f.billing.changedOn,
      billingIbanVerifiedOn: f.billing.verifiedOn,
      vatRegime: 'standard',
      // Its « Contact 1vest » (BO-51): the only sales user of the demo, as for every firm.
      ownerUserId: seedId('user', 'staff-sales'),
    })
    users.push({
      id: head,
      email: aliasAddress(f.head.alias, box),
      personId: null,
      audience: 'partner',
      displayName: `${f.head.firstNames} ${f.head.lastName}`,
    })
    memberships.push({
      id: seedId('firm_membership', f.head.key),
      userId: head,
      adviserFirmId: firm,
      role: 'firm_admin',
    })
    terms.push({
      id: seedId('distribution_terms', `${f.key}:1`),
      adviserFirmId: firm,
      version: 1,
      signedOn: f.terms.startsOn,
      startsOn: f.terms.startsOn,
      endsOn: f.terms.endsOn,
      status: f.terms.status,
      model: 'retrocession',
      frequency: 'quarterly',
      invoicingMode: 'self_billing',
    })
    // The class's rate, as the firm's agreement on the class sets it (the preview computes the
    // lines; the terms decide whether the statement waits).
    agreements.push({
      id: seedId('distribution_agreement', `${f.key}:${QFC}:A`),
      adviserFirmId: firm,
      shareClassId: classId,
      startsOn: f.terms.startsOn,
      retrocessionBp: RATE_BP,
    })

    const list: NonNullable<Insert<typeof qualityAttestation>['content']>['list'] = []
    for (const c of [...f.clients, ...f.loose]) {
      const holderId = seedId('holder', c.key)
      const householdId = seedId('household', c.key)
      const personId = seedId('person', c.key)
      const unitsScaled = c.units * scale
      const amount = c.units * nominal
      persons.push({
        id: personId,
        civility: c.civility,
        firstNames: c.firstNames,
        lastName: c.lastName,
        email: aliasAddress(c.alias, box),
        nationalities: ['FR'],
        taxResidences: ['FR'],
      })
      households.push({ id: householdId, adviserFirmId: firm, mainContactPersonId: personId })
      members.push({
        id: seedId('household_member', c.key),
        householdId,
        adviserFirmId: firm,
        personId,
        startedOn: CAME_IN,
      })
      holders.push({
        id: holderId,
        type: 'person',
        personId,
        channelOfOrigin: 'advised',
        adviserFirmId: firm,
        householdId,
      })
      holderParties.push({
        id: seedId('holder_party', c.key),
        holderId,
        personId,
        role: 'sole',
      })
      const operationId = seedId('operation', `${c.key}:${QFC}`)
      const giver = GIVERS[c.key]
      const giverId = giver ? seedId('holder', giver.key) : null
      operations.push({
        id: operationId,
        holderId,
        shareClassId: classId,
        type: 'transfer',
        unitsScaled,
        amount,
        navValue: null,
        valueDate: CAME_IN,
        ...(giver ? { transferKind: giver.kind, counterpartyHolderId: giverId } : {}),
      })
      if (giver && giverId) {
        // The giver: his units bought at launch, then the same transfer leaving him.
        const giverPerson = seedId('person', giver.key)
        persons.push({
          id: giverPerson,
          civility: giver.civility,
          firstNames: giver.firstNames,
          lastName: giver.lastName,
          email: aliasAddress(giver.alias, box),
          nationalities: ['FR'],
          taxResidences: ['FR'],
        })
        holders.push({
          id: giverId,
          type: 'person',
          personId: giverPerson,
          channelOfOrigin: giver.firm ? 'advised' : 'direct',
          adviserFirmId: giver.firm ? seedId('organisation', giver.firm) : null,
        })
        holderParties.push({
          id: seedId('holder_party', giver.key),
          holderId: giverId,
          personId: giverPerson,
          role: 'sole',
        })
        operations.push(
          {
            id: seedId('operation', `${giver.key}:${QFC}`),
            holderId: giverId,
            shareClassId: classId,
            type: 'subscription',
            unitsScaled,
            amount,
            navValue: (nominal / 100).toFixed(6),
            valueDate: GIVERS_BOUGHT,
          },
          {
            id: seedId('operation', `${giver.key}:${QFC}:out`),
            holderId: giverId,
            shareClassId: classId,
            type: 'transfer',
            unitsScaled: -unitsScaled,
            amount: -amount,
            navValue: null,
            valueDate: CAME_IN,
            transferKind: giver.kind,
            counterpartyHolderId: holderId,
          },
        )
      }
      positions.push({
        id: seedId('position', `${c.key}:${QFC}`),
        holderId,
        shareClassId: classId,
        unitsScaled,
        cost: amount,
      })
      if (!(f.loose as readonly Client[]).includes(c))
        attributions.push({
          id: seedId('distribution_attribution', operationId),
          holderId,
          shareClassId: classId,
          adviserFirmId: firm,
          subscriptionId: null,
          unitsScaled,
          amount,
          startsOn: CAME_IN,
          reason: 'adviser_change',
        })
      const name = `${c.firstNames} ${c.lastName}`
      list.push({
        householdId,
        name,
        sortName: c.lastName,
        grouped: false,
        clients: [
          { personId, name, outcome: 'done', reviewedOn: '2026-09-10', channel: 'meeting' },
        ],
        subscribers: 1,
        referent: null,
        lines: [
          {
            name,
            company: false,
            outcome: 'done',
            reviewedOn: '2026-09-10',
            channel: 'meeting',
            report: false,
          },
        ],
      })
    }
    // The yearly attestation 2026, sent: neither firm's statement waits for it.
    const signedAt = new Date('2026-09-15T10:00:00.000Z')
    list.sort((a, b) => a.sortName.localeCompare(b.sortName, 'fr'))
    attestations.push({
      id: seedId('quality_attestation', `${f.key}:2026:1`),
      adviserFirmId: firm,
      year: 2026,
      version: 1,
      status: 'sent',
      step: 3,
      services: { statement: true, range: true, other: null },
      startedBy: head,
      signedBy: head,
      signedAt,
      content: {
        households: list.length,
        clients: list.length,
        subscribers: list.length,
        done: list.length,
        declined: 0,
        noAnswer: 0,
        computedOn: '2026-09-15',
        list,
      },
      createdAt: signedAt,
      updatedAt: signedAt,
    })
  }
  const former = formerFirmRows(people)
  users.push({ ...former.user, email: aliasAddress(LORMEL.head.alias, box) })
  memberships.push(former.membership)
  terms.push(former.terms)
  agreements.push(...former.agreements)
  attributions.push(...former.attributions)
  attestations.push(former.attestation)
  return {
    organisations,
    users,
    memberships,
    persons,
    households,
    members,
    holders,
    holderParties,
    operations,
    positions,
    agreements,
    terms,
    attributions,
    attestations,
  }
}
