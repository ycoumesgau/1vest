import { t } from '@1vest/i18n'
import { PortalFooter } from '@1vest/portal/client'
import { firmLine, JourneyDictation, tunnelExitKey } from '@1vest/portal/server'
import { Avatar, CoBrandHeader } from '@1vest/ui'
import type { ReactNode } from 'react'
import { JourneyQuit } from '../../components/journey-quit'
import { session } from '../../lib/session'

/**
 * The journeys of the space (D2 `Parcours`): no menu, the two brands, « Quitter le parcours »
 * (« Fermer » while a guided journey plays: its banner says « Quitter le parcours ») and the
 * adviser's initials; the session is checked as in the space. Its TextAreas dictate (PAR-22
 * « Message au client », PAR-24 « Note pour 1vest »).
 */
export default async function JourneyLayout({ children }: { children: ReactNode }) {
  const { me, locale } = await session()
  const firm = me.firms[0]?.name
  const exit = await tunnelExitKey('partner')
  const quit = exit === 'portal.journey.close' ? exit : 'partner.journey.quit'
  return (
    <JourneyDictation audience="partner">
      <div className="par-journey">
        <CoBrandHeader
          app={t('app.partner.name', locale)}
          firm={firm ? { name: firm } : undefined}
          end={
            <>
              <JourneyQuit label={t(quit, locale)} />
              <Avatar name={me.user.displayName} size="sm" decorative />
            </>
          }
          locale={locale}
        />
        <main id="contenu" tabIndex={-1} className="iv-vstack par-journey__main">
          {children}
        </main>
        <PortalFooter firm={firmLine(me.firms[0], locale)} locale={locale} />
      </div>
    </JourneyDictation>
  )
}
