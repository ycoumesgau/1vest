import { t } from '@1vest/i18n'
import type { Erasure } from '@/lib/core'
import type { Texts } from '@/lib/text'
import { AccountErase } from './account-erase'

/** INV-103's « Supprimer mon compte » box, its texts from `core`'s view of the account (#1105). */
export function EraseBox({ erasure, x }: { erasure: Erasure; x: Texts }) {
  const reason =
    erasure.state === 'demo'
      ? x.say('inv.erase.demo')
      : erasure.state === 'linked'
        ? x.say('inv.erase.linked')
        : undefined
  return (
    <AccountErase
      locale={x.l}
      erasable={erasure.state === 'open'}
      texts={{
        title: x.say('inv.erase.title'),
        lead: x.say('inv.erase.lead'),
        button: x.say('inv.erase.button'),
        reason,
        contact: erasure.state === 'linked' ? t('legal.contact', x.l) : undefined,
        contactEnd: x.say('inv.erase.linked.end'),
        dialog: x.say('inv.erase.dialog'),
        erased: x.say('inv.erase.erased'),
        erasedLines: [
          x.say('inv.erase.erased.1'),
          x.say('inv.erase.erased.2'),
          x.say('inv.erase.erased.3'),
        ],
        keptLabel: x.say('inv.erase.kept.label'),
        kept: x.say('inv.erase.kept'),
        final: x.say('inv.erase.final'),
        cancel: x.say('inv.erase.cancel'),
        confirm: x.say('inv.erase.confirm'),
        ordersOne: x.say('inv.erase.orders.one'),
        ordersMany: x.say('inv.erase.orders.many'),
        orders: erasure.orders.map((o) =>
          o.fate === 'kept'
            ? x.say('inv.erase.order.kept', { date: x.day(o.signedAt) })
            : x.say(o.fate === 'held' ? 'inv.erase.order.held' : 'inv.erase.order.cancelled', {
                date: x.day(o.startedAt),
              }),
        ),
        failedTitle: x.say('inv.erase.failed.title'),
        failed: x.say('inv.erase.failed'),
      }}
    />
  )
}
