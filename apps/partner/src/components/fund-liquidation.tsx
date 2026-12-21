import { type Locale, t } from '@1vest/i18n'
import {
  ButtonLink,
  DataTable,
  EmptyState,
  KeyFacts,
  KeyValue,
  Note,
  RiskIndicator,
} from '@1vest/ui'
import NextLink from 'next/link'
import type { FundClientLine, FundDetail } from '../lib/core'
import { day, money, say, sayMaybe, units } from '../lib/format'
import { every, firstClass, navText } from '../lib/fund'
import { clientsTableOf, firmLinesOf } from '../lib/fund-firm'
import {
  changeOf,
  receivedCell,
  receivedFoot,
  receivedLine,
  receivedNote,
  receivedOf,
  sinceOf,
  whereLines,
} from '../lib/fund-liquidation'
import { FundDocList } from './fund-doc-row'

/**
 * PAR-41 on a fund in liquidation (D2 v139, « Fiche d'un fonds en liquidation » and its state
 * 1): « Où en est la liquidation » beside « Ce fonds pour votre cabinet », the key figures, the
 * clients' positions with what they already received, the half-year report. No order, video,
 * kit nor fees. The positions follow the row their link is in (state 1). On a phone (state 3)
 * the unit's value leads the liquidation's lines, the key figures and the documents leave, and a
 * sentence stands for the empty firm block.
 */
export function FundInLiquidation({ fund, locale }: { fund: FundDetail; locale: Locale }) {
  const l = fund.liquidation
  const cls = firstClass(fund)
  const lines = fund.clients?.lines ?? []
  const table = lines.length > 0 ? clientsTableOf(fund, locale) : null
  // The firm's lines of a closed fund but the retrocession, which no agreement sets on a fund in
  // liquidation (D2 v139), then what they received.
  const firm = [
    ...firmLinesOf(fund, locale).filter((x) => x.label !== say('partner.fund.firm.rate', locale)),
    receivedLine(fund, locale),
  ].filter((x) => x !== null)
  const report = fund.documents
    .filter((d) => d.category === 'periodic_report')
    .sort((a, b) =>
      (b.periodEnd ?? b.publishedAt ?? '').localeCompare(a.periodEnd ?? a.publishedAt ?? ''),
    )[0]
  const reportAt = report?.periodEnd ?? l?.asOf ?? null
  // « Semestrielle », as D2 v139 writes a rhythm the report publishes; another, as PAR-41 does.
  const valued =
    (fund.valuationFrequency &&
      sayMaybe(`partner.liq.rhythm.${fund.valuationFrequency}`, locale)) ||
    every(fund.valuationFrequency, locale)
  const facts = [
    cls?.nav
      ? {
          label: say('partner.fund.fact.nav', locale),
          value: navText(cls.nav, cls.currency, locale),
          sub: say('inv.fp.nav.at', locale, { date: day(cls.nav.date, locale) }),
        }
      : null,
    l
      ? {
          label: say('partner.liq.change', locale),
          value: changeOf(l.returnSinceOriginBp, locale),
          sub: say('partner.liq.change.sub', locale),
        }
      : null,
    valued ? { label: say('partner.funds.fact.valuation', locale), value: valued } : null,
    fund.riskIndicator != null
      ? {
          label: say('inv.fact.risk', locale),
          value: <RiskIndicator level={fund.riskIndicator} compact locale={locale} />,
          sub: say('partner.fund.fact.risk.sub', locale),
        }
      : null,
  ].filter((f) => f !== null)

  return (
    <>
      <div className="par-fund__two">
        {l && (
          <section className="iv-box" aria-labelledby="h-liq">
            <div className="iv-box__head">
              <h2 id="h-liq" className="iv-box__title">
                {t('partner.liq.where', locale)}
              </h2>
              <span className="iv-t-footnote iv-muted">
                {say('partner.liq.asof', locale, { date: day(l.asOf, locale) })}
              </span>
            </div>
            <p className="iv-t-body par-fund__ended">{sinceOf(l, locale)}</p>
            <KeyValue items={whereLines(fund, locale)} className="par-liq__wide" />
            <KeyValue items={whereLines(fund, locale, true)} className="par-liq__phone" />
          </section>
        )}
        {table ? (
          <section className="iv-box" aria-labelledby="h-firm">
            <div className="iv-box__head">
              <h2 id="h-firm" className="iv-box__title">
                {t('partner.fund.firm', locale)}
              </h2>
            </div>
            <p className="iv-t-body par-fund__ended">{t('partner.liq.held', locale)}</p>
            <KeyValue items={firm} />
            <a className="iv-link par-fund__see" href="#positions">
              {t('partner.fund.firm.see', locale)}
            </a>
            <div className="par-liq__note">
              <Note>{t('partner.liq.received.note', locale)}</Note>
            </div>
          </section>
        ) : (
          <section className="iv-box par-liq__firm" aria-labelledby="h-firm">
            <div className="iv-box__head">
              <h2 id="h-firm" className="iv-box__title">
                {t('partner.fund.firm', locale)}
              </h2>
            </div>
            <EmptyState
              icon="group"
              headingLevel="h3"
              title={t('partner.liq.none.title', locale)}
              action={
                <ButtonLink as={NextLink} variant="secondary" href="/fonds">
                  {t('partner.liq.open', locale)}
                </ButtonLink>
              }
            >
              {t('partner.liq.none.body', locale)}
            </EmptyState>
          </section>
        )}
      </div>
      {!table && (
        <p className="iv-t-body iv-muted par-liq__none">{t('partner.liq.none.short', locale)}</p>
      )}

      {(table || report) && (
        <div className="par-fund__two">
          {table && (
            <div className="par-fund__clients" id="positions">
              <DataTable<FundClientLine>
                id="cap-positions"
                caption={t('partner.fund.clients', locale)}
                note={l ? receivedNote(fund, table.note, locale) : table.note}
                stack
                rows={table.lines}
                rowKey={(x) => `${x.holderId}:${x.shareClassId}`}
                columns={[
                  {
                    key: 'client',
                    header: t('partner.fund.clients.client', locale),
                    cell: (x) => (
                      <NextLink className="iv-link" href={`/clients/${x.holderId}`}>
                        {x.name ?? t('partner.dash', locale)}
                      </NextLink>
                    ),
                  },
                  {
                    key: 'units',
                    header: table.unitsHeader,
                    numeric: true,
                    cell: (x) =>
                      table.one
                        ? units(x.unitsScaled, x.unitDecimals, locale)
                        : say('partner.fund.clients.units.cell', locale, {
                            units: units(x.unitsScaled, x.unitDecimals, locale),
                            code: x.code,
                          }),
                  },
                  {
                    key: 'value',
                    header: t('partner.fund.clients.value', locale),
                    numeric: true,
                    cell: (x) =>
                      x.value != null
                        ? money(x.value, locale, 2, x.currency)
                        : t('partner.dash', locale),
                  },
                  // « Déjà reçu » only where the report prints what was paid.
                  ...(l
                    ? [
                        {
                          key: 'received',
                          header: t('partner.liq.received', locale),
                          numeric: true,
                          cell: (x: FundClientLine) => receivedCell(x, fund, locale),
                        },
                      ]
                    : []),
                ]}
                total={{
                  label: t('partner.fund.clients.total', locale),
                  values: {
                    units: table.totalUnits,
                    value: table.totalValue,
                    ...(l
                      ? {
                          received: money(
                            table.lines.reduce((n, x) => n + receivedOf(x, l), 0),
                            locale,
                            2,
                            table.lines[0]?.currency,
                          ),
                        }
                      : {}),
                  },
                }}
                locale={locale}
              />
              <p className="iv-t-footnote iv-muted par-fund__clients-note">
                {l
                  ? receivedFoot(
                      table.footnote,
                      (fund.clients?.otherAdvisers ?? []).length === 0,
                      l.paidGross,
                      locale,
                    )
                  : table.footnote}
              </p>
            </div>
          )}
          {report && (
            <section className="iv-box par-liq__docs" aria-labelledby="h-docs">
              <div className="iv-box__head">
                <h2 id="h-docs" className="iv-box__title">
                  {t('partner.liq.docs', locale)}
                </h2>
              </div>
              <FundDocList
                docs={[
                  {
                    id: report.id,
                    title: say('partner.liq.report', locale),
                    type: 'PDF',
                    meta: reportAt
                      ? say('partner.liq.report.meta', locale, { date: day(reportAt, locale) })
                      : '',
                  },
                ]}
                context={fund.name}
                locale={locale}
              />
            </section>
          )}
        </div>
      )}

      {facts.length > 0 && (
        <section className="iv-box par-fund__facts par-liq__facts" aria-labelledby="h-facts">
          <div className="iv-box__head">
            <h2 id="h-facts" className="iv-box__title">
              {t('partner.fund.facts', locale)}
            </h2>
            {cls && (
              <span className="iv-t-footnote iv-muted">
                {say('partner.fund.facts.class', locale, { code: cls.code })}
              </span>
            )}
          </div>
          <KeyFacts facts={facts} />
          <Note>{t('partner.liq.risk', locale)}</Note>
        </section>
      )}
    </>
  )
}

/** PAR-41 on a liquidated fund (D2 v139, state 2): the liquidation closed; no figure, no document. */
export function FundLiquidated({ locale }: { locale: Locale }) {
  return (
    <div className="par-fund__two">
      <section className="iv-box" aria-labelledby="h-done">
        <div className="iv-box__head">
          <h2 id="h-done" className="iv-box__title">
            {t('partner.liq.done', locale)}
          </h2>
        </div>
        <p className="iv-t-body">{t('partner.liq.done.body', locale)}</p>
      </section>
      <section className="iv-box par-liq__firm" aria-labelledby="h-firm">
        <div className="iv-box__head">
          <h2 id="h-firm" className="iv-box__title">
            {t('partner.fund.firm', locale)}
          </h2>
        </div>
        <p className="iv-t-body">{t('partner.liq.done.firm', locale)}</p>
      </section>
    </div>
  )
}
