import { t } from '@1vest/i18n'
import { redemptionCalls } from '@1vest/portal/redemptions/server'
import { Badge, formatPercent, KeyValue, Scope } from '@1vest/ui'
import { notFound, redirect } from 'next/navigation'
import { type DraftAsk, RedemptionDraft } from '../../../../../components/redemption-draft'
import { clientRecord } from '../../../../../lib/client'
import { day, feminine, holderName, money, say } from '../../../../../lib/format'
import { longDay, navText, unitsText } from '../../../../../lib/redemption'
import { session } from '../../../../../lib/session'
import '../../../../../components/redemption.css'

/**
 * PAR-21 « Préparer un rachat » (D2 v153 `PAR-21-rachat`), from PAR-25's « Préparer un rachat »:
 * the client, her position and the account paid; the request on the units the firm advised, its
 * dates beside. The firm's draft on the class, when it made one, is taken up again; « Envoyer à
 * la cliente » leads to her « Synthèse », where the request waits for her code (state 5).
 */
export default async function PrepareRedemption({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ part?: string }>
}) {
  const [{ id }, { part }] = await Promise.all([params, searchParams])
  const { locale } = await session()
  const record = await clientRecord(id)
  if (!record) notFound()
  const back = `/clients/${encodeURIComponent(id)}/portefeuille`
  const calls = redemptionCalls('partner')
  const lines = await calls.list(id)
  const line = lines.find((l) => l.status === 'draft' && l.shareClass.id === part)
  // The draft taken up again: the units it holds are its own to ask (D2 v166 8 bis).
  const [terms, draft] = await Promise.all([
    calls.terms(id, part, line?.id),
    line ? calls.detail(line.id) : null,
  ])
  if (!terms) notFound()
  // Nothing to ask today on the class: the portfolio, where the action is not offered either.
  if (!terms.open || !terms.nav || terms.availableScaled === 0) redirect(back)

  const { holder } = record
  const name = holderName(holder)
  const female = feminine(holder)
  const f = female ? '.f' : ''
  const d = terms.shareClass.unitDecimals
  const units = (scaled: number) => unitsText(scaled, d, locale)
  const fund = terms.fund.shortName ?? terms.fund.name
  const railTitle = say('partner.rach.title', locale, { name })
  const central = longDay(terms.dates.centralisation, locale)
  const end = terms.account?.ibanEnd ?? null
  // D2 v166 8 bis: the units other requests of the firm already hold, by their references.
  const holding = terms.inRequests.reduce((sum, r) => sum + r.unitsScaled, 0)
  // A draft has no reference until it is sent: another one of the firm's (a second tab).
  const refs = terms.inRequests.map(
    (r) => r.reference ?? t('partner.rach.inrequests.draft', locale),
  )
  const inRequestsNote =
    holding > 0
      ? say(
          holding < 2 * 10 ** d
            ? 'partner.rach.inrequests.note.one'
            : 'partner.rach.inrequests.note',
          locale,
          { units: units(holding), refs: refs.join(', ') },
        )
      : null

  const ask: DraftAsk | null = draft
    ? draft.allUnits
      ? { kind: 'all' }
      : draft.kind === 'amount' && draft.amount != null
        ? { kind: 'amount', amount: draft.amount }
        : draft.unitsScaled != null
          ? { kind: 'units', unitsScaled: draft.unitsScaled }
          : null
    : null

  const side = (
    <>
      <section className="iv-box iv-vstack par-rach-side" aria-labelledby="h-pos">
        <h2 className="iv-box__title" id="h-pos">
          {t(`partner.rach.side.position${f}` as 'partner.rach.side.position', locale)}
        </h2>
        <KeyValue
          stacked
          items={[
            {
              key: 'held',
              label: t('partner.rach.side.held', locale),
              value: <span className="iv-tnum">{units(terms.heldScaled)}</span>,
            },
            ...(holding > 0
              ? [
                  {
                    key: 'inrequests',
                    label: t('partner.rach.side.inrequests', locale),
                    value: (
                      <span className="iv-tnum">
                        {units(holding)}
                        {terms.inRequests.map((r) => (
                          <span key={r.id} className="iv-mark">
                            {r.reference === null
                              ? t('partner.rach.side.inrequests.draft', locale)
                              : say('partner.rach.side.inrequests.ref', locale, {
                                  reference: r.reference ?? '',
                                  state: t(
                                    (r.status === 'awaiting_confirmation'
                                      ? `partner.rach.side.state.awaiting_confirmation${f}`
                                      : `partner.rach.side.state.${r.status}`) as 'partner.rach.side.state.draft',
                                    locale,
                                  ),
                                })}
                          </span>
                        ))}
                      </span>
                    ),
                  },
                  {
                    key: 'available',
                    label: t('partner.rach.side.available', locale),
                    value: <span className="iv-tnum">{units(terms.availableScaled)}</span>,
                  },
                ]
              : []),
            {
              key: 'nav',
              label: t('partner.rach.side.nav', locale),
              value: (
                <span className="iv-tnum">
                  {navText(terms.nav.value, locale)}
                  <span className="iv-mark">
                    {say('partner.rach.side.nav.date', locale, {
                      date: day(terms.nav.date, locale),
                    })}
                  </span>
                </span>
              ),
            },
            ...(terms.positionValue != null && holding === 0
              ? [
                  {
                    key: 'value',
                    label: t('partner.rach.side.value', locale),
                    value: <span className="iv-tnum">{money(terms.positionValue, locale)}</span>,
                  },
                ]
              : []),
          ]}
        />
      </section>
      <section className="iv-box iv-vstack par-rach-side" aria-labelledby="h-cal">
        <h2 className="iv-box__title" id="h-cal">
          {t('partner.rach.side.dates', locale)}
        </h2>
        <KeyValue
          stacked
          items={[
            {
              key: 'confirm',
              label: t(`partner.rach.side.confirm${f}` as 'partner.rach.side.confirm', locale),
              value: say('partner.rach.side.confirm.value', locale, {
                date: longDay(terms.dates.lastDay, locale, false),
              }),
            },
            {
              key: 'central',
              label: t('partner.rach.side.central', locale),
              value: (
                <>
                  {say('partner.rach.side.central.value', locale, { date: central })}
                  <span className="iv-mark">{t('partner.rach.side.central.zone', locale)}</span>
                </>
              ),
            },
            {
              key: 'payment',
              label: t('partner.rach.side.payment', locale),
              value: end
                ? say('partner.rach.side.payment.value', locale, { end })
                : t('partner.rach.side.payment.none', locale),
            },
          ]}
        />
        {terms.capBp != null && (
          <p className="iv-note">
            {say(`partner.rach.side.cap${f}` as 'partner.rach.side.cap', locale, {
              rate: formatPercent(terms.capBp / 100, { locale, decimals: 0 }),
            })}
          </p>
        )}
      </section>
    </>
  )

  return (
    <>
      <section className="iv-box par-banner" aria-label={t('partner.journey.banner', locale)}>
        <div className="par-banner__who">
          <Scope icon="person" />
          <div className="iv-vstack par-head__text">
            <p className="iv-t-footnote iv-muted">{t('partner.journey.banner', locale)}</p>
            <p className="par-banner__name">
              <b className="iv-t-title-3">{name}</b>
              <Badge>
                {t(
                  holder.type === 'person'
                    ? 'partner.client.person'
                    : 'partner.client.organisation',
                  locale,
                )}
              </Badge>
            </p>
          </div>
        </div>
        <dl className="par-banner__facts">
          <div>
            <dt className="iv-t-footnote iv-muted">{t('partner.journey.subscriber', locale)}</dt>
            <dd>{say('partner.journey.subscriber.own', locale, { name })}</dd>
          </div>
          <div>
            <dt className="iv-t-footnote iv-muted">{t('partner.rach.banner.position', locale)}</dt>
            <dd>
              {say('partner.rach.banner.position.value', locale, {
                fund,
                code: terms.shareClass.code,
                units: units(terms.heldScaled),
              })}
            </dd>
          </div>
          {end && (
            <div>
              <dt className="iv-t-footnote iv-muted">{t('partner.rach.banner.payment', locale)}</dt>
              <dd>{say('partner.rach.banner.payment.value', locale, { end })}</dd>
            </div>
          )}
        </dl>
      </section>
      <RedemptionDraft
        terms={{
          holderId: id,
          shareClassId: terms.shareClass.id,
          unitDecimals: d,
          rounding: terms.shareClass.rounding,
          availableScaled: terms.availableScaled,
          availableValue: terms.availableValue,
          nav: terms.nav,
          inRequestsNote,
        }}
        draft={draft && ask ? { id: draft.id, ask, savedAt: draft.updatedAt } : null}
        female={female}
        railTitle={railTitle}
        steps={[
          { label: t('partner.rach.step.amount', locale), state: 'current' },
          {
            label: t(`partner.rach.step.confirm${f}` as 'partner.rach.step.confirm', locale),
            state: 'todo',
            meta: say('partner.rach.step.confirm.meta', locale, {
              date: day(terms.dates.lastDay, locale),
            }),
          },
        ]}
        classLine={
          terms.shareClass.isin
            ? say('partner.rach.class', locale, {
                fund: terms.fund.name,
                code: terms.shareClass.code,
                isin: terms.shareClass.isin,
              })
            : say('partner.rach.class.noisin', locale, {
                fund: terms.fund.name,
                code: terms.shareClass.code,
              })
        }
        recent={terms.recentUnits}
        side={side}
        backHref={back}
        locale={locale}
      />
    </>
  )
}
