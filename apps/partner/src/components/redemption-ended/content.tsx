import { type Locale, type MessageKey, t } from '@1vest/i18n'
import { DocumentOpen } from '@1vest/portal/documents'
import type { RedemptionDetail } from '@1vest/portal/redemptions/server'
import { Badge, ButtonLink, DemoTag, formatPercent, Icon, KeyValue } from '@1vest/ui'
import NextLink from 'next/link'
import type { ReactNode } from 'react'
import { clock, day, money, say } from '../../lib/format'
import { navText, unitsText } from '../../lib/redemption'
import { badgeOf } from '../../lib/redemption-requests'

/** The statuses of a request that has ended: its panel, never its card on the « Synthèse ». */
export const ENDED = ['executed', 'partly_executed', 'not_executed', 'cancelled']

type Holder = { female: boolean; company: boolean }

/**
 * The read-only panel of an ended request (D2 v182 `PAR-21-rachat-fin`, #765, states 10 a to
 * 10 e): the notice's figures (units served of those asked, the unit value and its date, the
 * amount to pay then paid, the units left), who confirmed and when it was centralised; not
 * executed, the client's sentence written from the run's outcome, never the back office's free
 * text (D2 v190, 10 c, 10 d and 10 d bis); cancelled, who prepared and who cancelled it. No action on
 * the request; « Préparer un rachat » opens a new one, served in part, not executed or cancelled,
 * while the firm may ask one (`again`). Executed, whole or in part, « Voir l'avis d'opéré » opens
 * the client's notice, filed at execution (#841), and 10 a says she received it.
 */
export function endedContent({
  r,
  holder,
  capBp,
  againHref,
  locale,
}: {
  r: RedemptionDetail
  holder: Holder
  /** The class's cap on its net assets, for a request the run's cap served in part or not. */
  capBp: number | null
  /** « Préparer un rachat », where the firm may ask one today; null otherwise. */
  againHref: string | null
  locale: Locale
}): { title: string; sub: string; body: ReactNode } {
  const f = holder.female ? '.f' : ''
  const decimals = r.shareClass.unitDecimals
  const units = (scaled: number) => unitsText(scaled, decimals, locale)
  const byAmount = r.kind === 'amount' && r.amount != null
  const asked = r.unitsScaled ?? 0
  const served = r.servedScaled ?? 0
  const left = r.position.heldScaled
  const centralisation = day(r.dates.centralisation, locale)
  const navOn = r.execution ? day(r.execution.navDate, locale) : ''
  const example = r.execution?.example === true ? <DemoTag locale={locale} /> : null
  const cap = capBp != null ? formatPercent(capBp / 100, { locale, decimals: 0 }) : null
  const capped = r.outcome?.reason === 'cap'
  const lacking = r.outcome?.reason === 'units_held'
  const end = r.account?.ibanEnd ?? null
  const num = (text: string) => <span className="iv-tnum">{text}</span>

  // « Par Camille Vasseur, le … »: whoever `core` names. A person acts for herself, so her own
  // name stands in; a company's representative is never guessed: the day and hour alone.
  const by = (name: string | null | undefined, at: string) => {
    const who = name ?? (holder.company ? null : r.holder.name)
    const when = { date: day(at, locale), time: clock(at, locale) }
    return who
      ? say('partner.rf.at', locale, { name: who, ...when })
      : say('partner.rf.when', locale, when)
  }
  type Row = { key: string; label: string; value: ReactNode }
  const rows: Row[] = [
    ...(r.reference
      ? [{ key: 'reference', label: t('partner.rf.reference', locale), value: r.reference }]
      : []),
    {
      key: 'fund',
      label: t('partner.rf.fund', locale),
      value: say('partner.share_class', locale, { fund: r.fund.name, code: r.shareClass.code }),
    },
  ]
  const askedAmount: Row = {
    key: 'amount',
    label: t('partner.rf.amount', locale),
    value: num(money(r.amount ?? 0, locale)),
  }
  const servedRow: Row = {
    key: 'served',
    label: t('partner.rf.served', locale),
    // « 30 sur 50 », as she reads it (D1 `RachatPaiementEtats`); by amount, the units it got.
    value: num(
      byAmount
        ? units(served)
        : say('partner.rf.served.of', locale, { units: units(served), asked: units(asked) }),
    ),
  }
  const leftRow: Row = { key: 'left', label: t('partner.rf.left', locale), value: num(units(left)) }
  const confirmedRow: Row[] = r.confirmedAt
    ? [
        {
          key: 'confirmed',
          label: t('partner.rf.confirmed', locale),
          value: by(r.confirmedByName, r.confirmedAt),
        },
      ]
    : []

  let note = ''
  let again = false
  if (r.status === 'executed' || r.status === 'partly_executed') {
    const partly = r.status === 'partly_executed'
    const sent = r.execution?.paidAt ?? null
    const due = r.execution?.paymentBy ?? null
    const mark = sent
      ? end
        ? say('partner.rf.paid.mark', locale, { date: day(sent, locale), end })
        : say('partner.rf.paid.mark.plain', locale, { date: day(sent, locale) })
      : due
        ? end
          ? say('partner.rf.to_pay.mark', locale, { date: day(due, locale), end })
          : say('partner.rf.to_pay.mark.plain', locale, { date: day(due, locale) })
        : null
    rows.push(
      ...(byAmount ? [askedAmount] : []),
      servedRow,
      ...(r.execution?.navValue
        ? [
            {
              key: 'nav',
              label: t('partner.rf.nav', locale),
              value: (
                <span className="iv-tnum">
                  {say('partner.rf.nav.value', locale, {
                    nav: navText(r.execution.navValue, locale),
                    date: navOn,
                  })}
                  {example && <> {example}</>}
                </span>
              ),
            },
          ]
        : []),
      {
        key: 'paid',
        label: t(sent ? 'partner.rf.paid' : 'partner.rf.to_pay', locale),
        value: (
          <span className="iv-tnum">
            {money(r.paidAmount ?? 0, locale)}
            {mark && <span className="iv-mark">{mark}</span>}
          </span>
        ),
      },
      leftRow,
      ...confirmedRow,
      {
        key: 'centralised',
        label: t('partner.rf.centralised', locale),
        value: say('partner.rach.box.centralised.value', locale, { date: centralisation }),
      },
    )
    if (!partly) {
      // 10 a says on which value it was executed; paid (10 b), the frame has no footnote.
      note =
        r.execution && !sent
          ? [
              say('partner.rf.note.executed', locale, { date: navOn }),
              r.notice ? t(`partner.rf.note.received${f}` as MessageKey, locale) : '',
            ]
              .filter(Boolean)
              .join(' ')
          : ''
    } else {
      // The reason the notice gives (D2 v182 10 c): the run's cap, or fewer units held.
      const why = capped
        ? cap
          ? say('partner.rf.note.cap', locale, { cap })
          : t('partner.rf.note.cap.plain', locale)
        : r.outcome?.reason === 'units_held'
          ? t(`partner.rf.note.units${f}` as MessageKey, locale)
          : ''
      const unserved = Math.max(asked - served, 0)
      const rest = byAmount
        ? t('partner.rf.note.unserved.amount', locale)
        : unserved === 10 ** decimals
          ? t('partner.rf.note.unserved.one', locale)
          : say('partner.rf.note.unserved', locale, { units: units(unserved) })
      note = [why, rest].filter(Boolean).join(' ')
      again = true
    }
  } else if (r.status === 'not_executed') {
    rows.push(
      ...(byAmount ? [askedAmount] : []),
      {
        key: 'served',
        label: t('partner.rf.served', locale),
        value: num(
          byAmount
            ? units(0)
            : say('partner.rf.served.of', locale, { units: units(0), asked: units(asked) }),
        ),
      },
      ...(r.outcome
        ? [
            {
              key: 'reason',
              label: t('partner.rf.reason', locale),
              value: capped
                ? cap
                  ? say('partner.rf.reason.cap', locale, { cap })
                  : t('partner.rf.reason.cap.plain', locale)
                : t('partner.rf.reason.units', locale),
            },
          ]
        : []),
      // For want of units (10 d bis), the frame has no « Parts restantes ».
      ...(lacking ? [] : [leftRow]),
      ...confirmedRow,
      {
        key: 'not',
        label: t('partner.rf.not', locale),
        value: say('partner.rf.not.value', locale, {
          date: r.executedAt ? day(r.executedAt, locale) : centralisation,
        }),
      },
    )
    // Under the run's cap there is no reason to lift: the next centralisation (10 d). For want
    // of units, the reason to lift and nothing else (D2 v190 10 d bis).
    const next = capped ? '.next' : ''
    note = lacking
      ? t('partner.rf.note.not.lifted', locale)
      : byAmount
        ? t(`partner.rf.note.not.amount${next}${f}` as MessageKey, locale)
        : say(`partner.rf.note.not${next}${f}` as MessageKey, locale, { units: units(asked) })
    again = true
  } else {
    // Cancelled by her, before the centralisation: nothing was executed, no value nor amount.
    const cancelledAt = r.cancelledAt ?? r.updatedAt
    rows.push(
      byAmount
        ? askedAmount
        : { key: 'units', label: t('partner.rf.units', locale), value: num(units(asked)) },
      ...(r.preparedBy
        ? [
            {
              key: 'prepared',
              label: t('partner.rf.prepared', locale),
              value: say('partner.rf.on', locale, {
                name: r.preparedBy.name,
                date: day(r.requestedAt, locale),
              }),
            },
          ]
        : []),
      {
        key: 'cancelled',
        label: t('partner.rf.cancelled', locale),
        value: by(r.cancelledByName, cancelledAt),
      },
    )
    note = byAmount
      ? t('partner.rf.note.cancelled.amount', locale)
      : say('partner.rf.note.cancelled', locale, { units: units(asked) })
    again = true
  }

  // Executed, whole or in part: the notice filed for the client (10 a to 10 c).
  const notice =
    r.status === 'executed' || r.status === 'partly_executed' ? (r.notice ?? null) : null
  const badge = badgeOf(r.status, holder, locale)
  return {
    title: say('partner.rf.title', locale, { reference: r.reference ?? '' }),
    sub: say('partner.rf.sub', locale, {
      name: r.holder.name,
      fund: r.fund.shortName ?? r.fund.name,
      code: r.shareClass.code,
    }),
    body: (
      <div className="par-rf">
        <p className="par-rf__badge">
          <Badge tone={badge.tone}>{badge.label}</Badge>
        </p>
        <KeyValue items={rows} />
        {note && <p className="iv-t-footnote iv-muted par-rf__note">{note}</p>}
        {(notice || (again && againHref)) && (
          <p className="par-rf__actions">
            {notice && (
              // A file, read in the viewer (D2 v213 PAR-visionneuse); « Télécharger » there saves it.
              <DocumentOpen
                href={`/telecharger/${notice.id}`}
                title={t('partner.rf.notice', locale)}
                meta={say('partner.share_class', locale, {
                  fund: r.fund.name,
                  code: r.shareClass.code,
                })}
                className="iv-button iv-button--tertiary iv-button--sm"
                locale={locale}
              >
                <Icon name="document" size="sm" />
                {t('partner.rf.notice', locale)}
              </DocumentOpen>
            )}
            {again && againHref && (
              <ButtonLink as={NextLink} href={againHref} variant="secondary" size="sm">
                {t('partner.rf.again', locale)}
              </ButtonLink>
            )}
          </p>
        )}
      </div>
    ),
  }
}
