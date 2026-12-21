import { callCore } from '../core'
import { caller } from '../session'

/**
 * Redemptions (lot 7, #439 step 2): the portals' calls to `core` for INV-26 (her request), PAR-21
 * (the firm's draft) and BO-83 (the run), with the session. Every argument may come from a
 * browser through a server action: ids are checked here before any call, and `core` decides the
 * rest (`docs/adr/2026-12-02-redemption-run.md`). Only the fields the screens show are typed.
 */

export type RedemptionAudience = 'investor' | 'partner' | 'backoffice'

export type RedemptionStatus =
  | 'draft'
  | 'awaiting_confirmation'
  | 'requested'
  | 'centralised'
  | 'executed'
  | 'partly_executed'
  | 'not_executed'
  | 'cancelled'

export type RedemptionKind = 'units' | 'amount'
export type Rounding = 'down' | 'nearest' | 'up'

/** The account a redemption is paid to: whole to her and the middle office, its end otherwise. */
export type PayeeAccount = { iban: string | null; ibanEnd: string } | null

export type RedemptionDates = { lastDay: string; centralisation: string; cutOffAt: string }

export type RedemptionTerms = {
  holderId: string
  origin: 'direct' | 'firm'
  open: boolean
  fund: { id: string; name: string; shortName: string | null }
  shareClass: {
    id: string
    code: string
    isin: string | null
    unitDecimals: number
    rounding: Rounding | null
  }
  heldScaled: number
  availableScaled: number
  /** « Déjà dans une demande » (D2 v166 8 bis): the origin's open requests, oldest first. */
  inRequests: {
    id: string
    reference: string | null
    status: RedemptionStatus
    unitsScaled: number
  }[]
  nav: { date: string; value: string } | null
  availableValue: number | null
  positionValue: number | null
  recentUnits: boolean
  capBp: number | null
  dates: RedemptionDates
  account: PayeeAccount
}

export type RedemptionDetail = {
  id: string
  reference: string | null
  status: RedemptionStatus
  kind: RedemptionKind
  allUnits: boolean
  unitsScaled: number | null
  amount: number | null
  currency: string
  requestedAt: string
  confirmedAt: string | null
  /** How she confirmed it (D1 v256 #641): the code by e-mail, or Face ID on her phone. */
  confirmedWith?: { method: 'email_code' | 'face_id'; platform?: 'ios' | 'android' } | null
  /** Who confirmed it, and who cancelled it (D2 v182 `PAR-21-rachat-fin`). */
  confirmedByName?: string | null
  cancelledAt: string | null
  cancelledByName?: string | null
  executedAt: string | null
  servedScaled: number | null
  paidAmount: number | null
  holder: { id: string; name: string }
  preparedBy: { userId: string; name: string; firmId: string; firmName: string } | null
  fund: { id: string | null; name: string; shortName: string | null }
  shareClass: { id: string; code: string; isin: string | null; unitDecimals: number }
  position: { heldScaled: number; value: number | null }
  /** The class's last unit value; `example`, one entered for the demonstration (BO-62). */
  nav: { date: string; value: string; example?: boolean } | null
  estimate: { unitsScaled: number; amount: number } | null
  dates: RedemptionDates
  /** `example`: a unit value entered for the demonstration (BO-62), not a published one. */
  execution: {
    navDate: string
    navValue: string | null
    paymentBy: string | null
    /** « le 20/01/2027 » (D1 v250): when BO-80 sent its payment. */
    paidAt: string | null
    example: boolean
  } | null
  outcome: {
    reason: 'cap' | 'units_held'
    capRatioBp: number | null
    capReason: string | null
  } | null
  /** Centralised under its run's cap, which serves it in part (D2 v166 7 b). */
  capped: boolean
  cancellable: boolean
  editable: boolean
  /** When it was last written: a draft's « Enregistré à ». */
  updatedAt: string
  account: PayeeAccount
  /** « c•••••@exemple.fr »: where her code goes, to her own session while it waits for her. */
  codeTo: string | null
  /**
   * Its execution notice (« avis d'opéré », #841), filed once at execution, in full or in part:
   * the document to open and the day it was issued. Optional for a core not yet deployed.
   */
  notice?: { id: string; issuedAt: string } | null
}

/** A line of a holder's requests (INV-21's « Vos opérations », PAR-21's « Synthèse », PAR-25). */
export type RedemptionLine = {
  id: string
  reference: string | null
  status: RedemptionStatus
  kind: RedemptionKind
  unitsScaled: number | null
  amount: number | null
  currency: string
  requestedAt: string
  confirmedAt: string | null
  /** The day of the centralisation it is taken into; null on a draft and one awaiting her. */
  cutOffDate: string | null
  cancelledAt: string | null
  shareClass: { id: string; code: string; unitDecimals: number }
  fund: { id: string; name: string; shortName: string | null }
  /** Who prepared it, when a firm did: « Préparée par Julien Abadie » (D1 v272). */
  preparedBy: Preparer | null
  /** A request by amount until its execution: the units at the last unit value (« Environ »). */
  estimatedScaled: number | null
  /** Its line in the ledger, once executed. */
  operationId: string | null
  executedAt: string | null
  servedScaled: number | null
  paidAmount: number | null
  /** « à verser au plus tard le … », once executed; `paidAt`, once BO-80 sent its payment. */
  paymentBy: string | null
  paidAt: string | null
}

/** BO-83: who prepared a request, when a firm did. */
export type Preparer = { userId: string; name: string; firmId: string; firmName: string }

/** BO-83 « Rachats »: a request of the fund as the middle office lists it. */
export type FundRedemption = {
  id: string
  holderId: string
  shareClassId: string
  reference: string | null
  status: RedemptionStatus
  kind: RedemptionKind
  allUnits: boolean
  unitsScaled: number | null
  amount: number | null
  unitDecimals: number
  requestedAt: string
  confirmedAt: string | null
  cancelledAt: string | null
  cutOffDate: string | null
  servedScaled: number | null
  paidAmount: number | null
  holderName: string
  preparedBy: Preparer | null
  /** At the last NAV (by amount, the amount asked); null without a NAV. */
  estimated: number | null
}

/** A line of BO-83's list: the request and its run's dates (D3 v161 16). */
export type FundRequest = FundRedemption & {
  /** « Centralisée, le 31/12/2026 à 17:08 ». */
  centralisedAt: string | null
  /** « Exécuté, le 07/12/2026 ». */
  executedAt: string | null
  /** « À payer au plus tard le 04/01/2027 ». */
  paymentBy: string | null
  /** « Payé le 08/12/2026 »: when BO-80 sent its payment. */
  paidAt: string | null
  /** The NAV it was executed at, and whether it was entered for the demonstration (BO-62). */
  navDate: string | null
  navExample: boolean
  /** A guided journey's client's: « Parcours guidé » (D3 v206). */
  journey: boolean
}

/** A run as BO-83 reads it: its step, its cap, who centralised it. */
export type RedemptionRun = {
  id: string
  fundId: string
  centralisationDate: string
  status: 'preparing' | 'centralised' | 'executed'
  capRatioBp: number | null
  capReason: string | null
  capSetAt: string | null
  centralisedBy: string | null
  centralisedAt: string | null
  navDate: string | null
  /** « Valeur liquidative de démonstration » of a guided journey's run, once executed (D3 v206). */
  demoNav: string | null
  executedAt: string | null
  executedBy: string | null
}

/** A line of a run: a request of the period, what it asks, is served and would leave. */
export type RunLine = {
  request: FundRedemption & { adviserFirmId: string | null }
  unitDecimals: number
  rounding: Rounding
  estimated: number
  servedScaled: number
  /** Step 3's « Montant »: at the NAV it is executed at, or paid; null while it is missing. */
  amount: number | null
  holderName: string
  preparedBy: Preparer | null
  heldScaled: number
  remainingScaled: number
  outcome: 'executed' | 'partly_executed' | 'not_executed'
}

/** BO-83's steps 2 and 3: the centralisation of a day for a fund, as it stands. */
export type RunPreview = {
  fundId: string
  centralisationDate: string
  period: { from: string; to: string }
  opensAt: string
  /** Every line is a guided journey's: centralised at once (D3 v206). */
  journeysOnly: boolean
  /** Centralised before its date, for guided journeys only. */
  early: boolean
  run: RedemptionRun | null
  lines: RunLine[]
  unitsAsked: number
  estimated: number
  nav: { date: string; value: string } | null
  netAssets: { amount: number; asOf: string } | null
  capBp: number | null
  capAmount: number | null
  executedThisQuarter: number
  ratioBp: number
  capSetByName: string | null
  execution: {
    navDate: string | null
    navMissing: boolean
    paymentBy: string | null
    navValue: string | null
    /** Who entered that NAV in BO-62 and when; null for a published one. */
    entered: { by: string; byName: string | null; at: string } | null
    /** Executed at « Valeur liquidative de démonstration », typed at the execution (D3 v206). */
    demo: boolean
    /** For a demo run: the last published NAV (never one entered in BO-62), proposed. */
    published: { date: string; value: string } | null
  } | null
  /** « Exécutés …, par vous »: who executed the run, by name. */
  executedByName: string | null
  /** « Une fois la valeur liquidative du 04/12/2026 saisie ». */
  executesAt: string | null
}

/** BO-83 « Rachats » of a fund: its next centralisation, a page of requests, its runs. */
export type FundRedemptions = {
  next: RunPreview
  counts: Record<'all' | 'awaiting' | 'to_centralise' | 'centralised' | 'done', number>
  items: FundRequest[]
  /** « Demandes 1 à 50 sur 132 » (D3 v161 17): the page asked, oldest first. */
  page: { current: number; pages: number; total: number; size: number }
  runs: {
    id: string
    centralisationDate: string
    status: 'centralised' | 'executed'
    capRatioBp: number | null
    centralisedBy: string | null
    centralisedAt: string | null
    executedAt: string | null
    navDate: string | null
    requests: number
    paid: number
    /** A guided journey's, « maintenant au lieu du 31/12/2026 » (D3 v206). */
    early: boolean
    demoNav: string | null
  }[]
  /** The days whose waiting requests are all guided journeys': centralised at once (D3 v206). */
  journeys: {
    centralisationDate: string
    requests: {
      id: string
      holderName: string
      kind: RedemptionKind
      unitsScaled: number | null
      amount: number | null
      unitDecimals: number
      confirmedAt: string | null
    }[]
  }[]
}

/** What she asks, or the firm drafts: everything, a number of units, or an amount in cents. */
export type RedemptionAsk = {
  shareClassId: string
  kind: 'all' | RedemptionKind
  unitsScaled?: number
  amount?: number
}

/** A refusal of `core` as the screens read it: its status, and what it names. */
export type Refused = {
  ok: false
  status: number
  error?: string
  fields?: Record<string, string>
  current?: string
}
export type Done<T> = { ok: true; value: T } | Refused

/** One segment of a path of `core`: an id `core` checks itself, never `..`, `/`, `?` or `#`. */
const SEGMENT = /^[A-Za-z0-9_-]{1,64}$/
const isId = (value: unknown): value is string => typeof value === 'string' && SEGMENT.test(value)
const DAY = /^\d{4}-\d{2}-\d{2}$/
const CODE = /^\d{6}$/
const isCount = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0

const nothing: Refused = { ok: false, status: 404 }

/**
 * A request's figures as a browser sent them, reduced to what `core` takes; null when they are
 * not. Anything else is not sent.
 */
export function redemptionAsk(ask: unknown): RedemptionAsk | null {
  if (typeof ask !== 'object' || ask === null) return null
  const a = ask as Record<string, unknown>
  if (!isId(a.shareClassId)) return null
  if (a.kind === 'all') return { shareClassId: a.shareClassId, kind: 'all' }
  if (a.kind === 'units' && isCount(a.unitsScaled))
    return { shareClassId: a.shareClassId, kind: 'units', unitsScaled: a.unitsScaled }
  if (a.kind === 'amount' && isCount(a.amount))
    return { shareClassId: a.shareClassId, kind: 'amount', amount: a.amount }
  return null
}

/** Face ID's answer as `faceIdConfirmation` builds it: the device, the challenge, the proof. */
export type FaceIdHow = { method: 'face_id'; deviceId: string; challenge: string; proof: string }

/** Face ID's answer, sent as is, or null when one of its parts is not a short string. */
function faceIdHow(how: unknown): FaceIdHow | null {
  if (typeof how !== 'object' || how === null) return null
  const h = how as Record<string, unknown>
  const short = (v: unknown): v is string =>
    typeof v === 'string' && v.length > 0 && v.length <= 100
  if (h.method !== 'face_id' || !short(h.deviceId) || !short(h.challenge) || !short(h.proof))
    return null
  return { method: 'face_id', deviceId: h.deviceId, challenge: h.challenge, proof: h.proof }
}

export function redemptionCalls(audience: RedemptionAudience) {
  async function call<T>(
    path: string,
    options: {
      method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE'
      query?: Record<string, string>
      body?: unknown
    } = {},
  ): Promise<Done<T>> {
    const answer = await callCore(`${audience}/${path}`, { ...(await caller()), ...options })
    // `core` out of reach, or failing: the screen says it could not, never a false state.
    if (answer.status >= 500) throw new Error(`core answered ${answer.status}`)
    const body = (await answer.json().catch(() => ({}))) as Record<string, unknown>
    if (answer.status === 200 || answer.status === 201) return { ok: true, value: body as T }
    return {
      ok: false,
      status: answer.status,
      error: typeof body.error === 'string' ? body.error : undefined,
      fields:
        typeof body.fields === 'object' && body.fields !== null
          ? (body.fields as Record<string, string>)
          : undefined,
      // `core` names the status it found (`{ error: 'wrong_status', status }`).
      current: typeof body.status === 'string' ? body.status : undefined,
    }
  }
  const read = async <T>(path: string, query?: Record<string, string>) => {
    const done = await call<T>(path, { query })
    return done.ok ? done.value : null
  }

  return {
    /**
     * INV-26's form, PAR-21's step 1: what may be asked now on a class; with `request`, the
     * draft taken up again, whose units count as available.
     */
    terms(holderId: unknown, shareClassId: unknown, request?: unknown) {
      if (!isId(holderId) || !isId(shareClassId)) return Promise.resolve(null)
      if (request !== undefined && !isId(request)) return Promise.resolve(null)
      return read<RedemptionTerms>(`holders/${holderId}/redemption-terms`, {
        shareClassId,
        ...(request !== undefined ? { request } : {}),
      })
    },
    /** A holder's requests, newest first (one page): a firm reads its own, its drafts included. */
    async list(holderId: unknown) {
      if (!isId(holderId)) return []
      const page = await read<{ items: RedemptionLine[] }>(
        `holders/${holderId}/redemption-requests`,
        { limit: '50' },
      )
      return page?.items ?? []
    },
    /** INV-26, PAR-21's states, BO-83's line. */
    detail(id: unknown) {
      if (!isId(id)) return Promise.resolve(null)
      return read<RedemptionDetail>(`redemption-requests/${id}`)
    },
    /** « Recevoir le code par e-mail »: for the request prepared for her, or the one she fills in. */
    async askCode(
      holderId: unknown,
      act: { requestId: unknown } | { ask: unknown },
    ): Promise<Done<{ to: string; expiresAt: string }>> {
      if (!isId(holderId)) return nothing
      let body: Record<string, unknown>
      if ('requestId' in act) {
        if (!isId(act.requestId)) return nothing
        body = { requestId: act.requestId }
      } else {
        const ask = redemptionAsk(act.ask)
        if (!ask) return { ok: false, status: 400, error: 'invalid', fields: { kind: 'invalid' } }
        body = { ...ask }
      }
      return call(`holders/${holderId}/redemption-code`, { method: 'POST', body })
    },
    /** Her own request, with the code sent for it. */
    async ask(holderId: unknown, ask: unknown, code: unknown): Promise<Done<RedemptionDetail>> {
      const asked = redemptionAsk(ask)
      if (!isId(holderId) || !asked) return nothing
      if (typeof code !== 'string' || !CODE.test(code))
        return { ok: false, status: 400, error: 'invalid', fields: { code: 'invalid' } }
      return call(`holders/${holderId}/redemption-requests`, {
        method: 'POST',
        body: { ...asked, code },
      })
    },
    /** The request her adviser prepared, confirmed with its code. */
    async confirm(id: unknown, code: unknown): Promise<Done<RedemptionDetail>> {
      if (!isId(id)) return nothing
      if (typeof code !== 'string' || !CODE.test(code))
        return { ok: false, status: 400, error: 'invalid', fields: { code: 'invalid' } }
      return call(`redemption-requests/${id}/confirm`, { method: 'POST', body: { code } })
    },
    /**
     * In the app (D1 v256 #641): her own request, or the one her adviser prepared, confirmed with
     * Face ID, the phone's proof over `core`'s challenge for that very act (`faceIdConfirmation`).
     */
    async askWithFaceId(
      holderId: unknown,
      ask: unknown,
      how: FaceIdHow,
    ): Promise<Done<RedemptionDetail>> {
      const asked = redemptionAsk(ask)
      const proved = faceIdHow(how)
      if (!isId(holderId) || !asked || !proved) return nothing
      return call(`holders/${holderId}/redemption-requests`, {
        method: 'POST',
        body: { ...asked, ...proved },
      })
    },
    async confirmWithFaceId(id: unknown, how: FaceIdHow): Promise<Done<RedemptionDetail>> {
      const proved = faceIdHow(how)
      if (!isId(id) || !proved) return nothing
      return call(`redemption-requests/${id}/confirm`, { method: 'POST', body: proved })
    },
    /** « Annuler ma demande », or the firm's draft withdrawn. */
    async cancel(id: unknown): Promise<Done<RedemptionDetail>> {
      if (!isId(id)) return nothing
      return call(`redemption-requests/${id}/cancel`, { method: 'POST' })
    },
    /** PAR-21: the firm's draft, made, changed as entered, then sent to her. */
    async prepare(holderId: unknown, ask: unknown): Promise<Done<RedemptionDetail>> {
      const asked = redemptionAsk(ask)
      if (!isId(holderId) || !asked) return nothing
      return call(`holders/${holderId}/redemption-requests`, { method: 'POST', body: asked })
    },
    async save(id: unknown, ask: unknown): Promise<Done<RedemptionDetail>> {
      const asked = redemptionAsk(ask)
      if (!isId(id) || !asked) return nothing
      return call(`redemption-requests/${id}`, { method: 'PATCH', body: asked })
    },
    async send(id: unknown): Promise<Done<RedemptionDetail>> {
      if (!isId(id)) return nothing
      return call(`redemption-requests/${id}/send`, { method: 'POST' })
    },
    /** BO-83: a fund's requests by filter, page by page, and its next centralisation. */
    fundRequests(fundId: unknown, query: { filter?: string; page?: number } = {}) {
      if (!isId(fundId)) return Promise.resolve(null)
      const q: Record<string, string> = {}
      if (query.filter && /^[a-z_]+$/.test(query.filter)) q.filter = query.filter
      if (query.page && Number.isInteger(query.page) && query.page > 1) q.page = String(query.page)
      return read<FundRedemptions>(`funds/${fundId}/redemptions`, q)
    },
    preview(fundId: unknown, centralisationDate: unknown) {
      if (!isId(fundId) || typeof centralisationDate !== 'string' || !DAY.test(centralisationDate))
        return Promise.resolve(null)
      return read<RunPreview>('redemption-runs', { fundId, centralisationDate })
    },
    async setCap(
      fundId: unknown,
      centralisationDate: unknown,
      reason: unknown,
    ): Promise<Done<Record<string, unknown>>> {
      if (!isId(fundId) || typeof centralisationDate !== 'string' || !DAY.test(centralisationDate))
        return nothing
      if (typeof reason !== 'string')
        return { ok: false, status: 400, error: 'invalid', fields: { reason: 'required' } }
      return call('redemption-runs/cap', {
        method: 'PUT',
        body: { fundId, centralisationDate, reason },
      })
    },
    async removeCap(
      fundId: unknown,
      centralisationDate: unknown,
    ): Promise<Done<Record<string, unknown>>> {
      if (!isId(fundId) || typeof centralisationDate !== 'string' || !DAY.test(centralisationDate))
        return nothing
      return call('redemption-runs/cap', {
        method: 'DELETE',
        query: { fundId, centralisationDate },
      })
    },
    async centralise(
      fundId: unknown,
      centralisationDate: unknown,
    ): Promise<Done<Record<string, unknown>>> {
      if (!isId(fundId) || typeof centralisationDate !== 'string' || !DAY.test(centralisationDate))
        return nothing
      return call('redemption-runs/centralise', {
        method: 'POST',
        body: { fundId, centralisationDate },
      })
    },
    /** « Exécuter les rachats »; a guided journey's run with its « Valeur liquidative de démonstration ». */
    async execute(runId: unknown, demoNav?: string): Promise<Done<Record<string, unknown>>> {
      if (!isId(runId)) return nothing
      return call(`redemption-runs/${runId}/execute`, {
        method: 'POST',
        body: demoNav === undefined ? {} : { demoNav },
      })
    },
  }
}
