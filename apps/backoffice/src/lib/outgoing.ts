import { callCore, caller } from '@1vest/portal/server'
import type { Words } from './formats'
import { quarterOf } from './retro'

/**
 * BO-80 « À envoyer » (D3 v145 `BO-80-a-envoyer`, lot 7, #439): the payments the house sends, as
 * `core` gives them (`GET /v1/backoffice/payments/outgoing`), and how a line reads. A
 * distribution's payment goes to the holder's account, a retrocession statement's to the firm's
 * billing account, taxes included. Sending is simulated.
 */

export type OutgoingObject = 'distribution' | 'retro_statement' | 'refund'

export type Outgoing = {
  id: string
  reference: string
  object: OutgoingObject
  status: 'expected' | 'sent'
  amount: number
  currency: string
  dueDate: string
  sentAt: string | null
  sentBy: { id: string; name: string } | null
  holder: { id: string; name: string } | null
  event: { id: string; kind: string; dueDate: string; example: boolean } | null
  fund: { id: string; name: string; shortName: string | null } | null
  shareClass: { id: string; code: string } | null
  /** A refund's order. */
  subscription: { id: string; reference: string } | null
  firm: { id: string; name: string } | null
  statement: {
    id: string
    number: string
    periodStart: string
    periodEnd: string
    approvedOn: string | null
  } | null
}

/** The objects « Objet » offers today; redemptions (BO-83) join them later. */
export const OBJECTS: readonly OutgoingObject[] = ['distribution', 'retro_statement', 'refund']

/**
 * Every payment of one status, page after page (the list is the house's, a few dozen lines);
 * `null` when `core` refuses the read, so the page says so rather than show an empty list.
 */
export async function outgoingPayments(
  status: 'expected' | 'sent',
  object?: OutgoingObject,
): Promise<Outgoing[] | null> {
  const items: Outgoing[] = []
  let cursor: string | null = null
  for (let i = 0; i < 20; i++) {
    const query: Record<string, string> = { status, limit: '100' }
    if (object) query.object = object
    if (cursor) query.cursor = cursor
    const response = await callCore('backoffice/payments/outgoing', { ...(await caller()), query })
    if (response.status >= 500) throw new Error(`core answered ${response.status}`)
    if (response.status !== 200) return null
    const body = (await response.json()) as { items: Outgoing[]; next: string | null }
    items.push(...body.items)
    cursor = body.next
    if (!cursor) break
  }
  return items
}

/**
 * « Camille Vasseur », « Compte de son dossier »; a firm, « Compte de facturation du cabinet »; a
 * surplus refunded, to the account its transfer came from.
 */
export function payeeOf(p: Outgoing, w: Pick<Words, 'say'>) {
  if (p.object === 'retro_statement')
    return { name: p.firm?.name ?? '', account: w.say('bo.out.account.firm') }
  return {
    name: p.holder?.name ?? '',
    account: w.say(p.object === 'refund' ? 'bo.out.account.payer' : 'bo.out.account.holder'),
  }
}

/**
 * What the payment is for, and where it opens: « Distribution du 04/12/2026 » and its fund and
 * class; « Relevé de rétrocession BRV-2026-T3 », its quarter and, still to send, the day it was
 * approved; « Remboursement du trop-perçu » and its order.
 */
export function objectOf(p: Outgoing, w: Pick<Words, 'say' | 'date'>) {
  if (p.object === 'retro_statement' && p.statement) {
    const quarter = quarterOf(p.statement.periodStart, w)
    return {
      label: w.say('bo.out.object.statement', { number: p.statement.number }),
      sub:
        p.status === 'expected' && p.statement.approvedOn
          ? w.say('bo.out.object.statement.approved', {
              quarter,
              date: w.date(p.statement.approvedOn),
            })
          : quarter,
      href: `/partenaires/retrocessions/${encodeURIComponent(p.statement.id)}`,
    }
  }
  if (p.object === 'refund') {
    // D3 v153 BO-80: the order is the link, under the label, then its fund and class.
    const fund = p.fund
      ? p.shareClass
        ? w.say('bo.out.object.distribution.class', { fund: p.fund.name, code: p.shareClass.code })
        : p.fund.name
      : ''
    return {
      label: w.say('bo.out.object.refund'),
      sub: '',
      href: null,
      order: p.subscription
        ? {
            label: w.say('bo.out.object.refund.order', { reference: p.subscription.reference }),
            href: `/souscriptions/${encodeURIComponent(p.subscription.id)}`,
            rest: fund,
          }
        : null,
    }
  }
  const fund = p.fund?.name ?? ''
  return {
    label: w.say('bo.out.object.distribution', { date: w.date(p.event?.dueDate ?? p.dueDate) }),
    sub: p.shareClass
      ? w.say('bo.out.object.distribution.class', { fund, code: p.shareClass.code })
      : fund,
    href: p.event ? `/operations/echeances/${encodeURIComponent(p.event.id)}` : null,
  }
}

/** « Le 10/11/2026, par Sarah B. » under « Envoyé ». */
export function sentLine(
  p: Outgoing,
  w: Pick<Words, 'say' | 'date'>,
  short: (n: string) => string,
) {
  if (!p.sentAt) return ''
  return p.sentBy
    ? w.say('bo.out.sent.by', { date: w.date(p.sentAt), name: short(p.sentBy.name) })
    : w.say('bo.out.sent.on', { date: w.date(p.sentAt) })
}
