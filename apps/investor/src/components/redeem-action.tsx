import { redemptionCalls } from '@1vest/portal/redemptions/server'
import { ButtonLink } from '@1vest/ui'
import NextLink from 'next/link'
import type { ReactNode } from 'react'
import { RedeemThroughAdviser } from '@/components/redemption'
import { api, type Fund, holderRole, type Position } from '@/lib/core'
import { adviserOf, datesText } from '@/lib/redemption'
import type { Texts } from '@/lib/text'
import { takesRequests, type ViewerLine, viewerLine } from '@/lib/viewer'

/**
 * INV-21's « Demander un rachat » (D1 v236 `Position`, `PositionRachat`): to INV-26 on the units
 * she bought direct; on units her adviser's firm advised (#262), a window that says her adviser
 * prepares the request with her: shown when none of her direct units is free and she has an
 * adviser (her direct units, if any, all in a request already). Nothing when the class takes no
 * request today (no redemption, no unit value yet), or when `core` cannot answer: the position
 * stays readable. Both only for a signatory of the holder: a redemption is asked by a
 * signatory, and `core` refuses a viewer or a preparer (#897). In their place, where a signatory
 * would get one, the line of D1 suite v10 `PositionLecteur` names who holds the units and who
 * asks (`viewer`); never on a class that takes no request. `core` answers the terms to a
 * signatory alone: for a reader, whether the class takes a request is read from the fund's
 * published liquidity, as `core` decides it (`takesRequests`).
 */
export async function redeemAction(
  holder: string | null,
  p: Position,
  x: Texts,
  fund?: Pick<Fund, 'fundType' | 'liquidity'> | null,
): Promise<{ action: ReactNode; viewer: null } | { action: null; viewer: ViewerLine } | null> {
  if (!holder) return null
  const role = await holderRole()
  if (role !== 'signatory') {
    if (!takesRequests(fund, p)) return null
    const read = await api.holder(holder)
    const viewer = read ? viewerLine(read, role) : null
    return viewer ? { action: null, viewer } : null
  }
  const terms = await redemptionCalls('investor')
    .terms(holder, p.shareClass.id)
    .catch(() => null)
  if (!terms?.open || !terms.nav) return null
  const label = x.say('inv.pos.redeem')
  if (terms.availableScaled > 0) {
    return {
      viewer: null,
      action: (
        <ButtonLink
          as={NextLink}
          href={`/portefeuille/${encodeURIComponent(p.id)}/rachat`}
          variant="secondary"
          size="sm"
        >
          {label}
        </ButtonLink>
      ),
    }
  }
  const adviser = adviserOf(await api.holder(holder))
  if (!adviser || p.unitsScaled === 0) return null
  const written = datesText(terms.dates, x)
  return {
    viewer: null,
    action: (
      <RedeemThroughAdviser
        label={label}
        title={label}
        body={x.say('inv.pos.redeem.advised', { name: adviser.name })}
        note={x.say('inv.pos.redeem.next', {
          date: written.centralInline,
          last: written.lastInline,
        })}
        close={x.say('inv.pos.redeem.close')}
        write={x.say('inv.pos.redeem.write', { name: adviser.name })}
        writeHref={adviser.writeHref}
        locale={x.l}
      />
    ),
  }
}
