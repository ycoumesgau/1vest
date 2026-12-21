import './api.css'
import {
  Badge,
  ButtonLink,
  Code,
  EmptyState,
  Icon,
  List,
  ListItem,
  Routes,
  Select,
  StatusBanner,
} from '@1vest/ui'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import type { ReactNode } from 'react'
import { bo } from '../../../../../lib/core'
import { type Say, words } from '../../../../../lib/say'
import { FilterForm, RecordTabs } from '../../../_parts/client'
import { one, Page, type Query } from '../../../_parts/frame'
import { adminTabs, isAdmin } from '../../tabs'
import { Example } from './example'
import { apiExample, filterRoutes, shownPath } from './routes'

export const dynamic = 'force-dynamic'

const PAGE = '/administration/integrations/documentation-api'

/**
 * BO-93 « Documentation de l'API » (back-office PRD, section 10; D3 v152 `BO-93-api`): the domain
 * API as `core` reads it from its route files, the administrator's alone and read only. Its
 * facts, a family and a word of the address to narrow it, each family's routes, and an example
 * response: this documentation's own first two routes. A route's description is the code's
 * comment, in English (the project's documentation language; owner, 25 November 2026).
 */
export default async function ApiDocumentationPage({ searchParams }: { searchParams: Query }) {
  const w = await words()
  const { say, locale } = w
  if (!isAdmin(w)) redirect('/administration/demonstration')
  const [tabs, api, query] = await Promise.all([
    adminTabs(w, 'integrations'),
    bo.apiDescription(),
    searchParams,
  ])
  const family = one(query.famille) ?? ''
  const word = (one(query.route) ?? '').trim()
  const back = (
    <div className="bo-head">
      <Link className="iv-link iv-link--back" href="/administration/integrations">
        <Icon name="chevron-left" />
        {say('bo.api.back')}
      </Link>
      <div className="bo-actions">
        <Badge tone="plain">{say('bo.api.readonly')}</Badge>
      </div>
    </div>
  )
  if (!api)
    return (
      <Page>
        <RecordTabs label={say('bo.admin.tabs')} locale={locale} tabs={tabs} />
        {back}
        <StatusBanner tone="error" wide locale={locale}>
          {say('bo.api.unavailable')}
        </StatusBanner>
      </Page>
    )
  const known = api.families.some((f) => f.key === family) ? family : ''
  const shown = filterRoutes(api, known, word)
  const familyName = (key: string) => say(`bo.api.family.${key}`)
  const n = api.families.length
  // A route's description is the code's English (RGAA 8.7: its language is said).
  const whatLang = locale === 'en' ? undefined : 'en'
  return (
    <Page>
      <RecordTabs label={say('bo.admin.tabs')} locale={locale} tabs={tabs} />
      {back}
      <div className="iv-box">
        <div className="iv-box__head">
          <h2 className="iv-box__title">{say('bo.api.title')}</h2>
        </div>
        <dl className="iv-kv iv-kv--stacked bo93a-narrow">
          <dt>{say('bo.api.fact.version')}</dt>
          <dd>{api.version}</dd>
          <dt>{say('bo.api.fact.routes')}</dt>
          <dd>{say('bo.api.fact.routes.short', { total: api.total, n })}</dd>
        </dl>
        <dl className="iv-facts bo93a-facts bo93a-wide">
          <div>
            <dt>{say('bo.api.fact.version')}</dt>
            <dd>{api.version}</dd>
          </div>
          <div>
            <dt>{say('bo.api.fact.routes')}</dt>
            <dd>
              {api.total}
              <small>
                {n === 1 ? say('bo.api.fact.families.one') : say('bo.api.fact.families', { n })}
              </small>
            </dd>
          </div>
          <div>
            <dt>{say('bo.api.fact.generated')}</dt>
            <dd>
              {say('bo.api.fact.generated.on', { date: w.date(api.generatedAt) })}
              <small>{say('bo.api.fact.generated.how')}</small>
            </dd>
          </div>
          <div>
            <dt>{say('bo.api.fact.access')}</dt>
            <dd>
              {say('bo.api.fact.access.value')}
              <small>{say('bo.api.fact.access.how')}</small>
            </dd>
          </div>
        </dl>
      </div>
      <div className="bo-head">
        <FilterForm className="bo-filters">
          <Select
            className="bo93a-filter"
            name="famille"
            label={say('bo.api.filter.family')}
            defaultValue={known}
            options={[
              { value: '', label: say('bo.api.filter.family.all', { n }) },
              ...api.families.map((f) => ({ value: f.key, label: familyName(f.key) })),
            ]}
            locale={locale}
          />
          <div className="iv-field bo93a-filter">
            <label className="iv-field__label" htmlFor="bo93a-q">
              {say('bo.api.filter.route')}
            </label>
            <div className="iv-input">
              <input id="bo93a-q" type="text" name="route" defaultValue={word} />
            </div>
          </div>
        </FilterForm>
      </div>
      {shown.length === 0 ? (
        <div className="iv-box">
          <EmptyState
            icon="search"
            title={
              known
                ? say('bo.api.empty.in', { word, family: familyName(known) })
                : say('bo.api.empty', { word })
            }
            action={
              <ButtonLink as={Link} variant="tertiary" href={PAGE}>
                {say('bo.api.empty.clear')}
              </ButtonLink>
            }
          >
            {say('bo.api.empty.text')}
          </EmptyState>
        </div>
      ) : (
        shown.map((f, i) => {
          const id = `bo93a-${f.key}`
          const count = f.routes.length
          return (
            <section key={f.key} className="iv-box" aria-labelledby={id}>
              <div className="iv-box__head">
                <h2 className="iv-box__title" id={id}>
                  {familyName(f.key)}
                </h2>
                <span className="iv-muted">
                  {count === 1 ? say('bo.api.routes.one') : say('bo.api.routes', { n: count })}
                </span>
              </div>
              <div className="bo-stack">
                {i === 0 && <p>{intro(say)}</p>}
                <div className="bo93a-wide">
                  <Routes
                    routes={f.routes.map((r) => ({
                      key: `${r.method} ${r.path}`,
                      method: r.method,
                      path: shownPath(r.path),
                      what: r.what ?? '',
                      lang: whatLang,
                    }))}
                  />
                </div>
                {/* At 390 px (D3 v226 `BO-93-integrations-390` 2): one route a line, its
                    method and path, then what it does. */}
                <List className="bo93a-narrow">
                  {f.routes.map((r) => (
                    <ListItem
                      key={`${r.method} ${r.path}`}
                      icon="link"
                      title={<span translate="no">{`${r.method} ${shownPath(r.path)}`}</span>}
                      meta={<span lang={whatLang}>{r.what}</span>}
                    />
                  ))}
                </List>
              </div>
            </section>
          )
        })
      )}
      <section className="iv-box" aria-labelledby="bo93a-ex">
        <div className="iv-box__head">
          <h2 className="iv-box__title" id="bo93a-ex">
            {say('bo.api.example')}
          </h2>
        </div>
        <div className="bo-stack">
          <p>
            {fillWith(say('bo.api.example.text'), {
              call: <Code>{'GET /v1/backoffice/api-description'}</Code>,
            })}
          </p>
          <Example
            code={apiExample(api)}
            texts={{
              title: say('bo.api.example.title'),
              copied: say('bo.api.copied'),
              failed: say('bo.api.copy.failed'),
            }}
            locale={locale}
          />
          <p className="iv-note">
            <Icon name="info" />
            <span>{say('bo.api.example.note')}</span>
          </p>
        </div>
      </section>
    </Page>
  )
}

/** « Sauf adresse écrite en entier, chaque route commence par /v1/{audience}… », its codes set. */
function intro(say: Say) {
  return fillWith(say('bo.api.intro'), {
    prefix: <Code>{'/v1/{audience}'}</Code>,
    investor: <Code>{'investor'}</Code>,
    partner: <Code>{'partner'}</Code>,
    backoffice: <Code>{'backoffice'}</Code>,
  })
}

/** A text whose `{{name}}` places take elements. */
function fillWith(text: string, parts: Record<string, ReactNode>) {
  return text.split(/(\{\{\w+\}\})/).map((piece, i) => {
    const name = /^\{\{(\w+)\}\}$/.exec(piece)?.[1]
    // biome-ignore lint/suspicious/noArrayIndexKey: the pieces of one fixed text, in its order
    return <span key={i}>{name && name in parts ? parts[name] : piece}</span>
  })
}
