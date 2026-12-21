import { notFound } from 'next/navigation'
import { CompanyBanner } from '../../../../../components/company-banner'
import { CompanyFind } from '../../../../../components/company-find'
import { companies } from '../../../../../lib/company-core'
import { companySteps } from '../../../../../lib/company-file'
import { partner } from '../../../../../lib/core'
import { feminine, holderName, say } from '../../../../../lib/format'
import { session } from '../../../../../lib/session'
import '../../client-file.css'
import './company.css'

/**
 * PAR-22 « Ajouter une société » (D2 v198 `PAR-22-societe`), step 1: a company of a client the
 * firm follows, found in the register, its nature chosen. A company, an unknown holder or another
 * firm's client is not found.
 */
export default async function AddCompany({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const { locale } = await session()
  const client = await partner.holder(id)
  if (!client?.person) notFound()
  const [file, found] = await Promise.all([
    client.file ? partner.file(client.file.id) : Promise.resolve(null),
    companies.search(id, ''),
  ])
  // 403: an adviser who may not add the firm's clients (`client.create`); 404: not followed.
  if (found.status !== 200) notFound()
  const name = holderName(client)
  return (
    <>
      <CompanyBanner client={client} file={file} company={null} locale={locale} />
      <CompanyFind
        clientId={id}
        clientName={name}
        female={feminine(client)}
        initial={found.body}
        steps={companySteps('identity', id, null, null, locale)}
        railTitle={say('partner.company.rail', locale, { name })}
        locale={locale}
      />
    </>
  )
}
