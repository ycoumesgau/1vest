'use client'

import { type Locale, t } from '@1vest/i18n'
import { Icon, JourneyShell, type JourneyStep, SaveState, StatusBanner } from '@1vest/ui'
import NextLink from 'next/link'
import { useRouter } from 'next/navigation'
import type { ReactNode } from 'react'

/**
 * The frame of a step of PAR-22 « Dossier de la société » (D2 v198): the rail of six steps, the
 * step's title and save line, its foot. In update mode (D2 v184 `PAR-26-aide` 20 a), no rail and
 * no « Continuer »: a link back to « Aider le client » above the title, « Annuler » and
 * « Enregistrer et revenir » in the foot.
 */
export function CompanyShell({
  steps,
  railTitle,
  title,
  savedAt,
  back,
  next,
  update,
  closed = null,
  fields = 'required',
  onLeave,
  children,
  locale,
}: {
  steps: JourneyStep[]
  railTitle: string
  title: string
  /** « Enregistré à 10:14 »: when the file was last saved, Paris time. */
  savedAt?: string | null
  /** The foot's way back: « Reprendre plus tard » on step 1, « Retour » after. */
  back: { label: string; href: string }
  /** Left out on a file sent or in review (D2 v215 10 b): the foot keeps « Retour à la fiche client ». */
  next?: {
    label: string
    type?: 'button' | 'submit'
    href?: string
    busy?: boolean
    icon?: 'send'
    disabled?: boolean
    describedBy?: string
  }
  /** Update mode: where « Aider le client » is, and the name it helps. */
  update?: { href: string; label: string; heading: ReactNode } | null
  /**
   * A file sent or with 1vest (D2 v215 10 b), on a step that draws no banner of its own: why it
   * reads only, and the foot's « Retour à la fiche client » alone.
   */
  closed?: { text: string; clientHref: string } | null
  fields?: 'required' | 'optional' | null
  /**
   * Update mode: « Annuler » and the link back ask first when the step holds something not saved
   * (D2 v184 `PAR-26-aide` 20 a, as 18 f); `go` leaves once answered.
   */
  onLeave?: (go: () => void) => void
  children: ReactNode
  locale: Locale
}) {
  const router = useRouter()
  const go = (href: string) => () => router.push(href)
  const save = savedAt ? <SaveState state="saved" time={savedAt} locale={locale} /> : undefined
  if (closed && !update) {
    return (
      <JourneyShell
        railTitle={railTitle}
        railLabel={t('partner.company.rail.label', locale)}
        steps={steps}
        title={title}
        heading="h1"
        save={save}
        linkAs={NextLink}
        later={{
          label: t('partner.company.edit.back_to_client', locale),
          onClick: go(closed.clientHref),
        }}
        locale={locale}
      >
        <div className="iv-vstack par-company__main">
          <StatusBanner tone="info" wide locale={locale}>
            {closed.text}
          </StatusBanner>
          {children}
        </div>
      </JourneyShell>
    )
  }
  const action = next
    ? {
        label: next.label,
        type: next.type ?? 'button',
        busy: next.busy,
        icon: next.icon,
        disabled: next.disabled,
        describedBy: next.describedBy,
        onClick: next.href ? go(next.href) : undefined,
      }
    : undefined
  if (update) {
    return (
      <JourneyShell
        phases={update.heading}
        title={title}
        heading="h1"
        back={
          <NextLink
            className="iv-link iv-link--back"
            href={update.href}
            onClick={
              onLeave
                ? (event) => {
                    event.preventDefault()
                    onLeave(go(update.href))
                  }
                : undefined
            }
          >
            <Icon name="chevron-left" />
            {update.label}
          </NextLink>
        }
        save={save}
        fields={fields ?? undefined}
        linkAs={NextLink}
        later={{
          label: t('partner.company.update.cancel', locale),
          onClick: onLeave ? () => onLeave(go(update.href)) : go(update.href),
        }}
        next={action && { ...action, label: t('partner.company.update.save', locale) }}
        locale={locale}
      >
        {children}
      </JourneyShell>
    )
  }
  return (
    <JourneyShell
      railTitle={railTitle}
      railLabel={t('partner.company.rail.label', locale)}
      steps={steps}
      title={title}
      heading="h1"
      save={save}
      fields={fields ?? undefined}
      linkAs={NextLink}
      later={{ label: back.label, onClick: go(back.href) }}
      next={action}
      locale={locale}
    >
      {children}
    </JourneyShell>
  )
}
