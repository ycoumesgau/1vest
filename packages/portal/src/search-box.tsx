'use client'

import type { Locale } from '@1vest/i18n'
import { fill, Icon, type IconName, tx } from '@1vest/ui'
import { useRouter } from 'next/navigation'
import { type KeyboardEvent, type ReactNode, useEffect, useId, useRef, useState } from 'react'
import { fundGroupOf } from './fund-group'

/**
 * BO-11 « Recherche » (D3 v160 `BO-11-recherche`, `-etats`, `-390`): the back office's field,
 * read as it is typed (300 ms after the last key), grouped by kind in a fixed order, three lines
 * a kind and « Voir les n … » past them. Each line opens what the session may open (#897):
 * `core` searched only what the role reads, and says whether a fund's page opens.
 */
export const KIND_ORDER = ['person', 'entity', 'group', 'firm', 'subscription', 'fund'] as const
type Kind = (typeof KIND_ORDER)[number]

type Person = {
  id: string
  name: string
  clientGroup: string | null
  firm: string | null
  channel: 'direct' | 'advised' | 'institutional'
  fileStatus: string | null
}
type Entity = { id: string; name: string; clientGroup: string | null; fileStatus: string | null }
type Group = { id: string; name: string; entities: number }
type Firm = { id: string; name: string; city: string | null; agreement: { status: string } }
type Sub = {
  id: string
  reference: string
  status: string
  holderName: string | null
  fund: string | null
  classCode: string | null
}
type Fund = {
  id: string
  name: string
  legalForm?: string | null
  isEltif?: boolean
  institutional?: boolean
  subscribing: boolean
  status: string
  isin: { code: string; isin: string } | null
}
export type SearchAnswer = {
  q: string
  searched: Kind[]
  groups: { kind: Kind; total: number; items: unknown[] }[]
  opens: { fund: boolean }
}
/** One line of the list: what it says and what it opens. */
export type Line = {
  key: string
  kind: Kind
  icon: IconName
  title: ReactNode
  sub: ReactNode
  href: string
}

const DEBOUNCE_MS = 300
/** D3 v208 (#914, state 6): past a second without an answer, « Recherche en cours… ». */
const SLOW_MS = 1000
/** `PATHS.signIn` of `routes.ts`, which a client module does not import (it is the server's). */
const SIGN_IN = '/connexion'
/** The reference the « Aucun résultat » hint gives as an example, kept on one line. */
const EXAMPLE_REF = 'SOUS-471FF5FB'
const ICON: Record<Kind, IconName> = {
  person: 'person',
  entity: 'entity',
  group: 'group',
  firm: 'entity',
  subscription: 'document',
  fund: 'trending-up',
}

const fold = (s: string) =>
  s
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()

/** The text with the part that matches the search in `<mark>`, accents and case aside. */
export function marked(text: string, q: string): ReactNode {
  const wanted = fold(q.trim())
  if (!wanted) return text
  // Each character folded on its own keeps the positions of the original text.
  const chars = [...text]
  const folded = chars.map((c) => fold(c))
  const flat = folded.join('')
  const at = flat.indexOf(wanted)
  if (at < 0) return text
  let start = -1
  let end = chars.length
  let pos = 0
  for (let i = 0; i < chars.length; i++) {
    if (start < 0 && pos >= at) start = i
    pos += folded[i]?.length ?? 0
    if (pos >= at + wanted.length) {
      end = i + 1
      break
    }
  }
  if (start < 0) return text
  return (
    <>
      {chars.slice(0, start).join('')}
      <mark>{chars.slice(start, end).join('')}</mark>
      {chars.slice(end).join('')}
    </>
  )
}

const dot = (...parts: (string | null | undefined | false)[]) =>
  parts.filter((p): p is string => !!p).join(' · ')

/** The lines of an answer, in the fixed order of the kinds, with their « Voir les n ». */
export function linesOf(answer: SearchAnswer, locale: Locale) {
  const t = (key: string, vars?: Record<string, string | number>) =>
    fill(tx(key as Parameters<typeof tx>[0], locale), vars ?? {})
  const q = answer.q
  const list = (path: string, extra: Record<string, string> = {}) =>
    `${path}?${new URLSearchParams({ q, ...extra }).toString()}`
  const file = (status: string | null) => (status ? t(`bo.inv.file.${status}`) : null)
  return KIND_ORDER.flatMap((kind) => {
    const group = answer.groups.find((g) => g.kind === kind)
    if (!group || group.total === 0) return []
    const lines: Line[] = group.items.map((raw) => {
      const base = { kind, icon: ICON[kind] }
      switch (kind) {
        case 'person': {
          const p = raw as Person
          return {
            ...base,
            key: `person-${p.id}`,
            title: marked(p.name, q),
            sub: dot(
              p.clientGroup ??
                (p.firm
                  ? t('bo.search.person.advised', { firm: p.firm })
                  : t(`bo.channel.${p.channel}`)),
              file(p.fileStatus),
            ),
            href: `/investisseurs/${p.id}`,
          }
        }
        case 'entity': {
          const e = raw as Entity
          // BO-33 « Fiche entité » is not built: BO-30 opens on the entity (#914).
          return {
            ...base,
            key: `entity-${e.id}`,
            title: marked(e.name, q),
            sub: dot(e.clientGroup, file(e.fileStatus)),
            href: `/investisseurs?${new URLSearchParams({ q: e.name, type: 'entite' })}`,
          }
        }
        case 'group': {
          const g = raw as Group
          return {
            ...base,
            key: `group-${g.id}`,
            title: marked(g.name, q),
            sub: dot(
              t(
                g.entities === 1 ? 'bo.search.group.entities.one' : 'bo.search.group.entities.many',
                {
                  n: g.entities,
                },
              ),
              t('bo.search.group.institutional'),
            ),
            href: `/investisseurs?${new URLSearchParams({ groupe: g.name })}`,
          }
        }
        case 'firm': {
          const f = raw as Firm
          return {
            ...base,
            key: `firm-${f.id}`,
            title: marked(f.name, q),
            sub: dot(
              f.city ? t('bo.search.firm', { city: f.city }) : t('bo.search.firm.no_city'),
              t(`bo.search.firm.agreement.${f.agreement.status}`),
            ),
            href: `/partenaires/${f.id}`,
          }
        }
        case 'subscription': {
          const s = raw as Sub
          return {
            ...base,
            key: `subscription-${s.id}`,
            title: marked(s.reference, q),
            sub: dot(
              s.holderName,
              s.fund && s.classCode
                ? t('bo.search.class', { fund: s.fund, code: s.classCode })
                : s.fund,
              t(`status.backoffice.${s.status}`),
            ),
            href: `/souscriptions/${s.id}`,
          }
        }
        case 'fund': {
          const f = raw as Fund
          // BO-60's word for where the fund stands (D3 v208, #914 state 3).
          const word = fundGroupOf(f)
          const state = t(`bo.funds.status.${word}`)
          return {
            ...base,
            key: `fund-${f.id}`,
            title: f.isin ? f.name : marked(f.name, q),
            sub: f.isin ? (
              <>
                {t('bo.search.fund.class', { code: f.isin.code })}
                {' · '}
                {marked(f.isin.isin, q.replace(/\s+/g, ''))}
                {` · ${state}`}
              </>
            ) : (
              dot(
                f.institutional
                  ? null
                  : f.isEltif
                    ? t('bo.funds.form.eltif')
                    : (f.legalForm ?? t('bo.funds.form.unpublished')),
                state,
              )
            ),
            // BO-61 for who may open it; else BO-60 on the fund (#897).
            href: answer.opens.fund ? `/fonds/${f.id}` : list('/fonds', { q: f.name }),
          }
        }
      }
      throw new Error(`BO-11: an unknown kind, ${kind}`)
    })
    const more =
      group.total > lines.length
        ? {
            label: t(`bo.search.more.${kind}`, { n: group.total }),
            href:
              kind === 'person'
                ? list('/investisseurs')
                : kind === 'entity'
                  ? list('/investisseurs', { type: 'entite' })
                  : kind === 'group'
                    ? `/investisseurs?${new URLSearchParams({ groupe: q })}`
                    : kind === 'firm'
                      ? list('/partenaires')
                      : kind === 'subscription'
                        ? `/souscriptions?${new URLSearchParams({ reference: q, statut: 'tous' })}`
                        : list('/fonds'),
          }
        : null
    return [{ kind, total: group.total, lines, more }]
  })
}

type State =
  | { at: 'idle' }
  | { at: 'short' }
  | { at: 'busy' }
  | { at: 'found'; answer: SearchAnswer }
  | { at: 'failed' }

export function OfficeSearch({
  label,
  placeholder,
  locale,
  phone = false,
  className,
}: {
  label: string
  placeholder: string
  locale: Locale
  /** In the drawer at 390 px: the list in the menu's place, without the line of keys. */
  phone?: boolean
  className?: string
}) {
  const t = (key: string, vars?: Record<string, string | number>) =>
    fill(tx(key as Parameters<typeof tx>[0], locale), vars ?? {})
  const router = useRouter()
  const id = useId()
  const [text, setText] = useState('')
  const [open, setOpen] = useState(false)
  const [state, setState] = useState<State>({ at: 'idle' })
  const [active, setActive] = useState(-1)
  const [slow, setSlow] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)
  /** The kinds the last answer searched: the line under a message says them too. */
  const lastSearched = useRef<Kind[] | null>(null)

  useEffect(() => {
    const q = text.trim()
    if (!q) {
      setState({ at: 'idle' })
      return
    }
    if (q.length < 2) {
      setState({ at: 'short' })
      return
    }
    const stop = new AbortController()
    let late: ReturnType<typeof setTimeout> | undefined
    const timer = setTimeout(async () => {
      setState((s) => (s.at === 'found' ? s : { at: 'busy' }))
      late = setTimeout(() => setSlow(true), SLOW_MS)
      try {
        const response = await fetch(`/auth/recherche?${new URLSearchParams({ q })}`, {
          signal: stop.signal,
          headers: { accept: 'application/json' },
        })
        // The session ended: the sign-in page, as every page of the portal sends to it.
        if (response.status === 401) {
          window.location.assign(SIGN_IN)
          return
        }
        if (!response.ok) throw new Error(String(response.status))
        const answer = (await response.json()) as SearchAnswer
        if (stop.signal.aborted) return
        lastSearched.current = answer.searched
        setState({ at: 'found', answer })
        setActive(-1)
      } catch (error) {
        if (!stop.signal.aborted) setState({ at: 'failed' })
        void error
      } finally {
        clearTimeout(late)
        if (!stop.signal.aborted) setSlow(false)
      }
    }, DEBOUNCE_MS)
    return () => {
      stop.abort()
      clearTimeout(timer)
      clearTimeout(late)
      setSlow(false)
    }
  }, [text])

  // An answer is the text's only while the text is the one it answers: a key typed since
  // leaves it on screen, but Enter no longer opens it.
  const current = state.at === 'found' && state.answer.q === text.trim()
  const groups = state.at === 'found' ? linesOf(state.answer, locale) : []
  const lines = groups.flatMap((g) => g.lines)
  // What the arrows reach: each kind's lines, then its « Voir les n … » (D3 v208, #914 state 5).
  const entries = groups.flatMap((g) => [
    ...g.lines.map((l) => l.href),
    ...(g.more ? [g.more.href] : []),
  ])
  // What was found, each kind's total, as the region says it (« 10 résultats », #914 state 5).
  const found = groups.reduce((sum, g) => sum + g.total, 0)
  const shown = open && (slow || (state.at !== 'idle' && state.at !== 'busy'))
  const listId = `${id}-list`
  const optionId = (i: number) => `${id}-o${i}`

  const go = (href: string) => {
    setOpen(false)
    router.push(href)
  }
  const onKey = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (entries.length === 0 || slow) return
      event.preventDefault()
      setOpen(true)
      const step = event.key === 'ArrowDown' ? 1 : -1
      setActive((i) =>
        i < 0 && step < 0 ? entries.length - 1 : (i + step + entries.length) % entries.length,
      )
    } else if (event.key === 'Enter') {
      // A list being replaced opens nothing: it answers another text (`current` false), or,
      // back on the text it answered, a newer search is still waiting (`slow`, #914 state 6).
      const href = shown && current && !slow ? (entries[active] ?? lines[0]?.href) : undefined
      if (!href) return
      event.preventDefault()
      go(href)
    } else if (event.key === 'Escape') {
      event.preventDefault()
      if (open && shown) setOpen(false)
      else {
        setText('')
        setOpen(false)
      }
    } else if (event.key === 'Tab') {
      setOpen(false)
    }
  }

  const searched = state.at === 'found' ? state.answer.searched : lastSearched.current
  const noFirm = searched !== null && !searched.includes('firm')
  const foot = (
    <div className="bo-sp__foot">
      {!phone && lines.length > 0 && (
        <p className="iv-keys">
          <kbd className="iv-kbd--icon">
            <Icon name="arrow-upward" size="sm" />
            <span className="iv-sr">{t('bo.search.keys.up')}</span>
          </kbd>
          <kbd className="iv-kbd--icon">
            <Icon name="arrow-downward" size="sm" />
            <span className="iv-sr">{t('bo.search.keys.down')}</span>
          </kbd>
          <span>{t('bo.search.keys.browse')}</span>
          <kbd>{t('bo.search.keys.enter')}</kbd>
          <span>{t('bo.search.keys.open')}</span>
          <kbd>{t('bo.search.keys.escape')}</kbd>
          <span>{t('bo.search.keys.close')}</span>
        </p>
      )}
      <p>
        {noFirm
          ? `${t('bo.search.foot.no_firm')} ${t('bo.search.foot.no_firm.why')}`
          : t('bo.search.foot')}
      </p>
    </div>
  )
  const panelClass = `bo-searchpanel${phone ? ' bo-sp--phone' : ''}`
  const [hintBefore, hintAfter] = tx('bo.search.none.hint', locale).split('{{ref}}')
  let panel: ReactNode = null
  let listbox = false
  const busyLine = slow && (
    <p className="bo-sp__msg bo-sp__busy">
      <span className="iv-spinner iv-spinner--sm" aria-hidden="true" />
      {t('bo.search.busy')}
    </p>
  )
  if (shown && (state.at === 'short' || state.at === 'failed' || lines.length === 0)) {
    // The message is the live region's too (below), which stays in the page to be heard.
    panel = (
      <div className={panelClass} id={listId}>
        {slow ? (
          busyLine
        ) : state.at === 'short' ? (
          <p className="bo-sp__msg">{t('bo.search.short')}</p>
        ) : state.at === 'failed' ? (
          <p className="bo-sp__msg">{t('bo.search.unavailable')}</p>
        ) : (
          <>
            <p className="bo-sp__msg">{t('bo.search.none', { q: text.trim() })}</p>
            {/* D3 v160 state 6: the hint is not given when a kind was not searched. */}
            {!noFirm && (
              <p className="bo-sp__msg">
                {hintBefore}
                <span className="iv-nowrap">{EXAMPLE_REF}</span>
                {hintAfter}
              </p>
            )}
          </>
        )}
        {foot}
      </div>
    )
  } else if (shown) {
    listbox = true
    let index = -1
    panel = (
      <div
        className={panelClass}
        id={listId}
        role="listbox"
        aria-label={t('bo.search.results', { q: text.trim() })}
        aria-busy={slow || undefined}
      >
        {busyLine}
        {groups.map((g) => (
          // biome-ignore lint/a11y/useSemanticElements: a listbox's group is a role, not a fieldset
          <div key={g.kind} role="group" aria-labelledby={`${id}-${g.kind}`}>
            <div className="bo-sp__group" id={`${id}-${g.kind}`}>
              <span>{t(`bo.search.kind.${g.kind}`)}</span>
              <span>
                {g.total}
                <span className="iv-sr">
                  {' '}
                  {t(g.total === 1 ? 'bo.search.count.one' : 'bo.search.count.many')}
                </span>
              </span>
            </div>
            {g.lines.map((line) => {
              index += 1
              const i = index
              return (
                // biome-ignore lint/a11y/useFocusableInteractive: the field keeps the focus (aria-activedescendant)
                // biome-ignore lint/a11y/useKeyWithClickEvents: the field's keys open the active line
                <div
                  key={line.key}
                  className={`bo-sp__opt${i === active ? ' is-active' : ''}${slow ? ' is-stale' : ''}`}
                  role="option"
                  id={optionId(i)}
                  aria-selected={i === active}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => {
                    if (!slow) go(line.href)
                  }}
                >
                  <Icon name={line.icon} />
                  <span className="bo-sp__text">
                    {line.title}
                    <small>{line.sub}</small>
                  </span>
                </div>
              )
            })}
            {g.more &&
              (() => {
                index += 1
                const i = index
                const href = g.more.href
                return (
                  // biome-ignore lint/a11y/useFocusableInteractive: the field keeps the focus (aria-activedescendant)
                  // biome-ignore lint/a11y/useKeyWithClickEvents: the field's keys open the active option
                  <div
                    className={`bo-sp__opt bo-sp__optmore${i === active ? ' is-active' : ''}${slow ? ' is-stale' : ''}`}
                    role="option"
                    id={optionId(i)}
                    aria-selected={i === active}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => {
                      if (!slow) go(href)
                    }}
                  >
                    <Icon name="arrow-forward" />
                    <span className="bo-sp__text">
                      <span className="iv-link">{g.more.label}</span>
                    </span>
                  </div>
                )
              })()}
          </div>
        ))}
        {foot}
      </div>
    )
  }

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: the focus leaving the field and its list closes it; nothing is clicked here
    <div
      ref={box}
      className={`bo-searchbox${className ? ` ${className}` : ''}`}
      onBlur={(event) => {
        if (!box.current?.contains(event.relatedTarget as Node | null)) setOpen(false)
      }}
    >
      <div className="iv-input iv-input--search bo-search">
        <Icon name="search" size="sm" />
        <input
          ref={input}
          type="search"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={listbox}
          aria-controls={listbox ? listId : undefined}
          aria-describedby={panel && !listbox ? listId : undefined}
          aria-activedescendant={listbox && active >= 0 ? optionId(active) : undefined}
          aria-label={label}
          placeholder={placeholder}
          value={text}
          onChange={(event) => {
            setText(event.target.value)
            setOpen(true)
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={onKey}
        />
        {text && (
          <button
            type="button"
            className="iv-iconbtn iv-iconbtn--sm"
            aria-label={t('bo.search.clear')}
            onClick={() => {
              setText('')
              setOpen(false)
              input.current?.focus()
            }}
          >
            <Icon name="close" size="sm" />
          </button>
        )}
      </div>
      {panel}
      <p className="iv-sr" role="status">
        {shown && slow
          ? t('bo.search.busy')
          : shown && state.at === 'short'
            ? t('bo.search.short')
            : shown && state.at === 'failed'
              ? t('bo.search.unavailable')
              : shown && state.at === 'found'
                ? lines.length === 0
                  ? t('bo.search.none', { q: state.answer.q })
                  : t(found === 1 ? 'bo.search.live.one' : 'bo.search.live.many', { n: found })
                : ''}
      </p>
    </div>
  )
}
