'use client'

import type { Locale } from '@1vest/i18n'
import { t } from '@1vest/i18n'
import { Button, Dialog, RadioCard, RadioCards, StatusBanner } from '@1vest/ui'
import { useEffect, useId, useState } from 'react'
import { counted, say } from '../../../lib/format'
import type { ShareMember } from '../../../lib/meeting-pack-shape'

/** What `core` answered to « Partager avec … ». */
export type ShareResult = 'shared' | 'needs_regeneration' | 'failed'

/**
 * A household's name inside a sentence: « foyer Mercadier » after « du » in French, as the design
 * writes it; a household with no name recorded goes by its reference member's, as PAR-21-foyer
 * names it, after « du foyer de », or « du foyer d’ » before a vowel (D2 v182 15 e). The key's
 * suffix says which.
 */
export function householdIn(
  name: string,
  locale: Locale,
): { name: string; of: '' | '.unnamed' | '.unnamed.elided' } {
  if (locale === 'fr' && /^Foyer\s/.test(name))
    return { name: name.charAt(0).toLocaleLowerCase('fr') + name.slice(1), of: '' }
  if (locale === 'fr' && /^[aeiouyhàâäéèêëîïôöùûüœæ]/i.test(name))
    return { name, of: '.unnamed.elided' }
  return { name, of: '.unnamed' }
}

/** « Antoine et Corentin Mercadier », « Olivier Santerre et Lise Aubrac ». */
export function namesOf(members: ShareMember[], locale: Locale): string {
  const list = new Intl.ListFormat(locale === 'fr' ? 'fr-FR' : 'en-GB', { type: 'conjunction' })
  const last = members[0]?.lastName
  if (members.length > 1 && last && members.every((m) => m.lastName === last && m.firstNames))
    return `${list.format(members.map((m) => m.firstNames))} ${last}`
  return list.format(members.map((m) => m.name))
}

/** « Alcyon Invest SAS et Morvelane SCI »: a member's companies, as a sentence lists them. */
export function companiesOf(companies: string[], locale: Locale): string {
  return new Intl.ListFormat(locale === 'fr' ? 'fr-FR' : 'en-GB', { type: 'conjunction' }).format(
    companies,
  )
}

/**
 * « de Morvelane SCI et d’Alcyon Invest SAS »: companies after « les montants » or « les
 * chiffres », each with its own « de » (D2 v192 15 h, 15 i).
 */
export function ofCompanies(companies: string[], locale: Locale): string {
  const each = companies.map((c) =>
    locale === 'fr' ? (/^[aeiouyhàâäéèêëîïôöùûüœæ]/i.test(c) ? `d’${c}` : `de ${c}`) : `of ${c}`,
  )
  return new Intl.ListFormat(locale === 'fr' ? 'fr-FR' : 'en-GB', { type: 'conjunction' }).format(
    each,
  )
}

/**
 * Whose figures each member chosen will read in the pack, beyond their own (D2 v167 11 b, 11 c):
 * the other, or the others, when every member is chosen and the pack reads no company; else the
 * household's other members, and their companies when the pack reads any (core's `companies`, or
 * a member's). The dialog's warning and the sentence once shared both say it.
 */
export function reachOf(
  chosen: number,
  members: ShareMember[],
  companies: string[] = [],
): 'other' | 'others' | 'household' | 'companies' {
  if (companies.length > 0 || members.some((m) => m.companies.length > 0)) return 'companies'
  if (chosen >= 2 && chosen === members.length) return chosen === 2 ? 'other' : 'others'
  return 'household'
}

/**
 * « Partager dans l'espace du client » for a household's pack (D2 v167 11 a to 11 c): the members
 * who hold in their own name, none ticked; a member who is a client through companies only is
 * listed, never choosable, with the reason. The warning names whom each chosen member will see.
 * A refusal while it is open (`core`'s needs_regeneration, D2 v169 13 e) replaces the list: it
 * described the household as it was.
 */
export function HouseholdShare({
  open,
  household,
  members,
  companies,
  former,
  busy,
  onShare,
  onRegenerate,
  onClose,
  locale,
}: {
  open: boolean
  /** The household's name, as the pack reads it. */
  household: string
  members: ShareMember[]
  /** The companies whose holdings the pack reads (core's `share.companies`). */
  companies: string[]
  /**
   * A household of one whose pack reads companies the member is no longer linked to (D2 v192
   * 15 h): a confirmation, with no one to choose, that names them.
   */
  former?: { member: ShareMember; companies: string[] }
  busy: boolean
  onShare: (holderIds: string[]) => Promise<ShareResult>
  onRegenerate: () => void
  onClose: () => void
  locale: Locale
}) {
  const pickId = useId()
  const [chosen, setChosen] = useState<string[]>([])
  const [refused, setRefused] = useState(false)
  // Each opening starts with no one ticked (11 a), whatever an earlier opening left.
  useEffect(() => {
    if (open) {
      setChosen([])
      setRefused(false)
    }
  }, [open])
  const close = () => {
    setChosen([])
    setRefused(false)
    onClose()
  }
  const inSentence = householdIn(household, locale)
  const title = former
    ? say(
        locale === 'fr' && /^[aeiouyhàâäéèêëîïôöùûüœæ]/i.test(former.member.name)
          ? 'partner.par71.share.title.of.elided'
          : 'partner.par71.share.title.of',
        locale,
        { name: former.member.name },
      )
    : say(`partner.par71.share.title${inSentence.of}`, locale, {
        name: inSentence.name,
      })
  const picked = members.filter((m) => m.holderId && chosen.includes(m.holderId))
  const choosable = members.filter((m) => m.holderId)

  if (refused) {
    return (
      <Dialog
        open={open}
        onClose={close}
        title={title}
        wide
        stack
        actions={
          <>
            <Button variant="secondary" onClick={close}>
              {t('partner.par71.share.close', locale)}
            </Button>
            <Button
              icon="refresh"
              onClick={() => {
                close()
                onRegenerate()
              }}
            >
              {t('partner.par71.regen.short', locale)}
            </Button>
          </>
        }
        locale={locale}
      >
        <StatusBanner
          tone="warning"
          role="alert"
          wide
          title={t('partner.par71.share.refused', locale)}
          locale={locale}
        >
          {` ${t('partner.par71.share.refused.text', locale)}`}
        </StatusBanner>
      </Dialog>
    )
  }

  if (former) {
    const gender = former.member.civility === 'Mme' ? 'f' : 'm'
    return (
      <Dialog
        open={open}
        onClose={close}
        title={title}
        wide
        stack
        actions={
          <>
            <Button variant="secondary" onClick={close}>
              {t('partner.par71.share.cancel', locale)}
            </Button>
            <Button
              busy={busy}
              onClick={async () => {
                const id = former.member.holderId
                if (!id || busy) return
                const result = await onShare([id])
                if (result === 'needs_regeneration') setRefused(true)
              }}
            >
              {say('partner.par71.share.go.with', locale, { name: former.member.name })}
            </Button>
          </>
        }
        locale={locale}
      >
        <p>{t(`partner.par71.share.former.lead.${gender}`, locale)}</p>
        <StatusBanner
          tone="warning"
          role="note"
          wide
          title={say('partner.par71.share.warn.one', locale, { names: former.member.name })}
          locale={locale}
        >
          {` ${say(
            `partner.par71.share.former.${former.companies.length > 1 ? 'many' : 'one'}.${gender}`,
            locale,
            { companies: ofCompanies(former.companies, locale) },
          )}`}
        </StatusBanner>
      </Dialog>
    )
  }

  const rest = `partner.par71.share.warn.${reachOf(picked.length, members, companies)}` as const
  const lead =
    picked.length === 0
      ? t('partner.par71.share.warn.none', locale)
      : say(
          picked.length === 1 ? 'partner.par71.share.warn.one' : 'partner.par71.share.warn.many',
          locale,
          {
            names: namesOf(picked, locale),
          },
        )

  return (
    <Dialog
      open={open}
      onClose={close}
      title={title}
      wide
      stack
      actions={
        <>
          <Button variant="secondary" onClick={close}>
            {t('partner.par71.share.cancel', locale)}
          </Button>
          <Button
            busy={busy}
            aria-disabled={picked.length === 0 || busy || undefined}
            aria-describedby={picked.length === 0 && choosable.length > 0 ? pickId : undefined}
            onClick={async () => {
              if (picked.length === 0 || busy) return
              const result = await onShare(picked.map((m) => m.holderId as string))
              if (result === 'needs_regeneration') setRefused(true)
              else if (result === 'shared') setChosen([])
            }}
          >
            {picked.length === 0
              ? t('partner.par71.share.go', locale)
              : counted('partner.par71.share.go.n', picked.length, locale)}
          </Button>
        </>
      }
      locale={locale}
    >
      <p>{t('partner.par71.share.lead', locale)}</p>
      <RadioCards
        legend={
          <>
            {t('partner.par71.share.legend', locale)}{' '}
            <small>{t('partner.par71.share.legend.hint', locale)}</small>
          </>
        }
      >
        {members.map((m) => (
          <RadioCard
            key={m.personId}
            multiple
            label={m.name}
            disabled={!m.holderId}
            checked={Boolean(m.holderId && chosen.includes(m.holderId))}
            onChange={(event) => {
              const id = m.holderId
              if (!id) return
              setChosen((was) =>
                event.target.checked ? [...was, id] : was.filter((x) => x !== id),
              )
            }}
            description={
              m.holderId
                ? m.companies.length > 0
                  ? say('partner.par71.share.both', locale, {
                      companies: companiesOf(m.companies, locale),
                    })
                  : t('partner.par71.share.own', locale)
                : say(`partner.par71.share.through.${m.civility === 'Mme' ? 'f' : 'm'}`, locale, {
                    companies: companiesOf(m.companies, locale),
                  })
            }
          />
        ))}
      </RadioCards>
      <StatusBanner tone="warning" role="note" wide title={lead} locale={locale}>
        {` ${t(rest, locale)}`}
      </StatusBanner>
      {picked.length === 0 && choosable.length > 0 && (
        <p className="iv-t-footnote iv-muted" id={pickId}>
          {t('partner.par71.share.pick', locale)}
        </p>
      )}
    </Dialog>
  )
}
