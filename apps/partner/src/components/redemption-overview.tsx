import { type Locale, t } from '@1vest/i18n'
import { type RedemptionDetail, redemptionCalls } from '@1vest/portal/redemptions/server'
import { Badge, KeyValue, ListItem } from '@1vest/ui'
import { withdrawRedemptionDraft } from '../app/(parcours)/clients/[id]/rachat/actions'
import { clock, day, money, say } from '../lib/format'
import { dayMonth, unitsText } from '../lib/redemption'
import { RedemptionDraftBox } from './redemption-draft-box'
import './redemption.css'

/**
 * The firm's redemption requests on the client's « Synthèse » (D2 v153 `PAR-21-rachat-etats`,
 * states 5 and 6; D2 v166 `PAR-21-rachat-suite` 7 a, 7 b and 8): its draft, which it resumes or
 * withdraws; sent and waiting for her code, « Confirmer la demande de rachat » in « Ce qui est
 * attendu », owned by the client; confirmed, then centralised, until the execution. Once
 * executed, cancelled or not served, the request lives on as its position's line.
 */
export async function redemptionOverview(
  holderId: string,
  female: boolean,
  locale: Locale,
  company: boolean,
) {
  const calls = redemptionCalls('partner')
  // `core` failing on the requests leaves the synthèse readable, without them.
  const lines = (await calls.list(holderId).catch(() => [])).filter((l) =>
    ['draft', 'awaiting_confirmation', 'requested', 'centralised'].includes(l.status),
  )
  const requests = (
    await Promise.all(lines.map((l) => calls.detail(l.id).catch(() => null)))
  ).filter((r): r is RedemptionDetail => r !== null)
  const f = female ? '.f' : ''
  const unitsOf = (r: RedemptionDetail) =>
    unitsText(r.estimate?.unitsScaled ?? r.unitsScaled ?? 0, r.shareClass.unitDecimals, locale)
  const fundOf = (r: RedemptionDetail) => r.fund.shortName ?? r.fund.name

  const boxes = requests.map((r) => {
    const draft = r.status === 'draft'
    const awaiting = r.status === 'awaiting_confirmation'
    const centralised = r.status === 'centralised'
    const byAmount = r.kind === 'amount' && r.amount != null
    const central = day(r.dates.centralisation, locale)
    const what = { fund: fundOf(r), code: r.shareClass.code }
    const rows = [
      // A draft is numbered when it is sent (D2 v182 `PAR-21-rachat-suite` 8).
      ...(r.reference || draft
        ? [
            {
              key: 'ref',
              label: t('partner.rach.box.reference', locale),
              value:
                r.reference ??
                t(
                  `partner.rach.box.reference.later${company ? '.co' : f}` as 'partner.rach.box.reference.later',
                  locale,
                ),
            },
          ]
        : []),
      // 7 a: an amount asked comes first; its units are known at the execution.
      ...(byAmount
        ? [
            {
              key: 'amount',
              label: t('partner.rach.box.amount', locale),
              value: (
                <span className="iv-tnum">
                  {say('partner.rach.box.amount.value', locale, {
                    amount: money(r.amount ?? 0, locale),
                    ...what,
                  })}
                </span>
              ),
            },
          ]
        : []),
      ...(byAmount && draft
        ? []
        : [
            {
              key: 'units',
              label: t('partner.rach.box.units', locale),
              value: byAmount ? (
                t('partner.rach.box.units.later', locale)
              ) : (
                <span className="iv-tnum">
                  {say('partner.rach.box.units.value', locale, { units: unitsOf(r), ...what })}
                </span>
              ),
            },
          ]),
      ...(draft
        ? [
            {
              key: 'prepared',
              label: t('partner.rach.box.prepared', locale),
              value: say('partner.rach.box.prepared.at', locale, {
                name: r.preparedBy?.name ?? '',
                date: day(r.updatedAt, locale),
                time: clock(r.updatedAt, locale),
              }),
            },
            {
              key: 'sent',
              label: t(`partner.rach.box.sent${f}` as 'partner.rach.box.sent', locale),
              value: t('partner.rach.box.sent.no', locale),
            },
          ]
        : awaiting
          ? [
              {
                key: 'prepared',
                label: t('partner.rach.box.prepared', locale),
                value: say('partner.rach.box.prepared.value', locale, {
                  name: r.preparedBy?.name ?? '',
                  date: day(r.requestedAt, locale),
                }),
              },
              {
                key: 'central',
                label: t('partner.rach.box.central', locale),
                value: say(
                  `partner.rach.box.central.if${f}` as 'partner.rach.box.central.if',
                  locale,
                  {
                    date: central,
                    last: day(r.dates.lastDay, locale),
                  },
                ),
              },
            ]
          : [
              {
                key: 'confirmed',
                label: t('partner.rach.box.confirmed.row', locale),
                value: say('partner.rach.box.confirmed.value', locale, {
                  name: r.holder.name,
                  date: day(r.confirmedAt ?? r.requestedAt, locale),
                  time: clock(r.confirmedAt ?? r.requestedAt, locale),
                }),
              },
              centralised
                ? {
                    key: 'central',
                    label: t('partner.rach.box.centralised.row', locale),
                    value: say('partner.rach.box.centralised.value', locale, { date: central }),
                  }
                : {
                    key: 'central',
                    label: t('partner.rach.box.central', locale),
                    value: say('partner.rach.box.central.value', locale, { date: central }),
                  },
            ]),
    ]
    const head = (
      <>
        <div className="iv-box__head">
          <h2 id={`rachat-${r.id}`} className="iv-box__title">
            {t('partner.rach.box', locale)}
          </h2>
          <Badge tone={draft ? 'plain' : awaiting ? 'warning' : 'info'}>
            {t(
              draft
                ? 'partner.rach.box.draft'
                : awaiting
                  ? 'partner.rach.box.awaiting'
                  : centralised
                    ? 'partner.rach.box.centralised'
                    : 'partner.rach.box.confirmed',
              locale,
            )}
          </Badge>
        </div>
        <KeyValue items={rows} />
      </>
    )
    if (draft) {
      return (
        <RedemptionDraftBox
          key={r.id}
          id={r.id}
          resumeHref={`/clients/${holderId}/rachat?part=${r.shareClass.id}`}
          body={say('partner.rach.withdraw.body', locale, { name: r.holder.name })}
          withdraw={withdrawRedemptionDraft}
          locale={locale}
        >
          {head}
          <p className="iv-t-footnote iv-muted par-rach-after">
            {t(`partner.rach.box.draft.note${f}` as 'partner.rach.box.draft.note', locale)}
          </p>
        </RedemptionDraftBox>
      )
    }
    // 7 b: centralised, it no longer cancels; what it says depends on what was asked.
    const after = centralised
      ? [
          t(
            `partner.rach.box.after.central.${byAmount ? 'amount' : 'units'}${f}` as 'partner.rach.box.after.central.units',
            locale,
          ),
          ...(r.capped ? [t('partner.rach.box.after.capped', locale)] : []),
        ].join(' ')
      : t(`partner.rach.box.after${f}` as 'partner.rach.box.after', locale)
    return (
      <section key={r.id} className="iv-box" aria-labelledby={`rachat-${r.id}`}>
        {head}
        {!awaiting && <p className="iv-t-footnote iv-muted par-rach-after">{after}</p>}
      </section>
    )
  })

  const expected = requests
    .filter((r) => r.status === 'awaiting_confirmation')
    .map((r) => (
      <ListItem
        key={`rachat-${r.id}`}
        icon="signature"
        title={t('partner.rach.expected', locale)}
        meta={say('partner.rach.expected.meta', locale, {
          reference: r.reference ?? '',
          fund: fundOf(r),
          // By amount, the amount asked: its units are known at the execution (D2 v166 7 a).
          what:
            r.kind === 'amount' && r.amount != null
              ? money(r.amount, locale)
              : say('partner.rach.expected.units', locale, { units: unitsOf(r) }),
          last: day(r.dates.lastDay, locale),
          central: dayMonth(r.dates.centralisation, locale),
        })}
        trail={
          <span className="iv-owner">
            <span className="iv-sr">{t('partner.client.expected.owner', locale)}</span>
            {t('partner.client.owner.client', locale)}
          </span>
        }
      />
    ))

  return { boxes, expected }
}
