import type { RedemptionDetail } from '@1vest/portal/redemptions/server'
import {
  ButtonLink,
  DemoTag,
  DocumentRow,
  Icon,
  KeyValue,
  List,
  StatusBanner,
  StatusTimeline,
} from '@1vest/ui'
import NextLink from 'next/link'
import type { ReactNode } from 'react'
import { confirmedBy, ibanText, navMoney, parisToday } from '@/lib/redemption'
import type { Texts } from '@/lib/text'

/**
 * INV-26 once the request has ended (D1 v250 `RachatTermineeEtats`): executed, executed in part,
 * not executed, cancelled. The title, « Les étapes » and « Votre demande » change, « Annuler ma
 * demande » goes; the page keeps its right column. A unit value entered for the demonstration
 * carries « Exemple de démonstration ». Executed, its payment is « Paiement en cours » and its
 * amount « à verser » by the day it is due (the fund's rules, one month after the unit value's
 * date), then « Versé » and « Montant versé » the day BO-80 sent it (D1 v255); the day after
 * that date with nothing sent, « Paiement en retard » and a banner atop the page (D1 v260
 * `RachatPaiementEtats`). Executed in part, the same path (D1 v260 replaces v250's state).
 * Executed, its notice under « Documents de cette demande » (D1 v283, #841).
 */
export function redemptionEnded({
  r,
  x,
  units,
  capBp,
  againHref,
  now,
}: {
  r: RedemptionDetail
  x: Texts
  units: (scaled: number) => string
  /** The class's cap on its net assets, for a request the cap served in part. */
  capBp: number | null
  /** Her position's « Demander un rachat »; null once she holds none of the class. */
  againHref: string | null
  /** Now: a payment past its day, in Paris, is late. */
  now: Date
}) {
  const served = r.servedScaled ?? 0
  const held = r.position.heldScaled
  const byAmount = r.kind === 'amount' && r.amount != null
  const asked = r.unitsScaled ?? 0
  const centralised = x.day(r.dates.centralisation)
  const executedOn = r.executedAt ? x.day(r.executedAt) : centralised
  const navOn = r.execution ? x.day(r.execution.navDate) : ''
  const example = r.execution?.example === true ? <DemoTag locale={x.l} /> : null
  const confirmedAt = r.confirmedAt
  // « …, avec Face ID. » once confirmed with it (D1 v256 #641).
  const face = confirmedBy(r.confirmedWith)
  const received = {
    id: 'received',
    state: 'done' as const,
    label: x.say('inv.rach.step.received'),
    meta: confirmedAt
      ? r.preparedBy
        ? // Once ended, D1 v250 keeps only her confirmation, not who prepared it.
          x.say(`inv.rach.end.step.received${face}` as 'inv.rach.end.step.received', {
            confirmed: x.day(confirmedAt),
            time: x.hour(confirmedAt),
          })
        : x.say(`inv.rach.step.received.own${face}` as 'inv.rach.step.received.own', {
            confirmed: x.day(confirmedAt),
            time: x.hour(confirmedAt),
          })
      : x.say('inv.rach.end.step.prepared', {
          name: r.preparedBy?.name ?? '',
          prepared: x.day(r.requestedAt),
        }),
  }
  const central = {
    id: 'central',
    state: 'done' as const,
    label: x.say('inv.rach.end.step.central'),
    meta: x.say('inv.rach.end.step.central.meta', { date: centralised }),
  }
  const askedRow = byAmount
    ? {
        key: 'asked',
        label: x.say('inv.rach.prepared.amount'),
        value: <span className="iv-tnum">{x.money(r.amount ?? 0, r.currency)}</span>,
      }
    : {
        key: 'asked',
        label: x.say('inv.rach.end.asked'),
        value: <span className="iv-tnum">{units(asked)}</span>,
      }
  // Executed, in whole or in part, its payment sent by BO-80 or still to come (D1 v255, v260):
  // « Montant versé » or « à verser », and a fourth step « Versé », « Paiement en cours », or,
  // the day after its deadline with nothing sent, « Paiement en retard ».
  const sent = r.execution?.paidAt ?? null
  const due = r.execution?.paymentBy ?? null
  const late = !sent && due !== null && parisToday(now) > due
  const account = r.account
    ? r.account.iban
      ? ibanText(r.account.iban)
      : x.say('inv.rach.dates.account.end', { end: r.account.ibanEnd })
    : null
  const paid = (partly: boolean) => ({
    key: 'paid',
    label: x.say(sent ? 'inv.rach.end.paid' : 'inv.rach.end.topay'),
    value: (
      <span className="iv-tnum">
        {x.money(r.paidAmount ?? 0, r.currency)}
        {partly && example && <> {example}</>}
        {account && (sent || due) && (
          <span className="iv-mark">
            {/* « Sur FR76 … le 20/01/2027 » once sent; « au plus tard le … » before; « prévu au
                plus tard le … » once late. */}
            {x.say(
              sent
                ? 'inv.rach.end.paid.sent'
                : late
                  ? 'inv.rach.end.paid.late'
                  : 'inv.rach.end.paid.on',
              { account, date: x.day(sent ?? due ?? '') },
            )}
          </span>
        )}
      </span>
    ),
  })
  const payment = sent
    ? [
        {
          id: 'paid',
          state: 'done' as const,
          label: x.say('inv.rach.end.step.paid'),
          meta: x.say('inv.rach.end.step.paid.meta', { date: x.day(sent) }),
        },
      ]
    : due
      ? [
          {
            id: 'paid',
            state: 'current' as const,
            label: x.say(late ? 'inv.rach.end.step.late' : 'inv.rach.end.step.paying'),
            meta: x.say(late ? 'inv.rach.end.step.late.meta' : 'inv.rach.end.step.paying.meta', {
              date: x.day(due),
            }),
          },
        ]
      : []
  const banner =
    late && due ? (
      <StatusBanner tone="warning" wide title={x.say('inv.rach.end.late.title')} locale={x.l}>
        {x.say('inv.rach.end.late', { date: x.day(due) })}
        {/* « écrivez-nous »: « Aide et contact » (INV-105, D1 v260). */}
        <a className="iv-link" href="/profil/aide">
          {x.say('inv.rach.know.write')}
        </a>
        {x.say('inv.rach.end.late.after')}
      </StatusBanner>
    ) : null
  const left = {
    key: 'left',
    label: x.say('inv.rach.end.left'),
    value: <span className="iv-tnum">{units(held)}</span>,
  }
  const nothingLeft = {
    key: 'left',
    label: x.say('inv.rach.end.left'),
    value: (
      <span className="iv-tnum">{x.say('inv.rach.end.left.none', { units: units(held) })}</span>
    ),
  }
  const box = (rows: Parameters<typeof KeyValue>[0]['items'], after?: ReactNode) => (
    <section className="iv-box inv-rach-box inv-rach-box--16" aria-labelledby="h-dem">
      <h2 className="iv-t-headline" id="h-dem">
        {x.say('inv.rach.ask.title')}
      </h2>
      <KeyValue items={rows} />
      {after}
    </section>
  )
  // « Documents de cette demande » under « Votre demande » once executed, whole or in part: its
  // notice, filed at execution (D1 v283 `RachatPaiementEtats`, #841), as on INV-34.
  const notice = r.notice
  const documents = notice && (
    <section className="inv-stack inv-gap8" aria-labelledby="h-rach-docs">
      <h2 className="iv-t-headline" id="h-rach-docs">
        {x.say('inv.rach.docs.title')}
      </h2>
      <List>
        <DocumentRow
          title={x.say('notice.rach.doc_title', { date: centralised })}
          type="PDF"
          meta={x.say('notice.rach.issued', { date: x.day(notice.issuedAt) })}
          href={`/documents/${notice.id}`}
          linkAs={NextLink}
          locale={x.l}
        />
      </List>
    </section>
  )
  const steps = (list: Parameters<typeof StatusTimeline>[0]['steps']) => (
    <StatusTimeline title={x.say('inv.rach.steps.title')} locale={x.l} steps={list} />
  )
  const again = (key: 'inv.rach.end.again' | 'inv.rach.end.new') =>
    againHref && (
      <p>
        <ButtonLink as={NextLink} href={againHref} variant="secondary">
          {x.say(key)}
        </ButtonLink>
      </p>
    )

  if (r.status === 'executed') {
    return {
      banner,
      title: x.say(sent ? 'inv.rach.end.title.paid' : 'inv.rach.end.title.executed'),
      main: (
        <>
          {steps([
            received,
            central,
            {
              id: 'executed',
              state: 'done',
              label: x.say('inv.rach.step.executed'),
              meta: x.say('inv.rach.end.step.executed.meta', { date: executedOn, nav: navOn }),
            },
            ...payment,
          ])}
          {box([
            {
              key: 'served',
              label: x.say('inv.rach.end.served'),
              value: (
                <span className="iv-tnum">
                  {x.say('inv.rach.prepared.units.value', {
                    units: units(served),
                    held: units(held + served),
                  })}
                </span>
              ),
            },
            ...(r.execution?.navValue
              ? [
                  {
                    key: 'nav',
                    label: x.say('inv.rach.end.nav'),
                    value: (
                      <span className="iv-tnum">
                        {x.say('inv.rach.end.nav.value', {
                          nav: navMoney(r.execution.navValue, r.currency, x),
                          date: navOn,
                        })}
                        {example && <> {example}</>}
                      </span>
                    ),
                  },
                ]
              : []),
            paid(false),
            left,
          ])}
          {documents}
        </>
      ),
    }
  }

  if (r.status === 'partly_executed') {
    const capped = r.outcome?.reason === 'cap'
    const unserved = byAmount ? null : Math.max(asked - served, 0)
    return {
      banner,
      title: x.say(sent ? 'inv.rach.end.title.partly.paid' : 'inv.rach.end.title.partly'),
      main: (
        <>
          {steps([
            received,
            central,
            {
              id: 'executed',
              state: 'done',
              label: x.say('inv.rach.end.step.partly'),
              meta: x.say('inv.rach.end.step.executed.meta', { date: executedOn, nav: navOn }),
            },
            ...payment,
          ])}
          {box(
            [
              askedRow,
              {
                key: 'served',
                label: x.say('inv.rach.end.served'),
                value: (
                  <span className="iv-tnum">
                    {byAmount
                      ? units(served)
                      : x.say('inv.rach.end.served.of', {
                          units: units(served),
                          asked: units(asked),
                        })}
                    <span className="iv-mark">
                      <Icon name="info" />
                      {capped
                        ? capBp != null
                          ? x.say('inv.rach.end.cap', { cap: x.rate(capBp) })
                          : x.say('inv.rach.end.cap.plain')
                        : x.say('inv.rach.end.units')}
                    </span>
                  </span>
                ),
              },
              paid(true),
              left,
            ],
            <>
              <p className="iv-t-subhead">
                {unserved
                  ? x.say(
                      unserved === 10 ** r.shareClass.unitDecimals
                        ? 'inv.rach.end.unserved.one'
                        : 'inv.rach.end.unserved',
                      {
                        units: units(unserved),
                      },
                    )
                  : x.say('inv.rach.end.unserved.amount')}
              </p>
              {again('inv.rach.end.again')}
            </>,
          )}
          {documents}
        </>
      ),
    }
  }

  if (r.status === 'not_executed') {
    const capped = r.outcome?.reason === 'cap'
    return {
      banner: null,
      title: x.say('inv.rach.end.title.not'),
      main: (
        <>
          {steps([
            received,
            {
              id: 'not',
              state: 'refused',
              label: x.say('inv.rach.end.step.not'),
              meta: x.say('inv.rach.end.step.not.meta', { date: centralised }),
            },
          ])}
          {box(
            [
              byAmount
                ? askedRow
                : {
                    key: 'asked',
                    label: x.say('inv.rach.end.asked'),
                    value: (
                      <span className="iv-tnum">
                        {x.say('inv.rach.end.asked.of', { units: units(asked), held: units(held) })}
                      </span>
                    ),
                  },
              {
                key: 'reason',
                label: x.say('inv.rach.end.reason'),
                value: capped
                  ? capBp != null
                    ? x.say('inv.rach.end.reason.cap', { cap: x.rate(capBp) })
                    : x.say('inv.rach.end.reason.cap.plain')
                  : x.say('inv.rach.end.reason.units'),
              },
              nothingLeft,
            ],
            <p className="iv-t-subhead">
              {x.say('inv.rach.end.motif')}
              {/* « écrivez-nous »: « Aide et contact » (INV-105, D1 v250). */}
              <a className="iv-link" href="/profil/aide">
                {x.say('inv.rach.know.write')}
              </a>
              {x.say('inv.rach.end.motif.after')}
            </p>,
          )}
        </>
      ),
    }
  }

  // Cancelled by her, before the centralisation (only she cancels a request once sent).
  const cancelledAt = r.cancelledAt ?? r.requestedAt
  return {
    banner: null,
    title: x.say('inv.rach.end.title.cancelled'),
    main: (
      <>
        {steps([
          received,
          {
            id: 'cancelled',
            state: 'refused',
            label: x.say('inv.rach.end.step.cancelled'),
            meta: x.say('inv.rach.end.step.cancelled.meta', {
              date: x.day(cancelledAt),
              time: x.hour(cancelledAt),
            }),
          },
        ])}
        {box(
          [
            byAmount
              ? askedRow
              : {
                  key: 'asked',
                  label: x.say('inv.rach.end.asked'),
                  value: (
                    <span className="iv-tnum">
                      {x.say('inv.rach.end.asked.of', { units: units(asked), held: units(held) })}
                    </span>
                  ),
                },
            nothingLeft,
          ],
          again('inv.rach.end.new'),
        )}
      </>
    ),
  }
}
