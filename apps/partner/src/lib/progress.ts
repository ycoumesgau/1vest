import { type Locale, type MessageKey, t } from '@1vest/i18n'
import { Badge, type TimelineStep } from '@1vest/ui'
import { type ComponentProps, createElement, type ReactNode } from 'react'
import type { Request, Subscription, TimelineLine } from './core'
import { filledForClient, sentAfter } from './fill'
import { clock, day, say } from './format'

/** The statuses at or past a step of the order, in `core`'s order (advised channel). */
const REVIEWED = ['under_review', 'info_requested', 'approved', 'funded', 'units_issued']
const APPROVED = ['approved', 'funded', 'units_issued']
const FUNDED = ['funded', 'units_issued']
/** The statuses before the client confirmed their file and the order (`complete`). */
const BEFORE_CONFIRMED = ['draft', 'awaiting_investor']

/** « 24/11/2026, 16:05 ». */
const at = (iso: string, locale: Locale) => `${day(iso, locale)}, ${clock(iso, locale)}`

/**
 * « Avancement » (PAR-33): the steps of an advised order, each done one with who did it and
 * when, from the order's timeline. A request opened puts « Élément demandé » as the current step;
 * a change the client asked (INV-52, D2 v116 PAR-33 state 8), « Modification demandée par la
 * cliente » before the attestation to do again; a refusal or a cancellation ends the list. A form
 * signed on paper filed and waiting (D2 PAR-33 · États state 4, PAR-33-papier state 8) takes the
 * place of the signature: « Bulletin signé sur papier déposé », then « Signature papier à
 * enregistrer », the middle office's.
 */
export function progress(
  status: string,
  lines: TimelineLine[],
  open: Request | undefined,
  female: boolean,
  locale: Locale,
  change?: { at: string; by: string } | null,
  company = false,
  paper: Subscription['paperSignature'] = null,
  tax: { discuss: boolean } | null = null,
): TimelineStep[] {
  const f = female ? '.f' : ''
  const first = (...actions: string[]) =>
    lines
      .filter((l) => actions.includes(l.action))
      .sort((a, b) => a.occurredAt.localeCompare(b.occurredAt))[0]
  const by = (line: TimelineLine | undefined) =>
    line
      ? say(
          (line.onBehalfOfHolderId
            ? `partner.track.step.by.on_behalf${f}`
            : 'partner.track.step.by') as MessageKey,
          locale,
          {
            name: line.actorName ?? t('partner.track.thread.onevest', locale),
            when: at(line.occurredAt, locale),
          },
        )
      : undefined
  const created = first('subscription.created')
  // D2 PAR-33 states 8 and 10: « préparée et envoyée », who prepared it, dated by the send.
  const handed = first('subscription.send_to_client')
  // The client's confirmation (`complete`): the newest, as an order sent back is confirmed again.
  // Only the client's own: a completion on their behalf confirms nothing of theirs.
  const newest = lines
    .filter((l) => l.action === 'subscription.complete' && !l.onBehalfOfHolderId)
    .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt))[0]
  // A confirmation followed by a send back no longer stands, whatever the order became since.
  const confirmed = lines.some(
    (l) => l.action === 'subscription.send_back' && newest && l.occurredAt > newest.occurredAt,
  )
    ? undefined
    : newest
  // Drawn only after the send (D2 PAR-33 state 10), dated by it.
  const filledLine = filledForClient(lines)
  const sent = filledLine ? sentAfter(lines, filledLine) : undefined
  // The newest attestation: an order attested again after a change says when it was.
  const attested = lines
    .filter((l) => l.action === 'subscription.attest')
    .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt))[0]
  const signed = first('subscription.signed', 'subscription.sign', 'subscription.signed_offline')
  // The filing that waits: the newest line of it (an order filed again after a void).
  const filed = lines
    .filter((l) => l.action === 'subscription.paper_form_filed')
    .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt))[0]
  // The order left the draft: sent to the client, or attested from the draft (6.1), which hands
  // it to the client's signature. A draft cancelled was never sent.
  const leftLine = handed ?? first('subscription.attest')
  const left = Boolean(leftLine) || !['draft', 'cancelled'].includes(status)
  const leftAt = leftLine?.occurredAt
  // An attestation followed by a change asked or a send back no longer stands, whatever the
  // order became since; at those statuses it is the step to do again.
  const attestAgain =
    status === 'awaiting_adviser' ||
    BEFORE_CONFIRMED.includes(status) ||
    lines.some(
      (l) =>
        ['subscription.send_back', 'subscription.ask_change'].includes(l.action) &&
        attested !== undefined &&
        l.occurredAt > attested.occurredAt,
    )
  // D2 v211 PAR-31-revue 7: the tax regime the client still has to choose, flagged when the
  // adviser asked to discuss it first; once chosen, a line of the history.
  const taxChosen = tax
    ? lines
        .filter(
          (l) =>
            l.action === 'subscription.filled' &&
            typeof l.after?.answers === 'object' &&
            l.after.answers !== null &&
            'taxRegime' in l.after.answers,
        )
        .sort((a, b) => a.occurredAt.localeCompare(b.occurredAt))[0]
    : undefined
  const leftList = (rest?: string): ReactNode =>
    createElement(
      'ul',
      { className: 'par-track__left' },
      createElement(
        'li',
        { key: 'tax' },
        createElement('span', { className: 'iv-t-footnote' }, t('partner.track.left.tax', locale)),
        tax?.discuss
          ? createElement(
              Badge,
              // The text goes as createElement's child; the props' type asks for it all the same.
              { tone: 'warning' } as ComponentProps<typeof Badge>,
              t('partner.track.left.tax.discuss', locale),
            )
          : null,
      ),
      rest ? createElement('li', { key: 'rest', className: 'iv-t-footnote' }, rest) : null,
    )
  const clientLeft = Boolean(tax) && !taxChosen
  const chosenStep = taxChosen
    ? [
        {
          label: t(`partner.track.step.tax_chosen${f}` as MessageKey, locale),
          done: true,
          meta: by(taxChosen),
        },
      ]
    : []
  const steps: { label: string; done: boolean; meta?: string; extra?: ReactNode }[] = [
    {
      // A draft cancelled was prepared, never sent: it says so (the label before D2 state 8).
      label: t(
        left || status !== 'cancelled'
          ? 'partner.track.step.prepared'
          : 'partner.track.step.drafted',
        locale,
      ),
      done: Boolean(created) && (left || status === 'cancelled'),
      meta:
        created && (left || status === 'cancelled')
          ? by({ ...created, occurredAt: leftAt ?? created.occurredAt })
          : undefined,
    },
    // D2 PAR-33 state 10: the origin of the funds filled for the client, then the client's own
    // journey under way, until they finish it.
    ...(status === 'awaiting_investor' && filledLine && sent
      ? [
          {
            label: t(`partner.track.step.filled${f}` as MessageKey, locale),
            done: true,
            // Who filled, for whom, from the filling; when, from the send.
            meta: by({ ...filledLine, occurredAt: sent.occurredAt } as TimelineLine),
          },
          ...chosenStep,
          {
            label: t(`partner.track.step.client_journey${f}` as MessageKey, locale),
            done: false,
            ...(clientLeft
              ? {
                  meta: t('partner.track.left', locale),
                  extra: leftList(t('partner.track.step.client_journey.meta', locale)),
                }
              : { meta: t('partner.track.step.client_journey.meta', locale) }),
          },
        ]
      : [
          // D2 PAR-33 state 8: the client confirmed their file and the order. Shown while it is
          // ahead, or once a confirmation was written; an order the adviser attested from the
          // draft goes to the signature without one, and says nothing of it.
          // A company's order: D2 PAR-33 states 6 and 7 draw its file confirmed with its
          // signatory's powers, in an order still to confirm (open point 20 (a)).
          ...(!company && (BEFORE_CONFIRMED.includes(status) || confirmed)
            ? [
                ...chosenStep,
                {
                  label: t(`partner.track.step.confirmed${f}` as MessageKey, locale),
                  done: Boolean(confirmed) && !BEFORE_CONFIRMED.includes(status),
                  ...(BEFORE_CONFIRMED.includes(status)
                    ? clientLeft && status === 'awaiting_investor'
                      ? { meta: t('partner.track.left', locale), extra: leftList() }
                      : {}
                    : { meta: by(confirmed) }),
                },
              ]
            : chosenStep),
        ]),
    ...(change
      ? [
          {
            label: t(`partner.track.step.change${f}` as MessageKey, locale),
            done: false,
            // The client who asked, and when (D2 v117, PAR-33 state 8).
            meta: say('partner.track.step.by', locale, {
              name: change.by,
              when: at(change.at, locale),
            }),
          },
        ]
      : []),
    {
      label: t('partner.track.step.attested', locale),
      // At `awaiting_adviser` the attestation is always the step to do: after the client's
      // part, or again after a change they asked (INV-52).
      // Before the client's confirmation too: an order sent back to the client after a change
      // is attested again once they confirmed it.
      done: Boolean(attested) && !attestAgain,
      // Who attested and when, only on a step done: the step to do again says nothing old.
      meta: attestAgain ? undefined : by(attested),
    },
    ...(paper && !signed
      ? [
          {
            label: t(
              paper.mandateDocumentId
                ? 'partner.track.step.paper.mandate'
                : 'partner.track.step.paper',
              locale,
            ),
            done: true,
            meta: say('partner.track.step.paper.meta', locale, {
              name: filed?.actorName ?? t('partner.track.thread.you', locale),
              received: day(`${paper.receivedAt}T12:00:00.000Z`, locale),
              when: at(paper.filedAt, locale),
            }),
          },
          {
            label: t('partner.track.step.paper.record', locale),
            done: false,
            meta: t('partner.track.step.paper.record.meta', locale),
          },
        ]
      : [
          {
            // D2 PAR-33 state 7: « Bulletin signé pour la société ».
            label: t(
              company ? 'partner.track.step.signed.company' : 'partner.track.step.signed',
              locale,
            ),
            done: Boolean(signed),
            meta: by(signed),
          },
        ]),
    {
      label: t('partner.track.step.control', locale),
      // Under review, the checks are the step under way; they are done once a request or a
      // decision follows.
      done: REVIEWED.includes(status) && status !== 'under_review',
      meta: signed
        ? say('partner.track.step.control.meta', locale, { when: at(signed.occurredAt, locale) })
        : undefined,
    },
  ]
  const out: TimelineStep[] = []
  let current = false
  for (const step of steps) {
    if (step.done) out.push({ label: step.label, state: 'done', meta: step.meta })
    else if (!current && !['rejected', 'cancelled'].includes(status)) {
      out.push({ label: step.label, state: 'current', meta: step.meta, extra: step.extra })
      current = true
    } else if (!['rejected', 'cancelled'].includes(status)) {
      out.push({ label: step.label, state: 'todo' })
    }
  }
  if (status === 'info_requested' && open) {
    out.push({
      label: t('partner.track.step.requested', locale),
      state: 'current',
      meta: say(
        (open.addresseeRole === 'adviser'
          ? 'partner.track.step.requested.meta.you'
          : `partner.track.step.requested.meta${f}`) as MessageKey,
        locale,
        { subject: open.subject, when: at(open.createdAt, locale) },
      ),
    })
    current = true
  }
  if (status === 'rejected' || status === 'cancelled') {
    const end = first(
      `subscription.${status}`,
      `subscription.${status === 'rejected' ? 'reject' : 'cancel'}`,
    )
    out.push({
      label: t(`partner.track.step.${status}` as MessageKey, locale),
      state: 'refused',
      meta: by(end),
    })
    return out
  }
  const later = [
    { label: t('partner.track.step.approved', locale), done: APPROVED.includes(status) },
    { label: t('partner.track.step.funded', locale), done: FUNDED.includes(status) },
    { label: t('partner.track.step.units', locale), done: status === 'units_issued' },
  ]
  for (const step of later) {
    if (step.done) out.push({ label: step.label, state: 'done' })
    else {
      out.push({ label: step.label, state: current ? 'todo' : 'current' })
      current = true
    }
  }
  return out
}
