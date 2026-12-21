'use client'

import type { Locale } from '@1vest/i18n'
import { type Deal, PipelineBoard, SegmentedControl, Switch } from '@1vest/ui'
import NextLink from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { SCOPE_PARAM, type Scope, scopeWord } from '../lib/dashboard'

/**
 * The settings of PAR-30, kept in the address so a reload or a shared link shows the same list:
 * the view (`?vue=liste`), the scope (`?perimetre=`), « Attendu de moi » (`?attendu=1`) and
 * « Afficher les terminées » (`?terminees=1`).
 */
export function SubsTools({
  view,
  scope,
  mineOnly,
  finished,
  labels,
}: {
  view: 'board' | 'list'
  scope: Scope
  mineOnly: boolean
  finished: boolean
  labels: {
    view: string
    board: string
    list: string
    scope: string
    mine: string
    firm: string
    mineOnly: string
    finished: string
  }
}) {
  const router = useRouter()
  const path = usePathname()
  const set = (name: string, value: string | null) => {
    const params = new URLSearchParams(window.location.search)
    if (value === null) params.delete(name)
    else params.set(name, value)
    const query = params.toString()
    router.push(query ? `${path}?${query}` : path, { scroll: false })
  }
  return (
    <div className="par-tools">
      <div className="par-tools__group">
        <SegmentedControl<'board' | 'list'>
          label={labels.view}
          value={view}
          options={[
            { value: 'board', label: labels.board },
            { value: 'list', label: labels.list },
          ]}
          onChange={(next) => set('vue', next === 'list' ? 'liste' : null)}
        />
        <SegmentedControl<Scope>
          label={labels.scope}
          value={scope}
          options={[
            { value: 'mine', label: labels.mine },
            { value: 'firm', label: labels.firm },
          ]}
          onChange={(next) => set(SCOPE_PARAM, scopeWord[next])}
        />
      </div>
      <div className="par-tools__group">
        <Switch
          label={labels.mineOnly}
          checked={mineOnly}
          onChange={(event) => set('attendu', event.target.checked ? '1' : null)}
        />
        <Switch
          label={labels.finished}
          checked={finished}
          onChange={(event) => set('terminees', event.target.checked ? '1' : null)}
        />
      </div>
    </div>
  )
}

/** PAR-30's board: the kit's PipelineBoard, its cards linked by the app's router. */
export function SubsBoard({
  label,
  columns,
  empty,
  locale,
}: {
  label: string
  columns: { status: string; deals: Deal[] }[]
  empty: string
  locale: Locale
}) {
  return (
    <PipelineBoard
      level={2}
      label={label}
      columns={columns}
      empty={empty}
      linkAs={NextLink}
      locale={locale}
    />
  )
}
