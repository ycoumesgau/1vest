import './documents.css'
import { t } from '@1vest/i18n'
import { core } from '@1vest/portal/server'
import { Badge, Icon } from '@1vest/ui'
import { DocumentsPick } from '../../../components/documents-pick'
import { FundDocList } from '../../../components/fund-doc-row'
import { partner } from '../../../lib/core'
import {
  clientChoices,
  clientDocMeta,
  fundChoices,
  isFresh,
  picked,
} from '../../../lib/documents-page'
import { say } from '../../../lib/format'
import { type DocLine, docsOf } from '../../../lib/fund'
import { session } from '../../../lib/session'
import { FirmDocumentsSection } from './firm'

const TYPE: Record<string, string> = {
  'application/pdf': 'PDF',
  'image/jpeg': 'JPG',
  'image/png': 'PNG',
}

/**
 * PAR-50, the documents (D2 v144, « PAR-50 » and its states): a fund's documents as PAR-41 lists
 * them, the sales kit first; a client's documents, read only, each download on the client's
 * history under the adviser's name (`core` records it); the firm's documents for its head (PAR-51,
 * D2 v172).
 */
export default async function Documents({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>
}) {
  const query = await searchParams
  const { me, locale, firmAdmin } = await session()
  // PAR-51: the firm's documents, its head's only (an adviser does not see the section).
  const [catalogue, clients, firmDocs, profiles] = await Promise.all([
    partner.catalogue(),
    partner.holders({ scope: 'firm' }),
    firmAdmin ? partner.firmDocuments() : null,
    firmAdmin ? core.profiles('partner') : null,
  ])
  // « Réservé à la dirigeante du cabinet »: the civility of the demonstration's head; another
  // account reads the masculine, as PAR-60 does.
  const gender =
    profiles?.body.items?.find((p) => p.userId === me.user.id)?.civility === 'Mme' ? 'f' : 'm'
  const funds = fundChoices(catalogue)
  const people = clientChoices(clients?.items ?? [], locale)
  const fundId = picked(funds, query.fonds)
  const clientId = picked(people, query.client)
  const [fund, documents] = await Promise.all([
    fundId ? partner.fund(fundId) : null,
    clientId ? partner.holderDocuments(clientId) : [],
  ])
  const docs = fund ? docsOf(fund, locale, 'list') : { kit: [], regulatory: [] }
  const now = new Date()
  const withFresh = (doc: DocLine) => ({ ...doc, fresh: isFresh(doc, now) })
  const clientName = people.find((p) => p.value === clientId)?.label ?? ''

  return (
    <div className="iv-vstack par-page par-docs">
      <div className="par-docs__two">
        <section className="iv-box" aria-labelledby="h-docs-funds">
          <div className="iv-box__head">
            <h2 id="h-docs-funds" className="iv-box__title">
              {t('partner.docs.funds', locale)}
            </h2>
          </div>
          {fundId ? (
            <>
              <DocumentsPick
                name="fonds"
                label={t('partner.docs.fund', locale)}
                value={fundId}
                options={funds}
                locale={locale}
              >
                {docs.kit.length > 0 && (
                  <>
                    <h3 className="iv-t-footnote iv-muted par-docs__group">
                      {t('partner.fund.kit', locale)}
                    </h3>
                    <FundDocList
                      docs={docs.kit.map(withFresh)}
                      context={fund?.name}
                      locale={locale}
                    />
                  </>
                )}
                {docs.regulatory.length > 0 && (
                  <>
                    <h3 className="iv-t-footnote iv-muted par-docs__group">
                      {t('partner.fund.docs', locale)}
                    </h3>
                    <FundDocList
                      docs={docs.regulatory.map(withFresh)}
                      context={fund?.name}
                      locale={locale}
                    />
                  </>
                )}
                {docs.kit.length + docs.regulatory.length === 0 && (
                  <p className="iv-t-body iv-muted">{t('partner.docs.fund.none', locale)}</p>
                )}
              </DocumentsPick>
            </>
          ) : (
            <p className="iv-t-body iv-muted">{t('partner.docs.funds.none', locale)}</p>
          )}
        </section>

        <section className="iv-box" aria-labelledby="h-docs-clients">
          <div className="iv-box__head">
            <h2 id="h-docs-clients" className="iv-box__title">
              {t('partner.docs.clients', locale)}
            </h2>
            <Badge tone="plain">{t('partner.docs.readonly', locale)}</Badge>
          </div>
          {clientId ? (
            <>
              <DocumentsPick
                name="client"
                label={t('partner.docs.client', locale)}
                value={clientId}
                options={people}
                locale={locale}
              >
                {documents.length === 0 ? (
                  // State 1's compact form (D2 « PAR-50 · États »): a line in bold, a footnote.
                  <div className="iv-empty par-docs__empty">
                    <span className="iv-empty__icon">
                      <Icon name="folder" />
                    </span>
                    <h3 className="iv-t-body par-docs__empty-title">
                      {say('partner.docs.client.none', locale, { name: clientName })}
                    </h3>
                    <p className="iv-t-footnote iv-muted">
                      {t('partner.docs.client.none.body', locale)}
                    </p>
                  </div>
                ) : (
                  <>
                    {/* Newest first, as `core` lists them. */}
                    <FundDocList
                      docs={documents.map((d) => ({
                        id: d.id,
                        title: d.title,
                        type: TYPE[d.mimeType] ?? 'PDF',
                        meta: clientDocMeta(d, locale),
                      }))}
                      context={clientName}
                      locale={locale}
                    />
                    <p className="iv-note par-docs__note">
                      <Icon name="visibility" />
                      <span>{t('partner.docs.logged', locale)}</span>
                    </p>
                  </>
                )}
              </DocumentsPick>
            </>
          ) : (
            <p className="iv-t-body iv-muted">{t('partner.docs.clients.none', locale)}</p>
          )}
        </section>
      </div>

      {firmDocs && <FirmDocumentsSection view={firmDocs} gender={gender} locale={locale} />}
    </div>
  )
}
