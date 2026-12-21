import type { Words } from '../../../lib/say'
import { RecordTabs } from '../_parts/client'

/**
 * BO-84's list is the middle office's (`retrocession.run`): sales reads a firm's remuneration
 * (BO-51, `retrocession.read`), not this list, which `core` answers 404.
 */
export const readsRetro = (w: Words) => w.me?.staffRoles.includes('middle_office') ?? false

/** BO-85 is the middle office's (`attribution.change`). */
export const attributes = (w: Words) => w.me?.staffRoles.includes('middle_office') ?? false

/**
 * The tabs of « Partenaires » (D3 v143: « Cabinets », « Rétrocessions », « Attributions »). BO-50
 * builds « Cabinets », BO-84 « Rétrocessions », BO-85 « Attributions ». « Cabinets » counts the
 * statements on hold when the page passes them (D3 v145 `BO-50-partenaires`: « 1, 1 relevé en
 * attente »). A tab `core` would refuse the session is left out, never a link to a 404.
 */
export function PartnerTabs({
  current,
  w,
  held,
}: {
  current: 'firms' | 'retro' | 'attrib'
  w: Words
  /** The statements on hold, the middle office's; none for another role. */
  held?: { count: number; said: string } | null
}) {
  const { say, locale } = w
  return (
    <RecordTabs
      label={say('bo.part.tabs')}
      locale={locale}
      tabs={[
        {
          href: '/partenaires',
          label: say('bo.part.tab.firms'),
          current: current === 'firms',
          ...(held && held.count > 0 ? { count: held.count, todo: true, said: held.said } : {}),
        },
        ...(readsRetro(w)
          ? [
              {
                href: '/partenaires/retrocessions',
                label: say('bo.part.tab.retro'),
                current: current === 'retro',
              },
            ]
          : []),
        ...(attributes(w)
          ? [
              {
                href: '/partenaires/attributions',
                label: say('bo.part.tab.attrib'),
                current: current === 'attrib',
              },
            ]
          : []),
      ]}
    />
  )
}
