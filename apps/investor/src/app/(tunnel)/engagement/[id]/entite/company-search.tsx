'use client'

import type { Locale } from '@1vest/i18n'
import {
  Badge,
  Button,
  Combobox,
  type ComboEntry,
  EmptyState,
  FieldsNote,
  Icon,
  Mark,
  Note,
  RadioCard,
  RadioCards,
  StatusBanner,
  TextField,
} from '@1vest/ui'
import { useId } from 'react'
import type { CompanyRow, SearchView } from '@/lib/vehicle'

/**
 * INV-60 « Une autre société » (D1 v270 `VehiculeRecherche`, D1 (suite) v16 `VehiculeReelles`):
 * what opens under the card while it is chosen. The search in the register, its results (the
 * demonstration's companies, which may be chosen, then the real ones, shown and never chosen, the
 * sentence that says why above them, before any click: #897), or a foreign entity typed by hand.
 * The state is the step's (`vehicle-step.tsx`); these parts only draw it.
 */

export type SearchTexts = Record<
  | 'label'
  | 'button'
  | 'results'
  | 'demo'
  | 'real'
  | 'realLegend'
  | 'realBadge'
  | 'realMeta'
  | 'all'
  | 'notListed'
  | 'foreignOpen'
  | 'foreignTitle'
  | 'foreignBack'
  | 'foreignLead'
  | 'country'
  | 'countryHelp'
  | 'number'
  | 'numberHelp'
  | 'numberFrench'
  | 'name'
  | 'form'
  | 'kind'
  | 'kindHelp'
  | 'foreignNote'
  | 'capped'
  | 'cappedTitle'
  | 'failed'
  | 'inGroupBadge'
  | 'inGroupMeta',
  string
>

/** Why the last search shows no list: the day's searches spent, or a failure. */
export type SearchFailure = 'capped' | 'failed' | null

export function CompanySearch({
  q,
  onQuery,
  onSearch,
  busy,
  view,
  failure,
  picked,
  onPick,
  onForeign,
  texts,
  locale,
}: {
  q: string
  onQuery: (q: string) => void
  /** « Rechercher » with the query, or « Voir les sociétés de la démonstration » with none. */
  onSearch: (q: string) => void
  busy: boolean
  view: SearchView | null
  failure: SearchFailure
  picked: string | null
  onPick: (row: CompanyRow) => void
  onForeign: () => void
  texts: SearchTexts
  locale: Locale
}) {
  const id = useId()
  const realNote = `${id}-real`
  // A name of three characters or more, or a number: a shorter one finds nothing to show.
  const ready = q.trim().length >= 3
  const foreign = (
    <Button variant="tertiary" icon="language" onClick={onForeign}>
      {texts.foreignOpen}
    </Button>
  )
  return (
    <div className="inv-stack inv-gap16">
      <form
        className="iv-hstack inv-vehicle-search"
        onSubmit={(event) => {
          event.preventDefault()
          if (ready) onSearch(q.trim())
        }}
      >
        <TextField
          label={texts.label}
          type="search"
          value={q}
          maxLength={100}
          onChange={(event) => onQuery(event.target.value)}
          locale={locale}
        />
        <Button type="submit" variant="secondary" icon="search" busy={busy} disabled={!ready}>
          {texts.button}
        </Button>
      </form>
      {/* D1 (suite) v28 `VehiculeEtatsCoeur` (#723 point 21): the day's cap, a warning with its
          two ways out; a failure, an error with « Rechercher » as the retry. */}
      {failure === 'capped' && (
        <StatusBanner
          tone="warning"
          wide
          className="inv-vehicle-capped"
          title={texts.cappedTitle}
          actions={
            <>
              <Button variant="secondary" size="sm" onClick={() => onSearch('')}>
                {texts.all}
              </Button>
              <Button variant="tertiary" size="sm" icon="language" onClick={onForeign}>
                {texts.foreignOpen}
              </Button>
            </>
          }
          locale={locale}
        >
          {texts.capped}
        </StatusBanner>
      )}
      {failure === 'failed' && (
        <>
          <StatusBanner tone="error" wide locale={locale}>
            {texts.failed}
          </StatusBanner>
          <p className="iv-t-footnote">
            {texts.notListed}{' '}
            <button type="button" className="iv-link" onClick={onForeign}>
              {texts.foreignOpen}
            </button>
          </p>
        </>
      )}
      {view && !failure && (
        <>
          {view.status && (
            <p className="iv-t-footnote iv-muted" role="status">
              {view.status}
            </p>
          )}
          {/* The register down (v28, state 2): said above the demonstration's companies, or the
              empty box when none matches, never as « not found ». */}
          {view.unavailable && <Note>{view.unavailable}</Note>}
          {view.empty && (
            <EmptyState
              icon="search"
              title={view.empty.title}
              headingLevel="h3"
              box
              action={
                <div className="iv-hstack inv-vehicle-search-empty">
                  {view.empty.all && (
                    <Button variant="secondary" onClick={() => onSearch('')}>
                      {texts.all}
                    </Button>
                  )}
                  {view.empty.all ? (
                    foreign
                  ) : (
                    <Button variant="secondary" icon="language" onClick={onForeign}>
                      {texts.foreignOpen}
                    </Button>
                  )}
                </div>
              }
            >
              {view.empty.body}
            </EmptyState>
          )}
          {view.demo.length > 0 && (
            <>
              <Group
                heading={
                  view.real.length > 0 || view.unavailable || view.demo.some((r) => r.inGroup)
                    ? texts.demo
                    : null
                }
                id={`${id}-demo`}
              >
                <RadioCards legend={<span className="iv-sr">{texts.results}</span>}>
                  {view.demo.map((row) => (
                    <RadioCard
                      key={row.key}
                      name={`${id}-company`}
                      value={row.key}
                      checked={picked === row.key}
                      onChange={() => onPick(row)}
                      icon="entity"
                      label={
                        row.inGroup ? (
                          <>
                            {row.name}
                            <Badge tone="plain" className="inv-vehicle-real-badge">
                              {texts.inGroupBadge}
                            </Badge>
                          </>
                        ) : (
                          row.name
                        )
                      }
                      description={row.line}
                      meta={row.inGroup ? texts.inGroupMeta : undefined}
                    />
                  ))}
                </RadioCards>
              </Group>
            </>
          )}
          {view.real.length > 0 && view.realNote && (
            <Group heading={texts.real} id={`${id}-real-h`}>
              <p className="iv-note" id={realNote}>
                <Icon name="info" />
                <span>{view.realNote}</span>
              </p>
              <RadioCards legend={<span className="iv-sr">{texts.realLegend}</span>}>
                {view.real.map((row) => (
                  <RadioCard
                    key={row.key}
                    name={`${id}-real`}
                    value={row.key}
                    disabled
                    aria-describedby={realNote}
                    icon="entity"
                    label={
                      <>
                        {row.name}
                        <Badge tone="plain" className="inv-vehicle-real-badge">
                          {texts.realBadge}
                        </Badge>
                      </>
                    }
                    description={row.line}
                    meta={texts.realMeta}
                  />
                ))}
              </RadioCards>
            </Group>
          )}
          {!view.empty && (
            <p className="iv-t-footnote">
              {texts.notListed}{' '}
              <button type="button" className="iv-link" onClick={onForeign}>
                {texts.foreignOpen}
              </button>
            </p>
          )}
        </>
      )}
    </div>
  )
}

/** A group of results under its heading (« Sociétés de la démonstration »), or none. */
function Group({
  heading,
  id,
  children,
}: {
  heading: string | null
  id: string
  children: React.ReactNode
}) {
  if (!heading) return <>{children}</>
  return (
    <section className="inv-stack inv-gap8" aria-labelledby={id}>
      <h3 className="iv-t-headline" id={id}>
        {heading}
      </h3>
      {children}
    </section>
  )
}

export type Foreign = {
  country: string | null
  registration: string
  name: string
  legalForm: string
  kind: string | null
}

/**
 * A number typed that is a SIREN: nine digits, `real` when they pass the Luhn check (a real
 * company's), else `fictitious` (a company of the demo's French register). A fictitious one is
 * searched, never typed as a foreign entity: said under the field before « Continuer », never
 * after (#897); core refuses it too. A real one is taken as typed (the owner, 8 December 2026).
 */
export function sirenTyped(value: string): 'real' | 'fictitious' | null {
  const digits = value.replace(/[\s.\u00a0-]/g, '')
  if (!/^\d{9}$/.test(digits)) return null
  let sum = 0
  for (let i = 0; i < 9; i++) {
    let d = Number(digits[8 - i])
    if (i % 2 === 1) {
      d *= 2
      if (d > 9) d -= 9
    }
    sum += d
  }
  return sum % 10 === 0 ? 'real' : 'fictitious'
}

/** Whether a foreign entity is complete: « Continuer » stays locked until it is. */
export const foreignReady = (f: Foreign) =>
  Boolean(
    f.country &&
      f.registration.trim() &&
      sirenTyped(f.registration) !== 'fictitious' &&
      f.name.trim() &&
      f.legalForm.trim() &&
      f.kind,
  )

/** « Une entité étrangère » (`VehiculeRecherche`): what its own register knows, and its kind. */
export function ForeignEntity({
  value,
  onChange,
  onBack,
  countries,
  kinds,
  texts,
  locale,
}: {
  value: Foreign
  onChange: (value: Foreign) => void
  onBack: () => void
  countries: ComboEntry[]
  kinds: { value: string; label: string }[]
  texts: SearchTexts
  locale: Locale
}) {
  const id = useId()
  const set = (part: Partial<Foreign>) => onChange({ ...value, ...part })
  return (
    <section className="iv-box inv-stack inv-gap12" aria-labelledby={`${id}-h`}>
      <div className="iv-box__head">
        <h2 className="iv-box__title" id={`${id}-h`}>
          {texts.foreignTitle}
        </h2>
        <Button variant="tertiary" size="sm" onClick={onBack}>
          {texts.foreignBack}
        </Button>
      </div>
      <p className="iv-t-subhead">{texts.foreignLead}</p>
      <FieldsNote locale={locale} />
      <div className="inv-vehicle-foreign">
        <Combobox
          label={texts.country}
          entries={countries}
          value={value.country}
          onChange={(country) => set({ country })}
          help={<Mark icon="language" text={texts.countryHelp} />}
          locale={locale}
        />
        <TextField
          label={texts.number}
          help={texts.numberHelp}
          error={sirenTyped(value.registration) === 'fictitious' ? texts.numberFrench : undefined}
          value={value.registration}
          maxLength={50}
          onChange={(event) => set({ registration: event.target.value })}
          locale={locale}
        />
        <TextField
          label={texts.name}
          value={value.name}
          maxLength={200}
          onChange={(event) => set({ name: event.target.value })}
          locale={locale}
        />
        <TextField
          label={texts.form}
          value={value.legalForm}
          maxLength={200}
          onChange={(event) => set({ legalForm: event.target.value })}
          locale={locale}
        />
      </div>
      <RadioCards legend={texts.kind}>
        {kinds.map((k) => (
          <RadioCard
            key={k.value}
            name={`${id}-kind`}
            value={k.value}
            checked={value.kind === k.value}
            onChange={() => set({ kind: k.value })}
            label={k.label}
          />
        ))}
      </RadioCards>
      <p className="iv-field__help inv-vehicle-foreign-help">{texts.kindHelp}</p>
      <Note>{texts.foreignNote}</Note>
    </section>
  )
}
