'use client'

import { bandLabel, type Locale, type MessageKey, t } from '@1vest/i18n'
import {
  Avatar,
  Badge,
  type ComboEntry,
  fill,
  Icon,
  IconButton,
  JourneyShell,
  List,
  ListItem,
  ProposedField,
  StatusBanner,
} from '@1vest/ui'
import NextLink from 'next/link'
import { type ReactNode, useEffect, useMemo, useState } from 'react'
import type { NewClientState } from '../app/(parcours)/clients/actions'
import { FILE_CHOICES, type FileChoices, WEALTH_ORIGINS } from '../lib/file-blocks'
import {
  accept,
  agreed,
  asRead,
  BAND_FIELDS,
  COUNTRY_FIELDS,
  counted,
  type Entry,
  entriesOf,
  informations,
  leftToComplete,
  originsOf,
  type PrefillReading,
  REQUIRED,
  type ReviewField,
  SITUATION_FIELDS,
  situationRead,
  typed,
  undo,
} from '../lib/prefill'
import { type LocalDocument, usePageImage } from './local-pages'

const say = (key: MessageKey, locale: Locale, values: Record<string, string | number> = {}) =>
  fill(t(key, locale), Object.fromEntries(Object.entries(values).map(([k, v]) => [k, String(v)])))

const label = (field: ReviewField, locale: Locale) =>
  t(`partner.prefill.field.${field}` as MessageKey, locale)

/** An information that stays on the page, read in its place (`role="note"`, D2 PAR-22, PAR-23). */
export function Notice({ title, children }: { title: string; children: string }) {
  return (
    <div className="iv-banner iv-wide" role="note">
      <Icon name="info" />
      <div className="iv-banner__body">
        <b>{title}</b> {children}
      </div>
    </div>
  )
}

/** What the file asks that a client information form does not give (D2 PAR-23, « À compléter »). */
const ALWAYS_TODO = ['id', 'tax', 'funds', 'bank'] as const

/** The brackets of each amount, as PAR-24-situation offers them (D2 v208), BO-94's lists. */
const bracketsOf = (
  bands: FileChoices['bands'],
): Partial<Record<ReviewField, readonly string[]>> => ({
  incomeBand: bands.income,
  netWealthBand: bands.netWealth,
  financialAssetsBand: bands.financialAssets,
})

/**
 * « À compléter », in the file's order (D2 v208 `PAR-23-situation-etats` 1 d): the fields left,
 * then the identity piece and the tax residence, then the situation (each of its fields left,
 * or « Origine des fonds » alone when the document gives none of it), then the bank details.
 */
export function todoRows(left: Entry[], entries: Entry[]) {
  type Row = { kind: 'field'; entry: Entry } | { kind: 'always'; key: (typeof ALWAYS_TODO)[number] }
  const field = (e: Entry): Row => ({ kind: 'field', entry: e })
  const always = (key: (typeof ALWAYS_TODO)[number]): Row => ({ kind: 'always', key })
  const situation = left.filter((e) => SITUATION_FIELDS.includes(e.field))
  return [
    ...left.filter((e) => !SITUATION_FIELDS.includes(e.field)).map(field),
    always('id'),
    always('tax'),
    ...(situationRead(entries) ? situation.map(field) : [always('funds')]),
    always('bank'),
  ]
}

/**
 * The pages of the review's list (D2 PAR-23): a page with values read is its own entry
 * (« Page 1 · Identité », « 6 informations »); pages in a row with none are one (« Pages 3 et
 * 4 », « Rien de lisible pour le dossier »). The values with no page go with the first entry.
 */
export function pageItems(reading: PrefillReading, entries: Entry[]) {
  const total = Math.max(reading.pageCount ?? 0, ...reading.pages.map((p) => p.page), 1)
  const onPage = (n: number) =>
    entries.filter(
      (e) => e.read !== null && (e.page === n || (n === 1 && (e.page === null || e.page > total))),
    )
  const items: { from: number; to: number; title: string | null; fields: Entry[] }[] = []
  for (let n = 1; n <= total; n++) {
    const fields = onPage(n)
    const title = reading.pages.find((p) => p.page === n)?.title ?? null
    const last = items[items.length - 1]
    if (fields.length === 0 && last && last.fields.length === 0 && last.to === n - 1) {
      last.to = n
      continue
    }
    items.push({ from: n, to: n, title, fields })
  }
  return { total, items }
}

/**
 * PAR-23 « Vérification du préremplissage » (D2 v153 PAR-23 and PAR-23 · États, state 3): the
 * pages of the document read and what the file still lacks, the page from the adviser's own file
 * with its zoom and rotation, and the values read on it, each to accept, correct or leave empty.
 * The document is not kept: `core` removed it once read; « Annuler et supprimer le document »
 * goes back to PAR-22. « Enregistrer et ouvrir le dossier » creates the client with what the
 * adviser agreed to, then opens its file (PAR-24).
 */
export function PrefillReview({
  reading,
  fileName,
  document: doc,
  referent,
  countries,
  state,
  busy,
  onSave,
  onCancel,
  bands = FILE_CHOICES.bands,
  back,
  saveLabel,
  locale,
}: {
  /** PAR-22 opened from a new subscription (D2 v211): the way back, under the title. */
  back?: ReactNode
  /** « Créer le client et revenir à la souscription » then, for « Enregistrer et ouvrir le dossier ». */
  saveLabel?: string
  reading: PrefillReading
  fileName: string
  document: LocalDocument
  /** The referent adviser chosen in PAR-22, by name. */
  referent: string
  countries: ComboEntry[]
  /** What `core` answered to the last save. */
  state: NewClientState
  busy: boolean
  onSave: (values: ReturnType<typeof agreed>['values'], accepted: ReviewField[]) => void
  onCancel: () => void
  /** The brackets PAR-24-situation offers, as BO-94 sets them (`core`'s file choices). */
  bands?: FileChoices['bands']
  locale: Locale
}) {
  const [entries, setEntries] = useState<Entry[]>(() =>
    entriesOf(reading, {
      'M.': t('partner.new.civility.mr', locale),
      Mme: t('partner.new.civility.mrs', locale),
    }),
  )
  const [refused, setRefused] = useState<ReturnType<typeof agreed>['refused']>({})
  const [page, setPage] = useState(1)
  const [zoom, setZoom] = useState(1)
  const [turn, setTurn] = useState(0)
  const { total, items } = useMemo(() => pageItems(reading, entries), [reading, entries])
  const at = Math.max(
    0,
    items.findIndex((i) => page >= i.from && page <= i.to),
  )
  const item = items[at]
  const image = usePageImage(doc, page)
  const count = counted(entries)
  const left = leftToComplete(entries)
  // The rail says what the document does not give (PAR-23); once a value read is emptied, the
  // box « À compléter » lists all that stays to complete (PAR-23 · États, state 3).
  const rows = todoRows(left, entries)
  // The rail lists what the document does not give; the box, what stays to complete.
  const railRows = rows.filter((r) => r.kind === 'always' || r.entry.state === 'unread')
  const brackets = useMemo(() => bracketsOf(bands), [bands])
  const emptied = left.some((e) => e.state === 'empty')
  const set = (field: ReviewField, next: (e: Entry) => Entry) => {
    setEntries((all) => all.map((e) => (e.field === field ? next(e) : e)))
    setRefused((r) => {
      const { [field]: _, ...rest } = r
      return rest
    })
  }
  const value = (field: ReviewField) => entries.find((e) => e.field === field)?.value.trim() ?? ''
  const name = [value('firstNames'), value('lastName')].filter(Boolean).join(' ')
  // The values typed where nothing was read and `core` needs (PAR-22): with the first page.
  const typedHere =
    at === 0 ? entries.filter((e) => e.read === null && REQUIRED.includes(e.field)) : []
  const next = items[at + 1]
  const nextWithFields = items.slice(at + 1).find((i) => i.fields.length > 0)

  /** A refusal of `core` or of the review: the field's own words, or the general ones. */
  const errorOf = (field: ReviewField): string | undefined => {
    const mine = refused[field]
    if (mine) return t(`partner.prefill.error.${mine}` as MessageKey, locale)
    const core = field === 'addressLine' ? undefined : state?.fields?.[field]
    if (!core) return undefined
    return (
      (t(`partner.new.error.${field}.${core}` as MessageKey, locale) as string | undefined) ??
      (t(`partner.new.error.${core}` as MessageKey, locale) as string | undefined) ??
      t('partner.new.error.invalid', locale)
    )
  }
  // A refusal on a field the review does not show (the firm, the referent) is a failure.
  const shownFields: readonly string[] = [...entries.map((e) => e.field)]
  const elsewhereRefused =
    state?.error === 'failed' ||
    Object.keys(state?.fields ?? {}).some((k) => !shownFields.includes(k) && k !== 'holderId')

  // A refusal of `core` under a field on another page brings that page up, as the review's own.
  // biome-ignore lint/correctness/useExhaustiveDependencies: only a new answer of `core` moves the page
  useEffect(() => {
    const first = entries.find((e) => e.field !== 'addressLine' && state?.fields?.[e.field])
    if (first) setPage(first.page && first.page <= total ? first.page : 1)
  }, [state])

  const save = () => {
    const outcome = agreed(entries, reading)
    if (Object.keys(outcome.refused).length > 0) {
      setRefused(outcome.refused)
      // The first field refused is shown: its page comes up.
      const first = entries.find((e) => outcome.refused[e.field])
      if (first) setPage(first.page && first.page <= total ? first.page : 1)
      return
    }
    onSave(outcome.values, asRead(entries))
  }

  const field = (e: Entry) => {
    // « Lu page 3 : 180 000 € », the words of the page for a bracket or the origins (D2 v208).
    const words = e.written
      ? e.field === 'sourceOfFunds'
        ? say('partner.prefill.quoted', locale, { text: e.written })
        : e.written
      : null
    const source =
      e.page !== null
        ? words
          ? say(
              e.handwritten
                ? 'partner.prefill.source.handwritten'
                : 'partner.prefill.source.written',
              locale,
              { n: e.page, written: words },
            )
          : say('partner.prefill.source', locale, { n: e.page })
        : t('partner.prefill.source.nopage', locale)
    const common = {
      label: label(e.field, locale),
      state: e.state,
      confidence: e.confidence === 'uncertain' ? ('low' as const) : ('high' as const),
      source,
      read:
        e.read === null
          ? undefined
          : (words ??
            (BAND_FIELDS.includes(e.field)
              ? bandLabel(e.read, locale)
              : e.field === 'sourceOfFunds'
                ? originsOf(e.read)
                    .map((o) => t(`partner.file.st.origin.${o}` as MessageKey, locale))
                    .join(t('partner.prefill.sep', locale))
                : e.read)),
      onAccept: () => set(e.field, accept),
      onUndo: () => set(e.field, undo),
      name: e.field,
      'aria-invalid': errorOf(e.field) ? true : undefined,
      locale,
    }
    const fieldBrackets = brackets[e.field]
    const node = fieldBrackets ? (
      <ProposedField
        {...common}
        select={{
          options: [
            ...fieldBrackets,
            ...(e.read && !fieldBrackets.includes(e.read) ? [e.read] : []),
          ].map((code) => ({ value: code, label: bandLabel(code, locale) })),
          value: e.value,
          placeholder: t('partner.prefill.choose', locale),
          onChange: (v) => set(e.field, (x) => typed(x, v)),
        }}
      />
    ) : e.field === 'sourceOfFunds' ? (
      <ProposedField
        {...common}
        choices={{
          options: WEALTH_ORIGINS.map((o) => ({
            value: o,
            label: t(`partner.file.st.origin.${o}` as MessageKey, locale),
          })),
          values: originsOf(e.value),
          // In the list's order, so that the origins read and ticked again compare as read.
          onChange: (values) =>
            set(e.field, (x) =>
              typed(x, WEALTH_ORIGINS.filter((o) => values.includes(o)).join(',')),
            ),
          hint: t('partner.prefill.origins.hint', locale),
        }}
      />
    ) : COUNTRY_FIELDS.includes(e.field) ? (
      <ProposedField
        {...common}
        combo={{
          entries: countries,
          value: e.value || null,
          onChange: (v) => set(e.field, (x) => typed(x, v ?? '')),
          first: ['FR'],
        }}
      />
    ) : (
      <ProposedField
        {...common}
        type={e.field === 'email' ? 'email' : e.field === 'mobilePhone' ? 'tel' : 'text'}
        autoComplete="off"
        value={e.value}
        onChange={(event) => set(e.field, (x) => typed(x, event.target.value))}
      />
    )
    const error = errorOf(e.field)
    return (
      <div key={e.field} className="par-prefill__field">
        {node}
        {error && (
          <p className="iv-field__error" role="alert">
            {error}
          </p>
        )}
      </div>
    )
  }

  const itemLabel = (i: (typeof items)[number]) =>
    i.from === i.to
      ? i.title
        ? say('partner.prefill.page.titled', locale, { n: i.from, title: i.title })
        : say('partner.prefill.page', locale, { n: i.from })
      : say(
          i.to === i.from + 1 ? 'partner.prefill.page.range' : 'partner.prefill.page.span',
          locale,
          {
            from: i.from,
            to: i.to,
          },
        )
  const itemMeta = (i: (typeof items)[number]) => {
    const n = informations(i.fields).length
    return n === 0
      ? t('partner.prefill.page.nothing', locale)
      : n === 1
        ? t('partner.prefill.page.count.one', locale)
        : say('partner.prefill.page.count', locale, { count: n })
  }

  const steps = [
    {
      label: t('partner.new.step.mode', locale),
      state: 'done' as const,
    },
    { label: t('partner.new.step.review', locale), state: 'current' as const },
    {
      label: t('partner.new.step.file', locale),
      state: 'todo' as const,
      meta: t('partner.new.step.file.meta', locale),
    },
  ]
  const list = (fields: Entry[]) => {
    const names = informations(fields).map((i) =>
      label((i[0] as Entry).field, locale).toLocaleLowerCase(locale),
    )
    if (names.length < 2) return names.join('')
    return `${names.slice(0, -1).join(t('partner.prefill.sep', locale))}${t('partner.prefill.and', locale)}${names[names.length - 1]}`
  }

  return (
    <div className="par-prefill">
      <section
        className="iv-box par-prefill__who"
        aria-label={t('partner.prefill.creating', locale)}
      >
        <div className="iv-hstack par-prefill__name">
          <span className="iv-scope">
            <Icon name="person" />
          </span>
          <div className="iv-vstack par-prefill__namebox">
            <p className="iv-t-footnote iv-muted">{t('partner.prefill.creating', locale)}</p>
            <p className="iv-hstack par-prefill__title">
              <b className="iv-t-title-3">{name || t('partner.prefill.unnamed', locale)}</b>
              <span className="iv-badge">{t('partner.prefill.person', locale)}</span>
            </p>
          </div>
        </div>
        <dl className="par-prefill__facts">
          <div>
            <dt className="iv-t-footnote iv-muted">{t('partner.prefill.read_on', locale)}</dt>
            <dd>{fileName}</dd>
          </div>
          <div>
            <dt className="iv-t-footnote iv-muted">{t('partner.prefill.in_firm', locale)}</dt>
            <dd>{t('partner.prefill.not_saved', locale)}</dd>
          </div>
          <div>
            <dt className="iv-t-footnote iv-muted">{t('partner.prefill.referent', locale)}</dt>
            <dd>{referent}</dd>
          </div>
        </dl>
      </section>
      <JourneyShell
        fields="required"
        railTitle={t('partner.new.rail', locale)}
        railLabel={t('partner.new.rail.label', locale)}
        steps={steps}
        title={t('partner.prefill.title', locale)}
        save={
          <p className="iv-t-footnote iv-tnum" aria-live="polite">
            {say(
              // French says « 0 information acceptée », English « 0 items accepted ».
              new Intl.PluralRules(locale).select(count.accepted) === 'one'
                ? 'partner.prefill.count.one'
                : 'partner.prefill.count',
              locale,
              count,
            )}
          </p>
        }
        heading="h1"
        later={{ label: t('partner.prefill.cancel', locale), onClick: onCancel }}
        also={
          next
            ? { label: t('partner.prefill.next', locale), onClick: () => setPage(next.from) }
            : undefined
        }
        next={{
          label: saveLabel ?? t('partner.prefill.save', locale),
          type: 'button',
          busy,
          onClick: save,
        }}
        linkAs={NextLink}
        locale={locale}
      >
        <div className="iv-vstack par-prefill__body">
          {back}
          <p className="iv-t-body iv-muted">{t('partner.prefill.lead', locale)}</p>
          <Notice title={t('partner.prefill.banner.title', locale)}>
            {t('partner.prefill.banner', locale)}
          </Notice>
          {state?.duplicate && (
            <div className="iv-vstack par-new__found">
              <StatusBanner tone="warning" title={t('partner.new.duplicate.title', locale)} wide>
                {t('partner.new.duplicate.body', locale)}
              </StatusBanner>
              <List>
                <ListItem
                  href={`/clients/${state.duplicate.id}`}
                  linkAs={NextLink}
                  lead={<Avatar name={state.duplicate.name} size="sm" decorative />}
                  title={state.duplicate.name}
                  meta={say('partner.new.duplicate.meta', locale, {
                    referent: state.duplicate.referent ?? t('partner.dash', locale),
                    file: (
                      (t(
                        `partner.clients.file.${state.duplicate.fileStatus ?? 'draft'}` as MessageKey,
                        locale,
                      ) as string | undefined) ?? t('partner.clients.file.draft', locale)
                    ).toLocaleLowerCase(locale),
                  })}
                  trail={
                    <>
                      {t('partner.new.duplicate.open', locale)}
                      <Icon name="chevron-right" />
                    </>
                  }
                />
              </List>
            </div>
          )}
          {state?.elsewhere && (
            <StatusBanner tone="error" title={t('partner.new.elsewhere.title', locale)} wide>
              {t('partner.new.elsewhere.body', locale)}
            </StatusBanner>
          )}
          {elsewhereRefused && !state?.duplicate && !state?.elsewhere && (
            <StatusBanner tone="error" wide>
              {t('partner.journey.error', locale)}
            </StatusBanner>
          )}
          <div className="iv-review par-prefill__review">
            <nav className="iv-review__items" aria-label={t('partner.prefill.pages', locale)}>
              <p className="iv-review__group">{t('partner.prefill.pages.group', locale)}</p>
              {items.map((i, n) => (
                <button
                  key={i.from}
                  type="button"
                  className="iv-review__item"
                  aria-current={n === at ? 'true' : undefined}
                  onClick={() => setPage(i.from)}
                >
                  <Icon name={i.fields.length > 0 ? 'hourglass' : 'circle'} className="is-wait" />
                  <span>
                    {itemLabel(i)}
                    <small>{itemMeta(i)}</small>
                  </span>
                </button>
              ))}
              <p className="iv-review__group">{t('partner.prefill.todo', locale)}</p>
              <p className="iv-t-footnote iv-muted par-prefill__todolead">
                {t('partner.prefill.todo.lead', locale)}
              </p>
              <ul className="iv-t-footnote par-prefill__todo">
                {railRows.map((r) =>
                  r.kind === 'field' ? (
                    <li key={r.entry.field}>{label(r.entry.field, locale)}</li>
                  ) : (
                    <li key={r.key}>{t(`partner.prefill.todo.${r.key}` as MessageKey, locale)}</li>
                  ),
                )}
              </ul>
            </nav>
            <div className="iv-review__doc">
              <div className="iv-review__tools">
                <b>{say('partner.prefill.page.of', locale, { n: page, total })}</b>
                <IconButton
                  icon="zoom-out"
                  label={t('ui.review.zoom_out', locale)}
                  onClick={() => setZoom((z) => Math.max(0.5, z - 0.25))}
                />
                <IconButton
                  icon="zoom-in"
                  label={t('ui.review.zoom_in', locale)}
                  onClick={() => setZoom((z) => Math.min(3, z + 0.25))}
                />
                <IconButton
                  icon="rotate"
                  label={t('ui.review.rotate', locale)}
                  onClick={() => setTurn((r) => (r + 90) % 360)}
                />
              </div>
              <section
                className="iv-review__page"
                aria-label={say('partner.prefill.page.alt', locale, { name: fileName, n: page })}
                // biome-ignore lint/a11y/noNoninteractiveTabindex: a region that scrolls must take the focus
                tabIndex={0}
              >
                {image === 'failed' ? (
                  <p className="iv-t-footnote iv-muted">
                    {t('partner.prefill.page.failed', locale)}
                  </p>
                ) : image ? (
                  // biome-ignore lint/performance/noImgElement: a page drawn in the browser (a blob: URL), which next/image cannot serve
                  <img
                    className="par-prefill__img"
                    src={image}
                    alt={say('partner.prefill.page.alt', locale, { name: fileName, n: page })}
                    style={{ width: `${zoom * 100}%`, transform: `rotate(${turn}deg)` }}
                  />
                ) : (
                  <span className="iv-progress iv-progress--indeterminate" aria-hidden="true">
                    <span />
                  </span>
                )}
              </section>
            </div>
            <aside className="iv-review__fields" aria-label={t('partner.prefill.fields', locale)}>
              <h3>{t('partner.prefill.fields', locale)}</h3>
              {item?.fields.map(field)}
              {typedHere.map(field)}
              {item && item.fields.length === 0 && typedHere.length === 0 && (
                <p className="iv-t-footnote iv-muted">
                  {t('partner.prefill.page.nothing', locale)}
                </p>
              )}
              {item?.fields.some((e) => SITUATION_FIELDS.includes(e.field)) && (
                <p className="iv-t-footnote iv-muted">{t('partner.prefill.objectives', locale)}</p>
              )}
              {nextWithFields && (
                <p className="iv-t-footnote iv-muted">
                  {say('partner.prefill.next.fields', locale, {
                    n: nextWithFields.from,
                    fields: list(nextWithFields.fields),
                  })}
                </p>
              )}
            </aside>
          </div>
          {emptied && (
            <section className="iv-box par-prefill__left" aria-labelledby="par-prefill-left">
              <div className="iv-box__head">
                <h2 id="par-prefill-left" className="iv-box__title">
                  {t('partner.prefill.todo', locale)}
                </h2>
                <Badge tone="plain">{rows.length}</Badge>
              </div>
              <List>
                {rows.map((r) =>
                  r.kind === 'field' ? (
                    <ListItem
                      key={r.entry.field}
                      title={label(r.entry.field, locale)}
                      meta={
                        r.entry.state === 'empty'
                          ? t('partner.prefill.todo.left', locale)
                          : undefined
                      }
                    />
                  ) : (
                    <ListItem
                      key={r.key}
                      title={t(`partner.prefill.todo.${r.key}` as MessageKey, locale)}
                      meta={
                        r.key === 'tax' ? t('partner.prefill.todo.tax.meta', locale) : undefined
                      }
                    />
                  ),
                )}
              </List>
              <p className="iv-t-footnote iv-muted par-prefill__leftfoot">
                {t('partner.prefill.todo.foot', locale)}
              </p>
            </section>
          )}
        </div>
      </JourneyShell>
    </div>
  )
}
