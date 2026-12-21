import { type Locale, t } from '@1vest/i18n'
import { DocumentOpen } from '@1vest/portal/documents'
import {
  Badge,
  ButtonLink,
  DataTable,
  FeeTable,
  KeyFacts,
  KeyValue,
  Note,
  PageHero,
  RiskIndicator,
  VideoBlock,
} from '@1vest/ui'
import NextLink from 'next/link'
import type { FundClientLine, FundDetail } from '../lib/core'
import { day, money, say, units } from '../lib/format'
import {
  docsOf,
  type Fact,
  factsOf,
  feeNoteOf,
  feeRowsOf,
  firstClass,
  formText,
  isOpen,
  navText,
  periodsOf,
  regulationOf,
  subLineOf,
  subLinePartsOf,
  subscribable,
  subscriptionEnded,
  termsOf,
  videoOf,
} from '../lib/fund'
import { clientsTableOf, firmLinesOf } from '../lib/fund-firm'
import { liquidationStage } from '../lib/fund-liquidation'
import { FundDocList } from './fund-doc-row'
import { FundHistory } from './fund-history'
import { FundInLiquidation, FundLiquidated } from './fund-liquidation'

/**
 * PAR-41's sheet of a fund (D2 v136), on its page or in the journey's wide panel (D2 v211
 * PAR-volets): its head, the video and the terms for the firm, the key figures, the unit value,
 * the risk, the documents, the kit, the fees and the risk factors, for the class `cls` (the
 * fund's first by default). In the panel (`panel`), no « Nouvelle souscription » (the journey is
 * open already), the hero not the page's title, and the blocks' headings one level down.
 */
export function FundSheet({
  fund,
  classId = null,
  panel = false,
  locale,
}: {
  fund: FundDetail
  /** The class shown: the journey's « Fonds et part »; the fund's first otherwise. */
  classId?: string | null
  panel?: boolean
  locale: Locale
}) {
  const H = panel ? 'h3' : 'h2'
  const cls = fund.shareClasses.find((c) => c.id === classId) ?? firstClass(fund)
  const open = subscribable(fund)
  const terms = termsOf(fund, locale)
  const facts = factsOf(fund, locale)
  const docs = docsOf(fund, locale)
  const fees = cls ? feeRowsOf(cls, locale) : []
  const history = cls?.navHistory ?? []
  const periods = cls ? periodsOf(history, cls.currency, locale) : []
  const rules = regulationOf(fund)
  const closed = subscriptionEnded(fund)
  const firm = closed ? firmLinesOf(fund, locale) : []
  const table = closed ? clientsTableOf(fund, locale) : null
  const stage = liquidationStage(fund)

  return (
    <>
      {fund.assetClass && (
        <PageHero
          ownsTitle={!panel}
          title={fund.name}
          name={fund.name}
          assetClass={fund.assetClass}
          locale={locale}
        />
      )}
      <div className="par-head par-head--own">
        <div className="iv-vstack par-head__text par-fund__head">
          <div className="iv-hstack par-fund__badges">
            <Badge tone={open ? 'success' : closed || stage ? 'plain' : 'neutral'}>
              {t(
                open
                  ? 'partner.fund.open'
                  : stage === 'liquidation'
                    ? 'inv.fund.status.liquidation'
                    : stage === 'done'
                      ? 'inv.fund.status.liquidated'
                      : isOpen(fund)
                        ? 'partner.fund.notfirm'
                        : 'partner.fund.closed',
                locale,
              )}
            </Badge>
            <Badge tone="plain">{formText(fund, locale)}</Badge>
            {fund.sfdrArticle != null && (
              <Badge tone="plain">
                {say('partner.fund.sfdr', locale, { n: fund.sfdrArticle })}
              </Badge>
            )}
          </div>
          {/* D2 v205: the hero carries the name; without a class, the head keeps it. */}
          {!fund.assetClass && (
            <p className="iv-t-title-2 par-head__title" aria-hidden="true">
              {fund.name}
            </p>
          )}
          {stage ? (
            // D2 v139 states 3 and 4: on a phone, the class and its ISIN only.
            <p className="iv-t-body iv-muted">
              <span className="par-liq__form">{subLinePartsOf(fund, locale).form} </span>
              {subLinePartsOf(fund, locale).share}
            </p>
          ) : (
            <p className="iv-t-body iv-muted">{subLineOf(fund, locale)}</p>
          )}
        </div>
        {!panel && open && cls && (
          <ButtonLink
            as={NextLink}
            variant="primary"
            icon="add"
            href={`/souscriptions/nouvelle?part=${cls.id}`}
          >
            {t('partner.client.new_subscription', locale)}
          </ButtonLink>
        )}
      </div>

      {stage === 'liquidation' ? (
        <FundInLiquidation fund={fund} locale={locale} />
      ) : stage === 'done' ? (
        <FundLiquidated locale={locale} />
      ) : (
        <>
          <div className="par-fund__two">
            <VideoBlock
              title={fund.name}
              demo
              locale={locale}
              className="par-fund__video"
              {...videoOf(fund)}
            />
            {closed && (
              <section className="iv-box" aria-labelledby="h-firm">
                <div className="iv-box__head">
                  <H id="h-firm" className="iv-box__title">
                    {t('partner.fund.firm', locale)}
                  </H>
                </div>
                <p className="iv-t-body par-fund__ended">{t('partner.fund.firm.ended', locale)}</p>
                {firm.length > 0 ? (
                  <>
                    <KeyValue items={firm} />
                    <a className="iv-link par-fund__see" href="#positions">
                      {t('partner.fund.firm.see', locale)}
                    </a>
                  </>
                ) : (
                  <p className="iv-t-body iv-muted">{t('partner.fund.firm.none', locale)}</p>
                )}
              </section>
            )}
            {terms.length > 0 && (
              <section className="iv-box" aria-labelledby="h-terms">
                <div className="iv-box__head">
                  <H id="h-terms" className="iv-box__title">
                    {t('partner.fund.terms', locale)}
                  </H>
                </div>
                <KeyValue items={terms} className="par-fund__terms" />
              </section>
            )}
          </div>

          {facts.length > 0 && (
            <section className="iv-box par-fund__facts" aria-labelledby="h-facts">
              <div className="iv-box__head">
                <H id="h-facts" className="iv-box__title">
                  {t('partner.fund.facts', locale)}
                </H>
                {cls && (
                  <span className="iv-t-footnote iv-muted">
                    {say('partner.fund.facts.class', locale, { code: cls.code })}
                  </span>
                )}
              </div>
              <KeyFacts facts={facts.map((f) => factOf(f, locale))} />
              <Note>{t('inv.risk', locale)}</Note>
            </section>
          )}

          <div className="par-fund__two">
            {table && table.lines.length > 0 && (
              <div className="par-fund__clients" id="positions">
                <DataTable<FundClientLine>
                  id="cap-positions"
                  caption={t('partner.fund.clients', locale)}
                  note={table.note}
                  stack
                  rows={table.lines}
                  rowKey={(l) => `${l.holderId}:${l.shareClassId}`}
                  columns={[
                    {
                      key: 'client',
                      header: t('partner.fund.clients.client', locale),
                      cell: (l) => (
                        <NextLink className="iv-link" href={`/clients/${l.holderId}`}>
                          {l.name ?? t('partner.dash', locale)}
                        </NextLink>
                      ),
                    },
                    {
                      key: 'units',
                      header: table.unitsHeader,
                      numeric: true,
                      cell: (l) =>
                        table.one
                          ? units(l.unitsScaled, l.unitDecimals, locale)
                          : say('partner.fund.clients.units.cell', locale, {
                              units: units(l.unitsScaled, l.unitDecimals, locale),
                              code: l.code,
                            }),
                    },
                    {
                      key: 'value',
                      header: t('partner.fund.clients.value', locale),
                      numeric: true,
                      cell: (l) =>
                        l.value != null
                          ? money(l.value, locale, 2, l.currency)
                          : t('partner.dash', locale),
                    },
                  ]}
                  total={{
                    label: t('partner.fund.clients.total', locale),
                    values: { units: table.totalUnits, value: table.totalValue },
                  }}
                  locale={locale}
                />
                <p className="iv-t-footnote iv-muted par-fund__clients-note">{table.footnote}</p>
              </div>
            )}
            {!closed && cls && periods.length > 0 && (
              <section
                className="iv-box par-fund__chart"
                aria-label={t('partner.fund.history.label', locale)}
              >
                <FundHistory
                  title={say('inv.fp.history.part', locale, { code: cls.code })}
                  note={say('inv.pos.nav.note', locale, { code: cls.code })}
                  periods={periods}
                  first="3y"
                  currency={cls.currency}
                  asOf={
                    cls.nav
                      ? say('inv.pos.nav.asof', locale, {
                          value: navText(cls.nav, cls.currency, locale),
                          date: day(cls.nav.date, locale),
                        })
                      : ''
                  }
                  locale={locale}
                />
              </section>
            )}
            <div className="iv-vstack par-fund__side">
              {fund.riskIndicator != null && (
                <section className="iv-box" aria-labelledby="h-risk">
                  <div className="iv-box__head">
                    <H id="h-risk" className="iv-box__title">
                      {t('inv.fact.risk', locale)}
                    </H>
                  </div>
                  <RiskIndicator level={fund.riskIndicator} noHorizon={closed} locale={locale} />
                </section>
              )}
              {docs.regulatory.length > 0 && (
                <section className="iv-box" aria-labelledby="h-docs">
                  <div className="iv-box__head">
                    <H id="h-docs" className="iv-box__title">
                      {t('partner.fund.docs', locale)}
                    </H>
                  </div>
                  <FundDocList docs={docs.regulatory} context={fund.name} locale={locale} />
                </section>
              )}
            </div>
          </div>

          {!closed && docs.kit.length > 0 && (
            <section className="iv-box" aria-labelledby="h-kit">
              <div className="iv-box__head">
                <H id="h-kit" className="iv-box__title">
                  {t('partner.fund.kit', locale)}
                </H>
                <Badge tone="plain">{t('partner.fund.kit.for', locale)}</Badge>
              </div>
              <FundDocList
                className="par-fund__kit"
                docs={docs.kit}
                context={fund.name}
                locale={locale}
              />
              <p className="iv-t-footnote iv-muted par-fund__tax">
                {t('partner.fund.kit.tax', locale)}
              </p>
            </section>
          )}

          {!closed && cls && fees.length > 0 && (
            <FeeTable
              id="cap-frais"
              caption={say('inv.fp.fees', locale, { code: cls.code })}
              note={feeNoteOf(fund, cls, locale)}
              fees={fees}
              footnote={t('inv.fp.fees.foot', locale)}
              locale={locale}
            />
          )}

          {!closed && (
            <section className="iv-box" aria-labelledby="h-risks">
              <div className="iv-box__head">
                <H id="h-risks" className="iv-box__title">
                  {t('inv.fp.risks', locale)}
                </H>
                {rules && (
                  <DocumentOpen
                    href={`/telecharger/${rules.id}`}
                    title={rules.title}
                    meta={fund.name}
                    className="iv-link iv-t-footnote"
                    locale={locale}
                  >
                    {t('partner.fund.risks.rules', locale)}
                  </DocumentOpen>
                )}
              </div>
              <div className="iv-vstack par-fund__risks">
                <p className="iv-t-body">
                  <b>{t('inv.fp.risk.capital.title', locale)}</b> {t('inv.fp.risk.capital', locale)}
                </p>
                <p className="iv-t-body">
                  <b>{t('inv.fp.risk.liquidity.title', locale)}</b>{' '}
                  {t('inv.fp.risk.liquidity', locale)}
                </p>
              </div>
            </section>
          )}
        </>
      )}
    </>
  )
}

/** A fact as KeyFacts takes it: the risk drawn as its seven bars. */
const factOf = (f: Fact, locale: 'fr' | 'en') => ({
  label: f.label,
  value: f.risk != null ? <RiskIndicator level={f.risk} compact locale={locale} /> : f.value,
  sub: f.sub,
})
