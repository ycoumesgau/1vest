import type { Locale, MessageKey } from '@1vest/i18n'
import { Badge, Icon, KeyValue } from '@1vest/ui'
import NextLink from 'next/link'
import type { FirmView } from '../lib/core'
import { day, say } from '../lib/format'
import type { Gender } from './firm'

/**
 * PAR-60 « Convention de distribution » (D2 v145), held by 1vest: its days, and while a version
 * signed is to come, the day the one in force ends and the next (D2 v188 `PAR-51-a-venir`, 7 b);
 * a first agreement to come reads « À venir », its first day and that no class is open before it
 * (D2 v189 7 f, 7 g).
 */
export function Agreement({
  firm,
  head,
  genders,
  locale,
}: {
  firm: FirmView
  head: boolean
  genders: Record<string, Gender>
  locale: Locale
}) {
  const a = firm.agreement
  const firstHead = firm.team.find((m) => m.role === 'firm_admin')
  const note: MessageKey = head
    ? 'partner.firm.agreement.note'
    : `partner.firm.agreement.note.adviser.${(firstHead && genders[firstHead.userId]) ?? 'm'}`
  return (
    <section className="iv-box" aria-labelledby="par-firm-agreement">
      <div className="iv-box__head">
        <h2 id="par-firm-agreement" className="iv-box__title">
          {say('partner.firm.agreement', locale)}
        </h2>
        {a && (
          <Badge tone={a.inForce ? 'success' : a.startsOn ? 'info' : 'neutral'}>
            {say(
              a.inForce
                ? 'partner.firm.agreement.in_force'
                : a.startsOn
                  ? 'partner.firm.agreement.upcoming'
                  : 'partner.firm.agreement.ended',
              locale,
            )}
          </Badge>
        )}
      </div>
      {a ? (
        <KeyValue
          items={[
            { label: say('partner.firm.agreement.signed', locale), value: day(a.signedOn, locale) },
            // A first agreement to come reads its first day (D2 v188 `PAR-51-a-venir`).
            ...(a.startsOn
              ? [
                  {
                    label: say('partner.firm.agreement.from', locale),
                    value: day(a.startsOn, locale),
                  },
                ]
              : []),
            ...(a.startsOn && !a.validUntil
              ? []
              : [
                  {
                    // The version in force ends the day before the next (7 b).
                    label: say(
                      a.next ? 'partner.firm.agreement.until.next' : 'partner.firm.agreement.until',
                      locale,
                    ),
                    value: a.validUntil
                      ? day(a.validUntil, locale)
                      : say('partner.firm.agreement.open', locale),
                  },
                ]),
            ...(a.next
              ? [
                  {
                    label: say('partner.firm.agreement.next', locale),
                    value: (
                      <>
                        {say('partner.firm.agreement.next.value', locale, {
                          n: a.next.version - 1,
                          signed: day(a.next.signedOn, locale),
                          starts: day(a.next.startsOn, locale),
                        })}
                        {/* The firm head reads the PDF in « Documents du cabinet »; an adviser,
                            the dates only (rule 5). */}
                        {head && (
                          <>
                            {' · '}
                            <NextLink className="iv-link" href="/documents#h-docs-firm">
                              {say('partner.firm.agreement.next.link', locale)}
                            </NextLink>
                          </>
                        )}
                      </>
                    ),
                  },
                ]
              : []),
          ]}
        />
      ) : (
        <p className="iv-t-body">{say('partner.firm.agreement.none', locale)}</p>
      )}
      {/* A first agreement to come (D2 v189 `PAR-51-a-venir` 7 f, 7 g, #820): no class is open
          before its first day; the firm head reads the signed PDF in « Documents du cabinet ». */}
      {a?.startsOn && !a.inForce && (
        <p className="iv-note par-firm__upcoming">
          <Icon name="info" />
          <span>
            {say('partner.firm.agreement.upcoming.note', locale, {
              date: day(a.startsOn, locale),
            })}
            {head && (
              <>
                {' '}
                <NextLink className="iv-link" href="/documents#h-docs-firm">
                  {say('partner.firm.agreement.upcoming.link', locale)}
                </NextLink>
              </>
            )}
          </span>
        </p>
      )}
      <p className="iv-t-footnote iv-muted par-firm__kept">{say(note, locale)}</p>
    </section>
  )
}
