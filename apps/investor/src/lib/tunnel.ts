import type { MessageKey } from '@1vest/i18n'
import { callCore, caller } from '@1vest/portal/server'
import type { Phase as KitPhase, Phases, WhoActsProps } from '@1vest/ui'
import { cache } from 'react'
import { at, ID, write } from '@/lib/core'
import type { EntityFile, ItemMessage } from '@/lib/entity-file'
import { fileAt } from '@/lib/file-key'
import type { Texts } from '@/lib/text'

/**
 * An institutional subscription's tunnel as its reader reads it (investor PRD 10.1,
 * `GET /v1/investor/subscriptions/{id}/tunnel`): its five phases with their states, the phase
 * « Reprendre » opens, and who must act. The bar and its line are `core`'s; the portal only
 * words them.
 */
export const PHASE_KEYS = [
  'vehicle',
  'entity_file',
  'commitment',
  'signatures',
  'acceptance',
] as const
export type PhaseKey = (typeof PHASE_KEYS)[number]
export type LockReason = 'vehicle' | 'file_approval' | 'commitment' | 'signatures'

export type Tunnel = {
  subscriptionId: string
  reference: string
  status: string
  fund: { id: string; name: string }
  /** The class once chosen (#721 point 20.2); `name` null today: « Part {code} ». */
  shareClass?: {
    id: string
    code: string
    name: string | null
    professionalOnly: boolean
    /** #790 point 5: the class waives its minimum for an AIF the entity is (declared or confirmed). */
    aifWaiver?: 'declared' | 'confirmed' | null
  } | null
  entity: { holderId: string; name: string } | null
  phases: {
    key: PhaseKey
    state: 'done' | 'current' | 'open' | 'locked' | 'waiting'
    lockedBy: LockReason | null
  }[]
  current: PhaseKey | null
  /**
   * What phase 3 still lacks (INV-67), for any reader: `share_class`, `amount`,
   * `opened:{regulation|kid}`, `declaration:{group}`; empty once complete.
   */
  commitment?: {
    complete: boolean
    missing: string[]
    /**
     * The reader's raw rights on the commitment (#721 point 20): `fill` and `sign`, and `frozen`
     * once a signature is given (`core` then refuses any change, `gate: 'signatures'`).
     */
    can?: { fill: boolean; sign: boolean; frozen: boolean }
    /** The category behind the KID asked (`holder.mifid_category`). */
    category?: 'retail' | 'professional'
    /** Group 5's origins and who entered them; absent for a reader who may not fill, sign or read the file. */
    sourceOfFunds?: { origins: string[]; enteredBy: { name: string; at: string } | null }
    /** The amount 1vest gave, in cents; null for an order the team started (#721 point 26). */
    amountByOnevest?: number | null
    /** Who prepares the commitment, the reader marked; null when no one does (#721 point 26). */
    preparer?: { name: string; you: boolean } | null
  }
  expected:
    | { party: 'you'; phase: PhaseKey; items: ExpectedItems }
    | { party: 'colleague'; phase: PhaseKey; names: string[]; since: string }
    | { party: 'onevest'; phase: PhaseKey; team: string; since: string }
    | { party: 'none'; suspended?: 'file_restricted' }
    /** 1vest refused the entity file (#1009): nobody acts, and when it was decided. */
    | { party: 'none'; suspended: 'file_rejected'; rejectedAt: string | null }
  contact?: { name: string; position?: string | null; email: string; phone: string | null } | null
  /** Who administers the team, to a member of the group only (#721 point 8); empty: none. */
  administrators?: { name: string; civility: string | null; you: boolean }[]
}

/** The reader's counts (10.1), each left out when nil. */
export type ExpectedItems = {
  vehicle?: number
  toReplace?: number
  toProvide?: number
  linksToValidate?: number
  commitment?: string[]
  toRead?: number
  signature?: number
}

export type EntityKind =
  | 'operating'
  | 'holding'
  | 'listed'
  | 'regulated'
  | 'investment_fund'
  | 'association'
  | 'other'
export const ENTITY_KINDS: readonly EntityKind[] = [
  'operating',
  'holding',
  'listed',
  'regulated',
  'investment_fund',
  'association',
  'other',
]

/** INV-60's read (`GET /v1/investor/subscriptions/{id}/vehicle`). */
export type VehicleEntity = {
  holderId: string
  name: string
  legalForm: string | null
  registration: { number: string; siren: boolean } | null
  registeredOn: string | null
  address: { line1?: string; postalCode?: string; city?: string; country?: string } | null
  officers: { name: string; civility: string | null; role: string }[]
  file: {
    status: string
    approvedAt: string | null
    nextReviewAt: string | null
    /** When it last went to 1vest's review, for a file submitted or in review. */
    sentAt: string | null
    /** When compliance refused it, never why (D1 v276); null for any other status. */
    rejectedAt: string | null
  } | null
  /** A file exists whose state the reader may not see (no `file.status`). */
  withheld: boolean
  kind: EntityKind | null
  /** « Quel type de fonds ? » as the file declares it (#790 point 5); absent from an older core. */
  fundType?: 'aif' | 'ucits' | 'other' | null
  /** Compliance confirmed the AIF in BO-42's block 5. */
  fundConfirmed?: boolean
  proposed: { kind: EntityKind; from: 'regulated' | 'holding_activity' | null }
  open: boolean
}
export type Vehicle = {
  subscriptionId: string
  chosen: string | null
  /** When, and by whom, it was chosen (D1 v271 `VehiculeEtats`); null before. */
  chosenAt: string | null
  chosenBy: string | null
  /** The reader chose it themself (another tab, a retry). */
  chosenByYou: boolean
  choosing: boolean
  /** The reader may add « Une autre société » to the group (#721 point 27); absent before it. */
  adding?: boolean
  entities: VehicleEntity[]
}

/** The path of a phase in the tunnel: the phases built so far have one. */
const PATHS: Partial<Record<PhaseKey, string>> = {
  vehicle: 'entite',
  // INV-61 « Dossier de l'entité » (D1 v269 `DossierEntite`, (suite) v20).
  entity_file: 'dossier',
  commitment: 'engagement',
  // Phase 5 has no screen of its own: INV-68 says where the acceptance stands (D1 v269).
  signatures: 'signatures',
  acceptance: 'signatures',
}
export const phasePath = (id: string, key: PhaseKey) =>
  PATHS[key] && ID.test(id) ? `/engagement/${id}/${PATHS[key]}` : null

/**
 * Where an institutional order stands, as a page: its current phase's screen, else the last phase
 * with one; « Engagements » when `core` refuses the tunnel's read.
 */
export async function institutionalPath(id: string): Promise<string> {
  return pathOf(await readTunnel(id))
}
export function pathOf(tunnel: Pick<Tunnel, 'subscriptionId' | 'current' | 'phases'> | null) {
  if (!tunnel) return '/engagements'
  const id = tunnel.subscriptionId
  const here = tunnel.current ? phasePath(id, tunnel.current) : null
  if (here) return here
  const open = tunnel.phases.filter((p) => p.state !== 'locked').map((p) => phasePath(id, p.key))
  return open.filter(Boolean).at(-1) ?? '/engagements'
}

/** A read of the tunnel: its body, null when `core` refuses it; a failure of `core` is thrown. */
async function read<T>(path: string): Promise<T | null> {
  if (path.includes('!')) return null
  const response = await callCore(`investor/${path}`, await caller())
  if (response.status >= 500) throw new Error(`core answered ${response.status} to a read`)
  return response.status === 200 ? ((await response.json()) as T) : null
}

export const readTunnel = cache((id: string) => read<Tunnel>(at`subscriptions/${id}/tunnel`))
export const readVehicle = cache((id: string) => read<Vehicle>(at`subscriptions/${id}/vehicle`))
/** INV-61's read: the entity's file, its five sections and the team (#721 point 28.1). */
export const readEntityFile = cache((id: string) => read<EntityFile>(fileAt(id)``))
/** An item's thread (INV-61, D1 (suite) v20 state 4), and whether the reader may write in it. */
export const readItemThread = (requirementId: string) =>
  read<{ messages: ItemMessage[]; canWrite: boolean }>(at`requirements/${requirementId}/messages`)

/**
 * INV-68's read (D1 v269 `SignaturesEntite`, asked as #721 point 21): the signatories and the
 * rule, the commitment's and the file's summaries, the signed form and phase 5's dates. Null
 * while `core` does not serve it: the page then says what it cannot show.
 */
export type Signatories = {
  rule: { needed: number; done: number }
  signers: {
    name: string
    /** The person's office in the entity, a code (`president`, `chief_executive`, `manager`). */
    role: string | null
    civility: string | null
    you: boolean
    /** `not_needed`: the rule was met without this signatory. */
    state: 'signed' | 'to_sign' | 'not_open' | 'not_needed'
    signedAt: string | null
    method: 'email_code' | 'face_id' | null
    /** Signed by the form signed on paper (#721 point 26.6): `signedAt` is the form's day. */
    onPaper?: boolean
  }[]
  /**
   * A form signed on paper, entered by the back office: it names no one. `signedOn`, the day the
   * form says (Paris); `depositedAt`, when 1vest received and recorded it (#721 point 26.6).
   */
  paper: { signedAt: string; signedOn?: string; depositedAt?: string } | null
  /**
   * The entity's file restricted (#721 point 26.5): the signatures wait on its update, made by
   * whoever prepares the entity's file (`you` when the reader does); null otherwise.
   */
  suspended?: {
    reason: 'file_restricted'
    updateBy: { name: string; you: boolean } | null
  } | null
  engagement: {
    amountConfirmedBy: { name: string; at: string } | null
    categoryDecidedAt: string | null
    declarationsAcceptedAt: string | null
    declarationsAcceptedBy: { name: string; you: boolean } | null
  }
  /** To a reader allowed `file.read` on the entity's file only; absent otherwise. */
  fileSummary?: FileSummary | null
  signedForm: { documentId: string; pages: number | null; signedAt: string } | null
  acceptance: { since: string; confirmedAt: string | null } | null
}

/** Where a part of the file came from, and who entered it, oldest first. */
export type Origin = { kind: 'register' | 'document' | 'person'; names: string[] }

/** « Le dossier de l'entité » (D1 v248 `SignaturesEntite…`), `core`'s summary. */
export type FileSummary = {
  approvedAt: string | null
  identity: { legalForm: string | null; city: string | null; siren: string | null; origin: Origin }
  control: { beneficialOwners: number; dismembered: boolean; origin: Origin }
  people: { count: number; signatories: number; joint: boolean; origin?: Origin }
  tax: { country: string | null; kind: 'active' | 'passive' | 'financial' | null; origin: Origin }
  account: { iban: string | null; origin: Origin }
}
export const readSignatories = cache((id: string) =>
  read<Signatories>(at`subscriptions/${id}/signatories`),
)

/** INV-60's « Continuer »: the entity and its kind; `core`'s refusal comes back as it is. */
export const chooseVehicle = (
  id: string,
  holderId: string,
  entityKind: EntityKind,
  fundType: string | null = null,
) =>
  write<{ holderId?: string; error?: string; fields?: Record<string, string> }>(
    at`subscriptions/${id}/vehicle`,
    { holderId, entityKind, ...(fundType ? { fundType } : {}) },
  )

/** The sentence of a locked phase (10.1): phase 4's two reasons, the others' one each. */
function lockedWhy(key: PhaseKey, reason: LockReason | null): MessageKey {
  if (key === 'entity_file') return 'inv.tunnel.locked.entity_file'
  if (key === 'commitment') return 'inv.tunnel.locked.commitment'
  if (key === 'signatures')
    return reason === 'commitment'
      ? 'inv.tunnel.locked.commitment_missing'
      : 'inv.tunnel.locked.file_approval'
  return 'inv.tunnel.locked.signatures'
}

/**
 * The kit's five phases from `core`'s: a phase not yet open says why; any other links to its
 * screen, or to the tunnel's current one while its own is not built yet.
 */
export function phasesOf(tunnel: Tunnel, x: Texts): Phases {
  const here = phasePath(tunnel.subscriptionId, 'vehicle') ?? '/'
  const list = PHASE_KEYS.map((key): KitPhase => {
    const phase = tunnel.phases.find((p) => p.key === key)
    const name = x.say(`inv.tunnel.phase.${key}`)
    if (!phase || phase.state === 'locked')
      return { name, state: 'locked', why: x.say(lockedWhy(key, phase?.lockedBy ?? null)) }
    return { name, state: phase.state, href: phasePath(tunnel.subscriptionId, key) ?? here }
  })
  return list as unknown as Phases
}

/** The position of a phase in the bar, from 0. */
export const indexOf = (key: PhaseKey) => PHASE_KEYS.indexOf(key)

/** The counts the line words, in the frames' order (« 1 pièce à remplacer, 1 pièce à fournir »). */
const COUNTED = [
  'toConfirm',
  'toReplace',
  'toProvide',
  'linksToValidate',
  'toOpen',
  'toRead',
  'declarations',
  'signature',
] as const

/**
 * The line « qui doit agir » (10.1) from `core`'s `expected`: the reader's counts; a colleague by
 * name, with the entity to choose or the signatures awaited; 1vest's compliance or middle
 * office, since when. Null once nobody is expected. D1 v270 `AccueilInstitCarteEtats` (#723
 * points 5 and 6): a colleague's phase is named by its action, with no count (`core` counts only
 * the reader's); three people or more, the first and how many others; before the file is sent,
 * the sales contact by name (« À Grégoire Aubertin-Lesueur, 1vest : envoyer le dossier »).
 */
export function whoActsOf(
  tunnel: Pick<Tunnel, 'expected'> & Partial<Pick<Tunnel, 'contact'>>,
  x: Texts,
): Omit<WhoActsProps, 'band' | 'locale' | 'link' | 'linkAs'> | null {
  const e = tunnel.expected
  if (e.party === 'none') return null
  const phase = x.say(`inv.tunnel.phase.${e.phase}`)
  const count = (key: (typeof COUNTED)[number], n: number) =>
    n === 1
      ? x.say(`inv.tunnel.items.${key}.one`)
      : x.say(`inv.tunnel.items.${key}.other`, { n: String(n) })
  if (e.party === 'you') {
    if (e.items.vehicle) return { who: 'me', children: x.say('inv.tunnel.you.vehicle') }
    // The commitment's items: its documents to open, its groups of declarations to accept.
    const of = (prefix: string) =>
      (e.items.commitment ?? []).filter((i) => i.startsWith(prefix)).length
    const items: Partial<Record<(typeof COUNTED)[number], number>> = {
      ...e.items,
      // 1vest's amount to confirm, counted first (D1 (suite) v11 `EngagementMontant`).
      toConfirm: of('amount_confirmation'),
      toOpen: of('opened:'),
      // The groups still to accept, for the entity (#721 point 22: no signatory's own count).
      declarations: of('declaration:'),
    }
    const words = COUNTED.flatMap((key) => (items[key] ? [count(key, items[key] as number)] : []))
    return { who: 'me', children: words.length > 0 ? words.join(', ') : phase }
  }
  if (e.party === 'colleague') {
    const children =
      e.phase === 'vehicle'
        ? x.say('inv.tunnel.you.vehicle')
        : e.phase === 'signatures'
          ? count('signature', Math.max(e.names.length, 1))
          : e.phase === 'entity_file' || e.phase === 'commitment'
            ? x.say(`inv.tunnel.colleague.${e.phase}`)
            : phase
    return { who: { name: namesOf(e.names, x) }, children, since: e.since }
  }
  // Before the file is sent, the group's sales contact by name (v270), when `core` gives one.
  if (e.team === 'sales' && e.phase === 'vehicle' && tunnel.contact?.name)
    return {
      who: { name: x.say('inv.tunnel.sales.who', { name: tunnel.contact.name }) },
      children: x.say('inv.tunnel.sales.send'),
    }
  const team = e.team === 'compliance' || e.team === 'middle_office' ? e.team : null
  return {
    who: 'onevest',
    children: team ? x.say(`inv.tunnel.onevest.${team}`) : phase,
    since: e.since,
  }
}

/** One name, two joined, or the first and how many others (D1 v270, « et 2 autres personnes »). */
function namesOf(names: string[], x: Texts): string {
  const [first = '', second] = names
  if (names.length <= 1) return first
  if (names.length === 2) return x.say('inv.tunnel.names.two', { first, second: second ?? '' })
  return x.say('inv.tunnel.names.more', { first, n: String(names.length - 1) })
}
