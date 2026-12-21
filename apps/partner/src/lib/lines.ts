import { type Locale, type MessageKey, t } from '@1vest/i18n'
import { formatPercent } from '@1vest/ui'
import { fieldLabel, resentWords, sectionTitle } from './company-reports'
import type {
  CompanyReviewSection,
  Fund,
  HolderLine,
  Position,
  Subscription,
  TimelineLine,
} from './core'
import { money, say, sayMaybe } from './format'
import { unitsText } from './redemption'
import { endedHref } from './redemption-requests'

export type FundIndex = Map<
  string,
  { name: string; shortName: string | null; classes: Map<string, string> }
>

/** Funds by id, with their classes' codes: the catalogue's, then the positions' (closed funds). */
export function fundIndex(funds: Fund[], positions: Position[] = []): FundIndex {
  const index: FundIndex = new Map()
  for (const f of funds) {
    index.set(f.id, {
      name: f.name,
      shortName: f.shortName,
      classes: new Map(f.shareClasses.map((c) => [c.id, c.code])),
    })
  }
  for (const p of positions) {
    const known = index.get(p.fund.id) ?? {
      name: p.fund.name,
      shortName: p.fund.shortName,
      classes: new Map<string, string>(),
    }
    known.classes.set(p.shareClass.id, p.shareClass.code)
    index.set(p.fund.id, known)
  }
  return index
}

/** « VCE 3, part A », or the fund's name when its class is unknown. */
export function classLine(
  fundId: string,
  shareClassId: string,
  index: FundIndex,
  locale: Locale,
  long = false,
) {
  const fund = index.get(fundId)
  if (!fund) return ''
  const name = long ? fund.name : (fund.shortName ?? fund.name)
  const code = fund.classes.get(shareClassId)
  return code ? say('partner.share_class', locale, { fund: name, code }) : name
}

/** « VCE 3, part A · 20 000 € »: an order in one line. */
export function orderLine(sub: Subscription, index: FundIndex, locale: Locale) {
  return [
    classLine(sub.fundId, sub.shareClassId, index, locale),
    sub.amount !== null ? money(sub.amount, locale, 0, sub.currency) : null,
  ]
    .filter(Boolean)
    .join(' · ')
}

export type EventRow = {
  id: string
  at: string
  label: string
  by: string | null
  forName: string | null
  /** « Lire son message »: the order whose change the client asked (D2 v116, PAR-21 state 5). */
  href: string | null
  /** « · RACH-2026-00007 » after a redemption's label, a link while its card is drawn (D2 v180). */
  reference?: { text: string; href: string | null; panel?: boolean }
  /**
   * What a company report's line names besides (D2 v219 4), first in its meta: the block, the
   * field changed, what « Renvoyer » sent.
   */
  detail?: string | null
  /** The label already names who (« Erreur signalée par … », D2 v219 4): no « Par … » beside. */
  byInLabel?: boolean
}

/**
 * A client's activity (PAR-21 « Activité »), from the holder's timeline in `core`, newest first:
 * an order's line names its fund. A line the catalogue has no words for is left out, never shown
 * as a code.
 */
export function eventRows(
  lines: HolderLine[],
  holder: { id: string; name: string; female?: boolean; company?: boolean },
  locale: Locale,
): EventRow[] {
  const rows: EventRow[] = []
  const f = holder.female ? '.f' : ''
  // An attestation that answers a change asked (D2 v118, PAR-21 state 5): the status it moved
  // the order on from was set by `ask_change`.
  const again = (attest: HolderLine) => {
    const before = lines
      .filter(
        (l) =>
          l.subject?.type === 'subscription' &&
          l.subject.id === attest.subject.id &&
          l.occurredAt < attest.occurredAt &&
          movesStatus(l),
      )
      .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt))[0]
    return before?.action === 'subscription.ask_change'
  }
  for (const line of lines) {
    if (line.subject?.type === 'redemption_request') {
      const row = redemptionRow(line, line.subject, holder, locale)
      if (row) rows.push(row)
      continue
    }
    const asked = line.action === 'subscription.ask_change'
    const terms = changedTerms(line, locale)
    const attestedAgain = line.action === 'subscription.attest' && again(line)
    const report = holder.company ? companyReportEvent(line, lines, locale) : null
    const event = asked
      ? say('partner.client.activity.change_asked', locale)
      : terms
        ? say('partner.client.activity.changed', locale, { what: lower(terms) })
        : attestedAgain
          ? say(`partner.client.activity.attested_again${f}` as MessageKey, locale)
          : // Her own completion, in « Avancement »'s words (D2 PAR-33 state 8, #276); one on
            // her behalf keeps « Données complétées pour le client ». A company's order has no
            // such step in « Avancement » (states 6 and 7), so its line keeps the event's words.
            line.action === 'subscription.complete' && !line.onBehalfOfHolderId && !holder.company
            ? say(`partner.track.step.confirmed${f}` as MessageKey, locale)
            : (consent(line.action, holder.female, locale) ??
              householdMove(line, holder.female, locale) ??
              spotAnswer(line, locale) ??
              report?.label ??
              sayMaybe(`partner.event.${line.action}`, locale))
    if (!event) continue
    const order = line.subject?.type === 'subscription' ? line.subject : null
    const fund = order?.fund ?? null
    rows.push({
      id: line.id,
      at: line.occurredAt,
      // « Bulletin signé, VCE 3, part A », « Modification demandée, VCE 3, part A » (D2 PAR-21,
      // corrected in v117), the class from the subject (#204). D2 v118 draws the change and the
      // attestation again without the fund: the request's line before them names it.
      label:
        fund && !terms && !attestedAgain
          ? `${event}, ${
              order?.shareClass?.code
                ? say('partner.share_class', locale, {
                    fund: fund.shortName ?? fund.name,
                    code: order.shareClass.code,
                  })
                : (fund.shortName ?? fund.name)
            }`
          : event,
      by: line.actorName,
      forName: line.onBehalfOfHolderId === holder.id ? (line.onBehalfOfName ?? holder.name) : null,
      href: asked && order ? `/souscriptions/${encodeURIComponent(order.id)}` : null,
      ...(report?.detail ? { detail: report.detail } : {}),
      ...(report && line.action === REPORT.reported ? { byInLabel: true } : {}),
    })
  }
  // A client's confirmation writes one line per block: the same words, by the same person, in
  // the same minute, are one event (#709, « Données confirmées par le client » three times).
  return rows.filter((row, i) => {
    const before = rows[i - 1]
    return !(
      before &&
      before.label === row.label &&
      before.by === row.by &&
      before.forName === row.forName &&
      before.href === row.href &&
      before.detail === row.detail &&
      !row.reference &&
      before.at.slice(0, 16) === row.at.slice(0, 16)
    )
  })
}

type RedemptionSubject = Extract<HolderLine['subject'], { type: 'redemption_request' }>

/** The statuses whose request PAR-21 draws a card for (`redemption-overview`). */
const CARD = ['draft', 'awaiting_confirmation', 'requested', 'centralised']
/** The lines the fund's run writes: 1vest's middle office did them (D2 v180 4). */
const RUN = [
  'redemption.centralised',
  'redemption.executed',
  'redemption.partly_executed',
  'redemption.not_executed',
]

/**
 * A line of a request the firm prepared (D2 v180 PAR-21 « Activité », states 4 and 5): the step,
 * the fund and class, an execution's units and amount from the notice, then its reference. « la
 * cliente » follows her title, a company reads « le représentant légal ». Null for a line the
 * board draws none for.
 */
function redemptionRow(
  line: HolderLine,
  r: RedemptionSubject,
  holder: { id: string; name: string; female?: boolean; company?: boolean },
  locale: Locale,
): EventRow | null {
  const who = holder.company ? '.co' : holder.female ? '.f' : ''
  const withdrawn =
    line.action === 'redemption.cancelled' &&
    (line.before as { status?: string } | null)?.status === 'draft'
  const key: MessageKey | null = withdrawn
    ? 'partner.ra.withdrawn'
    : line.action === 'redemption.drafted'
      ? 'partner.ra.drafted'
      : line.action === 'redemption.prepared' ||
          line.action === 'redemption.confirmed' ||
          line.action === 'redemption.cancelled'
        ? (`partner.ra.${line.action.slice('redemption.'.length)}${who}` as MessageKey)
        : RUN.includes(line.action)
          ? (`partner.ra.${line.action.slice('redemption.'.length)}` as MessageKey)
          : null
  if (!key) return null
  const event = say(key, locale)
  const fund = say('partner.share_class', locale, {
    fund: r.fund.shortName ?? r.fund.name,
    code: r.shareClass.code,
  })
  const after = (line.after ?? {}) as { servedScaled?: number | null; paidAmount?: number | null }
  const decimals = r.shareClass.unitDecimals
  const parts = (scaled: number) =>
    say(scaled === 10 ** decimals ? 'partner.rq.units.one' : 'partner.rq.units', locale, {
      units: unitsText(scaled, decimals, locale),
    })
  const served =
    (line.action === 'redemption.executed' || line.action === 'redemption.partly_executed') &&
    typeof after.servedScaled === 'number' &&
    typeof after.paidAmount === 'number'
      ? { units: parts(after.servedScaled), amount: money(after.paidAmount, locale) }
      : null
  // « 40 parts sur 50 » for a request in units; one by amount says what it got.
  const partly =
    served && line.action === 'redemption.partly_executed' && r.kind === 'units' && r.unitsScaled
  const label = !served
    ? say('partner.ra.line', locale, { event, line: fund })
    : partly
      ? say('partner.ra.served.partly', locale, {
          event,
          line: fund,
          ...served,
          asked: unitsText(r.unitsScaled ?? 0, decimals, locale),
        })
      : say('partner.ra.served', locale, { event, line: fund, ...served })
  const staff = RUN.includes(line.action) || line.actorSide === 'staff'
  return {
    id: line.id,
    at: line.occurredAt,
    label,
    by: staff ? say('partner.ra.staff', locale) : line.actorName,
    // The firm acted for its client: drafted, sent, withdrawn (D2 v180 5).
    forName: line.actorSide === 'partner' ? holder.name : null,
    href: null,
    // « Rachat préparé » carries none: a draft is numbered when it is sent (D2 v182). Once ended,
    // the reference opens the request's read-only panel over the tab (`PAR-21-rachat-fin`).
    reference:
      r.reference && line.action !== 'redemption.drafted'
        ? {
            text: r.reference,
            href: CARD.includes(r.status)
              ? `/clients/${encodeURIComponent(holder.id)}#rachat-${r.id}`
              : endedHref(r.id),
            panel: !CARD.includes(r.status),
          }
        : undefined,
  }
}

/**
 * The firm's answer to 1vest's « Contrôler par sondage » on the client's household (D2 v194
 * 9 c, v195 9 c bis), the request's arrival and its check closed unanswered (v198 15 a, 16); null
 * for any other line.
 */
const REPORT = {
  reported: 'company_file.section_reported',
  confirmed: 'company_file.section_confirmed',
  answered: 'company_file.report_answered',
  resent: 'company_file.report_resent',
  transmitted: 'company_file.report_transmitted',
} as const
const SECTIONS: string[] = ['identity', 'ownership', 'people', 'tax', 'funds_and_account']
/** A firm's write in a section of a company's file (`core`'s `BLOCK_SECTION`, `ACTION_CARD`). */
const BLOCK_SECTION: Readonly<Record<string, string>> = {
  identity: 'identity',
  beneficial_owners: 'ownership',
  tax_residence: 'tax',
  bank_details: 'funds_and_account',
  wealth_and_source_of_funds: 'funds_and_account',
}
/** 1vest's answer to a value passed on (INV-62's, `core`'s `REGISTRY_*`): it closes the report. */
const REGISTRY_ANSWERS = ['entity_file.registry_retained', 'entity_file.registry_line_corrected']
const ACTION_SECTION: Readonly<Record<string, string>> = {
  'file.link_added': 'ownership',
  'file.link_client_corrected': 'ownership',
  'file.other_means_control_added': 'ownership',
  'entity_file.signature_rule_saved': 'ownership',
  'entity_file.person_added': 'people',
  'entity_file.person_removed': 'people',
  'entity_file.person_card_saved': 'people',
  'entity_file.funds_account_saved': 'funds_and_account',
}

/** INV-62's answers a passing to 1vest gets (D2 v219 4), each closing the report but a piece asked. */
const REGISTRY_WORDS: Readonly<Record<string, MessageKey>> = {
  'entity_file.registry_retained': 'partner.cr.event.registry.retained',
  'entity_file.registry_piece_requested': 'partner.cr.event.registry.piece',
}
/** The field a firm's write names in the meta (D2 v219 4), by its block. */
const WRITTEN_FIELD: Readonly<Record<string, MessageKey>> = {
  wealth_and_source_of_funds: 'inv.cf.row.origin',
  bank_details: 'inv.cf.row.account',
}

const afterOf = (l: HolderLine) => (l.after ?? {}) as Record<string, unknown>
const sectionOf = (l: HolderLine) => String(afterOf(l).section ?? '')
const isSection = (v: unknown): v is CompanyReviewSection =>
  typeof v === 'string' && SECTIONS.includes(v)
/** « Origine des fonds et compte », in quotes: the block is always named (D2 v219 4). */
const quoted = (section: CompanyReviewSection, locale: Locale) =>
  say('partner.cr.event.block', locale, { block: sectionTitle(section, locale) })

/**
 * An answer kept until « Renvoyer » that another took the place of before it left: the firm's
 * edit (« Modifier la réponse »). One a correction withdrew stays told, the correction after it
 * (D2 v220 1 b: « the history keeps that person's answer, then « [bloc] » corrigé »).
 */
function answerReplaced(line: HolderLine, lines: HolderLine[]) {
  const section = sectionOf(line)
  const after = (l: HolderLine) => l.occurredAt > line.occurredAt
  const resend = lines
    .filter((l) => {
      const sent = afterOf(l).sections
      return (
        l.action === REPORT.resent && after(l) && (!Array.isArray(sent) || sent.includes(section))
      )
    })
    .sort((a, b) => a.occurredAt.localeCompare(b.occurredAt))[0]
  const before = (l: HolderLine) => !resend || l.occurredAt < resend.occurredAt
  return lines.some(
    (l) => after(l) && before(l) && l.action === REPORT.answered && sectionOf(l) === section,
  )
}

/**
 * A company file's report and its answer (D2 v219 4, replacing v212 3 c): « « [bloc] » confirmé »,
 * « Erreur signalée par … », « « [bloc] » corrigé » (the field in the meta), « « [bloc] » : réponse
 * sans correction », « Signalement transmis à 1vest », « Renvoyé à … » (what left in the meta),
 * 1vest's check, « Extrait du registre déposé ». A firm's write is « … corrigé » only while a
 * report of its section is open.
 */
function companyReportEvent(
  line: HolderLine,
  lines: HolderLine[],
  locale: Locale,
): { label: string; detail: string | null } | null {
  const section = sectionOf(line)
  const reports = lines.filter((l) => l.action === REPORT.reported)
  // The report of that section this line answers: the last before it.
  const reportOf = (s: string) =>
    reports
      .filter((l) => l.occurredAt < line.occurredAt && sectionOf(l) === s)
      .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt))[0]
  switch (line.action) {
    case REPORT.reported:
      return {
        label: say('partner.cr.event.reported', locale, { name: line.actorName ?? '' }),
        detail: isSection(section) ? quoted(section, locale) : null,
      }
    case REPORT.confirmed:
      return isSection(section)
        ? {
            label: say('partner.cr.event.confirmed', locale, {
              block: sectionTitle(section, locale),
            }),
            detail: null,
          }
        : null
    case REPORT.answered:
      // Only the answer that leaves is told: one edited since, or withdrawn by a correction, is
      // not (D2 v219 4, one wording of what left).
      return isSection(section) && !answerReplaced(line, lines)
        ? {
            label: say('partner.cr.event.answered', locale, {
              block: sectionTitle(section, locale),
            }),
            detail: null,
          }
        : null
    case REPORT.transmitted: {
      const field = String(afterOf(reportOf(section) ?? line).field ?? '')
      return {
        label: t('partner.cr.event.transmitted', locale),
        detail: isSection(section)
          ? [quoted(section, locale), ...(field ? [fieldLabel(field, section, locale)] : [])].join(
              ' · ',
            )
          : null,
      }
    }
    case REPORT.resent: {
      const by = reports
        .filter((l) => l.occurredAt < line.occurredAt)
        .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt))[0]?.actorName
      const sent = afterOf(line).sections
      const answered = afterOf(line).answered
      const all = Array.isArray(sent) ? sent.length : 0
      // A line written before the answers were counted names no count.
      const answers = Array.isArray(answered) ? answered.length : null
      const words = answers === null ? '' : resentWords(all - answers, answers, locale)
      return {
        label: by
          ? say('partner.cr.event.resent', locale, { name: by })
          : t('partner.cr.event.resent.anonymous', locale),
        detail: words || null,
      }
    }
  }
  const words = REGISTRY_WORDS[line.action]
  if (words) {
    // 1vest's check of a value passed on: on a company's file, its report's block named.
    const passed = lines.find(
      (l) =>
        l.action === REPORT.transmitted &&
        String(afterOf(l).reportId ?? '') === String(afterOf(line).reportId ?? ''),
    )
    const of = passed ? sectionOf(passed) : ''
    return passed
      ? { label: t(words, locale), detail: isSection(of) ? quoted(of, locale) : null }
      : null
  }
  const kind = String(afterOf(line).kind ?? '')
  // A new register extract the firm dropped (D2 v219 4).
  if (line.action === 'file.block_saved' && kind === 'identity' && afterOf(line).extract === true)
    return { label: t('partner.cr.event.extract', locale), detail: null }
  const written =
    line.action === 'file.block_saved' ? BLOCK_SECTION[kind] : ACTION_SECTION[line.action]
  if (!written || !isSection(written)) return null
  const ofSection = (l: HolderLine) => sectionOf(l) === written
  // Its passings to 1vest, whose answer closes the report as « Renvoyer » does.
  const passed = new Set(
    lines
      .filter((l) => l.action === REPORT.transmitted && ofSection(l))
      .map((l) => String(afterOf(l).reportId ?? '')),
  )
  // « Renvoyer » sends the sections it names back (`after.sections`), no other.
  const resends = (l: HolderLine) => {
    const sent = afterOf(l).sections
    return l.action === REPORT.resent && (!Array.isArray(sent) || sent.includes(written))
  }
  const closes = (l: HolderLine) =>
    resends(l) ||
    l.action === 'file.approved' ||
    (REGISTRY_ANSWERS.includes(l.action) && passed.has(String(afterOf(l).reportId ?? '')))
  // The last report of that section, not sent back, answered by 1vest or approved since.
  const open = reports
    .filter((l) => l.occurredAt < line.occurredAt && ofSection(l))
    .some(
      (r) =>
        !lines.some(
          (l) => closes(l) && l.occurredAt > r.occurredAt && l.occurredAt < line.occurredAt,
        ),
    )
  if (!open) return null
  // The block saved, or the company step's account (`entity_file.funds_account_saved`, `after.kind`).
  const field = WRITTEN_FIELD[kind]
  return {
    label: say('partner.cr.event.corrected', locale, { block: sectionTitle(written, locale) }),
    // « Compte de la société » for an IBAN; « Origine des fonds » for its origin.
    detail: field ? t(field, locale) : null,
  }
}

function spotAnswer(line: HolderLine, locale: Locale) {
  // 1vest's request reaching the firm, and its check closed with no answer (D2 v198 15 a, 16).
  if (line.action === 'spot_check.sent') return t('partner.spot.event.requested', locale)
  if (line.action === 'spot_check.closed') return t('partner.spot.event.closed', locale)
  if (line.action !== 'spot_check.answered') return null
  const kind = (line.after as { kind?: string } | null)?.kind
  return t(
    kind === 'message'
      ? 'partner.spot.event.message'
      : kind === 'document'
        ? 'partner.spot.event.document'
        : 'partner.spot.event.report',
    locale,
  )
}

/**
 * Her consent to show the firm what she subscribed alone, or its withdrawal (D2 v133: the tab
 * « Activité » records both); null for any other line.
 */
function consent(action: string, female: boolean | undefined, locale: Locale) {
  const which =
    action === 'holder.direct_orders_shown'
      ? 'shown'
      : action === 'holder.direct_orders_hidden'
        ? 'hidden'
        : null
  if (!which) return null
  return t(`partner.direct.event.${which}${female ? '' : '.m'}` as MessageKey, locale)
}

/** « Rattachée au foyer Lescure », « Sorti du foyer Santerre » (D2 v150 state 6). */
function householdMove(line: HolderLine, female: boolean | undefined, locale: Locale) {
  const which =
    line.action === 'holder.household_joined'
      ? 'joined'
      : line.action === 'holder.household_left'
        ? 'left'
        : null
  if (!which) return null
  const after = (line.after ?? {}) as {
    name?: string | null
    contact?: string | null
    personName?: string
    female?: boolean
  }
  const household = after.name
    ? locale === 'fr'
      ? after.name.charAt(0).toLocaleLowerCase('fr') + after.name.slice(1)
      : after.name
    : say('partner.household.in.of', locale, { name: after.contact ?? '' })
  // On the file of a client of the household joined: who joined it (D2 v150 state 6).
  if (which === 'joined' && after.personName)
    return say(`partner.event.household.joined.other.${after.female ? 'f' : 'm'}`, locale, {
      name: after.personName,
      household,
    })
  return say(`partner.event.household.${which}.${female ? 'f' : 'm'}`, locale, { household })
}

/** « Frais d'entrée passés… » inside a sentence. */
const lower = (text: string) => text.charAt(0).toLocaleLowerCase() + text.slice(1)

// No fee is 0 % (`core` stores none for 0 %).
const bp = (value: unknown, locale: Locale) =>
  formatPercent(((value as number | null) ?? 0) / 100, { locale, decimals: 2 })

/**
 * A filling that changed the amount or the entry fee of an order already set (D2 v116, PAR-21
 * state 5): « Frais d'entrée passés de 2,50 % à 2,00 % ». A fee removed passes to 0 %. Null for
 * any other line, and for a first amount, or a first fee written with it, which the line
 * « Souscription modifiée » tells. A fee written alone where there was none reads as a change
 * (« de 0,00 % à … »), as `core` counts it (#232): its line does not say whether the order had
 * an amount, and the portal's own forms always write the amount with the fee.
 */
export function changedTerms(line: TimelineLine, locale: Locale): string | null {
  if (line.action !== 'subscription.filled') return null
  // No fee is 0 % (`core` stores none for 0 %): a fee set on an order whose amount was set is a
  // change, a fee of 0 cleared is none. A filling of the fee alone (its line holds no amount)
  // changes an order already made, as `core` counts it (#232).
  const known = (key: 'amount' | 'entryFeeBp') =>
    typeof line.before?.[key] === 'number' ||
    (key === 'entryFeeBp' &&
      line.before !== null &&
      key in line.before &&
      (typeof line.before.amount === 'number' || !('amount' in line.before)))
  const value = (side: Record<string, unknown> | null, key: 'amount' | 'entryFeeBp') =>
    key === 'entryFeeBp' ? ((side?.[key] as number | null) ?? 0) : side?.[key]
  const moved = (key: 'amount' | 'entryFeeBp') =>
    known(key) &&
    line.after !== null &&
    key in line.after &&
    value(line.after, key) !== value(line.before, key)
  const parts: string[] = []
  if (moved('amount')) {
    parts.push(
      say('partner.client.activity.amount_changed', locale, {
        from: money(line.before?.amount as number, locale, 0),
        to: money(line.after?.amount as number, locale, 0),
      }),
    )
  }
  if (moved('entryFeeBp')) {
    parts.push(
      say('partner.client.activity.fee_changed', locale, {
        from: bp(line.before?.entryFeeBp, locale),
        to: bp(line.after?.entryFeeBp, locale),
      }),
    )
  }
  return parts.length > 0 ? parts.join(', ') : null
}

/** A line of the order that moved its status (`core` writes the status before and after). */
const movesStatus = (l: TimelineLine) =>
  l.action.startsWith('subscription.') &&
  typeof l.after?.status === 'string' &&
  l.after.status !== l.before?.status

/** A line that answers a change asked: the amount or the fee changed, or the order moved on. */
const answers = (l: TimelineLine) => movesStatus(l) || changedTerms(l, 'fr') !== null

/**
 * The change the client asked before signing (INV-52, `subscription.ask_change`), while the order
 * waits on the adviser for it: their message (the line's reason, shared with the adviser), who
 * sent it and when. Null once the adviser answered it (D2 v116, PAR-32 state 5): by changing the
 * amount or the fee, or by anything that moved the order on since (attested again, sent back,
 * taken over by the middle office, completed again).
 */
export function changeAsked(
  status: string,
  lines: TimelineLine[],
): { reason: string; by: string | null; at: string } | null {
  if (status !== 'awaiting_adviser') return null
  const newest = lines
    .filter((l) => l.action === 'subscription.ask_change' || answers(l))
    .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt))[0]
  if (newest?.action !== 'subscription.ask_change' || !newest.reason) return null
  return { reason: newest.reason, by: newest.actorName, at: newest.occurredAt }
}

export type ChangeHandled = {
  reason: string
  by: string | null
  at: string
  /** The adviser's answer without a change (`send_back`'s reason), shown in the thread. */
  answer: { text: string; by: string | null; at: string } | null
  /** Who closed the request and when, what was done, and whether the order went back to the client. */
  closedAt: string
  closedBy: string | null
  done: string[]
  back: boolean
}

/**
 * The newest change the client asked, once answered (D2 v118, PAR-33 state 11): the thread stays
 * readable on the order, « Traitée », with what was done: the amount or fee changed, attested
 * again, or answered without a change; and whether the order went back to the client. Null while
 * it is open, or when none was asked.
 */
export function changeHandled(lines: TimelineLine[], locale: Locale): ChangeHandled | null {
  const sorted = [...lines].sort((a, b) => a.occurredAt.localeCompare(b.occurredAt))
  const ask = sorted.filter((l) => l.action === 'subscription.ask_change' && l.reason).at(-1)
  if (!ask?.reason) return null
  const after = sorted.filter((l) => l.occurredAt > ask.occurredAt)
  const done: string[] = []
  let closer: TimelineLine | undefined
  let answer: ChangeHandled['answer'] = null
  for (const l of after) {
    const terms = changedTerms(l, locale)
    if (terms) done.push(lower(terms))
    if (!movesStatus(l)) continue
    closer = l
    if (l.action === 'subscription.attest') {
      done.push(say('partner.change.done.attested', locale))
    } else if (l.action === 'subscription.send_back' && l.reason) {
      answer = { text: l.reason, by: l.actorName, at: l.occurredAt }
      if (done.length === 0) done.push(say('partner.change.done.answered', locale))
    }
    break
  }
  // Changed, not yet attested again: the request is answered by the change itself.
  const last = closer ?? after.filter((l) => changedTerms(l, locale)).at(-1)
  if (!last) return null
  const status = closer?.after?.status
  // An order cancelled or refused meanwhile: nobody handled the request, and D2 draws no thread.
  if (status === 'cancelled' || status === 'rejected') return null
  return {
    reason: ask.reason,
    by: ask.actorName,
    at: ask.occurredAt,
    answer,
    closedAt: last.occurredAt,
    closedBy: last.actorName,
    done,
    back: status === 'awaiting_signature' || status === 'awaiting_investor',
  }
}
