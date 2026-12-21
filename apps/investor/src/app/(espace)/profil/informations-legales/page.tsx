import { legalLead } from '@1vest/portal/server'
import { Note } from '@1vest/ui'
import { LegalPages } from '@/components/legal'
import { sayer } from '@/lib/text'

/**
 * INV-104 « Informations légales » (D1 v219 `InformationsLegales`, `MInformationsLegales`), from
 * INV-100 « Profil »: the four pages of the footer, each in a panel without leaving the space.
 * Their texts are `legal.*` (the demonstration's own: a fictitious manager, simulated operations); the panel shows each
 * page's lead, the page itself the whole.
 */
export default async function LegalPage() {
  const x = await sayer()
  return (
    <div className="inv-stack inv-gap12 inv-legal">
      <LegalPages
        pages={[
          {
            href: '/mentions-legales',
            icon: 'gavel',
            title: x.say('ui.footer.link.legal'),
            meta: x.say('inv.legal.legal.meta'),
            body: legalLead('legal', x.l),
          },
          {
            href: '/donnees-personnelles',
            icon: 'lock',
            title: x.say('ui.footer.link.privacy'),
            meta: x.say('inv.legal.privacy.meta'),
            body: legalLead('privacy', x.l),
          },
          {
            href: '/accessibilite',
            icon: 'visibility',
            title: x.say('ui.footer.link.accessibility'),
            meta: x.say('inv.legal.accessibility.meta'),
            body: legalLead('accessibility', x.l),
          },
          {
            href: '/a-propos',
            icon: 'info',
            title: x.say('ui.footer.link.about'),
            meta: x.say('inv.legal.about.meta'),
            body: legalLead('about', x.l),
          },
        ]}
        locale={x.l}
      />
      <div className="inv-wide-only">
        <Note>{x.say('inv.legal.note')}</Note>
      </div>
      <div className="inv-narrow-only">
        <Note>{x.say('inv.legal.note.phone')}</Note>
      </div>
    </div>
  )
}
