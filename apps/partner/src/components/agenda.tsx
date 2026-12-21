'use client'

import type { Locale } from '@1vest/i18n'
import {
  Button,
  ButtonLink,
  Dialog,
  List,
  ListItem,
  MonthCalendar,
  type MonthEvent,
  Note,
  SegmentedControl,
} from '@1vest/ui'
import NextLink from 'next/link'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { type ComponentProps, type ReactNode, useEffect, useState } from 'react'
import { rememberView } from '../app/(espace)/agenda/actions'

/** The filters of PAR-27: a form read by the server, sent again at each change. */
export function AgendaFilters({
  children,
  className,
}: {
  children: ReactNode
  className?: string
}) {
  return (
    <form
      method="get"
      className={className}
      onChange={(event) => event.currentTarget.requestSubmit()}
    >
      {children}
    </form>
  )
}

/**
 * « Par semaine » or « Par mois » (D2 `PAR-27`, `PAR-27-etats` 2): kept in the address (`par=mois`),
 * so that the server draws it and a link keeps it.
 */
export function AgendaGrouping({
  value,
  texts,
}: {
  value: 'week' | 'month'
  texts: { label: string; week: string; month: string }
}) {
  const router = useRouter()
  const path = usePathname()
  const params = useSearchParams()
  return (
    <SegmentedControl
      label={texts.label}
      value={value}
      options={[
        { value: 'week', label: texts.week },
        { value: 'month', label: texts.month },
      ]}
      onChange={(next) => {
        const query = new URLSearchParams(params.toString())
        if (next === 'month') query.set('par', 'mois')
        else query.delete('par')
        const text = query.toString()
        router.push(text ? `${path}?${text}` : path, { scroll: false })
      }}
    />
  )
}

/**
 * « Affichage »: « Liste » or « Mois » (D2 v157 `PAR-27-etats` 11), at the end of the filters'
 * row in both views. The view is in the address (`vue`) and kept for the session; the month
 * view always opens on the current month (`mois` dropped), the filters and « Période » kept.
 */
export function AgendaView({
  value,
  texts,
}: {
  value: 'list' | 'month'
  texts: { label: string; list: string; month: string }
}) {
  const router = useRouter()
  const path = usePathname()
  const params = useSearchParams()
  // The choice shows at once; the server's view takes over when the page comes.
  const [shown, setShown] = useState(value)
  useEffect(() => setShown(value), [value])
  return (
    <SegmentedControl
      label={texts.label}
      value={shown}
      options={[
        { value: 'list', label: texts.list },
        { value: 'month', label: texts.month },
      ]}
      onChange={(next) => {
        const view = next === 'month' ? 'month' : 'list'
        setShown(view)
        const query = new URLSearchParams(params.toString())
        query.set('vue', view === 'month' ? 'mois' : 'liste')
        query.delete('mois')
        router.push(`${path}?${query.toString()}`, { scroll: false })
        // Kept for the session, without holding the change of view: the address already says it.
        rememberView(view).catch(() => undefined)
      }}
    />
  )
}

/**
 * PAR-27 « Mois » (D2 v153 `PAR-27-mois`): the kit's MonthCalendar on the adviser's side (D0
 * v107), its links the router's, another month asked for through the address (`mois=YYYY-MM`).
 */
export function AgendaMonth(
  props: Omit<ComponentProps<typeof MonthCalendar>, 'onMonth' | 'linkAs' | 'events'> & {
    events: MonthEvent[]
  },
) {
  const router = useRouter()
  const path = usePathname()
  const params = useSearchParams()
  return (
    <MonthCalendar
      {...props}
      linkAs={NextLink}
      onMonth={(month) => {
        const query = new URLSearchParams(params.toString())
        query.set('vue', 'mois')
        query.set('mois', month)
        router.push(`${path}?${query.toString()}`, { scroll: false })
      }}
    />
  )
}

export type FundsDialogTexts = {
  button: string
  title: string
  event: string
  rule: string
  none: string
  all: string
  close: string
  subscribe: string
}

/**
 * « Fonds ouverts pour ce montant » (D2 `PAR-27-etats` 1 and 3): the funds the server listed by
 * rule for a distribution's amount, in a Dialog; « Nouvelle souscription » opens the journey for
 * this client and this class.
 */
export function FundsForAmount({
  holderId,
  funds,
  over,
  texts,
  locale,
}: {
  holderId: string
  funds: { id: string; name: string; classId: string; line: string }[]
  over: string[]
  texts: FundsDialogTexts
  locale: Locale
}) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button variant="secondary" size="sm" onClick={() => setOpen(true)}>
        {texts.button}
      </Button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title={texts.title}
        wide
        actions={
          <>
            {funds.length === 0 && (
              <ButtonLink as={NextLink} variant="secondary" href="/fonds">
                {texts.all}
              </ButtonLink>
            )}
            {/* With no fund, « Fermer » is the primary action beside « Voir les fonds » (state 3). */}
            <Button variant={funds.length ? 'tertiary' : 'primary'} onClick={() => setOpen(false)}>
              {texts.close}
            </Button>
          </>
        }
        locale={locale}
      >
        {funds.length > 0 ? (
          <>
            <p>{texts.event}</p>
            <List>
              {funds.map((f) => (
                <ListItem
                  key={f.id}
                  title={f.name}
                  meta={f.line}
                  trail={
                    <ButtonLink
                      as={NextLink}
                      variant="secondary"
                      size="sm"
                      href={`/souscriptions/nouvelle?client=${encodeURIComponent(holderId)}&part=${encodeURIComponent(f.classId)}`}
                    >
                      {texts.subscribe}
                    </ButtonLink>
                  }
                />
              ))}
            </List>
            {/* The funds left out for their minimum: one sentence each, in one paragraph. */}
            {over.length > 0 && (
              <p className="iv-t-footnote iv-muted">
                {over.map((line, n) => (
                  <span key={line}>
                    {n > 0 && <br />}
                    {line}
                  </span>
                ))}
              </p>
            )}
            <Note>{texts.rule}</Note>
          </>
        ) : (
          <p>{texts.none}</p>
        )}
      </Dialog>
    </>
  )
}
