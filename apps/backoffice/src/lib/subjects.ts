import { core } from '@1vest/portal/server'
import { cache } from 'react'
import { CONTACT_TASK, contactHref, contactSubject } from './contacts'
import {
  bo,
  fileOf,
  funds,
  holderName,
  holderOf,
  type InvestorFile,
  type Requirement,
  type Subscription,
  subscriptionOf,
  type Task,
} from './core'
import { ATTACH_EMAILED_TASK, emailedTaskHref, genderOf } from './emailed'
import { reportTaskLine } from './report-task'
import type { Words } from './say'

/**
 * The names a line of the back office shows (issue #138): who holds the order, in which fund and
 * part, for how much, through which channel. A task's `subject` from `core` (issue #182) names
 * the order's reference or the holder only, so the portal reads the holder and the funds, once
 * per request, for the rest of D3's line.
 */
export type SubjectLine = { name: string; detail: string }

/** The staff and their names: the demo profiles of the back office, once per request. */
export const staff = cache(async () => {
  const answer = await core.profiles('backoffice')
  const byId = new Map<string, { name: string; role: string }>()
  for (const p of answer.body.items ?? [])
    byId.set(p.userId, {
      name: p.name,
      role:
        p.role === 'compliance_second'
          ? 'compliance'
          : p.role === 'middle_office_second'
            ? 'middle_office'
            : p.role,
    })
  return byId
})

export async function fundWords(s: Subscription, w: Words) {
  const fund = (await funds()).get(s.fundId)
  const cls = fund?.shareClasses.find((c) => c.id === s.shareClassId)
  const short = fund?.shortName ?? fund?.name ?? s.fund?.name ?? ''
  const long = fund?.name ?? s.fund?.name ?? ''
  const code = cls?.code ?? s.shareClass?.name ?? ''
  return {
    fund,
    cls,
    /** « 1vest Capital Europe 3 », without its share class. */
    name: long,
    short: code ? w.say('bo.fund.class', { fund: short, class: code }) : short,
    long: code ? w.say('bo.fund.class', { fund: long, class: code }) : long,
    isin: cls?.isin ?? null,
  }
}

/** The advisers and their firms (the partner portal's demo profiles), once per request. */
export const advisers = cache(async () => {
  const answer = await core.profiles('partner')
  const byId = new Map<string, { name: string; firm: string | null }>()
  for (const p of answer.body.items ?? [])
    if (p.role === 'adviser' || p.role === 'firm_admin')
      byId.set(p.userId, { name: p.name, firm: p.place ?? null })
  return byId
})

/** The adviser and the firm of an order: `core`'s names, or the partner's profiles. */
export async function adviserOf(s: Subscription) {
  const known = s.adviserUserId ? (await advisers()).get(s.adviserUserId) : undefined
  return { name: s.adviserName ?? known?.name ?? null, firm: s.firmName ?? known?.firm ?? null }
}

/** « Conseillé, Hélianthe Patrimoine », « Direct », « Institutionnel ». */
export function channelWords(s: Subscription, w: Words, firm?: string | null) {
  const name = firm ?? s.firmName
  if (s.channel === 'advised')
    return name ? w.say('bo.channel.advised.firm', { firm: name }) : w.say('bo.channel.advised')
  return w.say(`bo.channel.${s.channel}`)
}

export async function nameOfHolder(id: string | null | undefined, given?: string | null) {
  if (given) return given
  if (!id) return ''
  return holderName(await holderOf(id))
}

/** « VCE 3, part A · 20 000 € · Conseillé, Hélianthe Patrimoine ». */
export async function subscriptionLine(s: Subscription, w: Words): Promise<SubjectLine> {
  const [name, fund, adviser] = await Promise.all([
    nameOfHolder(s.holderId, s.holderName),
    fundWords(s, w),
    adviserOf(s),
  ])
  const parts = [
    fund.short,
    w.money(s.amount, s.currency, 0),
    channelWords(s, w, adviser.firm),
  ].filter(Boolean)
  return { name, detail: parts.join(' · ') }
}

export async function fileLine(file: InvestorFile, w: Words): Promise<SubjectLine> {
  const name = await nameOfHolder(file.holderId)
  const pending = (file.screening ?? []).find((h) => h.decision === 'pending')
  const detail = pending
    ? w.say('bo.subject.hit', { date: w.date(pending.ranAt) })
    : w.say(`bo.file.status.${file.status}`)
  return { name, detail }
}

/**
 * « Joindre une pièce reçue par e-mail » (D3 v209 `BO-21-email-etats`, state 1): the holder, then
 * the order's reference or « dossier investisseur »; under it, the request and when she said it
 * left (« Justificatif de domicile · envoyé par e-mail le 12/11/2026, selon le client »).
 */
async function emailedLine(task: Task, w: Words): Promise<SubjectLine> {
  const r = task.requestId ? await bo.request(task.requestId) : null
  const s = task.subscriptionId ? await subscriptionOf(task.subscriptionId) : null
  const file = !s && task.investorFileId ? await fileOf(task.investorFileId) : null
  const holderId = s?.holderId ?? file?.holderId ?? null
  const [name, holder] = await Promise.all([
    nameOfHolder(holderId, s?.holderName),
    holderId ? holderOf(holderId) : null,
  ])
  const where = s ? s.reference : w.say('bo.task.emailed.file')
  const detail =
    r?.sentByEmailAt != null
      ? w.say(`bo.task.emailed.detail.${genderOf(holder?.person?.civility)}`, {
          subject: r.subject,
          date: w.date(r.sentByEmailAt),
        })
      : (r?.subject ?? '')
  return { name: name ? `${name}, ${where}` : where, detail }
}

/** A request « Être mis en relation », once per request (#253). */
export const adviserRequestOf = cache((id: string) => bo.adviserRequest(id))

/** « Demande de mise en relation · VYO, part A1 · Direct, sans conseiller » (D3 `BO-10-commercial`). */
export async function relationLine(id: string, w: Words): Promise<SubjectLine> {
  const request = await adviserRequestOf(id)
  if (!request) return { name: '', detail: w.say('bo.rel.subject') }
  const { fund, shareClass } = request
  // Asked from « Mon conseiller » (INV-102; D3 BO-10-commercial-sans-fonds).
  const detail = [
    w.say('bo.rel.subject'),
    fund && shareClass
      ? w.say('bo.fund.class', { fund: fund.shortName ?? fund.name, class: shareClass.code })
      : w.say('bo.rel.subject.adviser'),
    w.say('bo.rel.subject.direct'),
  ]
  return { name: request.holder.name, detail: detail.join(' · ') }
}

/** A contact request, once per request (BO-26). */
export const contactTaskOf = cache((id: string) => bo.contactTask(id))

/** « Bertille Jaouen », « Souscription à deux · Par téléphone · Conseillé, Hélianthe Patrimoine ». */
export async function contactLine(task: Task, w: Words): Promise<SubjectLine> {
  const answer = await contactTaskOf(task.id)
  if (answer.status !== 200) return { name: task.subject?.label ?? '', detail: '' }
  const holder = await holderOf(answer.body.holderId)
  const firm = holder?.adviserFirm?.name
  const origin = holder?.adviserFirmId
    ? firm
      ? w.say('bo.channel.advised.firm', { firm })
      : w.say('bo.channel.advised')
    : w.say('bo.channel.direct')
  return {
    name: holderName(holder) || (task.subject?.label ?? ''),
    detail: contactSubject(answer.body, origin, w.say),
  }
}

/** Where a task leads, and the line that names its subject. */
export async function taskSubject(task: Task, w: Words): Promise<SubjectLine & { href: string }> {
  if (task.adviserIntroductionId) {
    const line = await relationLine(task.adviserIntroductionId, w)
    return { ...line, href: `/mises-en-relation/${encodeURIComponent(task.adviserIntroductionId)}` }
  }
  const check = task.subject?.kind === 'spot_check' ? task.subject.spotCheck : null
  if (check) {
    // « Hélianthe Patrimoine » · « Attestation annuelle 2026 · 1 demande sur 3 en retard, … »
    // (D3 v200 `BO-51-sondage-suivi-etats`, state 6): « Ouvrir » goes to the attestation's box.
    const detail =
      check.waiting > 0
        ? w.say(check.waiting === 1 ? 'bo.spot.task.late.one' : 'bo.spot.task.late.many', {
            year: check.year,
            late: check.waiting,
            n: check.total,
            due: w.date(check.dueOn),
          })
        : w.say(check.total === 1 ? 'bo.spot.task.answered.one' : 'bo.spot.task.answered', {
            year: check.year,
            n: check.total,
          })
    return {
      name: check.firmName,
      detail,
      href: `/partenaires/${encodeURIComponent(check.firmId)}/remuneration`,
    }
  }
  if (task.kind === CONTACT_TASK)
    return { ...(await contactLine(task, w)), href: contactHref(task.id) }
  if (task.kind === ATTACH_EMAILED_TASK)
    return { ...(await emailedLine(task, w)), href: emailedTaskHref(task) }
  if (task.kind === WAIVER_TASK && task.investorFileId) {
    const file = await fileOf(task.investorFileId)
    const line = file ? await fileLine(file, w) : { name: '', detail: '' }
    const waiting = (file?.requirements ?? []).filter((r) => r.status === 'waiver_requested')
    return { ...line, ...waiverTaskLine(task.investorFileId, waiting, w) }
  }
  if (task.investorFileId && !task.subscriptionId) {
    const file = await fileOf(task.investorFileId)
    const line = file ? await fileLine(file, w) : { name: '', detail: '' }
    const hit = (file?.screening ?? []).find((h) => h.decision === 'pending' && h.hitId)
    if (task.kind === 'check_registry_report') {
      // « Corbélie Participations SAS · Capital, signalé par Paul Estève » (D3 v219
      // `BO-42-signalement-etats` state 1), every open report named (D3 v225 9), and BO-42 where
      // they are decided.
      const detail = reportTaskLine(file?.registryReports ?? [], w)
      return {
        ...line,
        ...(detail ? { detail } : {}),
        href: `/conformite/entites/${task.investorFileId}`,
      }
    }
    const href =
      task.kind === 'screening_hit' && hit?.hitId
        ? `/conformite/correspondances/${hit.hitId}?dossier=${task.investorFileId}`
        : task.kind === 'decide_restriction'
          ? // D3 v145: « Décider une restriction » is BO-45's panel, over the reviews (#574).
            `/conformite/revues?decider=${task.investorFileId}`
          : `/conformite/dossiers/${task.investorFileId}`
    return { ...line, href }
  }
  if (task.subscriptionId) {
    const s = await subscriptionOf(task.subscriptionId)
    const line = s ? await subscriptionLine(s, w) : { name: '', detail: '' }
    if (task.kind === 'review_file' && task.investorFileId) {
      // « Nouveau dossier · VCE 3, part A · 20 000 € · … » (D3 `BO-40-conformite`).
      const file = await fileOf(task.investorFileId)
      if (file && file.status !== 'approved')
        line.detail = [w.say(`bo.file.status.${file.status}`), line.detail].join(' · ')
    }
    const payment = [
      'payment_mismatch',
      'accept_payer',
      'return_transfer',
      'await_funds',
      'refund_surplus',
    ].includes(task.kind)
    const debit = task.kind.startsWith('debit_')
    const href =
      task.kind === 'centralise'
        ? '/operations/centralisation'
        : payment || debit
          ? `/operations?ordre=${task.subscriptionId}`
          : task.kind === 'review_file' && task.investorFileId
            ? `/conformite/dossiers/${task.investorFileId}`
            : `/souscriptions/${task.subscriptionId}`
    return { ...line, href }
  }
  return { name: w.say(`bo.task.${task.kind}`), detail: '', href: '/' }
}

const WAIVER_TASK = 'decide_waiver_request'

/**
 * « Décider une dispense de pièce » (D3 v210 `BO-42-dispense-etats` state 1): « Pacte
 * d'actionnaires · dispense demandée par Paul Estève le 05/11/2026 », or « 2 dispenses
 * demandées »; « Ouvrir » goes to the file's « Pièces », the first waiver waiting chosen.
 */
export function waiverTaskLine(
  fileId: string,
  waiting: Requirement[],
  w: Words,
): { detail?: string; href: string } {
  const base = `/conformite/dossiers/${encodeURIComponent(fileId)}`
  const [first] = waiting
  if (!first) return { href: base }
  const asked = first.waiver?.asked
  const detail =
    waiting.length > 1
      ? w.say('bo.waiver.task.many', { n: waiting.length })
      : asked
        ? w.say('bo.waiver.task.one', {
            piece: w.say(`bo.req.kind.${first.kind}`) || first.kind,
            name: asked.by ?? '',
            date: w.date(asked.at),
          })
        : undefined
  return {
    ...(detail ? { detail } : {}),
    href: `${base}?onglet=pieces&piece=${encodeURIComponent(first.id)}`,
  }
}
