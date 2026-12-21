'use client'

import { type Locale, t } from '@1vest/i18n'
import {
  Badge,
  Button,
  fill,
  formatDate,
  Icon,
  StatusBanner,
  Toast,
  Toasts,
  ViewContainer,
  type ViewNotice,
} from '@1vest/ui'
import { useRouter } from 'next/navigation'
import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react'
import { sourceLabel } from './chat'
import { PINNED_SECTION, pdfRequest, savePdf } from './pins'
import { sourcesOf, type View } from './present'
import { ASSISTANT_BASE } from './provider'
import { GeneratedView } from './view'

/**
 * « Vues épinglées » on a home (#447, #491, #492): INV-10 (D1 v241 `AccueilVuesEpinglees`,
 * `MAccueilVuesEpinglees`) and PAR-10 (D2 v159 `Main`, `PAR-10-vues`). Each pin comes from core's
 * list, filled now under the session's rights, the most recently pinned first; a view those
 * rights no longer fill keeps its title and offers « Retirer » alone. With no pin, no section.
 */

/** A pin as core lists it (`GET …/assistant/pins`). */
export type PinItem = {
  id: string
  title: string
  pinnedAt: string
  conversationId: string | null
  toolCallId: string | null
  /** Absent from the titles core gives before the figures (`?fill=false`, #510). */
  view?: Omit<View, 'id'> | Refusal
}

type Audience = 'investor' | 'partner'

/** Where one pin stands on the home: its PDF in flight, its one message (D0 v108). */
type PinUi = { exporting?: boolean; notice?: ViewNotice }

/** How long « Vue retirée de l'accueil. » offers « Annuler » before core unpins it (D2 state 6). */
export const UNDO_MS = 6_000

type Refusal = { error: 'view_refused'; reason?: string; reasons?: string[] }
const refusal = (view: NonNullable<PinItem['view']>): view is Refusal => 'error' in view

/**
 * Core's reason for a refused view, as the frames word it (D1 v243, D2 v161). A reason the
 * portal does not know, or none, takes `invalid`'s words.
 */
type Reason = 'out_of_reach' | 'no_data' | 'invalid'
const reasonOf = (view: Refusal): Reason =>
  view.reason === 'out_of_reach' || view.reason === 'no_data' ? view.reason : 'invalid'
const INVESTOR_REFUSAL = {
  out_of_reach: { icon: 'lock', text: 'assistant.pinned.gone.body' },
  no_data: { icon: 'info', text: 'assistant.pinned.gone.body.no_data' },
  invalid: { icon: 'info', text: 'assistant.pinned.gone.body.invalid' },
} as const
const PARTNER_REFUSAL = {
  out_of_reach: { icon: 'lock', text: 'assistant.pinned.refused.out_of_reach' },
  no_data: { icon: 'info', text: 'assistant.pinned.refused.no_data' },
  invalid: { icon: 'warning', text: 'assistant.pinned.refused.invalid' },
} as const

export function PinnedViews({
  audience,
  items,
  max = null,
  loading = false,
  failed = false,
  locale,
}: {
  audience: Audience
  /** Core's pins; null when they could not be read. */
  items: PinItem[] | null
  /** The most a home holds, as core's list gives it (#510). */
  max?: number | null
  /** The titles before the figures (D2 `PAR-10-vues` state 3), each view waiting for its own. */
  loading?: boolean
  /** The titles are known but not the figures (D2 `PAR-10-vues` state 5): each view says so. */
  failed?: boolean
  locale: Locale
}) {
  const router = useRouter()
  const api = `${ASSISTANT_BASE[audience]}/vues/pins`
  const [ui, setUi] = useState<Record<string, PinUi>>({})
  /** The pins « Retirer » took away, until core unpins them or « Annuler » brings them back. */
  const [hidden, setHidden] = useState<string[]>([])
  const [removed, setRemoved] = useState<string | null>(null)
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>())
  const busy = useRef(new Set<string>())
  const patch = (id: string, next: PinUi) =>
    setUi((all) => ({ ...all, [id]: { ...all[id], ...next } }))

  /** Core unpins it; a failure brings the view back with its message (D0 v108 « Retrait échoué »). */
  const unpin = useCallback(
    async (id: string, leaving = false) => {
      timers.current.delete(id)
      // « Annuler » goes once core is asked: the view could not come back.
      if (!leaving) setRemoved((r) => (r === id ? null : r))
      const answer = await fetch(`${api}/${id}`, {
        method: 'DELETE',
        // Leaving the page still unpins what « Retirer » took away.
        keepalive: leaving,
      }).catch(() => null)
      if (leaving) return
      // A 404: the pin was already gone (the chat, another tab).
      if (answer?.ok || answer?.status === 404) {
        router.refresh()
        return
      }
      setHidden((list) => list.filter((h) => h !== id))
      setUi((all) => ({ ...all, [id]: { ...all[id], notice: 'unpin_failed' } }))
    },
    [api, router],
  )

  // What « Retirer » took away is unpinned when the person leaves, « Annuler » being gone.
  const latest = useRef(unpin)
  latest.current = unpin
  useEffect(() => {
    const all = timers.current
    const flush = () => {
      for (const [id, timer] of all) {
        clearTimeout(timer)
        void latest.current(id, true)
      }
      all.clear()
    }
    window.addEventListener('pagehide', flush)
    return () => {
      window.removeEventListener('pagehide', flush)
      flush()
    }
  }, [])

  if (items === null) {
    // D2 `PAR-10-vues` state 5; D1 v242 `AccueilVuesEpingleesEtats`: a warning, nothing removed.
    const investor = audience === 'investor'
    return (
      <Section audience={audience} count={null} max={max} locale={locale}>
        <StatusBanner
          tone={investor ? 'warning' : 'error'}
          wide
          title={t('assistant.pinned.failed.title', locale)}
          actions={
            <Button variant="secondary" size="sm" icon="refresh" onClick={() => router.refresh()}>
              {t('ui.retry', locale)}
            </Button>
          }
          locale={locale}
        >
          {t(investor ? 'assistant.pinned.failed.investor' : 'assistant.pinned.failed', locale)}
        </StatusBanner>
      </Section>
    )
  }

  const shown = [...items].reverse().filter((item) => !hidden.includes(item.id))
  const remove = (id: string) => {
    setHidden((list) => [...list, id])
    setRemoved(id)
    timers.current.set(
      id,
      setTimeout(() => void unpin(id), UNDO_MS),
    )
  }
  const undo = (id: string) => {
    clearTimeout(timers.current.get(id))
    timers.current.delete(id)
    setHidden((list) => list.filter((h) => h !== id))
    setRemoved(null)
  }
  const exportPin = async (id: string) => {
    if (busy.current.has(id)) return
    busy.current.add(id)
    patch(id, { exporting: true, notice: undefined })
    const saved = await savePdf(await pdfRequest(`${api}/${id}/pdf?locale=${locale}`), locale)
    busy.current.delete(id)
    patch(id, { exporting: false, notice: saved ? undefined : 'export_failed' })
  }

  const toast = (
    <Toasts>
      {removed && (
        <Toast
          title={t('assistant.pinned.removed', locale)}
          icon="check-circle"
          onClose={() => setRemoved(null)}
          action={{ label: t('assistant.pinned.undo', locale), onClick: () => undo(removed) }}
          locale={locale}
        />
      )}
    </Toasts>
  )
  if (shown.length === 0) return removed ? toast : null
  const cards = shown.map((item) => {
    const state = ui[item.id] ?? {}
    // The day in Paris, not UTC's: a pin at 00:30 belongs to that day.
    const date = formatDate(item.pinnedAt, locale)
    const view = item.view
    const home = {
      pinned: true,
      pinnedHead: true,
      pinnedWide: !!view && !refusal(view) && view.components.length > 1,
      onUnpin: () => remove(item.id),
      notice: state.notice,
      // D1 v241: each view's title under the section's h3; D2's under its h2.
      level: audience === 'investor' ? (4 as const) : (3 as const),
    }
    if (failed) {
      // D2 state 5: the title and its mark stay, never old figures; « Retirer » still works.
      return (
        <ViewContainer
          key={item.id}
          title={item.title}
          meta={fill(t('assistant.pinned.since', locale), { date })}
          wide
          locale={locale}
          {...home}
        >
          <StatusBanner
            tone="error"
            wide
            title={t('assistant.pinned.failed.title', locale)}
            actions={
              <Button variant="secondary" size="sm" icon="refresh" onClick={() => router.refresh()}>
                {t('ui.retry', locale)}
              </Button>
            }
            locale={locale}
          >
            {t('assistant.pinned.failed', locale)}
          </StatusBanner>
        </ViewContainer>
      )
    }
    if (loading || !view) {
      // D0 v146 (D2 state 3): the title at once, a skeleton announced once, the figures on their way.
      return (
        <ViewContainer
          key={item.id}
          title={item.title}
          meta={t('assistant.pinned.loading', locale)}
          loading
          loadingLabel={t('assistant.pinned.loading.sr', locale)}
          wide
          pinnedHead
          level={home.level}
          locale={locale}
        />
      )
    }
    if (refusal(view)) {
      const reason = reasonOf(view)
      const said = (audience === 'investor' ? INVESTOR_REFUSAL : PARTNER_REFUSAL)[reason]
      return audience === 'investor' ? (
        <ViewContainer
          key={item.id}
          title={item.title}
          meta={fill(t('assistant.pinned.since', locale), { date })}
          badge={<Badge tone="plain">{t('assistant.pinned.gone', locale)}</Badge>}
          wide
          locale={locale}
          {...home}
        >
          <p className="iv-note">
            <Icon name={said.icon} />
            <span>{t(said.text, locale)}</span>
          </p>
        </ViewContainer>
      ) : (
        <ViewContainer
          key={item.id}
          title={item.title}
          meta={fill(t('assistant.pinned.since', locale), { date })}
          wide
          locale={locale}
          {...home}
        >
          <StatusBanner
            tone="warning"
            icon={said.icon}
            wide
            title={t('assistant.pinned.refused.title', locale)}
            locale={locale}
          >
            {t(said.text, locale)}
          </StatusBanner>
        </ViewContainer>
      )
    }
    return (
      <GeneratedView
        key={item.id}
        view={{ ...view, id: item.id }}
        sources={sourcesOfPin(item.id, view, audience).map((s) => sourceLabel(s, locale))}
        audience={audience}
        lead={
          audience === 'investor'
            ? t('assistant.pinned.lead.investor', locale)
            : fill(t('assistant.pinned.lead.partner', locale), { date })
        }
        quietExport={audience === 'investor'}
        exporting={state.exporting}
        onExport={() => void exportPin(item.id)}
        locale={locale}
        {...home}
      />
    )
  })
  return (
    <Section audience={audience} count={shown.length} max={max} locale={locale}>
      {/* D0 v146: the pinned charts two by two, a view pinned whole across. */}
      <div className="iv-pins__grid">{cards}</div>
      {toast}
    </Section>
  )
}

/**
 * A pin's sources (D0 v104): its tools' outputs are not kept, so each component's tool names its
 * place alone, without the date or the names an output would give.
 */
function sourcesOfPin(id: string, view: Omit<View, 'id'>, audience: Audience) {
  const parts = view.components.map((c, i) => ({
    type: `tool-${c.source.tool}` as const,
    toolCallId: `${id}-${i}`,
    state: 'output-available' as const,
    output: {},
  }))
  return sourcesOf(parts, audience)
}

/** The frames' section (D1 v241, D2 v159, D0 v146 `.iv-pins`): across the home. */
const COLUMN = { gridColumn: '1 / -1' } as const
const HEAD = {
  justifyContent: 'space-between',
  alignItems: 'baseline',
  flexWrap: 'wrap',
  gap: 8,
} as const

/** The section and its heading, as each home draws it. */
function Section({
  audience,
  count,
  max,
  locale,
  children,
}: {
  audience: Audience
  count: number | null
  max: number | null
  locale: Locale
  children: ReactNode
}) {
  const heading = `${PINNED_SECTION}-titre`
  return audience === 'investor' ? (
    // D1 v241: the last of the home's sections, across its columns.
    <section id={PINNED_SECTION} className="iv-pins" style={COLUMN} aria-labelledby={heading}>
      <h3 className="iv-t-title-3" id={heading}>
        {t('assistant.pinned.title', locale)}
      </h3>
      {children}
    </section>
  ) : (
    // D2 v159 `Main`: under « Activité récente », its count beside the heading.
    <section id={PINNED_SECTION} className="iv-pins" style={COLUMN} aria-labelledby={heading}>
      <div className="iv-hstack" style={HEAD}>
        <h2 className="iv-t-headline" id={heading} style={{ margin: 0 }}>
          {t('assistant.pinned.title', locale)}
        </h2>
        {count !== null && max !== null && (
          <span className="iv-t-footnote iv-muted">
            {fill(t('assistant.pinned.count', locale), { count, max })}
          </span>
        )}
      </div>
      {children}
    </section>
  )
}
