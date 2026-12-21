import { randomUUID } from 'node:crypto'
import { MockLanguageModelV4 } from 'ai/test'
import { and, eq, gt, inArray, sql } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { Audience } from '../auth/signIn'
import { listMessagesToAdviser, reachesHolder } from '../contact/adviser'
import { connect } from '../db/client'
import * as t from '../db/schema'
import { createEmptyDatabase, runMigrations } from '../db/testing'
import {
  createCaptureLink,
  finishCapture,
  openCapture,
  prepareCapture,
  readCaptureLink,
  sendCapture,
} from '../documents/capture'
import { prepareFundUpload } from '../documents/fund-documents'
import { readersOf } from '../documents/library'
import { parisDay } from '../documents/received'
import { prepareUpload } from '../documents/service'
import { memoryStorage } from '../documents/storage'
import { assignRequirement } from '../files/requirements'
import { lookThrough } from '../holdings/look-through'
import { listAttestations, recordReviews } from '../households/attestation'
import { getHouseholdFile, prepareReviewUpload, recordHouseholdReviews } from '../households/file'
import { endedAccess } from '../institutional/ended'
import {
  assignItem,
  getEntityFile,
  itemMessages,
  requestWaiver,
} from '../institutional/entity-file'
import {
  actOnOwnershipLink,
  addOwnershipLink,
  getEntityOwnership,
} from '../institutional/entity-ownership'
import { getEntityPeople, savePersonIdentity } from '../institutional/entity-people'
import { getGroup } from '../institutional/group'
import { createPack, getPack, runAssembly, sharePack, validatePack } from '../meeting-packs/service'
import type { Outcome } from '../outcome'
import { getSubscription, listDocuments, listSubscriptions } from '../reads'
import { listClients } from '../reads/clients'
import { getDashboard } from '../reads/dashboard'
import { getFund, listFunds } from '../reads/funds'
import { holderHistory } from '../reads/history'
import { listBook, listPositions } from '../reads/positions'
import {
  firmLines,
  getRemuneration,
  getStatement,
  statementSheet,
  validateInvoice,
} from '../remuneration/service'
import { answerSpotCheckRequest, firmSpotRequests } from '../remuneration/spot-check-answers'
import { seed } from '../seed'
import { seedId } from '../seed/ids'
import { formPdf, getReadings } from '../signing/service'
import { writer } from '../write'
import {
  authorize,
  holderScope,
  loadRights,
  type Rights,
  redactFile,
  type Target,
} from './authorize'
import { ACTION_TARGETS, ACTIONS, type Action } from './policy'
import { holdersRead } from './report-readers'

/**
 * The isolation matrix (auth ADR, "How it is held"): two client groups, three entities, two
 * adviser firms and their retail clients, the four staff roles, and every action on every target.
 * The expected rights below are written by hand from foundations 5 and 10, not derived from the
 * policy: a change to the policy that this table does not repeat turns the test red.
 */

let database: Awaited<ReturnType<typeof createEmptyDatabase>>
let conn: ReturnType<typeof connect>

const id = () => randomUUID()
const O = { G1: id(), G2: id(), E1a: id(), E1b: id(), E2: id(), F1: id(), F2: id() }
const P = { R1: id(), R2: id(), R3: id() }
const H = { HA: id(), HB: id(), HC: id(), R1: id(), R2: id(), HD: id() }
const S = { SA: id(), SB: id(), SC: id(), S1: id(), S2: id(), SG: id(), SD: id() }
const F = { FA: id(), FB: id(), FR1: id(), FR2: id() }
const D = {
  DA: id(),
  DB: id(),
  DSB: id(),
  DR1: id(),
  DR2: id(),
  KR1: id(),
  DR1S: id(),
  CAT: id(),
  REP: id(),
  STAFF: id(),
  KSB: id(),
  DX: id(),
  DDEL: id(),
  KDEL: id(),
}

type Key =
  | keyof typeof H
  | keyof typeof S
  | keyof typeof F
  | keyof typeof D
  | 'G1'
  | 'G2'
  | 'F1'
  | 'F2'
  | 'house'

const TARGETS: Record<Key, Target> = {
  ...(Object.fromEntries(
    Object.entries(H).map(([k, v]) => [k, { kind: 'holder', id: v }]),
  ) as Record<keyof typeof H, Target>),
  ...(Object.fromEntries(
    Object.entries(S).map(([k, v]) => [k, { kind: 'subscription', id: v }]),
  ) as Record<keyof typeof S, Target>),
  ...(Object.fromEntries(
    Object.entries(F).map(([k, v]) => [k, { kind: 'investor_file', id: v }]),
  ) as Record<keyof typeof F, Target>),
  ...(Object.fromEntries(
    Object.entries(D).map(([k, v]) => [k, { kind: 'document', id: v }]),
  ) as Record<keyof typeof D, Target>),
  G1: { kind: 'client_group', id: O.G1 },
  G2: { kind: 'client_group', id: O.G2 },
  F1: { kind: 'adviser_firm', id: O.F1 },
  F2: { kind: 'adviser_firm', id: O.F2 },
  house: { kind: 'house' },
}
const ALL_HOLDERS: Key[] = ['HA', 'HB', 'HC', 'R1', 'R2', 'HD']
const ALL_SUBS: Key[] = ['SA', 'SB', 'SC', 'S1', 'S2', 'SG', 'SD']
const ALL_FILES: Key[] = ['FA', 'FB', 'FR1', 'FR2']
/** Deleted documents: no one reads them, staff included. */
const DELETED: Key[] = ['DDEL', 'KDEL']
const ALL_DOCS: Key[] = (Object.keys(D) as Key[]).filter((k) => !DELETED.includes(k))
const KYC_DOCS: Key[] = ['KR1', 'KSB']

type User = {
  key: string
  audience: Audience
  id: string
  /** What the user reads: a refusal on these is 403, on anything else 404. */
  reads: Key[]
  /** Every allowed action, with its targets. Nothing else is allowed. */
  allowed: [Action[], Key[]][]
}

const VIEW: Action[] = ['holder.read', 'subscription.read', 'document.read']
const u = (key: string, audience: Audience, reads: Key[], allowed: User['allowed']): User => ({
  key,
  audience,
  id: id(),
  reads,
  allowed,
})

/** The users, and by hand what each one may do (foundations 5.2 and 10). */
const USERS: User[] = [
  // A team admin of group 1: reads the group's two entities and its subscriptions, manages the
  // team and invites; each file's status (#643, D1 `Groupe`), not the file, so no KYC document.
  u(
    'g1-team-admin',
    'investor',
    ['HA', 'HB', 'SA', 'SB', 'SG', 'DA', 'DB', 'DSB', 'DX', 'REP', 'CAT', 'G1'],
    [
      [VIEW, ['HA', 'HB', 'SA', 'SB', 'SG', 'DA', 'DB', 'DSB', 'DX', 'REP', 'CAT']],
      [
        ['team.manage', 'invitation.send'],
        ['G1', 'HA', 'HB'],
      ],
      [['file.status'], ['FA', 'FB']],
    ],
  ),
  // A signatory on the whole group 1, its institutional subscription included.
  u(
    'g1-signatory',
    'investor',
    ['HA', 'HB', 'SA', 'SB', 'SG', 'FA', 'FB', 'DA', 'DB', 'DSB', 'DX', 'KSB', 'REP', 'CAT', 'G1'],
    [
      [VIEW, ['HA', 'HB', 'SA', 'SB', 'SG', 'DA', 'DB', 'DSB', 'DX', 'KSB', 'REP', 'CAT']],
      [['subscription.create'], ['HA', 'HB', 'G1']],
      [
        ['redemption.request', 'consultation.vote'],
        ['HA', 'HB'],
      ],
      [
        ['subscription.fill', 'subscription.sign', 'subscription.cancel'],
        ['SA', 'SB', 'SG'],
      ],
      [
        ['file.read', 'file.status', 'file.fill'],
        ['FA', 'FB'],
      ],
      [['document.upload'], ['HA', 'HB', 'SA', 'SB', 'SG']],
      [['request.answer'], ['SA', 'SB', 'SG', 'FA', 'FB']],
    ],
  ),
  // A signatory of entity A only: never entity B of the same group, nor the group's subscription.
  u(
    'entity-a-signatory',
    'investor',
    ['HA', 'SA', 'FA', 'DA', 'DX', 'REP', 'CAT'],
    [
      [VIEW, ['HA', 'SA', 'DA', 'DX', 'REP', 'CAT']],
      [
        ['subscription.create', 'document.upload', 'redemption.request', 'consultation.vote'],
        ['HA'],
      ],
      [
        [
          'subscription.fill',
          'subscription.sign',
          'subscription.cancel',
          'document.upload',
          'request.answer',
        ],
        ['SA'],
      ],
      [['file.read', 'file.status', 'file.fill', 'request.answer'], ['FA']],
    ],
  ),
  // A preparer of entity B: fills, cannot sign; reads B's KYC document. B's order in fund X does
  // not open X's reports.
  u(
    'entity-b-preparer',
    'investor',
    ['HB', 'SB', 'FB', 'DB', 'DSB', 'KSB', 'CAT'],
    [
      [VIEW, ['HB', 'SB', 'DB', 'DSB', 'KSB', 'CAT']],
      [['subscription.create', 'document.upload'], ['HB']],
      [['subscription.fill', 'document.upload', 'request.answer'], ['SB']],
      [['file.read', 'file.status', 'file.fill', 'request.answer'], ['FB']],
    ],
  ),
  // Outside advisers on one subscription of entity B: that subscription and its documents, not
  // B's KYC document filed on it, nor entity A's document that names it.
  u('subscription-b-viewer', 'investor', ['SB', 'DSB', 'CAT'], [[VIEW, ['SB', 'DSB', 'CAT']]]),
  u(
    'subscription-b-preparer',
    'investor',
    ['SB', 'DSB', 'CAT'],
    [
      [VIEW, ['SB', 'DSB', 'CAT']],
      [['subscription.fill', 'document.upload', 'request.answer'], ['SB']],
    ],
  ),
  // A viewer of group 2, whose entity holds a commitment to fund X: X's reports.
  u(
    'g2-viewer',
    'investor',
    ['HC', 'SC', 'REP', 'CAT', 'G2'],
    [[VIEW, ['HC', 'SC', 'REP', 'CAT']]],
  ),
  // Retail client 1, signatory on their own holder.
  u(
    'client-1',
    'investor',
    ['R1', 'S1', 'FR1', 'DR1', 'KR1', 'REP', 'CAT'],
    [
      [VIEW, ['R1', 'S1', 'DR1', 'KR1', 'REP', 'CAT']],
      [
        ['subscription.create', 'document.upload', 'redemption.request', 'consultation.vote'],
        ['R1'],
      ],
      [
        [
          'subscription.fill',
          'subscription.sign',
          'subscription.cancel',
          'document.upload',
          'request.answer',
        ],
        ['S1'],
      ],
      [['file.read', 'file.status', 'file.fill', 'request.answer'], ['FR1']],
    ],
  ),
  // A viewer on client 1: the status of the file (#721 point 10 b), not the file; no KYC
  // document.
  u(
    'client-1-viewer',
    'investor',
    ['R1', 'S1', 'DR1', 'REP', 'CAT'],
    [
      [VIEW, ['R1', 'S1', 'DR1', 'REP', 'CAT']],
      [['file.status'], ['FR1']],
    ],
  ),
  // Rows that do not count: a revoked grant, an ended one, one not started, a revoked membership,
  // a revoked staff role.
  u('revoked', 'investor', ['CAT'], [[['document.read'], ['CAT']]]),
  u('ended', 'investor', ['CAT'], [[['document.read'], ['CAT']]]),
  u('not-started', 'investor', ['CAT'], [[['document.read'], ['CAT']]]),
  u('revoked-adviser', 'partner', ['CAT'], [[['document.read'], ['CAT']]]),
  u('revoked-staff', 'backoffice', [], []),
  // Advisers: the firm's clients (the holder's firm, whatever a subscription names: firm 1 never
  // reads the direct holder D's subscription that names it).
  u(
    'firm-1-adviser',
    'partner',
    ['R1', 'S1', 'FR1', 'DR1', 'KR1', 'REP', 'CAT', 'F1'],
    [
      [VIEW, ['R1', 'S1', 'DR1', 'KR1', 'REP', 'CAT']],
      [
        ['subscription.create', 'suitability.attest', 'document.upload', 'redemption.prepare'],
        ['R1'],
      ],
      [['subscription.fill', 'subscription.cancel', 'document.upload', 'request.answer'], ['S1']],
      [['file.read', 'file.status', 'file.fill', 'request.answer'], ['FR1']],
      [['client.create'], ['F1']],
    ],
  ),
  u(
    'firm-1-admin',
    'partner',
    ['R1', 'S1', 'FR1', 'DR1', 'KR1', 'REP', 'CAT', 'F1'],
    [
      [VIEW, ['R1', 'S1', 'DR1', 'KR1', 'REP', 'CAT']],
      [
        ['subscription.create', 'suitability.attest', 'document.upload', 'redemption.prepare'],
        ['R1'],
      ],
      [['subscription.fill', 'subscription.cancel', 'document.upload', 'request.answer'], ['S1']],
      [['file.read', 'file.status', 'file.fill', 'request.answer'], ['FR1']],
      [['client.create', 'firm.manage'], ['F1']],
    ],
  ),
  u(
    'firm-2-adviser',
    'partner',
    ['R2', 'S2', 'FR2', 'DR2', 'CAT', 'F2'],
    [
      [VIEW, ['R2', 'S2', 'DR2', 'CAT']],
      [
        ['subscription.create', 'suitability.attest', 'document.upload', 'redemption.prepare'],
        ['R2'],
      ],
      [['subscription.fill', 'subscription.cancel', 'document.upload', 'request.answer'], ['S2']],
      [['file.read', 'file.status', 'file.fill', 'request.answer'], ['FR2']],
      [['client.create'], ['F2']],
    ],
  ),
  // Staff: no tenant, everything within the role.
  u(
    'sales',
    'backoffice',
    [
      ...ALL_HOLDERS,
      ...ALL_SUBS,
      ...ALL_DOCS.filter((d) => !KYC_DOCS.includes(d)),
      'G1',
      'G2',
      'F1',
      'F2',
    ],
    [
      [['holder.read'], ALL_HOLDERS],
      [['subscription.read'], ALL_SUBS],
      [['document.read'], ALL_DOCS.filter((d) => !KYC_DOCS.includes(d))],
      // An institutional subscription on a client group, never a retail order (5.2).
      [
        ['subscription.create', 'invitation.send', 'client_group.contact'],
        ['G1', 'G2'],
      ],
      // BO-51 « Rémunération », read with no button (D3 v180, state 8).
      [['client_group.create', 'retrocession.read'], ['house']],
    ],
  ),
  u(
    'middle-office',
    'backoffice',
    [...ALL_HOLDERS, ...ALL_SUBS, ...ALL_FILES, ...ALL_DOCS, 'G1', 'G2', 'F1', 'F2'],
    [
      // A retail order opened on behalf (7.4, rule 1), never an institutional subscription.
      [['holder.read', 'subscription.create', 'document.upload', 'team.manage'], ALL_HOLDERS],
      [
        [
          'subscription.read',
          'subscription.fill',
          'subscription.check',
          'subscription.take_over',
          'payment.record',
          'payment.ask_debit_exception',
          'document.upload',
          'subscription.cancel',
          // BO-21 « Répondre pour son compte » (7.1): on behalf of the addressee.
          'request.answer',
        ],
        ALL_SUBS,
      ],
      [['file.read', 'file.status', 'file.fill', 'request.answer'], ALL_FILES],
      [['document.read', 'document.delete'], ALL_DOCS],
      [
        ['team.manage', 'invitation.send', 'client_group.contact'],
        ['G1', 'G2'],
      ],
      [
        [
          'centralisation.run',
          'redemption.run',
          'retrocession.run',
          'retrocession.read',
          'attribution.change',
          'fund.manage',
          'fund_event.manage',
          'nav.manage',
          'outbox.read',
        ],
        ['house'],
      ],
    ],
  ),
  u(
    'compliance',
    'backoffice',
    [...ALL_HOLDERS, ...ALL_SUBS, ...ALL_FILES, ...ALL_DOCS, 'G1', 'G2', 'F1', 'F2'],
    [
      [['holder.read'], ALL_HOLDERS],
      [
        [
          'subscription.read',
          'requirement.waive',
          'payment.accept_payer',
          'payment.decide_debit_exception',
        ],
        ALL_SUBS,
      ],
      [
        [
          'file.read',
          'file.status',
          'file.sensitive.read',
          'file.decide',
          'screening.decide',
          'requirement.waive',
        ],
        ALL_FILES,
      ],
      [['document.read'], ALL_DOCS],
      // BO-91 and the register's export (foundations 8.5): the audit log is compliance's too.
      [['parameter.manage', 'audit.read'], ['house']],
    ],
  ),
  u(
    'admin',
    'backoffice',
    [
      ...ALL_HOLDERS,
      ...ALL_SUBS,
      ...ALL_DOCS.filter((d) => !KYC_DOCS.includes(d)),
      'G1',
      'G2',
      'F1',
      'F2',
    ],
    [
      [['holder.read', 'team.manage'], ALL_HOLDERS],
      [['subscription.read'], ALL_SUBS],
      [['document.read'], ALL_DOCS.filter((d) => !KYC_DOCS.includes(d))],
      [
        ['team.manage', 'invitation.send', 'client_group.contact'],
        ['G1', 'G2'],
      ],
      [
        [
          'audit.read',
          'outbox.read',
          'staff.manage',
          'parameter.manage',
          'fund.manage',
          'demo.reset',
          'schedule.run',
        ],
        ['house'],
      ],
    ],
  ),
]

/** The listed pairs, each action kept on the targets of its kind (a read is the read of its kind). */
const expand = (x: User) =>
  new Set(
    x.allowed.flatMap(([actions, keys]) =>
      actions.flatMap((a) =>
        keys.filter((k) => ACTION_TARGETS[a].includes(TARGETS[k].kind)).map((k) => `${a} ${k}`),
      ),
    ),
  )

const user = (key: string) => {
  const found = USERS.find((x) => x.key === key)
  if (!found) throw new Error(key)
  return found
}

async function insertFixture() {
  const db = conn.db
  // Two share classes of two different funds, each with a published NAV: fund X and fund Z.
  const classes = await db
    .select({ fundId: t.shareClass.fundId, id: t.shareClass.id })
    .from(t.shareClass)
    .where(sql`EXISTS (SELECT 1 FROM app.nav n WHERE n.share_class_id = ${t.shareClass.id})`)
  const x = classes[0]
  const z = classes.find((c) => c.fundId !== x?.fundId)
  if (!x || !z) throw new Error('the seed has no share classes')

  await db.insert(t.organisation).values([
    { id: O.G1, kind: 'client_group', legalName: 'Groupe Test Un' },
    { id: O.G2, kind: 'client_group', legalName: 'Groupe Test Deux' },
    { id: O.E1a, kind: 'legal_entity', legalName: 'Entité Test A', parentGroupId: O.G1 },
    { id: O.E1b, kind: 'legal_entity', legalName: 'Entité Test B', parentGroupId: O.G1 },
    { id: O.E2, kind: 'legal_entity', legalName: 'Entité Test C', parentGroupId: O.G2 },
    { id: O.F1, kind: 'adviser_firm', legalName: 'Cabinet Test Un' },
    { id: O.F2, kind: 'adviser_firm', legalName: 'Cabinet Test Deux' },
  ])
  await db.insert(t.person).values([
    { id: P.R1, firstNames: 'Test', lastName: 'Client Un' },
    { id: P.R2, firstNames: 'Test', lastName: 'Client Deux' },
    { id: P.R3, firstNames: 'Test', lastName: 'Client Trois' },
  ])
  await db.insert(t.appUser).values(
    USERS.map((x) => ({
      id: x.id,
      email: `${x.key}@example.test`,
      audience: x.audience,
      displayName: x.key,
    })),
  )
  await db.insert(t.holder).values([
    {
      id: H.HA,
      type: 'legal_entity',
      organisationId: O.E1a,
      clientGroupId: O.G1,
      channelOfOrigin: 'institutional',
      mifidCategory: 'professional',
    },
    {
      id: H.HB,
      type: 'legal_entity',
      organisationId: O.E1b,
      clientGroupId: O.G1,
      channelOfOrigin: 'institutional',
      mifidCategory: 'professional',
    },
    {
      id: H.HC,
      type: 'legal_entity',
      organisationId: O.E2,
      clientGroupId: O.G2,
      channelOfOrigin: 'institutional',
      mifidCategory: 'professional',
    },
    // Client 1's referent is firm 1's adviser. Client 2's names firm 1's adviser too, though
    // client 2 is firm 2's: a referent is no right, and the dashboard's `mine` must not show it.
    {
      id: H.R1,
      type: 'person',
      personId: P.R1,
      adviserFirmId: O.F1,
      channelOfOrigin: 'advised',
      referentAdviserId: user('firm-1-adviser').id,
    },
    {
      id: H.R2,
      type: 'person',
      personId: P.R2,
      adviserFirmId: O.F2,
      channelOfOrigin: 'advised',
      referentAdviserId: user('firm-1-adviser').id,
    },
    // A direct holder: no firm, no group.
    { id: H.HD, type: 'person', personId: P.R3, channelOfOrigin: 'direct' },
  ])
  const initiator = user('sales').id
  const sub = (
    subId: string,
    holderId: string,
    cls: { fundId: string; id: string },
    adviserFirmId?: string,
  ) => ({
    id: subId,
    reference: `T-${subId.slice(0, 8)}`,
    holderId,
    fundId: cls.fundId,
    shareClassId: cls.id,
    channel: adviserFirmId ? ('advised' as const) : ('direct' as const),
    // Past the draft, which is its initiator's alone (7.1): the matrix is about tenancy.
    status: 'awaiting_investor' as const,
    ownerRole: 'investor' as const,
    initiatorUserId: initiator,
    adviserFirmId: adviserFirmId ?? null,
  })
  // Orders: entity A, entity B and client 1 in fund X, the others in fund Z. Client 1's
  // subscription names firm 2, but its holder belongs to firm 1, whose clients they are.
  await db.insert(t.subscription).values([
    sub(S.SA, H.HA, x),
    sub(S.SB, H.HB, x),
    sub(S.SC, H.HC, z),
    sub(S.S1, H.R1, x, O.F2),
    { ...sub(S.S2, H.R2, z, O.F2), adviserUserId: user('firm-1-adviser').id },
    // The direct holder's subscription names firm 1 and group 1: neither opens it.
    { ...sub(S.SD, H.HD, z, O.F1), clientGroupId: O.G1 },
    // Group 1's institutional order, opened on the group before a vehicle is chosen.
    {
      id: S.SG,
      reference: `T-${S.SG.slice(0, 8)}`,
      holderId: null,
      clientGroupId: O.G1,
      fundId: z.fundId,
      shareClassId: null,
      channel: 'institutional' as const,
      status: 'invited' as const,
      ownerRole: 'investor' as const,
      initiatorUserId: initiator,
    },
  ])
  // Fund X's reports open to its holders: positions of entity A and client 1, a commitment of
  // group 2's entity. Entity B only has an order in progress in X.
  await db.insert(t.position).values([
    { holderId: H.HA, shareClassId: x.id, unitsScaled: 1_000_000, cost: 100_00 },
    { holderId: H.R1, shareClassId: x.id, unitsScaled: 1_000_000, cost: 100_00 },
    { holderId: H.HB, shareClassId: x.id, unitsScaled: 0, cost: 0 },
    // Client 2 holds fund Z, whose only document is the catalogue's: worth something on the
    // dashboard of whoever reads client 2, and of no one else.
    { holderId: H.R2, shareClassId: z.id, unitsScaled: 1_000_000, cost: 100_00 },
  ])
  // Two holders of two tenants on the same class and the same fund, each with its own ledger
  // and its commitment: an answer for one must hold nothing of the other.
  await db.insert(t.operation).values(
    [H.HA, H.R1].map((holderId) => ({
      holderId,
      shareClassId: x.id,
      type: 'subscription' as const,
      unitsScaled: 1_000_000,
      amount: 100_00,
      valueDate: '2025-01-02',
    })),
  )
  await db.insert(t.commitment).values([
    { holderId: H.HC, fundId: x.fundId, committedAmount: 1_000_000_00 },
    { holderId: H.HA, fundId: x.fundId, committedAmount: 2_000_000_00 },
    { holderId: H.R1, fundId: x.fundId, committedAmount: 3_000_000_00 },
  ])
  await db.insert(t.investorFile).values(
    [
      [F.FA, H.HA],
      [F.FB, H.HB],
      [F.FR1, H.R1],
      [F.FR2, H.R2],
    ].map(([fileId, holderId]) => ({
      id: fileId as string,
      holderId: holderId as string,
      version: 1,
      isCurrent: 'yes',
      vigilanceLevel: 'enhanced' as const,
      riskScore: 42,
      riskReasons: [{ code: 'pep', points: 30 }],
    })),
  )
  const doc = (docId: string, values: Partial<typeof t.document.$inferInsert>) => ({
    id: docId,
    category: 'test',
    title: `Document ${docId.slice(0, 8)}`,
    storageKey: `test/${docId}`,
    mimeType: 'application/pdf',
    sizeBytes: 1,
    sha256: '0'.repeat(64),
    source: 'test',
    class: 'personal' as const,
    visibility: 'holder' as const,
    ...values,
  })
  await db.insert(t.document).values([
    doc(D.DA, { holderId: H.HA }),
    doc(D.DB, { holderId: H.HB }),
    doc(D.DSB, { holderId: H.HB, subscriptionId: S.SB }),
    doc(D.DR1, { holderId: H.R1 }),
    doc(D.DR2, { holderId: H.R2 }),
    doc(D.KR1, { class: 'kyc', holderId: H.R1, investorFileId: F.FR1 }),
    doc(D.DR1S, { holderId: H.R1, visibility: 'staff_only' }),
    doc(D.CAT, { class: 'generic', fundId: z.fundId, visibility: 'catalogue' }),
    // Published now: within the dashboard's « Activité récente » of its readers.
    doc(D.REP, {
      class: 'generic',
      fundId: x.fundId,
      visibility: 'fund_holders',
      publishedAt: new Date(),
    }),
    doc(D.STAFF, {
      class: 'generic',
      fundId: x.fundId,
      visibility: 'staff_only',
      publishedAt: new Date(),
    }),
    // Entity B's KYC document filed on its subscription: it follows B's file, not SB.
    doc(D.KSB, { class: 'kyc', holderId: H.HB, investorFileId: F.FB, subscriptionId: S.SB }),
    // Entity A's document naming entity B's subscription: the subscription does not count.
    doc(D.DX, { holderId: H.HA, subscriptionId: S.SB }),
    // Deleted: no one reads them.
    doc(D.DDEL, { holderId: H.R1, deletedAt: new Date() }),
    doc(D.KDEL, { class: 'kyc', holderId: H.R1, investorFileId: F.FR1, deletedAt: new Date() }),
  ])
  const grant = (key: string, values: Partial<typeof t.accessGrant.$inferInsert>) => ({
    userId: user(key).id,
    scope: 'holder' as const,
    role: 'signatory' as const,
    startsAt: new Date(Date.now() - 86_400_000),
    ...values,
  })
  const past = new Date(Date.now() - 86_400_000)
  await db.insert(t.accessGrant).values([
    grant('g1-team-admin', { scope: 'client_group', clientGroupId: O.G1, role: 'team_admin' }),
    grant('g1-signatory', { scope: 'client_group', clientGroupId: O.G1 }),
    grant('entity-a-signatory', { holderId: H.HA }),
    grant('entity-b-preparer', { holderId: H.HB, role: 'preparer' }),
    grant('subscription-b-viewer', {
      scope: 'subscription',
      subscriptionId: S.SB,
      role: 'viewer',
    }),
    grant('subscription-b-preparer', {
      scope: 'subscription',
      subscriptionId: S.SB,
      role: 'preparer',
    }),
    grant('client-1', { holderId: H.R1 }),
    grant('client-1-viewer', { holderId: H.R1, role: 'viewer' }),
    grant('revoked', { holderId: H.R2, revokedAt: past }),
    grant('ended', {
      holderId: H.R2,
      startsAt: new Date(past.getTime() - 86_400_000),
      endsAt: past,
    }),
    grant('not-started', { holderId: H.R2, startsAt: new Date(Date.now() + 86_400_000) }),
    grant('g2-viewer', { scope: 'client_group', clientGroupId: O.G2, role: 'viewer' }),
  ])
  await db.insert(t.firmMembership).values([
    { userId: user('firm-1-adviser').id, adviserFirmId: O.F1, role: 'adviser' },
    { userId: user('firm-1-admin').id, adviserFirmId: O.F1, role: 'firm_admin' },
    { userId: user('firm-2-adviser').id, adviserFirmId: O.F2, role: 'adviser' },
    { userId: user('revoked-adviser').id, adviserFirmId: O.F1, role: 'adviser', revokedAt: past },
  ])
  await db.insert(t.staffRole).values(
    (['sales', 'middle-office', 'compliance', 'admin'] as const).map((key) => ({
      userId: user(key).id,
      role: key === 'middle-office' ? ('middle_office' as const) : key,
    })),
  )
  await db
    .insert(t.staffRole)
    .values({ userId: user('revoked-staff').id, role: 'compliance', revokedAt: past })
}

const unwrap = <T>(outcome: Outcome<T>): T => {
  if (!outcome.ok) throw new Error(`refused: ${JSON.stringify(outcome)}`)
  return outcome.value
}

const rightsOf = (x: User): Promise<Rights> =>
  loadRights(conn.db, { sessionId: id(), userId: x.id, audience: x.audience })

beforeAll(async () => {
  database = await createEmptyDatabase()
  const migrated = runMigrations(database.url)
  if (migrated.status !== 0) throw new Error(`migration failed:\n${migrated.output}`)
  conn = connect(database.url)
  await seed(conn.db, {}, { people: false })
  await insertFixture()
}, 180_000)

afterAll(async () => {
  await conn?.pool.end()
  await database?.drop()
})

describe('isolation matrix', () => {
  for (const x of USERS) {
    it(`${x.key}: every action on every target is what foundations 5 and 10 allow`, async () => {
      const rights = await rightsOf(x)
      const allowed = expand(x)
      const wrong: string[] = []
      for (const action of ACTIONS) {
        for (const [key, target] of Object.entries(TARGETS) as [Key, Target][]) {
          const decision = await authorize(conn.db, rights, action, target)
          const expected = allowed.has(`${action} ${key}`)
            ? 'allowed'
            : x.reads.includes(key) &&
                !['holder.read', 'subscription.read', 'document.read', 'file.read'].includes(
                  action,
                ) &&
                key !== 'house'
              ? 403
              : 404
          const got = decision.allowed ? 'allowed' : decision.status
          if (got !== expected) wrong.push(`${action} ${key}: expected ${expected}, got ${got}`)
        }
      }
      expect(wrong).toEqual([])
    })
  }

  it('reaches every target listed by hand with at least one of its actions', () => {
    for (const x of USERS) {
      for (const [actions, keys] of x.allowed) {
        for (const key of keys) {
          const reached = actions.some((a) => ACTION_TARGETS[a].includes(TARGETS[key].kind))
          expect(reached, `${x.key} ${key}`).toBe(true)
        }
      }
    }
  })

  it('answers a missing object as one of another scope: 404', async () => {
    const rights = await rightsOf(user('client-1'))
    for (const kind of [
      'holder',
      'subscription',
      'investor_file',
      'document',
      'client_group',
      'adviser_firm',
    ] as const) {
      expect(await authorize(conn.db, rights, 'holder.read', { kind, id: id() })).toEqual({
        allowed: false,
        status: 404,
      })
      expect(
        await authorize(conn.db, rights, 'holder.read', { kind, id: 'not-a-uuid' as never }),
      ).toEqual({
        allowed: false,
        status: 404,
      })
    }
  })
})

describe("the brief's two rules", () => {
  it('a user of entity A never reads entity B', async () => {
    const rights = await rightsOf(user('entity-a-signatory'))
    for (const key of ['HB', 'SB', 'DB', 'DSB'] as Key[]) {
      const decision = await authorize(
        conn.db,
        rights,
        `${TARGETS[key].kind === 'holder' ? 'holder' : TARGETS[key].kind === 'subscription' ? 'subscription' : 'document'}.read` as Action,
        TARGETS[key],
      )
      expect(decision, key).toEqual({ allowed: false, status: 404 })
    }
  })

  it('an adviser never reads a client of another firm', async () => {
    const rights = await rightsOf(user('firm-1-adviser'))
    expect(await authorize(conn.db, rights, 'holder.read', TARGETS.R2)).toEqual({
      allowed: false,
      status: 404,
    })
    expect(await authorize(conn.db, rights, 'subscription.read', TARGETS.S2)).toEqual({
      allowed: false,
      status: 404,
    })
    expect(await authorize(conn.db, rights, 'file.read', TARGETS.FR2)).toEqual({
      allowed: false,
      status: 404,
    })
    expect(await authorize(conn.db, rights, 'document.read', TARGETS.DR2)).toEqual({
      allowed: false,
      status: 404,
    })
  })
})

describe('lists', () => {
  it('give each session the holders it reads, and no other', async () => {
    for (const x of USERS) {
      const rights = await rightsOf(x)
      const rows = await conn.db
        .select({ id: t.holder.id })
        .from(t.holder)
        .where(holderScope(rights))
      const fixture = new Set<string>(Object.values(H))
      const seen = rows.map((r) => r.id).filter((holderId) => fixture.has(holderId))
      const expected = [...expand(x)]
        .filter((pair) => pair.startsWith('holder.read '))
        .map((pair) => H[pair.slice('holder.read '.length) as keyof typeof H])
      expect(seen.sort(), x.key).toEqual([...new Set(expected)].sort())
    }
  })
})

/**
 * The reads of the S-A screens (#139), on the same fixture: a holder's positions follow
 * `holder.read`; the catalogue shows each audience the classes it may subscribe or hold, by hand
 * below; a fund's documents are those the session reads; the dashboard is the partner portal's,
 * and shows a firm only its own clients.
 */
describe('the reads of the S-A screens', () => {
  /**
   * By hand (foundations 5): the classes each session may subscribe, as the write path takes
   * them. Staff with a role see every class; an LP team's session, the institutional ones; every
   * other session, the retail ones; a staff member with no role, none. Each session also sees
   * the classes the holders it reads hold.
   */
  const SEES_ALL = ['sales', 'middle-office', 'compliance', 'admin']
  const SEES_INSTITUTIONAL = ['g1-team-admin', 'g1-signatory', 'g2-viewer']
  const SEES_NONE = ['revoked-staff']

  it("give a holder's positions to whoever reads the holder, and to no one else", async () => {
    for (const x of USERS) {
      const rights = await rightsOf(x)
      const allowed = expand(x)
      for (const key of ALL_HOLDERS) {
        const outcome = await listPositions(conn.db, rights, H[key as keyof typeof H])
        const expected = allowed.has(`holder.read ${key}`)
        expect(outcome.ok, `${x.key} ${key}`).toBe(expected)
        if (!outcome.ok) {
          expect(outcome.status, `${x.key} ${key}`).toBe(404)
          continue
        }
        // Every line of the answer is the holder's own: positions, operations, commitments.
        const answer = outcome.value
        const owners = async (
          table: typeof t.position | typeof t.operation | typeof t.commitment,
          ids: string[],
        ) =>
          ids.length === 0
            ? []
            : (
                await conn.db
                  .select({ holderId: table.holderId })
                  .from(table)
                  .where(inArray(table.id, ids))
              ).map((r) => r.holderId)
        const lines = [
          ...(await owners(
            t.position,
            answer.positions.map((p) => p.id),
          )),
          ...(await owners(
            t.operation,
            answer.positions.flatMap((p) => p.operations.map((o) => o.id)),
          )),
          ...(await owners(
            t.commitment,
            answer.commitments.map((c) => c.id),
          )),
        ]
        expect(
          lines.every((h) => h === H[key as keyof typeof H]),
          `${x.key} ${key}`,
        ).toBe(true)
      }
    }
  })

  it('give a book of several holders only when every one is read, each line its holder’s', async () => {
    for (const x of USERS) {
      const rights = await rightsOf(x)
      const allowed = expand(x)
      const read = ALL_HOLDERS.filter((k) => allowed.has(`holder.read ${k}`))
      const other = ALL_HOLDERS.filter((k) => !allowed.has(`holder.read ${k}`))
      const id = (k: Key) => H[k as keyof typeof H]
      if (read.length > 0) {
        const outcome = await listBook(conn.db, rights, read.map(id))
        expect(outcome.ok, `${x.key} ${read}`).toBe(true)
        if (outcome.ok) {
          const ids = new Set<string>(read.map(id))
          const lines = [...outcome.value.positions, ...outcome.value.commitments]
          expect(
            lines.every((l) => ids.has(l.holderId)),
            x.key,
          ).toBe(true)
          const owned = await conn.db
            .select({ id: t.position.id, holderId: t.position.holderId })
            .from(t.position)
            .where(inArray(t.position.holderId, [...ids]))
          const committed = await conn.db
            .select({ id: t.commitment.id, holderId: t.commitment.holderId })
            .from(t.commitment)
            .where(inArray(t.commitment.holderId, [...ids]))
          // Each line says its own holder, as the database holds it.
          const owner = new Map([...owned, ...committed].map((p) => [p.id, p.holderId]))
          expect(
            lines.every((l) => owner.get(l.id) === l.holderId),
            x.key,
          ).toBe(true)
        }
      }
      for (const k of other) {
        const outcome = await listBook(conn.db, rights, [...read.slice(0, 1), k].map(id))
        expect(outcome, `${x.key} ${k}`).toEqual({ ok: false, status: 404 })
      }
    }
  })

  it("give an order's readings and form to whoever reads the order, and to no one else", async () => {
    for (const x of USERS) {
      const w = writer(await rightsOf(x))
      for (const key of ALL_SUBS) {
        const expected = expand(x).has(`subscription.read ${key}`)
        const readings = await getReadings(conn.db, w, S[key as keyof typeof S])
        expect(readings.ok, `readings ${x.key} ${key}`).toBe(expected)
        if (!readings.ok) expect(readings.status, `readings ${x.key} ${key}`).toBe(404)
        // The form: a PDF, or 400 for an order not complete enough to print; never to another.
        const form = await formPdf(conn.db, w, S[key as keyof typeof S])
        expect(form.ok || form.status !== 404, `form ${x.key} ${key}`).toBe(expected)
      }
    }
  })

  it('show each session the classes it may subscribe or hold, and every fund as documentation', async () => {
    const all = await conn.db.select({ id: t.fund.id }).from(t.fund)
    // The whole row: an eligibility column added later is read here, or this oracle is wrong.
    const classes = await conn.db.select().from(t.shareClass)
    const held = await conn.db
      .select({ holderId: t.position.holderId, shareClassId: t.position.shareClassId })
      .from(t.position)
      .where(gt(t.position.unitsScaled, 0))
    const keyOf = new Map<string, string>(Object.entries(H).map(([k, v]) => [v, k]))
    // What each journey is offered, written here rather than taken from the code under test
    // (#615): a class subscribed (not issued only on a « remise en parts », #619), registered in
    // pure form (no holding route, or that one), open to a natural person and not reserved for a
    // retail journey, to an entity for an LP team.
    type Taken = (typeof classes)[number]
    const registered = (c: Taken) =>
      !c.inKindOnly && (c.holdingRoutes.length === 0 || c.holdingRoutes.includes('pure_registered'))
    const retailTakes = (c: Taken) =>
      registered(c) && c.subscriberKinds.includes('natural_person') && !c.professionalOnly
    const lpTakes = (c: Taken) =>
      registered(c) &&
      (c.subscriberKinds.includes('legal_person') || c.subscriberKinds.includes('insurer'))
    for (const x of USERS) {
      const rights = await rightsOf(x)
      const allowed = expand(x)
      const funds = unwrap(await listFunds(conn.db, rights, { open: false, limit: 100 })).items
      if (SEES_NONE.includes(x.key)) {
        expect(funds, x.key).toEqual([])
      } else {
        // INV-30: every fund is listed, the classes another investor holds counted, not shown.
        expect(funds.length, x.key).toBe(all.length)
        // #615: staff see every class; an LP team, those a legal person may take; the rest,
        // those a retail journey may take.
        const takes = SEES_ALL.includes(x.key)
          ? () => true
          : SEES_INSTITUTIONAL.includes(x.key)
            ? lpTakes
            : retailTakes
        const holds = new Set(
          held
            .filter((p) => allowed.has(`holder.read ${keyOf.get(p.holderId)}`))
            .map((p) => p.shareClassId),
        )
        const expected = classes
          .filter((c) => holds.has(c.id) || takes(c))
          .map((c) => c.id)
          .sort()
        expect(funds.flatMap((f) => f.shareClasses.map((c) => c.id)).sort(), x.key).toEqual(
          expected,
        )
        // VCE 3 by its rules and KIDs (#615, #617): A, D, E and L offered to an LP team; C, held
        // through unit-linked contracts, to no journey.
        if (SEES_INSTITUTIONAL.includes(x.key)) {
          const shown = new Set(funds.flatMap((f) => f.shareClasses.map((c) => c.id)))
          const vce3 = (code: string) => seedId('share_class', `onevest-capital-europe-3:${code}`)
          expect(
            ['A', 'D', 'E', 'L', 'C'].map((c) => shown.has(vce3(c))),
            x.key,
          ).toEqual([true, true, true, true, false])
        }
        // VFO 3's D2 (#619): the policyholder's, never subscribed, so offered to no journey; shown
        // to staff, and to a session holding it (none is seeded).
        const d2 = seedId('share_class', 'onevest-flexible-opportunities-3:D2')
        expect(
          funds.some((f) => f.shareClasses.some((c) => c.id === d2)),
          x.key,
        ).toBe(SEES_ALL.includes(x.key) || holds.has(d2))
        expect(
          funds.reduce((n, f) => n + f.reservedClasses, 0),
          x.key,
        ).toBe(classes.length - expected.length)
      }
      const listed = new Map(funds.map((f) => [f.id, f.shareClasses.map((c) => c.id).sort()]))
      for (const fund of all) {
        const one = await getFund(conn.db, rights, fund.id)
        expect(one.ok, `${x.key} fund ${fund.id}`).toBe(!SEES_NONE.includes(x.key))
        if (one.ok) {
          expect(one.value.shareClasses.map((c) => c.id).sort(), x.key).toEqual(listed.get(fund.id))
        }
      }
    }
  })

  it("give a fund's documents only as the session reads them", async () => {
    const [x, z] = await Promise.all(
      [D.REP, D.CAT].map(async (docId) => {
        const [row] = await conn.db
          .select({ fundId: t.document.fundId })
          .from(t.document)
          .where(eq(t.document.id, docId))
        return row?.fundId as string
      }),
    )
    for (const x2 of USERS) {
      const rights = await rightsOf(x2)
      const allowed = expand(x2)
      for (const fundId of [x, z]) {
        const outcome = await getFund(conn.db, rights, fundId as string)
        if (!outcome.ok) continue
        const ids = new Set(outcome.value.documents.map((d) => d.id))
        for (const key of ['REP', 'CAT', 'STAFF'] as const) {
          const own = (key === 'CAT' ? z : x) === fundId
          if (!own) continue
          expect(ids.has(D[key]), `${x2.key} ${key}`).toBe(allowed.has(`document.read ${key}`))
        }
      }
    }
  })

  it('open the dashboard to the partner portal only, each firm on its own clients', async () => {
    // Three days on: the fixture's orders have waited on the client for more than 48 hours.
    const now = new Date(Date.now() + 3 * 86_400_000)
    const subOf = new Map<string, string>(Object.entries(S).map(([k, v]) => [v, k]))
    const holderOf = new Map<string, string>(Object.entries(H).map(([k, v]) => [v, k]))
    for (const x of USERS) {
      const rights = await rightsOf(x)
      const allowed = expand(x)
      for (const scope of ['mine', 'firm'] as const) {
        const outcome = await getDashboard(conn.db, rights, { scope, now })
        const member = ['firm-1-adviser', 'firm-1-admin', 'firm-2-adviser'].includes(x.key)
        expect(outcome.ok, `${x.key} ${scope}`).toBe(member)
        if (!outcome.ok) continue
        const board = outcome.value
        const subs = board.waiting.flatMap((w) =>
          w.subscriptionId ? [subOf.get(w.subscriptionId) ?? w.subscriptionId] : [],
        )
        const holders = [
          ...board.waiting.map((w) => w.holderId),
          ...board.updatesDue.clients.map((c) => c.holderId),
          ...board.activity.map((a) => a.holderId),
        ].flatMap((h) => (h ? [holderOf.get(h) ?? h] : []))
        // Fund documents published now, of the fixture: the ones the session reads, of a fund
        // the scope holds (fund X, held by client 1).
        const fixtureDocs = new Map<string, string>(Object.entries(D).map(([k, v]) => [v, k]))
        const docs = board.activity
          .filter((a) => a.kind === 'fund_document' && fixtureDocs.has(a.subjectId))
          .map((a) => fixtureDocs.get(a.subjectId) as string)
        const holdsX = holders.includes('R1')
        expect(docs.sort(), `${x.key} ${scope} documents`).toEqual(
          holdsX
            ? (['REP', 'STAFF'] as Key[]).filter((k) => allowed.has(`document.read ${k}`))
            : [],
        )
        if (scope === 'mine') {
          // By hand: client 1 is firm 1's adviser's own. Client 2 names that adviser too, and
          // their order names them as its adviser, but firm 1 does not read client 2.
          const own: Record<string, Key[]> = { 'firm-1-adviser': ['S1'] }
          expect(subs.sort(), `${x.key} mine`).toEqual(own[x.key] ?? [])
          for (const key of holders)
            expect(allowed.has(`holder.read ${key}`), `${x.key} ${key}`).toBe(true)
          expect(board.assets.clients, `${x.key} mine`).toBe(x.key === 'firm-1-adviser' ? 1 : 0)
          continue
        }
        // Every order and holder shown is one the session reads, and each order it reads that
        // waits on the client is shown.
        for (const key of subs)
          expect(allowed.has(`subscription.read ${key}`), `${x.key} ${key}`).toBe(true)
        for (const key of holders)
          expect(allowed.has(`holder.read ${key}`), `${x.key} ${key}`).toBe(true)
        const expected = (['S1', 'S2'] as Key[]).filter((k) =>
          allowed.has(`subscription.read ${k}`),
        )
        expect(subs.sort(), x.key).toEqual(expected)
        const pipeline = board.pipeline.reduce((n, p) => n + p.count, 0)
        expect(pipeline, x.key).toBe(expected.length)
        expect(board.assets.clients, x.key).toBe(
          (['R1', 'R2'] as Key[]).filter((k) => allowed.has(`holder.read ${k}`)).length,
        )
      }
    }
  })
})

/**
 * The reads of the adviser's client screens (#136), on the same fixture: the firm's clients
 * (PAR-20) are the holders the session reads, the partner portal's only; a holder's history
 * (PAR-21) tells the files and orders of that holder the session reads; the orders of one holder
 * are those of it the session reads.
 */
describe("the reads of the adviser's client screens", () => {
  it('list, tell and filter only what the session reads', async () => {
    const subs = await conn.db
      .select({ id: t.subscription.id, holderId: t.subscription.holderId })
      .from(t.subscription)
      .where(inArray(t.subscription.id, Object.values(S)))
    const files = await conn.db
      .select({ id: t.investorFile.id, holderId: t.investorFile.holderId })
      .from(t.investorFile)
      .where(inArray(t.investorFile.id, Object.values(F)))
    const keyOf = new Map<string, string>(
      Object.entries({ ...H, ...S, ...F }).map(([k, v]) => [v, k]),
    )
    // On every order and file of the fixture, one line the client sees and one staff only.
    const line = (
      subjectType: string,
      subjectId: string,
      holderId: string | null,
      visibleToClient: 'yes' | 'no',
    ) => ({
      subjectType,
      subjectId,
      holderId,
      source: 'system' as const,
      action: subjectType === 'subscription' ? 'subscription.signed' : 'file.approved',
      visibleToClient,
    })
    const staffOnly = new Set(
      (
        await conn.db
          .insert(t.timelineEvent)
          .values([
            ...subs.flatMap((x) => [
              line('subscription', x.id, x.holderId, 'yes'),
              line('subscription', x.id, x.holderId, 'no'),
            ]),
            ...files.flatMap((x) => [
              line('investor_file', x.id, x.holderId, 'yes'),
              line('investor_file', x.id, x.holderId, 'no'),
            ]),
          ])
          .returning({ id: t.timelineEvent.id, visible: t.timelineEvent.visibleToClient })
      )
        .filter((r) => r.visible === 'no')
        .map((r) => r.id),
    )
    const reads = (allowed: Set<string>, action: string, key: string | undefined) =>
      allowed.has(`${action} ${key}`)
    for (const x of USERS) {
      const rights = await rightsOf(x)
      const allowed = expand(x)
      for (const scope of ['mine', 'firm'] as const) {
        const outcome = await listClients(conn.db, rights, { scope, limit: 100 })
        expect(outcome.ok, `${x.key} ${scope}`).toBe(true)
        if (!outcome.ok) continue
        const keys = outcome.value.items.map((l) => keyOf.get(l.id) ?? l.id)
        for (const key of keys)
          expect(reads(allowed, 'holder.read', key), `${x.key} ${key}`).toBe(true)
        // A line tells its file exactly when the session reads it.
        for (const l of outcome.value.items) {
          const file = files.find((f) => f.holderId === l.id)
          expect(l.file?.id, `${x.key} file of ${keyOf.get(l.id)}`).toBe(
            file && reads(allowed, 'file.read', keyOf.get(file.id)) ? file.id : undefined,
          )
        }
        // By hand: client 1 is firm 1's adviser's own; the firm scope, and any other audience,
        // every holder read.
        const expected =
          scope === 'mine' && x.audience === 'partner'
            ? x.key === 'firm-1-adviser'
              ? ['R1']
              : []
            : ALL_HOLDERS.filter((k) => allowed.has(`holder.read ${k}`))
        expect(keys.sort(), `${x.key} ${scope}`).toEqual([...expected].sort())
      }
      for (const key of ALL_HOLDERS) {
        const holderId = H[key as keyof typeof H]
        const own = <T extends { id: string; holderId: string | null }>(
          rows: T[],
          action: string,
        ) =>
          rows
            .filter((r) => r.holderId === holderId)
            .map((r) => keyOf.get(r.id) as string)
            .filter((k) => reads(allowed, action, k))
        const history = await holderHistory(conn.db, rights, holderId, { limit: 100 })
        expect(history.ok, `${x.key} history ${key}`).toBe(allowed.has(`holder.read ${key}`))
        if (!history.ok) {
          expect(history.status).toBe(404)
        } else {
          // A line only staff read is told to staff only.
          const hidden = history.value.items.filter((l) => staffOnly.has(l.id)).length
          expect(hidden > 0, `${x.key} staff lines ${key}`).toBe(
            x.audience === 'backoffice' && history.value.items.length > 0,
          )
          const told = [...new Set(history.value.items.map((l) => keyOf.get(l.subject.id)))]
          expect(told.sort(), `${x.key} history ${key}`).toEqual(
            [...own(subs, 'subscription.read'), ...own(files, 'file.read')].sort(),
          )
        }
        const orders = unwrap(await listSubscriptions(conn.db, rights, { holderId, limit: 100 }))
        expect(
          orders.items.map((o) => keyOf.get(o.id as string)).sort(),
          `${x.key} orders ${key}`,
        ).toEqual(own(subs, 'subscription.read').sort())
      }
    }
  })
})

describe('the evidence of the origin of the funds', () => {
  it('is never told on an institutional order, to any of its team', async () => {
    for (const key of ['g1-team-admin', 'g1-signatory']) {
      const rights = await rightsOf(user(key))
      const order = unwrap(await getSubscription(conn.db, rights, S.SG))
      expect(order.sourceOfFundsEvidence, key).toBeNull()
      const listed = unwrap(await listSubscriptions(conn.db, rights, { limit: 100 })).items.find(
        (o) => o.id === S.SG,
      )
      expect(listed?.sourceOfFundsEvidence, key).toBeNull()
    }
  })

  it('tells the level only to a reader of the holder file', async () => {
    // A viewer and an outside adviser on one order do not read the file: no answer at all.
    for (const [key, sub] of [
      ['subscription-b-viewer', S.SB],
      ['subscription-b-preparer', S.SB],
      ['client-1-viewer', S.S1],
    ] as const) {
      const rights = await rightsOf(user(key))
      const order = unwrap(await getSubscription(conn.db, rights, sub))
      expect('sourceOfFundsEvidence' in order, key).toBe(false)
      const listed = unwrap(await listSubscriptions(conn.db, rights, { limit: 100 })).items.find(
        (o) => o.id === sub,
      )
      expect(listed !== undefined && !('sourceOfFundsEvidence' in listed), key).toBe(true)
    }
    // A signatory of the entity reads its file, and the answer.
    const order = unwrap(await getSubscription(conn.db, await rightsOf(user('g1-signatory')), S.SA))
    expect(order.sourceOfFundsEvidence).toMatchObject({ asked: expect.any(Boolean) })
  })
})

describe('rows read at each request', () => {
  it('a revoked grant stops at the next request', async () => {
    const x = user('client-1-viewer')
    expect((await authorize(conn.db, await rightsOf(x), 'holder.read', TARGETS.R1)).allowed).toBe(
      true,
    )
    await conn.db
      .update(t.accessGrant)
      .set({ revokedAt: new Date() })
      .where(eq(t.accessGrant.userId, x.id))
    expect(await authorize(conn.db, await rightsOf(x), 'holder.read', TARGETS.R1)).toEqual({
      allowed: false,
      status: 404,
    })
    await conn.db
      .update(t.accessGrant)
      .set({ revokedAt: null })
      .where(eq(t.accessGrant.userId, x.id))
  })

  it('a revoked firm membership or staff role stops at the next request', async () => {
    for (const [key, table, target] of [
      ['firm-1-adviser', t.firmMembership, TARGETS.R1],
      ['compliance', t.staffRole, TARGETS.R1],
    ] as const) {
      const x = user(key)
      expect((await authorize(conn.db, await rightsOf(x), 'holder.read', target)).allowed).toBe(
        true,
      )
      await conn.db.update(table).set({ revokedAt: new Date() }).where(eq(table.userId, x.id))
      expect(await authorize(conn.db, await rightsOf(x), 'holder.read', target), key).toEqual({
        allowed: false,
        status: 404,
      })
      await conn.db.update(table).set({ revokedAt: null }).where(eq(table.userId, x.id))
    }
  })

  it('a partner session never uses an investor grant of the same user', async () => {
    const x = user('client-1')
    const rights = await loadRights(conn.db, { sessionId: id(), userId: x.id, audience: 'partner' })
    expect(rights.grants).toEqual([])
    expect(await authorize(conn.db, rights, 'holder.read', TARGETS.R1)).toEqual({
      allowed: false,
      status: 404,
    })
  })
})

describe('sensitive fields', () => {
  it('show the vigilance level, the risk score and its reasons only to compliance', async () => {
    const [file] = await conn.db.select().from(t.investorFile).where(eq(t.investorFile.id, F.FR1))
    if (!file) throw new Error('no file')
    for (const x of USERS) {
      const shown = redactFile(await rightsOf(x), file)
      const sensitive = ['vigilanceLevel', 'riskScore', 'riskReasons'].some(
        (field) => field in shown,
      )
      expect(sensitive, x.key).toBe(x.key === 'compliance')
      expect('rejectionReasonInternal' in shown, x.key).toBe(x.audience === 'backoffice')
      expect('status' in shown, x.key).toBe(true)
    }
  })

  it('a staff read of a file or a personal document is traced', async () => {
    const x = user('compliance')
    const rights = await rightsOf(x)
    const count = async () =>
      Number(
        (
          await conn.db
            .select({ n: sql`count(*)` })
            .from(t.timelineEvent)
            .where(
              and(eq(t.timelineEvent.action, 'staff.read'), eq(t.timelineEvent.actorUserId, x.id)),
            )
        )[0]?.n,
      )
    const before = await count()
    await authorize(conn.db, rights, 'file.read', TARGETS.FR2)
    await authorize(conn.db, rights, 'document.read', TARGETS.KR1)
    await authorize(conn.db, rights, 'document.read', TARGETS.CAT)
    await authorize(conn.db, rights, 'holder.read', TARGETS.R2)
    expect(await count()).toBe(before + 2)
  })
})

/**
 * The remuneration (foundations 4.5, « Who reads what »; PAR-52, PAR-53): a statement is read by
 * the head of the firm it pays only. An adviser of that firm is refused (403); anyone else is
 * told nothing exists (404).
 */
describe('the statements of a firm', () => {
  it('are read by the head of the firm they pay, and by no one else', async () => {
    const [run] = await conn.db
      .insert(t.retroRun)
      .values({
        periodStart: '2025-07-01',
        periodEnd: '2025-09-30',
        status: 'preview',
        totals: { amount: 0, lines: 0 },
        anomalies: [],
      })
      .returning({ id: t.retroRun.id })
    const statementOf = async (firm: string, n: string) => {
      const [row] = await conn.db
        .insert(t.retroStatement)
        .values({
          runId: run?.id as string,
          adviserFirmId: firm,
          periodStart: '2025-07-01',
          periodEnd: '2025-09-30',
          number: `ISO-${n}`,
          issuedOn: '2025-10-15',
          status: 'issued',
          amountBeforeTax: 100,
          vatBp: 2000,
          vat: 20,
          amountWithTax: 120,
          invoiceNumber: `AF-ISO-${n}`,
        })
        .returning({ id: t.retroStatement.id })
      return row?.id as string
    }
    const own = { F1: await statementOf(O.F1, '1'), F2: await statementOf(O.F2, '2') }
    // By hand: firm 1's head reads firm 1's; firm 1's adviser is refused it; firm 2's adviser
    // reads none (not a head), and no investor or staff session reads one through this route.
    const expected: Record<string, Partial<Record<'F1' | 'F2', number>>> = {
      'firm-1-admin': { F1: 200, F2: 404 },
      'firm-1-adviser': { F1: 403, F2: 404 },
      'firm-2-adviser': { F1: 404, F2: 403 },
    }
    for (const x of USERS) {
      const rights = await rightsOf(x)
      for (const key of ['F1', 'F2'] as const) {
        const want = expected[x.key]?.[key] ?? 404
        const outcome = await getStatement(conn.db, rights, own[key])
        expect(outcome.ok ? 200 : outcome.status, `${x.key} ${key}`).toBe(want)
        // The sheet answers as the statement; validating it gets past the rights only where
        // the statement is read (409 here: no self-billing agreement in this fixture).
        const sheet = await statementSheet(conn.db, rights, own[key])
        expect(sheet.ok ? 200 : sheet.status, `${x.key} ${key} sheet`).toBe(want)
        const validated = await validateInvoice(conn.db, writer(rights), own[key])
        expect(validated.ok ? 200 : validated.status, `${x.key} ${key} validate`).toBe(
          want === 200 ? 409 : want,
        )
        // Refused by its gate, not by a later one: this fixture's firm has no self-billing.
        if (want === 200) expect(validated).toMatchObject({ gate: 'firm_invoice' })
      }
      const board = await getRemuneration(conn.db, rights)
      const status = board.ok ? 200 : board.status
      expect(status, `${x.key} board`).toBe(
        x.key === 'firm-1-admin' ? 200 : x.key.startsWith('firm-') ? 403 : 404,
      )
      if (board.ok) expect(board.value.statements.map((s) => s.id)).toEqual([own.F1])
    }
  })

  it("computes a firm's figures from its own attributions and orders only", async () => {
    // Firm 2 is paid on client 2's units of fund Z, and took an entry fee on order S2; firm 1
    // has neither. Firm 1's board must hold nothing of them.
    const [order] = await conn.db
      .select({ classId: t.subscription.shareClassId })
      .from(t.subscription)
      .where(eq(t.subscription.id, S.S2))
    const z = order?.classId as string
    await conn.db
      .insert(t.shareClassRetroRule)
      .values({
        shareClassId: z,
        base: 'subscriptions_net',
        feeBp: 200,
        unit: 'pct_of_nav',
        maxBp: 100,
        isMaximum: true,
        source: 'isolation fixture',
      })
      .onConflictDoNothing()
    await conn.db.insert(t.distributionAgreement).values(
      [O.F1, O.F2].map((firm) => ({
        adviserFirmId: firm,
        shareClassId: z,
        startsOn: '2025-01-01',
        retrocessionBp: 50,
      })),
    )
    await conn.db
      .update(t.subscription)
      .set({ channel: 'advised', amount: 100_00, entryFeeBp: 300 })
      .where(eq(t.subscription.id, S.S2))
    await conn.db.insert(t.operation).values({
      holderId: H.R2,
      shareClassId: z,
      subscriptionId: S.S2,
      type: 'subscription',
      unitsScaled: 1_000_000,
      amount: 100_00,
      valueDate: '2025-08-01',
    })
    await conn.db.insert(t.distributionAttribution).values({
      holderId: H.R2,
      shareClassId: z,
      adviserFirmId: O.F2,
      subscriptionId: S.S2,
      unitsScaled: 1_000_000,
      amount: 100_00,
      startsOn: '2025-08-01',
      reason: 'subscription',
    })
    const lines = (firm: string) => firmLines(conn.db, firm, '2025-07-01', '2025-09-30')
    expect((await lines(O.F2)).map((l) => l.holderId)).toEqual([H.R2])
    expect(await lines(O.F1)).toEqual([])
    const admin = USERS.find((x) => x.key === 'firm-1-admin') as User
    const board = await getRemuneration(
      conn.db,
      await rightsOf(admin),
      null,
      new Date('2025-09-30T10:00:00Z'),
    )
    if (!board.ok) throw new Error(`board ${board.status}`)
    expect([board.value.assets, board.value.current.amount, board.value.entryFees]).toEqual([
      [],
      0,
      { year: 2025, amount: 0, count: 0 },
    ])
  })

  it('keeps a former firm its days of a client who left, and nothing after (foundations 4.5)', async () => {
    // Client 2 leaves firm 2 for firm 1 on 16/08/2025 (the fixture of the test above).
    const z = (
      await conn.db
        .select({ classId: t.subscription.shareClassId })
        .from(t.subscription)
        .where(eq(t.subscription.id, S.S2))
    )[0]?.classId as string
    await conn.db
      .update(t.distributionAttribution)
      .set({ endsOn: '2025-08-15' })
      .where(
        and(
          eq(t.distributionAttribution.subscriptionId, S.S2),
          eq(t.distributionAttribution.adviserFirmId, O.F2),
        ),
      )
    await conn.db.insert(t.distributionAttribution).values({
      holderId: H.R2,
      shareClassId: z,
      adviserFirmId: O.F1,
      unitsScaled: 1_000_000,
      amount: 100_00,
      startsOn: '2025-08-16',
      reason: 'adviser_change',
    })
    const days = async (firm: string, from: string, to: string) =>
      (await firmLines(conn.db, firm, from, to)).map((l) => [l.holderId, l.days])
    expect(await days(O.F2, '2025-07-01', '2025-09-30')).toEqual([[H.R2, 15]])
    expect(await days(O.F1, '2025-07-01', '2025-09-30')).toEqual([[H.R2, 46]])
    expect(await days(O.F2, '2025-10-01', '2025-12-31')).toEqual([])
    expect(await days(O.F1, '2025-10-01', '2025-12-31')).toEqual([[H.R2, 92]])
  })
})

/**
 * Households, reviews and the yearly attestation (foundations 4.5, 4.6; PAR-62): the firm head's
 * only. A household is reviewed by the head of its firm; an adviser of either firm is refused
 * (403); anyone else is told nothing exists (404). A year's attestation is listed to its firm's
 * head alone.
 */
describe('the households and attestations of a firm', () => {
  it('are reviewed and listed by the head of their firm, and by no one else', async () => {
    const storage = memoryStorage()
    const householdOf = async (firm: string, person: string) => {
      const [row] = await conn.db
        .insert(t.household)
        .values({ adviserFirmId: firm, name: 'Foyer Test' })
        .returning({ id: t.household.id })
      await conn.db.insert(t.householdMember).values({
        householdId: row?.id as string,
        adviserFirmId: firm,
        personId: person,
        startedOn: '2025-01-01',
      })
      return row?.id as string
    }
    const own = { F1: await householdOf(O.F1, P.R1), F2: await householdOf(O.F2, P.R2) }
    await conn.db.insert(t.qualityAttestation).values([
      {
        adviserFirmId: O.F1,
        year: 2025,
        version: 1,
        status: 'draft' as const,
        startedBy: user('firm-1-admin').id,
      },
      {
        adviserFirmId: O.F2,
        year: 2024,
        version: 1,
        status: 'draft' as const,
        startedBy: user('firm-2-adviser').id,
      },
    ])
    const expected: Record<string, Partial<Record<'F1' | 'F2', number>>> = {
      'firm-1-admin': { F1: 200, F2: 404 },
      'firm-1-adviser': { F1: 403, F2: 403 },
      'firm-2-adviser': { F1: 403, F2: 403 },
    }
    for (const x of USERS) {
      const rights = await rightsOf(x)
      for (const key of ['F1', 'F2'] as const) {
        const want = expected[x.key]?.[key] ?? 404
        const outcome = await recordReviews(conn.db, writer(rights), storage, {
          year: 2025,
          households: [{ id: own[key] }],
          reviewedOn: '2025-06-12',
          outcome: 'done',
          channel: 'meeting',
        })
        expect(outcome.ok ? 200 : outcome.status, `${x.key} ${key} review`).toBe(want)
      }
      const list = await listAttestations(conn.db, writer(rights))
      const status = list.ok ? 200 : list.status
      expect(status, `${x.key} attestations`).toBe(
        x.key === 'firm-1-admin' ? 200 : x.key.startsWith('firm-') ? 403 : 404,
      )
      if (list.ok) expect(list.value.years.map((y) => y.year)).toEqual([2025])
    }
  })

  it('are read, and their reviews recorded from their file, by any adviser of their firm', async () => {
    const storage = memoryStorage()
    const ids: Record<'F1' | 'F2', { household: string; person: string }> = {
      F1: { household: '', person: P.R1 },
      F2: { household: '', person: P.R2 },
    }
    for (const key of ['F1', 'F2'] as const) {
      const firm = key === 'F1' ? O.F1 : O.F2
      const [found] = await conn.db
        .select({ id: t.householdMember.householdId })
        .from(t.householdMember)
        .where(
          and(
            eq(t.householdMember.personId, ids[key].person),
            eq(t.householdMember.adviserFirmId, firm),
          ),
        )
      ids[key].household = found?.id as string
    }
    // Their firm's head and advisers read it (PAR-21-foyer, D2 v148); anyone else is told nothing.
    const expected: Record<string, 'F1' | 'F2'> = {
      'firm-1-admin': 'F1',
      'firm-1-adviser': 'F1',
      'firm-2-adviser': 'F2',
    }
    for (const x of USERS) {
      const rights = await rightsOf(x)
      for (const key of ['F1', 'F2'] as const) {
        const want = expected[x.key] === key ? 200 : 404
        const file = await getHouseholdFile(conn.db, rights, ids[key].household)
        expect(file.ok ? 200 : file.status, `${x.key} ${key} household`).toBe(want)
        const recorded = await recordHouseholdReviews(
          conn.db,
          writer(rights),
          storage,
          ids[key].household,
          {
            personIds: [ids[key].person],
            reviewedOn: '2025-06-12',
            outcome: 'done',
            channel: 'phone',
          },
        )
        expect(recorded.ok ? 200 : recorded.status, `${x.key} ${key} household review`).toBe(want)
        const upload = await prepareReviewUpload(
          conn.db,
          writer(rights),
          storage,
          ids[key].household,
          { mimeType: 'application/pdf', sizeBytes: 100 },
        )
        expect(upload.ok ? 200 : upload.status, `${x.key} ${key} household upload`).toBe(want)
      }
    }
  })
})

describe('the requests of a spot check (BO-51 « Contrôler par sondage »)', () => {
  it('are read and answered by the head of their firm, by the adviser of their household, and by no one else', async () => {
    const storage = memoryStorage()
    const household = async (referent: string | null) => {
      const [row] = await conn.db
        .insert(t.household)
        .values({ adviserFirmId: O.F1, name: 'Foyer Sondage', referentAdviserId: referent })
        .returning({ id: t.household.id })
      return row?.id as string
    }
    const followed = await household(user('firm-1-adviser').id)
    const other = await household(null)
    const [attestation] = await conn.db
      .insert(t.qualityAttestation)
      .values({
        adviserFirmId: O.F1,
        year: 2023,
        version: 1,
        status: 'draft' as const,
        startedBy: user('firm-1-admin').id,
      })
      .returning({ id: t.qualityAttestation.id })
    const [check] = await conn.db
      .insert(t.spotCheck)
      .values({
        adviserFirmId: O.F1,
        attestationId: attestation?.id as string,
        year: 2023,
        dueOn: '2099-12-31',
        requestedBy: user('middle-office').id,
      })
      .returning({ id: t.spotCheck.id })
    const ids = await conn.db
      .insert(t.request)
      .values(
        [followed, other].map((householdId) => ({
          spotCheckId: check?.id as string,
          householdId,
          addresseeRole: 'firm',
          subject: 'spot_check.report',
          status: 'open' as const,
          createdBy: user('middle-office').id,
        })),
      )
      .returning({ id: t.request.id, householdId: t.request.householdId })
    const seen: Record<string, string[] | number> = {
      'firm-1-admin': [followed, other],
      'firm-1-adviser': [followed],
      'firm-2-adviser': [],
    }
    for (const x of USERS) {
      const rights = await rightsOf(x)
      // A partner of no firm (one revoked) reads an empty list; any other audience, nothing.
      const want = seen[x.key] ?? (x.audience === 'partner' ? [] : 404)
      const read = await firmSpotRequests(conn.db, rights)
      if (want === 404) {
        expect(read.ok ? 200 : read.status, `${x.key} reads`).toBe(404)
      } else {
        const got = read.ok ? read.value.map((r) => r.householdId).sort() : read.status
        expect(got, `${x.key} reads`).toEqual([...(want as string[])].sort())
      }
      for (const r of ids) {
        // A kind no answer has: who may answer is told so, anyone else reads 404, nothing written.
        const outcome = await answerSpotCheckRequest(conn.db, writer(rights), storage, r.id, {
          kind: 'letter',
        })
        const may = Array.isArray(want) && want.includes(r.householdId as string)
        expect(outcome.ok ? 200 : outcome.status, `${x.key} answers`).toBe(may ? 400 : 404)
      }
    }
  })
})

describe('the capture links of a file (MOB-06, #443)', () => {
  const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, ...new Array(200).fill(1)])
  const HOLDER_OF: Record<string, string> = { FA: H.HA, FB: H.HB, FR1: H.R1, FR2: H.R2 }

  it('are made only by who fills the file, as an investor, and their token reaches that file only', async () => {
    const storage = memoryStorage()
    for (const x of USERS) {
      const rights = await rightsOf(x)
      for (const key of ALL_FILES) {
        const fills = x.allowed.some(([a, k]) => a.includes('file.fill') && k.includes(key))
        const made = await createCaptureLink(conn.db, rights, {
          fileId: TARGETS[key].kind === 'investor_file' ? (TARGETS[key] as { id: string }).id : '',
          category: 'identity',
        })
        const want = fills && x.audience === 'investor'
        expect(made.ok, `${x.key} ${key} capture link`).toBe(want)
        if (!made.ok) continue
        const link = made.value
        // No other session polls it.
        for (const other of USERS.filter((o) => o.key !== x.key)) {
          const read = await readCaptureLink(conn.db, await rightsOf(other), link.id)
          expect(read.ok ? 200 : read.status, `${other.key} reads ${x.key}'s link`).toBe(404)
        }
        // The photo lands in that file, of that holder, and nowhere else.
        const prepared = await prepareCapture(conn.db, storage, link.token, {
          mimeType: 'image/jpeg',
          sizeBytes: JPEG.length,
        })
        if (!prepared.ok) throw new Error(`${x.key} ${key}: ${JSON.stringify(prepared)}`)
        storage.objects.set(prepared.value.url.replace('memory://upload/', ''), JPEG)
        const sent = await sendCapture(conn.db, storage, link.token)
        if (!sent.ok) throw new Error(`${x.key} ${key}: ${JSON.stringify(sent)}`)
        const [doc] = await conn.db
          .select({ file: t.investorFile.id, holder: t.document.holderId })
          .from(t.document)
          .leftJoin(t.investorFile, eq(t.investorFile.id, t.document.investorFileId))
          .where(eq(t.document.id, sent.value.documentId))
        expect(doc, `${x.key} ${key} photo`).toEqual({
          file: (TARGETS[key] as { id: string }).id,
          holder: HOLDER_OF[key],
        })
        // Spent, it serves no more: open, upload and send all answer 404.
        expect((await finishCapture(conn.db, link.token, new Date())).ok).toBe(true)
        expect((await openCapture(conn.db, link.token)).ok).toBe(false)
        const again = await prepareCapture(conn.db, storage, link.token, {
          mimeType: 'image/jpeg',
          sizeBytes: JPEG.length,
        })
        expect(again.ok ? 200 : again.status, `${x.key} ${key} spent`).toBe(404)
        expect((await sendCapture(conn.db, storage, link.token)).ok).toBe(false)
      }
    }
  })

  it('refuse an expired token as a spent one', async () => {
    const x = USERS.find(
      (u) => u.audience === 'investor' && u.allowed.some(([a]) => a.includes('file.fill')),
    )
    if (!x) throw new Error('no investor fills a file')
    const key = ALL_FILES.find((k) =>
      x.allowed.some(([a, ks]) => a.includes('file.fill') && ks.includes(k)),
    ) as Key
    const link = await createCaptureLink(conn.db, await rightsOf(x), {
      fileId: (TARGETS[key] as { id: string }).id,
      category: 'identity',
    })
    if (!link.ok) throw new Error(JSON.stringify(link))
    const later = new Date(Date.now() + 11 * 60_000)
    expect((await openCapture(conn.db, link.value.token, later)).ok).toBe(false)
    const upload = await prepareCapture(
      conn.db,
      memoryStorage(),
      link.value.token,
      { mimeType: 'image/jpeg', sizeBytes: JPEG.length },
      later,
    )
    expect(upload.ok ? 200 : upload.status).toBe(404)
  })
})

/**
 * A household's meeting pack (PAR-71; foundations 4.6, the exception decided on 2 December 2026,
 * #568; cases granted on #610): filed only for the members the adviser chose. The chosen spouse
 * reads it whole, the other spouse's figures included; the spouse not chosen, and a member who is
 * a client through a company only, find no such document. The `share` call's refusals are held
 * by `meeting-packs.db.test.ts`.
 */
describe('a household’s meeting pack (#610)', () => {
  it('is read by the member the adviser chose, whole, and by no other member', async () => {
    const db = conn.db
    const firm = O.F1
    const trio = () => ({ a: id(), b: id(), c: id() })
    const person = trio()
    const holder = trio()
    const account = trio()
    const COMPANY = id()
    await db.insert(t.person).values([
      { id: person.a, firstNames: 'Alice', lastName: 'Matrice' },
      { id: person.b, firstNames: 'Bruno', lastName: 'Matrice' },
      { id: person.c, firstNames: 'Chloé', lastName: 'Matrice' },
    ])
    await db
      .insert(t.organisation)
      .values({ id: COMPANY, kind: 'legal_entity', legalName: 'Matrice Holding' })
    const [household] = await db
      .insert(t.household)
      .values({ adviserFirmId: firm, name: 'Foyer Matrice', mainContactPersonId: person.a })
      .returning({ id: t.household.id })
    const householdId = household?.id as string
    await db.insert(t.householdMember).values(
      [person.a, person.b, person.c].map((personId) => ({
        householdId,
        adviserFirmId: firm,
        personId,
        startedOn: '2025-01-01',
      })),
    )
    // Alice and Bruno hold in their own name; Chloé runs the household's company only.
    await db.insert(t.holder).values([
      ...[
        [holder.a, person.a],
        [holder.b, person.b],
      ].map(([holderId, personId]) => ({
        id: holderId as string,
        type: 'person' as const,
        personId: personId as string,
        adviserFirmId: firm,
        householdId,
        channelOfOrigin: 'advised' as const,
      })),
      {
        id: holder.c,
        type: 'legal_entity' as const,
        organisationId: COMPANY,
        adviserFirmId: firm,
        householdId,
        channelOfOrigin: 'advised' as const,
      },
    ])
    const staff = USERS.find((x) => x.audience === 'backoffice')?.id as string
    await db.insert(t.relationship).values({
      fromPersonId: person.c,
      toOrganisationId: COMPANY,
      type: 'legal_representative',
      startsOn: '2024-01-01',
      status: 'validated',
      validatedBy: staff,
      validatedAt: new Date(),
    })
    const [held] = await db
      .select({ shareClassId: t.position.shareClassId })
      .from(t.position)
      .where(eq(t.position.holderId, H.R1))
    await db.insert(t.position).values(
      [holder.a, holder.b].map((holderId, i) => ({
        holderId,
        shareClassId: held?.shareClassId as string,
        unitsScaled: (i + 1) * 1_000_000,
        cost: (i + 1) * 100_00,
      })),
    )
    // Each member's own account: Alice and Bruno on their holder, Chloé on the company.
    await db.insert(t.appUser).values(
      (['a', 'b', 'c'] as const).map((k) => ({
        id: account[k],
        email: `matrice-${k}@example.test`,
        audience: 'investor' as const,
        displayName: `matrice-${k}`,
      })),
    )
    await db.insert(t.accessGrant).values(
      (['a', 'b', 'c'] as const).map((k) => ({
        userId: account[k],
        scope: 'holder' as const,
        role: 'signatory' as const,
        holderId: holder[k],
        startsAt: new Date(Date.now() - 60_000),
      })),
    )
    const investor = (k: 'a' | 'b' | 'c') =>
      loadRights(db, { sessionId: id(), userId: account[k], audience: 'investor' })

    const adviser = await rightsOf(user('firm-1-adviser'))
    const w = writer(adviser)
    const model = new MockLanguageModelV4({
      doGenerate: async (options) => {
        const prompt = JSON.stringify(options.prompt)
        const keys = [...prompt.matchAll(/- key ([a-z_]+(?::[0-9a-f-]+)?),/g)].map((m) => m[1])
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify({
                sections: keys.map((key) => ({ key, text: `Texte ${key}.` })),
                note: null,
              }),
            },
          ],
          finishReason: { unified: 'stop', raw: undefined },
          usage: {
            inputTokens: { total: 1, noCache: 1, cacheRead: undefined, cacheWrite: undefined },
            outputTokens: { total: 1, text: 1, reasoning: undefined },
          },
          warnings: [],
        }
      },
    })
    const made = await createPack(db, w, { householdId, purpose: 'annual_review' })
    if (!made.ok) throw new Error(JSON.stringify(made))
    const packId = made.value.id
    const tools = { db, rights: adviser, locale: 'fr' as const, lexicon: async () => [] }
    expect(await runAssembly(db, w, { model, tools }, packId)).toBe('done')
    const read = await getPack(db, adviser, packId)
    if (!read.ok) throw new Error(JSON.stringify(read))
    // The pack holds both spouses' figures.
    const figures = JSON.stringify(read.value.sections.map((s) => s.facts))
    expect([figures.includes('Alice Matrice'), figures.includes('Bruno Matrice')]).toEqual([
      true,
      true,
    ])
    const ticked = await validatePack(db, w, packId, {
      validated: true,
      version: read.value.version,
    })
    expect(ticked.ok).toBe(true)
    const shared = await sharePack(db, w, memoryStorage(), packId, { holderIds: [holder.a] })
    if (!shared.ok) throw new Error(JSON.stringify(shared))
    const [filed] = shared.value.documents
    const documentId = filed?.documentId as string

    // Alice, chosen: the pack is in her documents, and she may read it.
    const alice = await investor('a')
    const aliceDocs = await listDocuments(db, alice, holder.a)
    const listedFor = (o: Awaited<ReturnType<typeof listDocuments>>) =>
      o.ok ? JSON.stringify(o.value).includes(documentId) : false
    expect(listedFor(aliceDocs), 'alice lists the pack').toBe(true)
    const aliceReads = await authorize(db, alice, 'document.read', {
      kind: 'document',
      id: documentId,
    })
    expect(aliceReads.allowed, 'alice reads the pack').toBe(true)
    // Bruno, not chosen, and Chloé, a client through the company only: no such document.
    for (const [k, own] of [
      ['b', holder.b],
      ['c', holder.c],
    ] as const) {
      const rights = await investor(k)
      const decision = await authorize(db, rights, 'document.read', {
        kind: 'document',
        id: documentId,
      })
      expect(decision.allowed ? 'allowed' : decision.status, `${k} reads the pack`).toBe(404)
      const docs = await listDocuments(db, rights, own)
      expect(docs.ok, `${k} lists their documents`).toBe(true)
      expect(listedFor(docs), `${k} lists the pack`).toBe(false)
      const packs = await db
        .select({ id: t.document.id })
        .from(t.document)
        .where(and(eq(t.document.holderId, own), eq(t.document.category, 'meeting_pack')))
      expect(packs, `${k} has a pack filed`).toEqual([])
    }
  })
})

describe("a fund's document (#583)", () => {
  it('is uploaded under fund.manage only: the middle office and the administrator', async () => {
    const storage = memoryStorage()
    const [fund] = await conn.db.select({ id: t.fund.id }).from(t.fund).limit(1)
    for (const x of USERS) {
      const rights = await rightsOf(x)
      const prepared = await prepareFundUpload(conn.db, writer(rights), storage, {
        fundId: fund?.id as string,
        mimeType: 'application/pdf',
        sizeBytes: 1000,
      })
      const may = x.allowed.some(([a, k]) => a.includes('fund.manage') && k.includes('house'))
      expect(prepared.ok, `${x.key} uploads a fund's document`).toBe(may)
      if (!prepared.ok) expect(prepared.status, x.key).toBe(404)
    }
    // The two roles that hold it, and no other: sales and compliance are refused.
    const allowed = USERS.filter((x) =>
      x.allowed.some(([a, k]) => a.includes('fund.manage') && k.includes('house')),
    ).map((x) => x.key)
    expect(allowed.sort()).toEqual(['admin', 'middle-office'])
  })
})

/**
 * Rule 6 for a client group's read (`GET /v1/investor/client-groups/{id}`, #573 step 2b; the
 * rows the core track asked on #643): the entities a session reaches, and a file's status only
 * to a session the policy allows `file.status`.
 */
describe("a client group's read", () => {
  const read = async (key: string) => getGroup(conn.db, await rightsOf(user(key)), O.G1)
  const ids = (keys: (keyof typeof H)[]) => keys.map((k) => H[k]).sort()

  it("gives the team administrator the group's entities and each file's status, not the file", async () => {
    const view = unwrap(await read('g1-team-admin'))
    expect(view.entities.map((e) => e.holderId).sort()).toEqual(ids(['HA', 'HB']))
    for (const entity of view.entities) {
      expect(Object.keys(entity.file ?? {}).sort()).toEqual([
        'approvedAt',
        'nextReviewAt',
        'status',
      ])
    }
  })

  it("gives an entity's reader that entity only, and no filter on the other", async () => {
    const view = unwrap(await read('entity-a-signatory'))
    expect(view.entities.map((e) => e.holderId)).toEqual(ids(['HA']))
    const rights = await rightsOf(user('entity-a-signatory'))
    const other = await getGroup(conn.db, rights, O.G1, { holder: H.HB })
    expect(other.ok ? 200 : other.status).toBe(400)
  })

  it('answers 404 to another team, a firm, the back office and a reader of one subscription', async () => {
    for (const key of ['g2-viewer', 'firm-1-adviser', 'middle-office', 'subscription-b-viewer']) {
      const outcome = await read(key)
      expect(outcome.ok ? 200 : outcome.status, key).toBe(404)
    }
  })
})

/**
 * Rule 6 for « Vous n'avez plus accès au … » (`GET /v1/investor/client-groups/ended`, D1 v257
 * `GroupeSansEntite`, v260 `GroupeSansEntiteRetrait`; the rows the core track asked on #647):
 * only a session with no grant in force reads it, and only of the group its own grant reached.
 */
describe('an access that ended', () => {
  const people = {
    ended: randomUUID(),
    revoked: randomUUID(),
    order: randomUUID(),
    latest: randomUUID(),
    late: randomUUID(),
    lateOther: randomUUID(),
    ahead: randomUUID(),
    partner: randomUUID(),
    admin: randomUUID(),
    gone: randomUUID(),
    former: randomUUID(),
    future: randomUUID(),
    never: randomUUID(),
    tieA: randomUUID(),
    noEnd: randomUUID(),
    noGroup: randomUUID(),
  }
  const day = 86_400_000
  const ago = (n: number) => new Date(Date.now() - n * day)
  // A planned end as an invitation stores it: the start of the day after its last day (UTC).
  const utcDay = (d: Date) => d.toISOString().slice(0, 10)
  const endOfDay = (d: Date) => new Date(new Date(`${utcDay(d)}T00:00:00Z`).getTime() + day)
  const rights = (userId: string, audience: Audience = 'investor') =>
    loadRights(conn.db, { sessionId: id(), userId, audience })
  const person = (
    key: keyof typeof people,
    displayName: string,
    audience: Audience = 'investor',
  ) => ({
    id: people[key],
    email: `access-${key}@example.test`,
    audience,
    displayName,
  })
  const since = ago(60)

  beforeAll(async () => {
    await conn.db
      .insert(t.appUser)
      .values([
        person('ended', 'Fin Datée'),
        person('revoked', 'Fin Retirée'),
        person('order', 'Fin Ordre'),
        person('latest', 'Fin Récente'),
        person('late', 'Fin Tardive'),
        person('lateOther', 'Fin Tardive Autre'),
        person('ahead', 'Fin Suivie'),
        person('partner', 'Fin Cabinet', 'partner'),
        person('admin', 'Admin Deux'),
        { ...person('gone', 'Admin Parti'), disabledAt: ago(2) },
        person('former', 'Admin Ancien'),
        person('future', 'Admin Futur'),
        person('never', 'Fin Jamais'),
        person('tieA', 'Fin Égale'),
        person('noEnd', 'Fin Sans Date'),
        person('noGroup', 'Fin Hors Groupe'),
      ])
    const rows = await conn.db
      .insert(t.accessGrant)
      .values([
        // Ended at the date set at the invitation, on group 1: its last day, three days ago.
        {
          userId: people.ended,
          scope: 'client_group',
          clientGroupId: O.G1,
          role: 'preparer',
          startsAt: since,
          endsAt: endOfDay(ago(3)),
          grantedBy: user('g1-team-admin').id,
        },
        // Withdrawn before its date, on an entity of group 2, by its entity's administrator.
        {
          userId: people.revoked,
          scope: 'holder',
          holderId: H.HC,
          role: 'viewer',
          startsAt: since,
          endsAt: endOfDay(ago(-30)),
          revokedAt: ago(1),
        },
        // Ended on group 1's order that has no entity yet.
        {
          userId: people.order,
          scope: 'subscription',
          subscriptionId: S.SG,
          role: 'preparer',
          startsAt: since,
          endsAt: endOfDay(ago(3)),
        },
        // Two ended grants: group 1's ten days ago, group 2's order (its entity's) three days ago.
        {
          userId: people.latest,
          scope: 'client_group',
          clientGroupId: O.G1,
          role: 'viewer',
          startsAt: since,
          endsAt: endOfDay(ago(10)),
        },
        {
          userId: people.latest,
          scope: 'subscription',
          subscriptionId: S.SC,
          role: 'viewer',
          startsAt: since,
          endsAt: endOfDay(ago(3)),
        },
        // Ended at its date, then withdrawn from the team's list: an end at its date.
        {
          userId: people.late,
          scope: 'client_group',
          clientGroupId: O.G1,
          role: 'viewer',
          startsAt: since,
          endsAt: endOfDay(ago(5)),
          revokedAt: ago(1),
        },
        // The same withdrawn after its date, and group 2's order ended since: its end at its date
        // counts, not its withdrawal.
        {
          userId: people.lateOther,
          scope: 'client_group',
          clientGroupId: O.G1,
          role: 'viewer',
          startsAt: since,
          endsAt: endOfDay(ago(5)),
          revokedAt: ago(1),
        },
        {
          userId: people.lateOther,
          scope: 'subscription',
          subscriptionId: S.SC,
          role: 'viewer',
          startsAt: since,
          endsAt: endOfDay(ago(3)),
        },
        // A member's access, with no planned end, withdrawn yesterday.
        {
          userId: people.noEnd,
          scope: 'client_group',
          clientGroupId: O.G1,
          role: 'viewer',
          startsAt: since,
          revokedAt: ago(1),
        },
        // The most recent end reaches no group (a direct client's holder); an older one does.
        {
          userId: people.noGroup,
          scope: 'holder',
          holderId: H.HD,
          role: 'viewer',
          startsAt: since,
          endsAt: endOfDay(ago(2)),
        },
        {
          userId: people.noGroup,
          scope: 'client_group',
          clientGroupId: O.G1,
          role: 'viewer',
          startsAt: since,
          endsAt: endOfDay(ago(6)),
        },
        // Withdrawn before it started: it never gave an access.
        {
          userId: people.never,
          scope: 'client_group',
          clientGroupId: O.G1,
          role: 'viewer',
          startsAt: ago(-5),
          revokedAt: ago(1),
        },
        // Two grants that ended at the same instant, on the two groups.
        {
          userId: people.tieA,
          scope: 'client_group',
          clientGroupId: O.G1,
          role: 'viewer',
          startsAt: since,
          endsAt: endOfDay(ago(4)),
        },
        {
          userId: people.tieA,
          scope: 'client_group',
          clientGroupId: O.G2,
          role: 'viewer',
          startsAt: since,
          endsAt: endOfDay(ago(4)),
        },
        // An ended grant, and a new one that starts in five days.
        {
          userId: people.ahead,
          scope: 'client_group',
          clientGroupId: O.G1,
          role: 'viewer',
          startsAt: since,
          endsAt: endOfDay(ago(3)),
        },
        {
          userId: people.ahead,
          scope: 'client_group',
          clientGroupId: O.G2,
          role: 'viewer',
          startsAt: ago(-5),
        },
        // Group 2's administrators: one on its entity, in force; one on the group, disabled.
        { userId: people.admin, scope: 'holder', holderId: H.HC, role: 'team_admin' },
        { userId: people.gone, scope: 'client_group', clientGroupId: O.G2, role: 'team_admin' },
        // And three that are not in force: withdrawn, ended, not yet started.
        {
          userId: people.former,
          scope: 'client_group',
          clientGroupId: O.G2,
          role: 'team_admin',
          revokedAt: ago(2),
        },
        {
          userId: people.former,
          scope: 'holder',
          holderId: H.HC,
          role: 'team_admin',
          startsAt: since,
          endsAt: ago(2),
        },
        {
          userId: people.future,
          scope: 'client_group',
          clientGroupId: O.G2,
          role: 'team_admin',
          startsAt: ago(-5),
        },
      ])
      .returning()
    const grantOf = (userId: string) => rows.find((r) => r.userId === userId)?.id as string
    // In this order: each grant's last row is the one that counts.
    for (const [grant, actor, action] of [
      [grantOf(people.revoked), people.admin, 'grant_revoked'],
      [grantOf(people.noEnd), user('g1-signatory').id, 'grant_created'],
      [grantOf(people.noEnd), user('g1-team-admin').id, 'grant_revoked'],
      // Withdrawn after its date: it ended at its date, and names no one.
      [grantOf(people.late), user('g1-team-admin').id, 'grant_revoked'],
    ] as const) {
      await conn.db.insert(t.timelineEvent).values({
        subjectType: 'access_grant',
        subjectId: grant,
        actorUserId: actor,
        source: 'in_app',
        action,
      })
    }
  })

  afterAll(async () => {
    // Group 2's administrators leave the fixtures as they were.
    await conn.db
      .delete(t.accessGrant)
      .where(
        inArray(t.accessGrant.userId, [people.admin, people.gone, people.former, people.future]),
      )
  })

  it('names the group, its last day, who set it and whom to ask, and nothing else', async () => {
    const ended = unwrap(await endedAccess(conn.db, await rights(people.ended)))
    expect(ended).toEqual({
      group: { id: O.G1, name: 'Groupe Test Un' },
      endedAt: utcDay(ago(3)),
      revoked: false,
      endsAt: utcDay(ago(3)),
      setBy: 'g1-team-admin',
      revokedBy: null,
      admins: ['g1-team-admin'],
    })
    // The group itself stays closed to them.
    const group = await getGroup(conn.db, await rights(people.ended), O.G1)
    expect(group.ok ? 200 : group.status).toBe(404)
  })

  it('reaches a withdrawn grant on an entity through its group: the day, who withdrew it', async () => {
    const ended = unwrap(await endedAccess(conn.db, await rights(people.revoked)))
    expect(ended).toEqual({
      group: { id: O.G2, name: 'Groupe Test Deux' },
      endedAt: parisDay(ago(1)),
      revoked: true,
      endsAt: utcDay(ago(-30)),
      setBy: null,
      revokedBy: 'Admin Deux',
      // The entity's administrator counts; a disabled one, or one not in force, does not.
      admins: ['Admin Deux'],
    })
    // Nothing of the other group.
    const other = await getGroup(conn.db, await rights(people.revoked), O.G1)
    expect(other.ok ? 200 : other.status).toBe(404)
  })

  it('reads a withdrawal with no planned end, and its last row’s person', async () => {
    expect(unwrap(await endedAccess(conn.db, await rights(people.noEnd)))).toEqual({
      group: { id: O.G1, name: 'Groupe Test Un' },
      endedAt: parisDay(ago(1)),
      revoked: true,
      endsAt: null,
      setBy: null,
      revokedBy: 'g1-team-admin',
      admins: ['g1-team-admin'],
    })
  })

  it('passes over an end that reaches no group, to an older one that does', async () => {
    const ended = unwrap(await endedAccess(conn.db, await rights(people.noGroup)))
    expect([ended.group.id, ended.endedAt]).toEqual([O.G1, utcDay(ago(6))])
  })

  it('reaches an order with no entity yet through its own group', async () => {
    const ended = unwrap(await endedAccess(conn.db, await rights(people.order)))
    expect(ended.group.id).toBe(O.G1)
  })

  it('answers the most recent end, here through an order’s entity', async () => {
    const ended = unwrap(await endedAccess(conn.db, await rights(people.latest)))
    expect([ended.group.id, ended.endedAt]).toEqual([O.G2, utcDay(ago(3))])
  })

  it('answers two equal ends always by the same grant, the first by id', async () => {
    const grants = await conn.db
      .select({ id: t.accessGrant.id, groupId: t.accessGrant.clientGroupId })
      .from(t.accessGrant)
      .where(eq(t.accessGrant.userId, people.tieA))
    const first = grants.sort((a, b) => a.id.localeCompare(b.id))[0]
    const ended = unwrap(await endedAccess(conn.db, await rights(people.tieA)))
    expect(ended.group.id).toBe(first?.groupId)
  })

  it('reads a grant withdrawn after its date as ended at its date', async () => {
    const ended = unwrap(await endedAccess(conn.db, await rights(people.late)))
    expect([ended.revoked, ended.endedAt, ended.revokedBy]).toEqual([false, utcDay(ago(5)), null])
    const other = unwrap(await endedAccess(conn.db, await rights(people.lateOther)))
    expect(other.group.id).toBe(O.G2)
  })

  it('answers 404 to a grant in force or to come, an ended grant outside any group, another audience', async () => {
    for (const [key, userId, audience] of [
      ['a grant in force', user('g1-signatory').id, 'investor'],
      ['a team admin', user('g1-team-admin').id, 'investor'],
      ['ended outside a group', user('ended').id, 'investor'],
      ['a grant to come', people.ahead, 'investor'],
      ['withdrawn before it started', people.never, 'investor'],
      ['a partner', people.partner, 'partner'],
      // Its own ended grant, read by a session of another audience.
      ['another audience', people.ended, 'partner'],
    ] as const) {
      const outcome = await endedAccess(conn.db, await rights(userId, audience))
      expect(outcome.ok ? 200 : outcome.status, key).toBe(404)
    }
    // A grant in force again: the space, not this state.
    await conn.db.insert(t.accessGrant).values({
      userId: people.ended,
      scope: 'holder',
      holderId: H.R2,
      role: 'viewer',
      startsAt: ago(1),
    })
    const back = await endedAccess(conn.db, await rights(people.ended))
    expect(back.ok ? 200 : back.status).toBe(404)
    await conn.db
      .delete(t.accessGrant)
      .where(and(eq(t.accessGrant.userId, people.ended), eq(t.accessGrant.holderId, H.R2)))
  })
})

describe('a report on one share class (#868)', () => {
  // « Une part restreint le document à ses porteurs » (D3 v160 `BO-70-depot-generique`): fund X's
  // report on class X is read by class X's holders, its report on another class C by class C's,
  // and a commitment opens a class's report only through a subscription on that class.
  const R = { RX: id(), RC: id() }
  const SUB = { R1C: id(), HCC: id() }
  let fundId = ''
  let classX = ''
  let classC = ''
  const made: { positions: string[]; operations: string[]; commitments: string[] } = {
    positions: [],
    operations: [],
    commitments: [],
  }

  beforeAll(async () => {
    const db = conn.db
    const [held] = await db
      .select({ shareClassId: t.position.shareClassId, fundId: t.shareClass.fundId })
      .from(t.position)
      .innerJoin(t.shareClass, eq(t.shareClass.id, t.position.shareClassId))
      .where(eq(t.position.holderId, H.HA))
    if (!held) throw new Error('entity A holds no units')
    fundId = held.fundId
    classX = held.shareClassId
    // Class C: one group 2 is not shown on the fund page, so that its report is listed there
    // through the commitment alone.
    const shown = await getFund(db, await rightsOf(user('g2-viewer')), fundId)
    const seen = new Set(shown.ok ? shown.value.shareClasses.map((c) => c.id) : [])
    const others = await db
      .select({ id: t.shareClass.id })
      .from(t.shareClass)
      .where(and(eq(t.shareClass.fundId, fundId), sql`${t.shareClass.id} <> ${classX}`))
      .orderBy(t.shareClass.code)
    const other = others.find((c) => !seen.has(c.id))
    if (!other) throw new Error('fund X has no class group 2 is not shown')
    classC = other.id
    const initiator = user('sales').id
    const order = (subId: string, holderId: string, channel: 'direct' | 'institutional') => ({
      id: subId,
      reference: `T-${subId.slice(0, 8)}`,
      holderId,
      fundId,
      shareClassId: classC,
      channel,
      status: 'awaiting_investor' as const,
      ownerRole: 'investor' as const,
      initiatorUserId: initiator,
    })
    await db
      .insert(t.subscription)
      .values([order(SUB.R1C, H.R1, 'direct'), order(SUB.HCC, H.HC, 'institutional')])
    // Entity B holds class C alone. Client 1 holds class C too, bought by a direct order she
    // does not show her firm: firm 1 reads none of those units.
    made.positions = (
      await db
        .insert(t.position)
        .values([
          { holderId: H.HB, shareClassId: classC, unitsScaled: 1_000_000, cost: 100_00 },
          { holderId: H.R1, shareClassId: classC, unitsScaled: 1_000_000, cost: 100_00 },
        ])
        .returning({ id: t.position.id })
    ).map((r) => r.id)
    made.operations = (
      await db
        .insert(t.operation)
        .values({
          holderId: H.R1,
          shareClassId: classC,
          subscriptionId: SUB.R1C,
          type: 'subscription',
          unitsScaled: 1_000_000,
          amount: 100_00,
          valueDate: '2025-01-02',
        })
        .returning({ id: t.operation.id })
    ).map((r) => r.id)
    // Group 2's entity: its commitment with no subscription names no class (the fixture's);
    // this one is on class C.
    made.commitments = (
      await db
        .insert(t.commitment)
        .values({
          holderId: H.HC,
          fundId,
          subscriptionId: SUB.HCC,
          committedAmount: 500_000_00,
        })
        .returning({ id: t.commitment.id })
    ).map((r) => r.id)
    const report = (docId: string, shareClassId: string) => ({
      id: docId,
      class: 'generic' as const,
      category: 'periodic_report',
      title: `Rapport ${docId.slice(0, 8)}`,
      storageKey: `test/${docId}`,
      mimeType: 'application/pdf',
      sizeBytes: 1,
      sha256: '0'.repeat(64),
      source: 'test',
      fundId,
      shareClassId,
      visibility: 'fund_holders' as const,
      publishedAt: new Date(),
    })
    await db.insert(t.document).values([report(R.RX, classX), report(R.RC, classC)])
  })

  afterAll(async () => {
    const db = conn.db
    await db.delete(t.document).where(inArray(t.document.id, [R.RX, R.RC]))
    await db.delete(t.commitment).where(inArray(t.commitment.id, made.commitments))
    await db.delete(t.operation).where(inArray(t.operation.id, made.operations))
    await db.delete(t.position).where(inArray(t.position.id, made.positions))
    await db.delete(t.subscription).where(inArray(t.subscription.id, [SUB.R1C, SUB.HCC]))
  })

  // Who reads which: the fund's report (REP) for every holder of the fund, each class's for its
  // own holders only.
  const READS: [string, { RX: boolean; RC: boolean; REP: boolean }][] = [
    ['entity-a-signatory', { RX: true, RC: false, REP: true }],
    ['entity-b-preparer', { RX: false, RC: true, REP: true }],
    ['g2-viewer', { RX: false, RC: true, REP: true }],
    ['client-1', { RX: true, RC: true, REP: true }],
    ['firm-1-adviser', { RX: true, RC: false, REP: true }],
  ]

  it('is read by the holders of its class, alone, and listed only to them', async () => {
    for (const [key, expected] of READS) {
      const rights = await rightsOf(user(key))
      const fund = await getFund(conn.db, rights, fundId)
      const listed = new Set(fund.ok ? fund.value.documents.map((d) => d.id) : [])
      for (const [k, docId] of [
        ['RX', R.RX],
        ['RC', R.RC],
        ['REP', D.REP],
      ] as const) {
        const read = await authorize(conn.db, rights, 'document.read', {
          kind: 'document',
          id: docId,
        })
        expect(read.allowed, `${key} reads ${k}`).toBe(expected[k])
        // Never listed and then refused, nor readable and missing from the list.
        expect(listed.has(docId), `${key} lists ${k}`).toBe(expected[k])
      }
    }
  })

  it('is counted for the holders who will read it (BO-70 « Qui verra ce document »)', async () => {
    const of = (shareClassId: string | null) =>
      readersOf(conn.db, {
        category: 'periodic_report',
        fundId,
        shareClassId,
        holderId: null,
        subscriptionId: null,
      })
    const x = new Set((await of(classX)).holders)
    const c = new Set((await of(classC)).holders)
    const all = new Set((await of(null)).holders)
    expect([H.HA, H.R1].every((h) => x.has(h))).toBe(true)
    expect([H.HB, H.HC].some((h) => x.has(h))).toBe(false)
    expect([H.HB, H.R1, H.HC].every((h) => c.has(h))).toBe(true)
    expect(c.has(H.HA)).toBe(false)
    expect([H.HA, H.HB, H.R1, H.HC].every((h) => all.has(h))).toBe(true)
    // Notified: firm 1 reads none of client 1's class C units, so its users are not told.
    const firm1 = [user('firm-1-adviser').id, user('firm-1-admin').id]
    expect((await of(classC)).advisers.some((a) => firm1.includes(a))).toBe(false)
    const xAdvisers = new Set((await of(classX)).advisers)
    expect(firm1.every((a) => xAdvisers.has(a))).toBe(true)
  })

  it('is read, for a list made for given holders, only through one of them', async () => {
    expect(await holdersRead(conn.db, [H.HA], R.RC, false)).toBe(false)
    expect(await holdersRead(conn.db, [H.HA, H.HB], R.RC, false)).toBe(true)
    expect(await holdersRead(conn.db, [H.R1], R.RC, false)).toBe(true)
    // A firm reads client 1's class C units only as she shows them.
    expect(await holdersRead(conn.db, [H.R1], R.RC, true)).toBe(false)
    expect(await holdersRead(conn.db, [H.R1], R.RX, true)).toBe(true)
    // A document with no class, or not the holders', is not this rule's.
    expect(await holdersRead(conn.db, [], D.REP, false)).toBe(true)
  })

  it("dates one holder's look-through only by a report that holder reads (D1 v241)", async () => {
    // Group 1's signatory reads entities A and B, so reads report RC through entity B: entity A's
    // view is not dated by it, entity B's is.
    const end = '2026-12-06'
    // A fund whose report names no line is dated by its latest report: its lines are set aside.
    const lines = await conn.db.select().from(t.fundHolding).where(eq(t.fundHolding.fundId, fundId))
    await conn.db.delete(t.fundHolding).where(eq(t.fundHolding.fundId, fundId))
    await conn.db.update(t.document).set({ periodEnd: end }).where(eq(t.document.id, R.RC))
    try {
      const rights = await rightsOf(user('g1-signatory'))
      const of = async (holderId: string) => {
        const read = await lookThrough(conn.db, rights, holderId)
        if (!read.ok) throw new Error('the look-through is refused')
        return read.value.coverage.find((c) => c.fund.id === fundId)
      }
      const a = await of(H.HA)
      const b = await of(H.HB)
      expect(a?.lines).toBe(0)
      expect(b?.reportAsOf).toBe(end)
      expect(a?.reportAsOf === end).toBe(false)
    } finally {
      await conn.db.update(t.document).set({ periodEnd: null }).where(eq(t.document.id, R.RC))
      if (lines.length > 0) await conn.db.insert(t.fundHolding).values(lines)
    }
  })

  it('is told on the dashboard of a firm for the clients it reads holding that class', async () => {
    // Client 2 holds class X, units firm 1 reads; client 1's class C units are hers alone.
    const added = await conn.db
      .insert(t.position)
      .values({ holderId: H.R2, shareClassId: classX, unitsScaled: 1_000_000, cost: 100_00 })
      .onConflictDoNothing()
      .returning({ id: t.position.id })
    // Class C made one the firm's journeys take, as a retail class of the fund it sees: only the
    // holders' rule keeps its report off the firm's dashboard.
    const rights = await rightsOf(user('firm-1-admin'))
    const fund = await getFund(conn.db, rights, fundId)
    const retail = fund.ok ? fund.value.shareClasses.find((c) => c.id !== classC) : undefined
    if (!retail) throw new Error('the firm sees no class of fund X')
    const cols = {
      subscriberKinds: t.shareClass.subscriberKinds,
      professionalOnly: t.shareClass.professionalOnly,
      holdingRoutes: t.shareClass.holdingRoutes,
      inKindOnly: t.shareClass.inKindOnly,
    }
    const [was] = await conn.db.select(cols).from(t.shareClass).where(eq(t.shareClass.id, classC))
    const [like] = await conn.db
      .select(cols)
      .from(t.shareClass)
      .where(eq(t.shareClass.id, retail.id))
    if (!was || !like) throw new Error('a class is missing')
    await conn.db.update(t.shareClass).set(like).where(eq(t.shareClass.id, classC))
    try {
      const read = await getDashboard(conn.db, rights, { scope: 'firm' })
      if (!read.ok) throw new Error('the dashboard is refused')
      const told = JSON.stringify(read.value)
      expect(told.includes(R.RX)).toBe(true)
      expect(told.includes(R.RC)).toBe(false)
    } finally {
      await conn.db.update(t.shareClass).set(was).where(eq(t.shareClass.id, classC))
      if (added.length > 0)
        await conn.db.delete(t.position).where(
          inArray(
            t.position.id,
            added.map((r) => r.id),
          ),
        )
    }
  })
})

describe("an entity file's items, to the outside adviser of one order (#721 point 28.8)", () => {
  // Entity B's institutional order, prepared by an adviser whose only grant is on it; a reader of
  // it, and an adviser whose grant ended.
  const SI = id()
  const ADV = id()
  const READER = id()
  const ENDED = id()
  const ITEM = { FB: id(), FA: id(), SB: id(), SI: id() }
  const notFound = { ok: false, status: 404 }
  const as = async (userId: string) =>
    writer(await loadRights(conn.db, { sessionId: id(), userId, audience: 'investor' }))

  beforeAll(async () => {
    const db = conn.db
    const [sb] = await db.select().from(t.subscription).where(eq(t.subscription.id, S.SB))
    if (!sb) throw new Error('SB is missing')
    await db.insert(t.subscription).values({
      ...sb,
      id: SI,
      reference: `T-${SI.slice(0, 8)}`,
      channel: 'institutional',
      status: 'vehicle_selected',
      createdAt: undefined,
      updatedAt: undefined,
    })
    await db.insert(t.appUser).values(
      [ADV, READER, ENDED].map((u) => ({
        id: u,
        email: `demo.mailbox+${u}@example.test`,
        displayName: `Conseil ${u.slice(0, 4)}`,
        audience: 'investor' as const,
        locale: 'fr' as const,
      })),
    )
    const past = new Date(Date.now() - 86_400_000)
    await db.insert(t.accessGrant).values([
      { userId: ADV, scope: 'subscription', subscriptionId: SI, role: 'preparer' },
      { userId: READER, scope: 'subscription', subscriptionId: SI, role: 'viewer' },
      {
        userId: ENDED,
        scope: 'subscription',
        subscriptionId: SI,
        role: 'preparer',
        startsAt: new Date(past.getTime() - 86_400_000),
        endsAt: past,
      },
    ])
    await db.insert(t.requirement).values([
      { id: ITEM.FB, investorFileId: F.FB, kind: 'ownership_chart', ruleCode: 'manual' },
      { id: ITEM.FA, investorFileId: F.FA, kind: 'ownership_chart', ruleCode: 'manual' },
      { id: ITEM.SB, subscriptionId: S.SB, kind: 'funds_origin_evidence', ruleCode: 'manual' },
      { id: ITEM.SI, subscriptionId: SI, kind: 'funds_origin_evidence', ruleCode: 'manual' },
    ])
  })

  it("lets him act on the items of the entity's current file and of his order, not fill the file", async () => {
    const adviser = await as(ADV)
    unwrap(await itemMessages(conn.db, adviser.rights, ITEM.FB))
    unwrap(await itemMessages(conn.db, adviser.rights, ITEM.SI))
    unwrap(await assignItem(conn.db, adviser, ITEM.FB, user('entity-b-preparer').id))
    unwrap(await requestWaiver(conn.db, adviser, ITEM.SI, 'Sans objet.'))
    // The file stays the team's: its blocks and its sending (`file.fill`) are refused.
    expect((await authorize(conn.db, adviser.rights, 'file.fill', TARGETS.FB)).allowed).toBe(false)
    // The team gives him an item; never to the reader of the order, nor the ended adviser.
    const team = await as(user('entity-b-preparer').id)
    unwrap(await assignItem(conn.db, team, ITEM.FB, ADV))
    for (const other of [READER, ENDED])
      expect(await assignItem(conn.db, team, ITEM.FB, other)).toEqual({
        ok: false,
        status: 409,
        error: 'gate',
        gate: 'not_on_team',
      })
  })

  it("shows him entity B's cards and lets only who fills its file write on them (INV-64)", async () => {
    // Entity B's legal representative, and entity A's: each a person of their own entity only.
    const [ada, bea] = [id(), id()]
    await conn.db.insert(t.person).values([
      { id: ada, firstNames: 'Ada', lastName: 'Démo' },
      { id: bea, firstNames: 'Béa', lastName: 'Démo' },
    ])
    await conn.db.insert(t.relationship).values([
      { fromPersonId: ada, toOrganisationId: O.E1b, type: 'legal_representative' },
      { fromPersonId: bea, toOrganisationId: O.E1a, type: 'legal_representative' },
    ])
    const adviser = await as(ADV)
    const cards = unwrap(await getEntityPeople(conn.db, adviser.rights, SI))
    expect(cards.canFill).toBe(false)
    expect(cards.persons.some((p) => p.id === ada)).toBe(true)
    expect(cards.persons.some((p) => p.id === bea)).toBe(false)
    expect(await savePersonIdentity(conn.db, adviser, SI, ada, {})).toMatchObject({
      ok: false,
      status: 403,
    })
    expect(await getEntityPeople(conn.db, (await as(ENDED)).rights, SI)).toEqual(notFound)
    // Entity B's team writes on its own people only: entity A's person is no one here.
    const team = await as(user('entity-b-preparer').id)
    expect(await savePersonIdentity(conn.db, team, SI, ada, {})).toMatchObject({
      ok: false,
      status: 400,
    })
    expect(await savePersonIdentity(conn.db, team, SI, bea, {})).toEqual(notFound)
  })

  it("keeps what entity A's file holds of a person entity B names too off B's card (INV-64)", async () => {
    // One person, legal representative of both entities.
    const shared = id()
    const piece = id()
    await conn.db.insert(t.person).values({ id: shared, firstNames: 'Cléo', lastName: 'Démo' })
    await conn.db.insert(t.relationship).values([
      { fromPersonId: shared, toOrganisationId: O.E1a, type: 'legal_representative' },
      { fromPersonId: shared, toOrganisationId: O.E1b, type: 'legal_representative' },
    ])
    // Entity A's file: the person's piece, read and written there.
    await conn.db.insert(t.document).values({
      id: piece,
      category: 'identity_document',
      title: 'cni-cleo.jpg',
      storageKey: `test/${piece}`,
      mimeType: 'image/jpeg',
      sizeBytes: 1,
      sha256: '0'.repeat(64),
      source: 'test',
      class: 'kyc',
      visibility: 'holder',
      holderId: H.HA,
      investorFileId: F.FA,
      personId: shared,
    })
    await conn.db.insert(t.filePerson).values({
      investorFileId: F.FA,
      personId: shared,
      identity: { birthDate: '1980-01-01', birthPlace: 'Lyon (69)', nationalities: ['FR'] },
      idDocument: {
        type: 'passport',
        number: 'DEMOA0001',
        expiresOn: '2031-01-01',
        documentId: piece,
      },
      publicFunction: { isPep: false, closeToPep: false },
      sources: { identity: 'document', idDocument: 'document', publicFunction: 'team' },
    })
    // Entity B's card of the same person: none of it.
    const cards = unwrap(await getEntityPeople(conn.db, (await as(ADV)).rights, SI))
    const card = cards.persons.find((p) => p.id === shared)
    expect(card).toMatchObject({
      identity: { birthDate: null, birthPlace: null, source: null },
      idDocument: null,
      publicFunction: null,
      piece: { files: [] },
    })
    expect(card?.missing.includes('id_document')).toBe(true)
    expect(JSON.stringify(card)).not.toContain('DEMOA0001')
  })

  it("shows him entity B's graph to read, and lets only who fills its file act on it (INV-63)", async () => {
    // Entity A's owner, set aside by A's team: a link of A's graph only.
    const bea = id()
    await conn.db.insert(t.person).values({ id: bea, firstNames: 'Béa', lastName: 'Démo' })
    const [aside] = await conn.db
      .insert(t.relationship)
      .values({
        fromPersonId: bea,
        toOrganisationId: O.E1a,
        type: 'owns_capital',
        percentageBp: 5000,
        status: 'declared',
        proposedBy: 'client',
        declaredBy: user('entity-a-signatory').id,
        declaredAt: new Date(),
        removedAt: new Date(),
      })
      .returning({ id: t.relationship.id })
    const aLink = aside?.id as string
    // And one live in A's graph: B's gestures never reach it either.
    const [live] = await conn.db
      .insert(t.relationship)
      .values({
        fromPersonId: bea,
        toOrganisationId: O.E1a,
        type: 'owns_voting_rights',
        percentageBp: 2000,
        status: 'declared',
        proposedBy: 'client',
        declaredBy: user('entity-a-signatory').id,
        declaredAt: new Date(),
      })
      .returning()
    const liveLink = live?.id as string
    const adviser = await as(ADV)
    const seen = unwrap(await getEntityOwnership(conn.db, adviser.rights, SI))
    expect(seen.canFill).toBe(false)
    expect(seen.subject).toBe(O.E1b)
    expect(
      await addOwnershipLink(conn.db, adviser, SI, {
        kind: 'person',
        firstNames: 'Zoé',
        lastName: 'Démo',
        to: O.E1b,
        type: 'owns_capital',
        percentBp: 100,
      }),
    ).toMatchObject({ ok: false, status: 403 })
    expect(await getEntityOwnership(conn.db, (await as(ENDED)).rights, SI)).toEqual(notFound)
    // Entity B's team acts on B's graph only: A's link is no one here, set aside or not.
    const team = await as(user('entity-b-preparer').id)
    const own = unwrap(await getEntityOwnership(conn.db, team.rights, SI))
    expect(own.canFill).toBe(true)
    expect(JSON.stringify(own)).not.toContain(bea)
    for (const linkId of [aLink, liveLink])
      for (const action of ['validate', 'discard', 'edit', 'remove', 'correct_refused'])
        expect(await actOnOwnershipLink(conn.db, team, SI, linkId, action, {})).toMatchObject({
          ok: false,
          status: 400,
          fields: { linkId: 'not_in_the_graph' },
        })
    const [still] = await conn.db
      .select()
      .from(t.relationship)
      .where(eq(t.relationship.id, liveLink))
    expect(still).toEqual(live)
    // Nor cite A's document as the proof of a link of B's.
    expect(
      await addOwnershipLink(conn.db, team, SI, {
        kind: 'person',
        firstNames: 'Zoé',
        lastName: 'Démo',
        to: O.E1b,
        type: 'owns_capital',
        percentBp: 100,
        sourceDocumentId: D.DA,
      }),
    ).toMatchObject({ ok: false, status: 400, fields: { sourceDocumentId: 'not_the_holders' } })
    expect(await actOnOwnershipLink(conn.db, team, SI, aLink, 'restore', {})).toMatchObject({
      ok: false,
      status: 400,
      fields: { linkId: 'not_set_aside' },
    })
    // Nor may B's team hang a link on A.
    expect(
      await addOwnershipLink(conn.db, team, SI, {
        kind: 'person',
        firstNames: 'Zoé',
        lastName: 'Démo',
        to: O.E1a,
        type: 'owns_capital',
        percentBp: 100,
      }),
    ).toMatchObject({ ok: false, status: 400, fields: { to: 'not_in_the_graph' } })
    const [row] = await conn.db.select().from(t.relationship).where(eq(t.relationship.id, aLink))
    expect(row?.removedAt).not.toBe(null)
    await conn.db.delete(t.relationship).where(eq(t.relationship.id, liveLink))
  })

  it("refuses him another entity's item, another order's, and refuses the reader and the ended adviser", async () => {
    const adviser = await as(ADV)
    expect(await itemMessages(conn.db, adviser.rights, ITEM.FA)).toEqual(notFound)
    expect(await requestWaiver(conn.db, adviser, ITEM.SB, 'Motif')).toEqual(notFound)
    for (const key of [READER, ENDED]) {
      const w = await as(key)
      expect(await requestWaiver(conn.db, w, ITEM.FB, 'Motif')).toEqual(notFound)
    }
    // The reader of the order reads the threads the page counts, with no field (#897); the
    // ended adviser reads nothing, nor the reader an item of another entity.
    const reader = await as(READER)
    expect(unwrap(await itemMessages(conn.db, reader.rights, ITEM.FB)).canWrite).toBe(false)
    expect(unwrap(await itemMessages(conn.db, reader.rights, ITEM.SI)).canWrite).toBe(false)
    expect(await itemMessages(conn.db, reader.rights, ITEM.FA)).toEqual(notFound)
    expect(await itemMessages(conn.db, reader.rights, ITEM.SB)).toEqual(notFound)
    expect(await itemMessages(conn.db, (await as(ENDED)).rights, ITEM.FB)).toEqual(notFound)
    // An outside adviser of the entity's direct order (SB) is no adviser of its file.
    const direct = await as(user('subscription-b-preparer').id)
    // Nor do a grant on that direct order, preparer or viewer, read the file's threads.
    expect(await itemMessages(conn.db, direct.rights, ITEM.FB)).toEqual(notFound)
    const directViewer = await as(user('subscription-b-viewer').id)
    expect(await itemMessages(conn.db, directViewer.rights, ITEM.FB)).toEqual(notFound)
    expect(await requestWaiver(conn.db, direct, ITEM.FB, 'Motif')).toEqual(notFound)
    // An item of the entity's former file is no one's.
    const former = id()
    const old = id()
    await conn.db.insert(t.investorFile).values({
      id: former,
      holderId: H.HB,
      version: 0,
      isCurrent: null,
    })
    await conn.db
      .insert(t.requirement)
      .values({ id: old, investorFileId: former, kind: 'ownership_chart', ruleCode: 'manual' })
    expect(await itemMessages(conn.db, adviser.rights, old)).toEqual(notFound)
    // Nor may he give it, nor drop a piece on it (`adviserOnFile`, `adviserProvides`).
    expect(await assignRequirement(conn.db, adviser, old, ADV)).toMatchObject(notFound)
    expect(
      await prepareUpload(conn.db, adviser, memoryStorage(), {
        holderId: H.HB,
        investorFileId: former,
        requirementId: old,
        mimeType: 'application/pdf',
        sizeBytes: 1000,
      }),
    ).toMatchObject(notFound)
  })

  it('ends with his order: a cancelled order opens none of its entity file', async () => {
    await conn.db
      .update(t.subscription)
      .set({ status: 'cancelled' })
      .where(eq(t.subscription.id, SI))
    try {
      const adviser = await as(ADV)
      expect(await itemMessages(conn.db, adviser.rights, ITEM.FB)).toEqual(notFound)
    } finally {
      await conn.db
        .update(t.subscription)
        .set({ status: 'vehicle_selected' })
        .where(eq(t.subscription.id, SI))
    }
  })
})

describe("a firm's company file and its legal representative (#1245)", () => {
  const COMPANY = id()
  const ORG = id()
  const FILE = id()
  const PERSON = id()
  const ACCOUNT = id()
  beforeAll(async () => {
    const db = conn.db
    await db.insert(t.person).values({ id: PERSON, firstNames: 'Rémi', lastName: 'Registre' })
    await db
      .insert(t.organisation)
      .values({ id: ORG, kind: 'legal_entity', legalName: 'Registre Participations' })
    await db.insert(t.holder).values({
      id: COMPANY,
      type: 'legal_entity',
      organisationId: ORG,
      adviserFirmId: O.F1,
      channelOfOrigin: 'advised',
    })
    await db.insert(t.investorFile).values({
      id: FILE,
      holderId: COMPANY,
      version: 1,
      isCurrent: 'yes',
      sentToHolderAt: new Date('2026-12-15T09:00:00Z'),
      sentBy: user('firm-1-adviser').id,
    })
    await db
      .insert(t.holderParty)
      .values({ holderId: COMPANY, personId: PERSON, role: 'legal_representative' })
    await db.insert(t.relationship).values({
      fromPersonId: PERSON,
      toOrganisationId: ORG,
      type: 'legal_representative',
      startsOn: '2024-01-01',
      status: 'proposed',
    })
    await db.insert(t.appUser).values({
      id: ACCOUNT,
      email: 'registre@example.test',
      audience: 'investor',
      displayName: 'registre',
      personId: PERSON,
    })
  })
  const company = { holder: COMPANY }
  const representative = () =>
    loadRights(conn.db, { sessionId: id(), userId: ACCOUNT, audience: 'investor' })

  it('is reached by the firm that follows it, and by no other session', async () => {
    unwrap(await getEntityFile(conn.db, await rightsOf(user('firm-1-adviser')), company))
    for (const key of ['firm-2-adviser', 'entity-a-signatory']) {
      expect(await getEntityFile(conn.db, await rightsOf(user(key)), company), key).toMatchObject({
        ok: false,
        status: 404,
      })
    }
    const staff = USERS.find((x) => x.audience === 'backoffice') as User
    expect(await getEntityFile(conn.db, await rightsOf(staff), company)).toMatchObject({
      ok: false,
      status: 404,
    })
    // The representative before any grant: nothing.
    expect(await getEntityFile(conn.db, await representative(), company)).toMatchObject({
      ok: false,
      status: 404,
    })
  })

  it("gives the representative's grant this company's file alone, binding nothing before his powers", async () => {
    await conn.db.insert(t.accessGrant).values({
      userId: ACCOUNT,
      scope: 'holder',
      role: 'signatory',
      holderId: COMPANY,
      // In the past: `starts_at` defaults to the database's clock, in microseconds, and
      // `loadRights` compares it with this process's `new Date()`, in milliseconds; within the
      // same millisecond the grant would not have started yet.
      startsAt: new Date(Date.now() - 60_000),
    })
    const rights = await representative()
    unwrap(await getEntityFile(conn.db, rights, company))
    expect(
      (await authorize(conn.db, rights, 'file.fill', { kind: 'investor_file', id: FILE })).allowed,
    ).toBe(true)
    // Before his powers, the company is its file alone (the core on #1245): the rest, not found.
    for (const action of ['holder.read', 'subscription.create', 'redemption.request'] as const) {
      expect(
        await authorize(conn.db, rights, action, { kind: 'holder', id: COMPANY }),
        action,
      ).toEqual({ allowed: false, status: 404 })
    }
    for (const target of [TARGETS.R1, TARGETS.HA, TARGETS.HB]) {
      expect(await authorize(conn.db, rights, 'holder.read', target)).toEqual({
        allowed: false,
        status: 404,
      })
    }
  })

  it('writes to the firm about the file before his powers, and reads back his own message alone (#1307)', async () => {
    const rights = await representative()
    expect(await reachesHolder(conn.db, rights, COMPANY)).toBe(true)
    // Another writer's message for the company, to the firm: not his to read before his powers.
    const other = id()
    await conn.db.insert(t.contactRequest).values({
      id: other,
      reference: 'DEM-2026-99901',
      userId: user('entity-a-signatory').id,
      holderId: COMPANY,
      recipientFirmId: O.F1,
      subject: 'other',
      message: 'Pour la société',
    })
    const his = id()
    await conn.db.insert(t.contactRequest).values({
      id: his,
      reference: 'DEM-2026-99902',
      userId: ACCOUNT,
      personId: PERSON,
      holderId: COMPANY,
      recipientFirmId: O.F1,
      subject: 'investor_file',
      message: 'Une question avant de signer',
    })
    const listed = unwrap(
      await listMessagesToAdviser(conn.db, { rights } as never, COMPANY),
    ).items.map((i) => i.id)
    expect(listed).toEqual([his])
    // Another firm's adviser, or another investor, does not reach it at all.
    expect(await reachesHolder(conn.db, await rightsOf(user('entity-a-signatory')), COMPANY)).toBe(
      false,
    )
  })
})
