'use client'

import type { Locale } from '@1vest/i18n'
import { AiTag, Icon, Menu, Select, TextField } from '@1vest/ui'
import {
  type KeyboardEvent,
  type ReactNode,
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react'
import {
  type AgreementProposal,
  bpOf,
  entryText,
  euroText,
  fieldKey,
  followedOf,
  pctText,
  type RateField,
  readOf,
  retroCheck,
  retroText,
  type TypedRate,
  type TypedTerms,
  type VersionClass,
} from '../../../../../lib/agreement-version'
import { pct } from '../../../../../lib/firms'
import type { Words } from '../../../../../lib/say'

const CHECK_RESULT = { below: 'ok', at: 'ok', above: 'block' } as const
const CHECK_ICON = { below: 'check-circle', at: 'check-circle', above: 'error' } as const

/** Under 600 px the drawer is the kit's full sheet, one card per class (D3 v187, `-390`). */
const NARROW = '(max-width: 599.98px)'
export function useNarrow() {
  return useSyncExternalStore(
    (changed) => {
      const media = window.matchMedia?.(NARROW)
      media?.addEventListener?.('change', changed)
      return () => media?.removeEventListener?.('change', changed)
    },
    () => window.matchMedia?.(NARROW).matches ?? false,
    () => false,
  )
}

/** Where a rate field's value comes from: typed by hand, read, the version followed, or none. */
export type Source = 'typed' | 'read' | 'followed' | 'empty'

/** The input of a rate field: `bo51v-{class}-{field}`, which the summary of errors links to. */
export const inputId = (id: string, field: RateField) => `bo51v-${id}-${field}`

/** « Part A. Frais de gestion : 1,80 % de l'actif net »: the class, and the fee a share counts. */
function classSub(c: VersionClass, w: Words) {
  const part = w.say('bo.firm.rates.class', { code: c.classCode })
  if (!c.takesRetro || !c.rule) return part
  const fee = w.say(
    c.rule.base === 'nav_share' || c.rule.base === 'nav_pro_rata_subscriptions'
      ? 'bo.firm.rates.retro.fee.nav'
      : 'bo.firm.rates.retro.fee.subscriptions',
    { rate: pct(c.rule.feeBp, w, true) },
  )
  return w.say('bo.firm.version.class.fee', { part, fee })
}

/** « Maximum 50 %, article 22.4 », « Maximum 36 %, nominatif pur ». */
function maxSaid(c: VersionClass, w: Words) {
  if (!c.rule) return ''
  const max = pct(c.rule.maxBp, w)
  if (c.rule.pureRegistered) return w.say('bo.firm.version.max.pure', { max })
  if (c.rule.article) return w.say('bo.firm.version.max.article', { max, article: c.rule.article })
  return w.say('bo.firm.version.max.rules', { max })
}

export type RatesProps = {
  classes: readonly VersionClass[]
  rates: readonly TypedRate[]
  /** The errors shown, by field (`{class}.entry`, `{class}.retro`) or by class. */
  errors: Readonly<Record<string, string>>
  /** The field being typed in: its check waits for the person to leave it (D3 v187, state 6). */
  editing: string | null
  sourceOf: (id: string, field: RateField) => Source
  read: AgreementProposal | null
  /** The version followed; null for a first agreement. */
  follows: { version: number } | null
  /** A first agreement's model: « Droits d'entrée seulement » takes no retrocession. */
  model: string | null
  version: number
  narrow: boolean
  onRate: (id: string, field: RateField, value: string) => void
  onLeave: (id: string, field: RateField) => void
  w: Words
  locale: Locale
}

/** What is said under a rate's field, in the frames' order (D3 v187, states 1, 6, 7, 10, 11). */
function RateNotes({ c, field, p }: { c: VersionClass; field: RateField; p: RatesProps }) {
  const { w, read, follows } = p
  const { say } = w
  const id = c.shareClassId
  const typed = p.rates.find((r) => r.shareClassId === id)?.[field] ?? ''
  const bp = bpOf(typed)
  const source = p.sourceOf(id, field)
  const from = followedOf(c, field)
  const readBp = readOf(read, id, field)
  const page = read?.annexPage ?? null
  const asText = (n: number) =>
    pctText(field === 'entry' ? entryText(n, w.locale) : retroText(n, w.locale), w.locale)
  const notes: ReactNode[] = []
  // « IA Lu page 5. »: an entry fee cap read that the version followed did not have (state 10; a
  // retrocession read is said in the reading's box, the main frame and state 11 show no tag);
  // every value read in a first agreement (« Lu annexe, page 7. »).
  if (
    source === 'read' &&
    page !== null &&
    (follows === null || (field === 'entry' && readBp !== from))
  )
    notes.push(
      <span key="read" className="bo-sub">
        <AiTag locale={p.locale} />{' '}
        {say(follows ? 'bo.firm.version.rate.read' : 'bo.firm.version.rate.read.annex', { page })}
      </span>,
    )
  // The reading never replaces a value typed by hand: it says what it read (state 2).
  if (source === 'typed' && page !== null && readBp !== null && readBp !== bp)
    notes.push(
      <span key="typed" className="bo-sub">
        <AiTag locale={p.locale} />{' '}
        {say('bo.firm.version.rate.read.value', { page, value: asText(readBp) })}
      </span>,
    )
  if (field === 'entry' && c.entryFeeMaxBp !== null)
    notes.push(
      <span key="max" className="bo-sub">
        {say('bo.firm.version.entry.published', { max: pct(c.entryFeeMaxBp, w) })}
      </span>,
    )
  // Also under a value that is not a number, or empty (D3 v187, state 7).
  if (follows && from !== null && bp !== from && source !== 'followed')
    notes.push(
      <span key="was" className="bo-sub">
        {say('bo.firm.version.was', {
          // « Était 4 % en version 2 », as « Publié : 4 % au plus » (D3 v187, states 6 and 10).
          rate: field === 'entry' ? pct(from, w) : asText(from),
          version: follows.version,
        })}
      </span>,
    )
  if (follows && source === 'followed' && from !== null)
    notes.push(
      <span key="kept" className="bo-sub">
        {say('bo.firm.version.kept', { version: follows.version })}
      </span>,
    )
  return <>{notes}</>
}

/** « Sous le maximum », « Au-dessus du maximum » with « Maximum 50 %, article 22.4 ». */
function RateCheck({ c, p }: { c: VersionClass; p: RatesProps }) {
  const id = c.shareClassId
  const typed = p.rates.find((r) => r.shareClassId === id)?.retro ?? ''
  const check = retroCheck(c, typed)
  if (!check || p.editing === fieldKey(id, 'retro')) return null
  return (
    <span className="bo-ratecheck">
      <span className={`iv-result iv-result--${CHECK_RESULT[check]}`}>
        <Icon name={CHECK_ICON[check]} />
        {p.w.say(`bo.firm.rates.check.${check}`)}
      </span>
      <span className="bo-sub">{maxSaid(c, p.w)}</span>
    </span>
  )
}

function RateInput({
  c,
  field,
  p,
  label,
  hideLabel,
}: {
  c: VersionClass
  field: RateField
  p: RatesProps
  label: string
  hideLabel: boolean
}) {
  const id = c.shareClassId
  return (
    <TextField
      id={inputId(id, field)}
      label={label}
      hideLabel={hideLabel}
      className="bo51v-rate"
      inputMode="decimal"
      autoComplete="off"
      value={p.rates.find((r) => r.shareClassId === id)?.[field] ?? ''}
      onChange={(event) => p.onRate(id, field, event.target.value)}
      onBlur={() => p.onLeave(id, field)}
      suffix="%"
      error={p.errors[fieldKey(id, field)]}
      locale={p.locale}
    />
  )
}

const takes = (c: VersionClass, p: RatesProps) => c.takesRetro && p.model !== 'no_retrocession'

/** The table at 600 px and more (D3 v176, D3 v187 `BO-51-premiere-convention`). */
function RatesTable({ p, caption }: { p: RatesProps; caption: string }) {
  const { say } = p.w
  const captionId = useId()
  return (
    // biome-ignore lint/a11y/useSemanticElements: the design system's scrolling region is a div
    <div
      className="iv-datatable-wrap iv-flat"
      // biome-ignore lint/a11y/noNoninteractiveTabindex: the scrolling region takes the focus
      tabIndex={0}
      role="region"
      aria-labelledby={captionId}
    >
      <table className="iv-datatable iv-datatable--compact bo-ratetable">
        <caption id={captionId} className="iv-sr">
          {caption}
        </caption>
        <thead>
          <tr>
            <th scope="col">{say('bo.firm.rates.col.class')}</th>
            <th scope="col" className="bo51v-entry">
              {say('bo.firm.version.col.entry')}
            </th>
            <th scope="col" className="bo51v-retro">
              {say('bo.firm.version.col.retro')}
            </th>
          </tr>
        </thead>
        <tbody>
          {p.classes.map((c) => {
            const whole = p.errors[c.shareClassId]
            return (
              <tr key={c.shareClassId}>
                <td>
                  <b>{c.fund.name}</b>
                  <span className="bo-sub">{classSub(c, p.w)}</span>
                  {whole && (
                    <span className="iv-field__error" role="alert">
                      {whole}
                    </span>
                  )}
                </td>
                <td>
                  {c.open ? (
                    <>
                      <RateInput
                        c={c}
                        field="entry"
                        p={p}
                        label={say('bo.firm.version.entry.label', { fund: c.fund.name })}
                        hideLabel
                      />
                      <RateNotes c={c} field="entry" p={p} />
                    </>
                  ) : (
                    <>
                      {say('bo.firm.rates.entry.na')}
                      <span className="bo-sub">{say('bo.firm.rates.entry.closed')}</span>
                    </>
                  )}
                </td>
                <td>
                  {takes(c, p) ? (
                    <>
                      <RateInput
                        c={c}
                        field="retro"
                        p={p}
                        label={say(
                          c.rule?.unit === 'pct_of_nav'
                            ? 'bo.firm.version.retro.label.nav'
                            : 'bo.firm.version.retro.label',
                          { fund: c.fund.name },
                        )}
                        hideLabel
                      />
                      <RateNotes c={c} field="retro" p={p} />
                      <RateCheck c={c} p={p} />
                    </>
                  ) : (
                    <>
                      {say('bo.firm.rates.retro.none')}
                      <span className="bo-sub">{say('bo.firm.rates.retro.entry_only')}</span>
                    </>
                  )}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

/** Under 600 px: one card per class, each field with its label (D3 v187 `BO-51-nouvelle-version-390`). */
function RateCards({ p }: { p: RatesProps }) {
  const { say } = p.w
  return (
    <>
      {p.classes.map((c) => {
        const whole = p.errors[c.shareClassId]
        return (
          <div key={c.shareClassId} className="bo-subcard bo-stack">
            <p>
              <b>{c.fund.name}</b>
              <span className="bo-sub">{classSub(c, p.w)}</span>
              {whole && (
                <span className="iv-field__error" role="alert">
                  {whole}
                </span>
              )}
            </p>
            {c.open ? (
              <div className="bo51v-cell">
                <RateInput
                  c={c}
                  field="entry"
                  p={p}
                  label={say('bo.firm.version.col.entry')}
                  hideLabel={false}
                />
                <RateNotes c={c} field="entry" p={p} />
              </div>
            ) : (
              <dl className="iv-kv">
                <dt>{say('bo.firm.version.col.entry.short')}</dt>
                <dd>
                  {say('bo.firm.rates.entry.na')}
                  <span className="bo-sub">{say('bo.firm.rates.entry.closed')}</span>
                </dd>
              </dl>
            )}
            {takes(c, p) ? (
              <div className="bo51v-cell">
                <RateInput
                  c={c}
                  field="retro"
                  p={p}
                  label={say('bo.firm.version.col.retro')}
                  hideLabel={false}
                />
                <RateNotes c={c} field="retro" p={p} />
                <RateCheck c={c} p={p} />
              </div>
            ) : (
              <dl className="iv-kv">
                <dt>{say('bo.firm.version.col.retro.short')}</dt>
                <dd>
                  {say('bo.firm.rates.retro.none')}
                  <span className="bo-sub">{say('bo.firm.rates.retro.entry_only')}</span>
                </dd>
              </dl>
            )}
          </div>
        )
      })}
    </>
  )
}

/** The rates of the version: a table, or a card per class under 600 px. */
export function Rates({ p, caption }: { p: RatesProps; caption: string }) {
  return p.narrow ? <RateCards p={p} /> : <RatesTable p={p} caption={caption} />
}

/**
 * « Ajouter une part » (D3 v187 `BO-51-premiere-convention`): the classes open to subscription
 * not yet in the first agreement, in the kit's menu. Arrows, Home and End move; Escape closes
 * and gives the focus back to the button.
 */
export function AddPart({
  offered,
  onAdd,
  w,
}: {
  offered: readonly VersionClass[]
  onAdd: (id: string) => void
  w: Words
}) {
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!open) return
    box.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus()
    const away = (event: MouseEvent) => {
      if (!box.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', away)
    return () => document.removeEventListener('mousedown', away)
  }, [open])
  if (offered.length === 0) return null
  const keys = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.stopPropagation()
      setOpen(false)
      button.current?.focus()
      return
    }
    const items = [...(box.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])]
    const at = items.indexOf(document.activeElement as HTMLElement)
    const to =
      event.key === 'ArrowDown'
        ? (at + 1) % items.length
        : event.key === 'ArrowUp'
          ? (at - 1 + items.length) % items.length
          : event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? items.length - 1
              : -1
    if (to < 0) return
    event.preventDefault()
    items[to]?.focus()
  }
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: the menu's keys, on its wrapper
    <div className="bo-row bo51v-add" ref={box} onKeyDown={keys}>
      <button
        ref={button}
        type="button"
        className="iv-button iv-button--secondary iv-button--sm"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        <Icon name="add" size="sm" />
        {w.say('bo.firm.version.parts.add')}
      </button>
      {open && (
        <Menu
          label={w.say('bo.firm.version.parts.menu')}
          items={offered.map((c) => ({
            label: w.say('bo.firm.version.parts.class', { fund: c.fund.name, code: c.classCode }),
            onSelect: () => {
              onAdd(c.shareClassId)
              setOpen(false)
              button.current?.focus()
            },
          }))}
        />
      )}
    </div>
  )
}

export const termId = (term: keyof TypedTerms | 'invoicing') => `bo51v-terms-${term}`

/**
 * « 2. Termes de la convention » of a first agreement (D3 v187 `BO-51-premiere-convention`): each
 * term read in the agreement, marked « IA » with its article; « Qui est payé » is the platform's
 * rule. The kit's own list, never the browser's.
 */
export function Terms({
  typed,
  onTerm,
  read,
  hand,
  errors,
  w,
  locale,
}: {
  typed: TypedTerms
  onTerm: (term: keyof TypedTerms, value: string) => void
  read: AgreementProposal['terms']
  /** The terms typed or chosen by hand: the reading says what it read under them. */
  hand: ReadonlySet<string>
  errors: Readonly<Record<string, string>>
  w: Words
  locale: Locale
}) {
  const { say } = w
  const choose = say('bo.firm.version.terms.choose')
  const ai = (said: string) => (
    <>
      <AiTag locale={locale} /> {said}
    </>
  )
  /** « IA Lu article 5. » when the value is the one read; « Lu article 5 : … » under a hand's. */
  const readHelp = (
    term: keyof TypedTerms,
    readValue: string | null,
    article: string | null,
    feminine: boolean,
    label: (v: string) => string,
  ) => {
    if (readValue === null || !article) return null
    if (typed[term] === readValue)
      return say(feminine ? 'bo.firm.version.terms.read.f' : 'bo.firm.version.terms.read.m', {
        article,
      })
    if (hand.has(`terms.${term}`))
      return say('bo.firm.version.terms.read.value', { article, value: label(readValue) })
    return null
  }
  const modelLabel = (v: string) => say(`bo.firm.terms.model.${v}`)
  const invoicingLabel = (v: string) => say(`bo.firm.version.terms.invoicing.${v}`)
  const minimumRead =
    read?.minimumAmount !== null && read?.minimumAmount !== undefined
      ? euroText(read.minimumAmount, locale)
      : null
  const model = readHelp(
    'model',
    read?.model ?? null,
    read?.modelArticle ?? null,
    false,
    modelLabel,
  )
  const frequency = readHelp(
    'frequency',
    read?.frequency ?? null,
    read?.frequencyArticle ?? null,
    true,
    () => say('bo.firm.terms.frequency.quarterly'),
  )
  const minimum = readHelp(
    'minimum',
    minimumRead,
    read?.minimumArticle ?? null,
    false,
    (v) => `${v} €`,
  )
  const invoicing = readHelp(
    'invoicing',
    read?.invoicingMode ?? null,
    read?.invoicingArticle ?? null,
    true,
    invoicingLabel,
  )
  const with2 = (first: string | null, then: string | null) =>
    first ? ai(then ? `${first} ${then}` : first) : (then ?? undefined)
  const invoicingThen =
    typed.invoicing === 'self_billing' || typed.invoicing === 'firm_invoice'
      ? say(`bo.firm.version.terms.invoicing.help.${typed.invoicing}`)
      : null
  return (
    <>
      <Select
        id={termId('model')}
        label={say('bo.firm.terms.model')}
        className="bo-fill"
        placeholder={choose}
        value={typed.model}
        onChange={(event) => onTerm('model', event.target.value)}
        options={(['retrocession', 'no_retrocession'] as const).map((v) => ({
          value: v,
          label: modelLabel(v),
        }))}
        help={with2(model, null)}
        error={errors['terms.model']}
        locale={locale}
      />
      <div className="bo-cols bo-cols--2">
        <Select
          id={termId('frequency')}
          label={say('bo.firm.terms.frequency')}
          className="bo-fill"
          placeholder={choose}
          value={typed.frequency}
          onChange={(event) => onTerm('frequency', event.target.value)}
          options={[{ value: 'quarterly', label: say('bo.firm.terms.frequency.quarterly') }]}
          help={with2(frequency, null)}
          error={errors['terms.frequency']}
          locale={locale}
        />
        <TextField
          id={termId('minimum')}
          label={say('bo.firm.terms.minimum')}
          className="bo-fill"
          inputMode="decimal"
          autoComplete="off"
          value={typed.minimum}
          onChange={(event) => onTerm('minimum', event.target.value)}
          suffix="€"
          help={with2(minimum, say('bo.firm.version.terms.minimum.help'))}
          error={errors['terms.minimumAmount']}
          locale={locale}
        />
      </div>
      <Select
        id={termId('invoicing')}
        label={say('bo.firm.terms.invoicing')}
        className="bo-fill"
        placeholder={choose}
        value={typed.invoicing}
        onChange={(event) => onTerm('invoicing', event.target.value)}
        options={(['self_billing', 'firm_invoice'] as const).map((v) => ({
          value: v,
          label: invoicingLabel(v),
        }))}
        help={with2(invoicing, invoicingThen)}
        error={errors['terms.invoicing']}
        locale={locale}
      />
      <dl className="iv-kv">
        <dt>{say('bo.firm.terms.paid')}</dt>
        <dd>
          {say('bo.firm.terms.paid.firm')}
          <span className="bo-sub">{say('bo.firm.version.terms.paid.rule')}</span>
        </dd>
      </dl>
    </>
  )
}
