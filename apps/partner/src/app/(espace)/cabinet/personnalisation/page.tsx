import '../cabinet.css'
import { core } from '@1vest/portal/server'
import { notFound } from 'next/navigation'
import { FirmTabs } from '../../../../components/firm'
import { BrandForm } from '../../../../components/firm-brand'
import { partner } from '../../../../lib/core'
import { say } from '../../../../lib/format'
import { session } from '../../../../lib/session'

/**
 * PAR-61 « Personnalisation » (D2 v165 « PAR-61 · Double marque », D2 v153 « PAR-61 · États »):
 * the firm head sets the firm's logo and colour, and sees the three places they show before
 * saving. A tab of « Cabinet » for its head only.
 */
export default async function Page() {
  const { locale } = await session()
  const [firm, profiles] = await Promise.all([partner.firm(), core.profiles('partner')])
  if (firm?.role !== 'firm_admin') notFound()
  // The preview's card is an adviser's of the firm, else its head's (D2: Julien Abadie's).
  const example = firm.team.find((m) => m.role === 'adviser') ?? firm.team.find((m) => m.me)
  const civilityOf = (userId?: string) =>
    (profiles.body.items ?? []).find((p) => p.userId === userId)?.civility
  const me = firm.team.find((m) => m.me)
  const g = civilityOf(me?.userId) === 'Mme' ? 'f' : 'm'
  return (
    <div className="iv-vstack par-page par-brand">
      <div className="par-head">
        <p className="iv-t-body iv-muted">
          {say(`partner.firm.lead.firm_admin.${g}`, locale, { firm: firm.legalName })}
        </p>
      </div>
      <FirmTabs locale={locale} />
      <BrandForm
        firm={{ name: firm.legalName, city: firm.city }}
        website={firm.contact.website}
        brand={firm.brand}
        logoSrc={
          firm.brand.logo
            ? `/cabinet/personnalisation/logo?firm=${firm.id}&v=${firm.brand.logo.hash}`
            : null
        }
        example={
          example ? { name: example.name, female: civilityOf(example.userId) === 'Mme' } : null
        }
        locale={locale}
      />
    </div>
  )
}
