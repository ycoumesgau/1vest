import type { PayeeAccount, RedemptionDates } from '@1vest/portal/redemptions/server'
import type { RedemptionFaceId, Row } from '@/components/redemption-face-id'
import { longDay } from '@/lib/dealing'
import { shortIban } from '@/lib/mask'
import type { Texts } from '@/lib/text'

/**
 * INV-26's sign sheet in the app (D1 v256 `MRachatFaceId`, `MRachatConfirmerFaceId`, #641), as
 * the page's server writes it: the rows around the request's figures, and the states' words.
 * `g` follows the holder's civility (« ne vous a pas reconnue »).
 */
export function redemptionFaceId(
  x: Texts,
  g: 'f' | 'm',
  dates: RedemptionDates,
  account: PayeeAccount,
  before: Row[],
  /** « c•••••@exemple.fr », where the code goes, masked; null when unknown. */
  to: string | null,
): RedemptionFaceId {
  const until = x.day(dates.centralisation)
  const after: Row[] = [
    {
      label: x.say('inv.rach.dates.central'),
      value: x.say('inv.rach.dates.central.at', { date: longDay(dates.centralisation, x) }),
    },
    ...(account
      ? [
          {
            label: x.say('inv.rach.dates.account'),
            value: account.iban
              ? x.say('inv.rach.app.account', { iban: shortIban(account.iban) })
              : x.say('inv.rach.dates.account.end', { end: account.ibanEnd }),
          },
        ]
      : []),
  ]
  const kept = { date: '{{date}}', time: '{{time}}', until }
  return {
    before,
    after,
    texts: {
      face: {
        faceid: x.say('inv.faceid.file.face'),
        android: x.say('inv.faceid.file.face.android'),
      },
      failed: {
        faceid: x.say(`inv.faceid.failed.${g}`),
        android: x.say('inv.faceid.failed.android'),
      },
      refused: {
        faceid: x.say('inv.rach.app.refused'),
        android: x.say('inv.rach.app.refused.android'),
      },
      done: {
        faceid: x.say('inv.rach.app.done', kept),
        android: x.say('inv.rach.app.done.android', kept),
      },
      title: x.say('inv.rach.app.title'),
      doneTitle: x.say('inv.rach.app.done.title'),
      note: x.say('inv.rach.app.note', { date: until }),
      saving: x.say('inv.rach.app.saving'),
      see: x.say('inv.rach.app.see'),
      // D1 v254: the address the code goes to, masked; without one, the line alone.
      sending: to ? x.say('inv.faceid.code.sending.to', { to }) : x.say('inv.faceid.code.sending'),
      codeFailed: x.say('inv.faceid.code.failed'),
    },
  }
}
