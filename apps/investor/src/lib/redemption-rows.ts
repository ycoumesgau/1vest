import type { MessageKey } from '@1vest/i18n'
import type { RedemptionLine } from '@1vest/portal/redemptions/server'
import type { BadgeTone } from '@1vest/ui'
import { parisToday, scaledText } from './redemption'
import type { Texts } from './text'

/**
 * A redemption request as a row of INV-21's « Vos opérations » (D1 v272-v273
 * `PositionRachatsEtats`, `MPositionRachats`; #739): at the day it reached the fund, « Demande de
 * rachat » to its INV-26 page, its reference and who asked it, its state as INV-26 says it, the
 * units asked, estimated or served, and the amount: to confirm, asked, to pay by a day, late, paid
 * on a day, or none.
 */
export type RequestRow = {
  id: string
  /** ISO day: the order of the table and the phone's date. */
  at: string
  date: string
  href: string
  label: string
  /** Under the label: its reference, then « Préparée par … », « Demandée par vous » or « Annulée par vous le … ». */
  lines: string[]
  state: { label: string; tone: BadgeTone }
  units: string
  unitsMuted: boolean
  amount: string
  amountMuted: boolean
  /** Under the amount: « demandés », « à verser au plus tard le … », « versé le … ». */
  amountNote?: string
  /** The phone's amount: « 8 000,00 € demandés » for a request by amount before its execution. */
  phoneAmount: string
  /** The phone's line under the amount: « 50 parts », « 30 sur 50 parts, à verser au plus tard le … ». */
  phoneNote: string
}

/** Her redemption requests, as rows; a payment past its day, in Paris, is late. */
export function requestRows(lines: RedemptionLine[], now: Date, x: Texts): RequestRow[] {
  const today = parisToday(now)
  return lines.map((r) => requestRow(r, today, x))
}

const TONES: Record<string, BadgeTone> = {
  awaiting_confirmation: 'warning',
  executed: 'info',
  // A warning since D1 v273, as on D2.
  partly_executed: 'warning',
  late: 'warning',
  paid: 'success',
  not_executed: 'error',
}

function requestRow(r: RedemptionLine, today: string, x: Texts): RequestRow {
  const decimals = r.shareClass.unitDecimals
  const units = (scaled: number) => scaledText(scaled, decimals, x)
  const money = (cents: number) => x.money(cents, r.currency)
  const none = x.say('inv.pos.req.none')
  // The day it reached the fund, in Paris, as INV-23 and INV-26 date it.
  const at = parisToday(new Date(r.confirmedAt ?? r.requestedAt))
  const byAmount = r.kind === 'amount'
  const executed = r.status === 'executed' || r.status === 'partly_executed'
  const done = executed || r.status === 'not_executed'
  const cancelled = r.status === 'cancelled'
  // Before its execution, a request by amount says what was asked, its units an estimate.
  const asking = byAmount && !done && !cancelled
  const paid = executed && r.paidAt !== null
  // « Paiement en retard » from the day after its deadline, nothing sent (D1 v260).
  const late = executed && !paid && r.paymentBy !== null && today > r.paymentBy
  const state = paid ? 'paid' : late ? 'late' : r.status

  const origin =
    cancelled && r.cancelledAt
      ? x.say('inv.pos.req.cancelled', { date: x.day(r.cancelledAt) })
      : r.preparedBy
        ? x.say('inv.pos.req.by', { name: r.preparedBy.name })
        : x.say('inv.pos.req.mine')

  // The units: asked until the execution (« Environ » for an amount, at the last unit value),
  // then served, « sur » what was asked when it was served in part or not at all.
  const served = r.servedScaled ?? 0
  const asked = r.unitsScaled
  const ofAsked = (r.status === 'partly_executed' || r.status === 'not_executed') && !byAmount
  let cell: string
  let phone: string
  if (done && ofAsked && asked !== null) {
    cell = x.say('inv.pos.req.of', { units: units(served), asked: units(asked) })
    phone = x.say('inv.pos.req.m.of', { units: units(served), asked: units(asked) })
  } else if (done) {
    cell = units(served)
    phone = parts(served)
  } else if (byAmount) {
    const estimate = asking ? r.estimatedScaled : null
    cell = estimate !== null ? x.say('inv.pos.req.about', { units: units(estimate) }) : none
    phone = estimate !== null ? x.say('inv.pos.req.m.about', { units: units(estimate) }) : ''
  } else {
    cell = units(asked ?? 0)
    phone = parts(asked ?? 0)
  }

  // The amount: to confirm until the execution, or the amount asked; then what is paid and when.
  const when =
    executed && r.paymentBy
      ? paid && r.paidAt
        ? x.say('inv.pos.req.paid', { date: x.day(r.paidAt) })
        : x.say(late ? 'inv.pos.req.late' : 'inv.pos.req.due', { date: x.day(r.paymentBy) })
      : undefined
  const amount = executed
    ? { text: money(r.paidAmount ?? 0), muted: false, note: when }
    : r.status === 'not_executed' || cancelled
      ? { text: none, muted: true, note: undefined }
      : asking
        ? { text: money(r.amount ?? 0), muted: false, note: x.say('inv.pos.req.asked') }
        : { text: x.say('inv.pos.req.amount.later'), muted: true, note: undefined }

  return {
    id: r.id,
    at,
    date: x.day(at),
    href: `/portefeuille/rachats/${r.id}`,
    label: x.say('inv.pos.req.label'),
    lines: [r.reference ?? '', origin].filter(Boolean),
    state: {
      label: x.say(`inv.pos.req.state.${state}` as MessageKey),
      tone: TONES[state] ?? 'neutral',
    },
    units: cell,
    // An estimate, or a request by amount that ended before its execution: nothing served.
    unitsMuted: asking || (byAmount && cancelled),
    amount: amount.text,
    amountMuted: amount.muted,
    amountNote: amount.note,
    phoneAmount: asking
      ? x.say('inv.pos.req.asked.m', { amount: money(r.amount ?? 0) })
      : amount.text,
    // On the phone the units go under the amount; a whole execution says only when it is paid.
    phoneNote: executed
      ? r.status === 'partly_executed' && when
        ? x.say('inv.pos.req.m.join', { units: phone, when })
        : (when ?? phone)
      : phone,
  }

  function parts(scaled: number) {
    return x.say(scaled === 10 ** decimals ? 'inv.pos.req.m.units.one' : 'inv.pos.req.m.units', {
      units: units(scaled),
    })
  }
}
