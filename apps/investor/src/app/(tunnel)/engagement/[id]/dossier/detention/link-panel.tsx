'use client'

import type { Locale } from '@1vest/i18n'
import {
  AiTag,
  Check,
  Combobox,
  DateField,
  FileRow,
  Mark,
  Note,
  RadioCard,
  RadioCards,
  SegmentedControl,
  Select,
  SidePanel,
  StatusBanner,
  TextArea,
  TextField,
} from '@1vest/ui'
import { useRef, useState, useTransition } from 'react'
import { putBytes } from '@/components/file/piece'
import { dayOf, textOfDay } from '@/lib/country-in'
import {
  CONTROL_MEANS,
  type ControlMeans,
  type EntityOwnership,
  type EntityStatus,
  LEGAL_FORMS,
  type LegalForm,
  type LinkType,
  legalFormOf,
  linkWords,
  OWNERSHIP_TEXT_MAX,
  type OwnLink,
  type OwnNode,
  percent,
  SHARE_TYPES,
  sourceWords,
  totalWith,
  typedBp,
  type Words,
} from '@/lib/entity-ownership'
import {
  actOnLink,
  addLink,
  fileOwnershipProof,
  type LinkBody,
  type ProofLink,
  prepareOwnershipProof,
  readOwnershipProof,
} from './actions'
import { movedOf } from './moved'

/** Which panel is open, and on what (v269 `DetentionAjout`, suite v30 4, 8 to 10, v50 11 a, 16 c). */
export type PanelOpen =
  | { kind: 'add'; to?: string; doc?: string }
  | { kind: 'correct'; link: OwnLink }
  | { kind: 'edit'; link: OwnLink }
  | { kind: 'fix'; link: OwnLink }
  | { kind: 'control'; person?: string; to?: string }

/** The natures of « Nature du lien », the PRD's order (v30 9). */
const NATURES: LinkType[] = [
  'owns_capital',
  'owns_voting_rights',
  'usufruct',
  'bare_ownership',
  'controls',
  'legal_representative',
]
const OTHER = 'other'
/** « Ajouter un document », last of the document's list (v30 3 a). */
const ADD_DOC = 'add-document'
/** What `core` takes for a piece: PDF, JPEG or PNG, 20 MB at most. */
const ACCEPT = 'application/pdf,image/jpeg,image/png'
const MAX_BYTES = 20 * 1024 * 1024

/** « 12,5 » for 1 250 bp: the percentage as the field reads it. */
const percentText = (bp: number, locale: Locale) =>
  new Intl.NumberFormat(locale === 'en' ? 'en-GB' : 'fr-FR', {
    maximumFractionDigits: 2,
    useGrouping: false,
  }).format(bp / 100)

type Form = {
  who: 'person' | 'organisation'
  firstNames: string
  lastName: string
  legalName: string
  legalForm: LegalForm | null
  country: string | null
  registration: string
  listed: boolean
  regulated: boolean
  public: boolean
  to: string | null
  type: LinkType | null
  percent: string
  startsOn: string
  function: string
  means: ControlMeans | null
  detail: string
  doc: string | null
  page: string
  /** The control's person: a node of the graph, or « Une autre personne ». */
  person: string | null
}

/** The panel's fields, from the link it changes: as typed, or as read (« Lu sur le document »). */
function formOf(o: EntityOwnership, open: PanelOpen, locale: Locale): Form {
  const blank: Form = {
    who: 'person',
    firstNames: '',
    lastName: '',
    legalName: '',
    legalForm: null,
    country: null,
    registration: '',
    listed: false,
    regulated: false,
    public: false,
    to: o.subject,
    type: null,
    percent: '',
    startsOn: '',
    function: '',
    means: null,
    detail: '',
    doc: null,
    page: '',
    person: null,
  }
  if (open.kind === 'add') return { ...blank, to: open.to ?? o.subject, doc: open.doc ?? null }
  if (open.kind === 'control')
    return { ...blank, type: 'controls', person: open.person ?? null, to: open.to ?? o.subject }
  const l = open.link
  const from = o.nodes.find((n) => n.id === l.from)
  const pct =
    l.percentBp === null
      ? ''
      : new Intl.NumberFormat(locale === 'en' ? 'en-GB' : 'fr-FR', {
          maximumFractionDigits: 2,
          useGrouping: false,
        }).format(l.percentBp / 100)
  return {
    ...blank,
    who: from?.kind === 'organisation' ? 'organisation' : 'person',
    firstNames: from?.kind === 'person' ? from.firstNames : '',
    lastName: from?.kind === 'person' ? from.lastName : '',
    legalName: from?.kind === 'organisation' ? from.name : '',
    legalForm: from?.kind === 'organisation' ? legalFormOf(from.legalForm) : null,
    country: from?.kind === 'organisation' ? (from.place?.country ?? null) : null,
    // A status 1vest did not retain is not declared again (D1 (suite) v62 20 d): unticked.
    listed:
      from?.kind === 'organisation'
        ? Boolean(from.flags?.listed) && !refusedOn(from, 'listed')
        : false,
    regulated:
      from?.kind === 'organisation'
        ? Boolean(from.flags?.regulated) && !refusedOn(from, 'regulated')
        : false,
    public:
      from?.kind === 'organisation'
        ? Boolean(from.flags?.public) && !refusedOn(from, 'public')
        : false,
    to: l.to,
    type: l.type,
    percent: pct,
    startsOn: textOfDay(l.startsOn),
    function: l.function ?? '',
    means: l.control?.means ?? null,
    detail: l.control?.detail ?? '',
    doc: l.source?.documentId ?? null,
    page: l.source?.page ? String(l.source.page) : '',
    person: l.type === 'controls' ? l.from : null,
  }
}

type Errors = Partial<
  Record<
    | 'firstNames'
    | 'lastName'
    | 'legalName'
    | 'to'
    | 'type'
    | 'percent'
    | 'function'
    | 'means'
    | 'detail'
    | 'doc'
    | 'page'
    | 'startsOn'
    | 'person',
    string
  >
>

/**
 * The panel that adds, corrects, edits or fixes one link (D1 v269 `DetentionAjout`, suite v30 4,
 * 8 to 10, v50 11 a and 16 c): the proof first, who holds, what it holds. `core` checks every
 * answer; its refusals are said under their field on « Ajouter au graphe », the first focused.
 */
const FLAGS: readonly EntityStatus[] = ['listed', 'regulated', 'public']

/** 1vest's « non retenu » on one of an entity's statuses, if it gave one (v62 20 d). */
const refusedOn = (n: OwnNode | undefined, status: EntityStatus) =>
  n?.kind === 'organisation'
    ? (n.statuses?.find((r) => r.status === status && r.decision?.kind === 'not_retained')
        ?.decision ?? null)
    : null

export function LinkPanel({
  id,
  view,
  open,
  w,
  countries,
  onClose,
  onDone,
  onMoved,
  locale,
}: {
  id: string
  view: EntityOwnership
  open: PanelOpen
  w: Words
  countries: { value: string; label: string }[]
  onClose: () => void
  /** Saved: what the page says of it (« Lien modifié. »), and the link's node. */
  onDone: (said: { toast?: string; node?: string }) => void
  /** `core` found the link changed meanwhile (409): the page is read again. */
  onMoved: () => void
  locale: Locale
}) {
  const say = w.say
  const [kind, setKind] = useState<PanelOpen['kind']>(open.kind)
  const [form, setForm] = useState<Form>(() => formOf(view, open, locale))
  // What the reading proposed, to keep « Lu sur le document » on a field the team left (v30 4),
  // or what a document added here read (v30 3 b).
  const [read, setRead] = useState<Form | null>(() =>
    open.kind === 'correct' ? formOf(view, open, locale) : null,
  )
  // « Ajouter un document » (v30 3): the file sent, then read, in place of the list.
  const [added, setAdded] = useState<{ id: string; title: string }[]>([])
  const [proof, setProof] = useState<{ name: string; reading: boolean; progress: number } | null>(
    null,
  )
  const picker = useRef<HTMLInputElement>(null)
  const [errors, setErrors] = useState<Errors>({})
  const [failed, setFailed] = useState(false)
  const [busy, start] = useTransition()
  const link = 'link' in open ? open.link : null
  // The entity the panel edits, whose statuses 1vest may have decided (v62 20 d).
  const fromNode = link ? view.nodes.find((n) => n.id === link.from) : undefined
  const set = (patch: Partial<Form>) => setForm((f) => ({ ...f, ...patch }))
  const nameOf = (nodeId: string | null) => view.nodes.find((n) => n.id === nodeId)?.name ?? ''
  const subjectName = nameOf(view.subject)
  // In review, an addition goes only above an entity whose status 1vest did not retain (v62 20 c):
  // core takes no other, so no other is offered (#897).
  const onlyRefused = !link && !view.open
  const organisations = view.nodes.filter(
    (n) =>
      n.kind === 'organisation' &&
      (!link || n.id !== link.from) &&
      (!onlyRefused || (view.refusedBranches ?? []).includes(n.id)),
  )
  const people = view.nodes.filter((n) => n.kind === 'person')
  const control = kind === 'control' || form.type === 'controls'
  const rep = form.type === 'legal_representative'
  const share = form.type !== null && SHARE_TYPES.includes(form.type)
  const hasDocs = view.documents.length > 0
  const isRead = (field: keyof Form) =>
    read !== null &&
    String(read[field] ?? '') !== '' &&
    String(read[field]) === String(form[field] ?? '')
  const readMark = (field: keyof Form) =>
    isRead(field) ? <Mark icon="document" text={say('inv.ed.panel.read.mark')} /> : undefined

  const title =
    kind === 'correct'
      ? say('inv.ed.panel.correct')
      : kind === 'edit'
        ? say('inv.ed.panel.edit')
        : kind === 'fix'
          ? say('inv.ed.panel.fix')
          : control
            ? say('inv.ed.panel.control')
            : say('inv.ed.panel.add')
  const submitLabel =
    kind === 'correct'
      ? say('inv.ed.panel.submit.correct')
      : kind === 'edit'
        ? say('inv.ed.panel.submit.edit')
        : kind === 'fix'
          ? say('inv.ed.panel.submit.fix')
          : say('inv.ed.panel.submit.add')
  const personName =
    form.person && form.person !== OTHER
      ? nameOf(form.person)
      : `${form.firstNames} ${form.lastName}`.trim()
  const note =
    kind === 'correct'
      ? say('inv.ed.panel.note.correct')
      : kind === 'edit'
        ? say('inv.ed.panel.note.edit')
        : kind === 'fix'
          ? say('inv.ed.panel.note.fix')
          : control
            ? personName
              ? say('inv.ed.panel.note.control', { name: personName })
              : say('inv.ed.panel.note.control.bare')
            : say('inv.ed.panel.note.add')

  /** The body `core` takes: the holder, what it holds, the proof. */
  const bodyOf = (bp: number | null): LinkBody => {
    const chosen = control && form.person && form.person !== OTHER ? form.person : null
    const node = chosen ? view.nodes.find((n) => n.id === chosen) : null
    const holder: LinkBody =
      node?.kind === 'person'
        ? { kind: 'person', firstNames: node.firstNames, lastName: node.lastName }
        : form.who === 'organisation' && !control
          ? {
              kind: 'organisation',
              legalName: form.legalName,
              legalForm:
                form.legalForm && form.legalForm !== OTHER
                  ? LEGAL_FORMS[form.legalForm as keyof typeof LEGAL_FORMS]
                  : null,
              country: form.country,
              registrationNumber: form.registration.trim() || null,
              listed: form.listed,
              regulated: form.regulated,
              public: form.public,
            }
          : { kind: 'person', firstNames: form.firstNames, lastName: form.lastName }
    const page = form.page.trim() ? Number(form.page.trim()) : null
    return {
      ...holder,
      to: form.to ?? undefined,
      type: control ? 'controls' : (form.type ?? undefined),
      percentBp: share && !control ? bp : null,
      startsOn: form.startsOn.trim() ? (dayOf(form.startsOn) ?? form.startsOn) : null,
      function: rep ? form.function : null,
      ...(control ? { means: form.means ?? undefined, detail: form.detail } : {}),
      sourceDocumentId: form.doc,
      sourcePage: page,
    }
  }

  /** `core`'s refusal, said under its field (v30 9). */
  const said = (fields: Record<string, string>, bp: number | null): Errors => {
    const e: Errors = {}
    const to = nameOf(form.to)
    for (const [field, code] of Object.entries(fields)) {
      if (field === 'percentBp') {
        if (code === 'over_total' && form.to && form.type && bp !== null) {
          const total = totalWith(view, form.to, form.type, bp, link?.id ?? null)
          e.percent = say(
            total.votes ? 'inv.ed.error.over_total.votes' : 'inv.ed.error.over_total.capital',
            { to, total: percent(total.totalBp, locale) },
          )
        } else
          e.percent = say(
            code === 'required' ? 'inv.ed.error.percent' : 'inv.ed.error.percent.range',
          )
      } else if (field === 'to') {
        e.to =
          code === 'cycle'
            ? form.who === 'organisation' && form.legalName
              ? say('inv.ed.error.cycle', { from: to, to: form.legalName })
              : say('inv.ed.error.cycle.bare')
            : code === 'not_the_subscriber'
              ? say('inv.ed.error.to.rep', { name: subjectName })
              : say('inv.ed.error.to')
      } else if (field === 'link') {
        const same = view.links.find(
          (l) =>
            l.id !== link?.id &&
            l.type === form.type &&
            l.to === form.to &&
            nameOf(l.from).toLowerCase() ===
              (form.who === 'organisation' ? form.legalName : `${form.firstNames} ${form.lastName}`)
                .trim()
                .toLowerCase(),
        )
        e.to = same
          ? say('inv.ed.error.exists', {
              link: say('inv.ed.link.named', {
                name: nameOf(same.from),
                link: linkWords(view, same, w).replace(/^./, (c) => c.toLowerCase()),
              }),
            })
          : say('inv.ed.error.exists.bare')
      } else if (field === 'firstNames' || field === 'lastName' || field === 'legalName') {
        e[field] =
          code === 'too_long'
            ? say('inv.ed.error.too_long')
            : say(
                `inv.ed.error.${field === 'firstNames' ? 'first_names' : field === 'lastName' ? 'last_name' : 'legal_name'}`,
              )
      } else if (field === 'type') e.type = say('inv.ed.error.type')
      else if (field === 'kind')
        e.type =
          code === 'not_a_person' ? say('inv.ed.error.not_a_person') : say('inv.ed.error.type')
      else if (field === 'function')
        e.function = say(code === 'too_long' ? 'inv.ed.error.too_long' : 'inv.ed.error.function')
      else if (field === 'means') e.means = say('inv.ed.error.means')
      else if (field === 'detail')
        e.detail = say(code === 'too_long' ? 'inv.ed.error.too_long' : 'inv.ed.error.detail')
      else if (field === 'sourceDocumentId') e.doc = say('inv.ed.error.doc')
      else if (field === 'sourcePage') e.page = say('inv.ed.error.page')
      else if (field === 'startsOn') e.startsOn = say('inv.ed.error.starts_on')
    }
    return e
  }

  /** The first field at fault takes the focus (v30 9). */
  const focusFirst = (e: Errors) => {
    const first = Object.keys(e)[0]
    if (!first) return
    requestAnimationFrame(() =>
      document.getElementById(`ed-f-${first}`)?.focus({ preventScroll: false }),
    )
  }

  const submit = () => {
    if (busy) return
    setFailed(false)
    // What `core` cannot read is said before it is asked: a percentage, a page, a day as typed.
    const bp = typedBp(form.percent)
    const local: Errors = {}
    if (share && !control && bp === 'invalid') local.percent = say('inv.ed.error.percent.range')
    if (form.page.trim() && !/^\d{1,5}$/.test(form.page.trim()))
      local.page = say('inv.ed.error.page')
    if (form.startsOn.trim() && !dayOf(form.startsOn))
      local.startsOn = say('inv.ed.error.starts_on')
    if (hasDocs && !form.doc) local.doc = say('inv.ed.error.doc')
    if (control && !form.person) local.person = say('inv.ed.error.who')
    if (Object.keys(local).length > 0) {
      setErrors(local)
      return focusFirst(local)
    }
    const points = bp === 'invalid' ? null : bp
    const body = bodyOf(points)
    start(async () => {
      const result = await (kind === 'add' || kind === 'control'
        ? addLink(id, body)
        : actOnLink(
            id,
            (link as OwnLink).id,
            kind === 'correct' ? 'correct' : kind === 'edit' ? 'edit' : 'correct_refused',
            body,
          )
      ).catch(() => ({ ok: false as const, status: 500 }))
      if (result.ok) {
        onDone({
          ...(kind === 'edit' ? { toast: say('inv.ed.toast.edited') } : {}),
          ...(link ? { node: link.from } : {}),
        })
        return
      }
      if (result.status === 400 && 'fields' in result && result.fields) {
        const e = said(result.fields, points)
        if (Object.keys(e).length > 0) {
          setErrors(e)
          return focusFirst(e)
        }
      }
      if (movedOf(result)) return onMoved()
      setFailed(true)
    })
  }

  // A document added here (v30 3): sent, filed among the section's pieces, read; the fields it
  // read are filled, each « Lu sur le document » until changed. Nothing proposed in the graph.
  const canAddDoc = kind === 'add' || kind === 'control'
  const addDocument = async (file: File) => {
    const failedDoc = () => {
      setProof(null)
      setErrors((e) => ({ ...e, doc: say('inv.ed.panel.doc.add.failed') }))
    }
    setErrors((e) => ({ ...e, doc: undefined }))
    if (file.size > MAX_BYTES) return failedDoc()
    const title = file.name || ''
    setProof({ name: title, reading: false, progress: 0 })
    const ready = await prepareOwnershipProof(id, {
      mimeType: file.type,
      sizeBytes: file.size,
    }).catch(() => ({ ok: false as const }))
    if (!ready.ok) return failedDoc()
    const put = await putBytes(ready.url, file, (pct) =>
      setProof({ name: title, reading: false, progress: pct }),
    )
    if (!put) return failedDoc()
    const filed = await fileOwnershipProof(id, {
      key: ready.key,
      mimeType: file.type,
      name: title,
    }).catch(() => ({ ok: false as const }))
    if (!filed.ok) return failedDoc()
    setProof({ name: title, reading: true, progress: 100 })
    const got = await readOwnershipProof(id, filed.id).catch(() => ({ ok: false, links: [] }))
    setAdded((a) => [...a, { id: filed.id, title }])
    setProof(null)
    // The first link it read whose entity held is in the graph: the panel's fields.
    const inGraph = new Set(view.nodes.map((n) => n.id))
    const l: ProofLink | undefined = got.links.find((x) => x.to !== null && inGraph.has(x.to))
    const filled: Partial<Form> = { doc: filed.id }
    if (l && !control) {
      if (l.holder.kind === 'person')
        Object.assign(filled, {
          who: 'person',
          firstNames: l.holder.firstNames ?? '',
          lastName: l.holder.lastName ?? '',
        })
      else Object.assign(filled, { who: 'organisation', legalName: l.holder.name ?? '' })
      Object.assign(filled, {
        to: l.to,
        type: l.nature,
        percent: percentText(l.percentBp, locale),
        page: l.page ? String(l.page) : '',
      })
    }
    const next = { ...form, ...filled }
    setForm(next)
    setRead(l && !control ? next : null)
  }

  const docs = [
    ...view.documents.map((d) => ({ value: d.id, label: d.title })),
    ...added.map((d) => ({ value: d.id, label: d.title })),
    ...(canAddDoc ? [{ value: ADD_DOC, label: say('inv.ed.panel.doc.add') }] : []),
  ]
  const readSource = link?.source ? sourceWords(link.source, w) : null
  return (
    <SidePanel
      open
      onClose={onClose}
      title={title}
      submit={{
        label: submitLabel,
        onClick: submit,
        busy,
      }}
      locale={locale}
    >
      <div className="inv-stack inv-gap16 inv-ed-panel">
        {failed && (
          <StatusBanner tone="error" locale={locale}>
            {say('inv.ed.error.failed')}
          </StatusBanner>
        )}
        {kind === 'fix' && link?.refused && (
          <StatusBanner tone="error" title={say('inv.ed.box.reason')} locale={locale}>
            {link.refused.reason}
          </StatusBanner>
        )}
        {kind === 'correct' && (
          <p className="iv-proposal__head inv-flat">
            <AiTag locale={locale} />{' '}
            {readSource
              ? say('inv.ed.panel.read', { source: readSource })
              : say('inv.ed.panel.read.bare')}
          </p>
        )}
        {kind === 'add' && (
          <SegmentedControl
            label={say('inv.ed.panel.tabs')}
            options={[
              { value: 'person', label: say('inv.ed.panel.tab.person') },
              { value: 'organisation', label: say('inv.ed.panel.tab.entity') },
            ]}
            value={form.who}
            onChange={(who) => {
              set({
                who,
                ...(who === 'organisation' &&
                (form.type === 'legal_representative' || form.type === 'controls')
                  ? { type: null }
                  : {}),
              })
              setErrors({})
            }}
          />
        )}
        {(hasDocs || canAddDoc) && (
          <div className="inv-ed-row">
            <div>
              {proof ? (
                <FileRow
                  name={proof.name}
                  state={proof.reading ? 'reading' : 'sending'}
                  progress={proof.progress}
                  locale={locale}
                />
              ) : (
                <Select
                  id="ed-f-doc"
                  label={control ? say('inv.ed.panel.doc.control') : say('inv.ed.panel.doc')}
                  options={docs}
                  placeholder={say('inv.ed.panel.doc.choose')}
                  value={form.doc ?? ''}
                  onChange={(e) => {
                    const value = e.currentTarget.value
                    // « Ajouter un document »: the system's picker, the list kept as it was.
                    if (value === ADD_DOC) picker.current?.click()
                    else set({ doc: value || null })
                  }}
                  error={errors.doc}
                  locale={locale}
                />
              )}
              <input
                ref={picker}
                type="file"
                accept={ACCEPT}
                className="iv-sr"
                tabIndex={-1}
                aria-hidden="true"
                onChange={(e) => {
                  const [file] = e.currentTarget.files ?? []
                  e.currentTarget.value = ''
                  if (file) void addDocument(file)
                }}
              />
              {readMark('doc')}
            </div>
            <div>
              <TextField
                id="ed-f-page"
                label={say('inv.ed.panel.page')}
                optional
                inputMode="numeric"
                value={form.page}
                onChange={(e) => set({ page: e.currentTarget.value })}
                error={errors.page}
                locale={locale}
              />
              {readMark('page')}
            </div>
          </div>
        )}
        {control ? (
          <>
            <div className="inv-ed-row">
              <Select
                id="ed-f-person"
                label={say('inv.ed.panel.who')}
                options={[
                  ...people.map((p) => ({ value: p.id, label: p.name })),
                  { value: OTHER, label: say('inv.ed.panel.who.other') },
                ]}
                placeholder={say('inv.ed.panel.doc.choose')}
                value={form.person ?? ''}
                onChange={(e) => set({ person: e.currentTarget.value || null })}
                help={say('inv.ed.panel.who.help')}
                error={errors.person}
                locale={locale}
              />
              <Select
                id="ed-f-to"
                label={say('inv.ed.panel.to.control')}
                options={organisations.map((n) => ({ value: n.id, label: n.name }))}
                value={form.to ?? ''}
                onChange={(e) => set({ to: e.currentTarget.value || null })}
                error={errors.to}
                locale={locale}
              />
            </div>
            {form.person === OTHER && (
              <div className="inv-ed-row">
                <TextField
                  id="ed-f-firstNames"
                  label={say('inv.ed.panel.first_names')}
                  value={form.firstNames}
                  onChange={(e) => set({ firstNames: e.currentTarget.value })}
                  error={errors.firstNames}
                  locale={locale}
                />
                <TextField
                  id="ed-f-lastName"
                  label={say('inv.ed.panel.last_name')}
                  value={form.lastName}
                  onChange={(e) => set({ lastName: e.currentTarget.value })}
                  error={errors.lastName}
                  locale={locale}
                />
              </div>
            )}
            <RadioCards legend={say('inv.ed.panel.means')} error={errors.means}>
              {CONTROL_MEANS.map((m) => (
                <RadioCard
                  key={m}
                  name="ed-means"
                  value={m}
                  label={say(`inv.ed.panel.means.${m}`)}
                  description={
                    m === 'veto'
                      ? say('inv.ed.panel.means.veto.help')
                      : m === 'other'
                        ? say('inv.ed.panel.means.other.help')
                        : undefined
                  }
                  checked={form.means === m}
                  onChange={() => set({ means: m })}
                />
              ))}
            </RadioCards>
            <TextArea
              id="ed-f-detail"
              label={say('inv.ed.panel.detail')}
              help={say('inv.ed.panel.detail.help')}
              value={form.detail}
              onChange={(text) => set({ detail: text.slice(0, OWNERSHIP_TEXT_MAX) })}
              maxLength={OWNERSHIP_TEXT_MAX}
              rows={3}
              error={errors.detail}
              locale={locale}
            />
          </>
        ) : (
          <>
            {form.who === 'person' ? (
              <>
                <div className="inv-ed-row">
                  <div>
                    <TextField
                      id="ed-f-firstNames"
                      label={say('inv.ed.panel.first_names')}
                      value={form.firstNames}
                      onChange={(e) => set({ firstNames: e.currentTarget.value })}
                      error={errors.firstNames}
                      locale={locale}
                    />
                    {readMark('firstNames')}
                  </div>
                  <div>
                    <TextField
                      id="ed-f-lastName"
                      label={say('inv.ed.panel.last_name')}
                      value={form.lastName}
                      onChange={(e) => set({ lastName: e.currentTarget.value })}
                      error={errors.lastName}
                      locale={locale}
                    />
                    {readMark('lastName')}
                  </div>
                </div>
                <p className="iv-field__help inv-flat">{say('inv.ed.panel.person.help')}</p>
              </>
            ) : (
              <>
                <div className="inv-ed-row">
                  <div>
                    <TextField
                      id="ed-f-legalName"
                      label={say('inv.ed.panel.legal_name')}
                      value={form.legalName}
                      onChange={(e) => set({ legalName: e.currentTarget.value })}
                      error={errors.legalName}
                      locale={locale}
                    />
                    {readMark('legalName')}
                  </div>
                  <Select
                    label={say('inv.ed.panel.legal_form')}
                    options={[
                      ...(Object.keys(LEGAL_FORMS) as (keyof typeof LEGAL_FORMS)[]).map((k) => ({
                        value: k,
                        label: say(`inv.ed.form.${k}`),
                      })),
                      { value: OTHER, label: say('inv.ed.form.other') },
                    ]}
                    placeholder={say('inv.ed.panel.doc.choose')}
                    value={form.legalForm ?? ''}
                    onChange={(e) =>
                      set({ legalForm: (e.currentTarget.value || null) as LegalForm | null })
                    }
                    optional
                    locale={locale}
                  />
                </div>
                <div className="inv-ed-row">
                  <Combobox
                    label={say('inv.ed.panel.country')}
                    entries={countries}
                    value={form.country}
                    onChange={(country) => set({ country })}
                    optional
                    locale={locale}
                  />
                  <TextField
                    label={say('inv.ed.panel.registration')}
                    optional
                    value={form.registration}
                    // `core`'s length for a registration number: past it, nothing is typed.
                    maxLength={200}
                    onChange={(e) => set({ registration: e.currentTarget.value })}
                    locale={locale}
                  />
                </div>
                <p className="iv-field__help inv-flat">{say('inv.ed.panel.registration.help')}</p>
                <fieldset className="inv-stack inv-gap8 inv-ed-flags">
                  <legend className="iv-field__label">{say('inv.ed.panel.flags')}</legend>
                  {FLAGS.map((flag) => {
                    const refused = refusedOn(fromNode, flag)
                    const help = `ed-flag-nr-${flag}`
                    return (
                      <div key={flag} className="inv-stack inv-gap4">
                        <Check
                          label={say(`inv.ed.panel.flag.${flag}`)}
                          description={
                            flag === 'regulated'
                              ? say('inv.ed.panel.flag.regulated.help')
                              : undefined
                          }
                          checked={form[flag]}
                          disabled={Boolean(refused)}
                          aria-describedby={refused ? help : undefined}
                          onChange={(e) => set({ [flag]: e.currentTarget.checked })}
                        />
                        {refused && (
                          <p className="iv-field__help inv-flat" id={help}>
                            {say('inv.ed.ans.panel.not_retained', { date: w.day(refused.at) })}
                          </p>
                        )}
                      </div>
                    )
                  })}
                  <p className="iv-field__help inv-flat">{say('inv.ed.panel.flags.note')}</p>
                  {FLAGS.some((f) => refusedOn(fromNode, f)) && (
                    <Note>{say('inv.ed.ans.panel.other_status')}</Note>
                  )}
                </fieldset>
              </>
            )}
            <h3 className="iv-t-subhead inv-flat">
              {rep
                ? say('inv.ed.panel.role')
                : form.who === 'person'
                  ? say('inv.ed.panel.holds.person')
                  : say('inv.ed.panel.holds.entity')}
            </h3>
            <div className="inv-ed-row">
              <div>
                <Select
                  id="ed-f-to"
                  label={rep ? say('inv.ed.panel.to.rep') : say('inv.ed.panel.to')}
                  options={organisations.map((n) => ({ value: n.id, label: n.name }))}
                  value={form.to ?? ''}
                  onChange={(e) => set({ to: e.currentTarget.value || null })}
                  error={errors.to}
                  locale={locale}
                />
                {readMark('to')}
              </div>
              <div>
                <Select
                  id="ed-f-type"
                  label={say('inv.ed.panel.type')}
                  options={NATURES.filter(
                    (n) =>
                      form.who === 'person' || (n !== 'legal_representative' && n !== 'controls'),
                  ).map((n) => ({ value: n, label: say(`inv.ed.panel.type.${n}`) }))}
                  placeholder={say('inv.ed.panel.doc.choose')}
                  value={form.type ?? ''}
                  onChange={(e) => {
                    const type = (e.currentTarget.value || null) as LinkType | null
                    // « Contrôle par un autre moyen » opens point 10's panel, the person entered.
                    if (type === 'controls' && kind === 'add') {
                      setKind('control')
                      set({ type, person: OTHER })
                    } else set({ type })
                  }}
                  error={errors.type}
                  locale={locale}
                />
                {readMark('type')}
              </div>
            </div>
            <div className="inv-ed-row">
              {rep ? (
                <TextField
                  id="ed-f-function"
                  label={say('inv.ed.panel.function')}
                  value={form.function}
                  onChange={(e) => set({ function: e.currentTarget.value })}
                  error={errors.function}
                  locale={locale}
                />
              ) : (
                <div>
                  <TextField
                    id="ed-f-percent"
                    label={say('inv.ed.panel.percent')}
                    inputMode="decimal"
                    suffix="%"
                    value={form.percent}
                    onChange={(e) => set({ percent: e.currentTarget.value })}
                    error={errors.percent}
                    locale={locale}
                  />
                  {readMark('percent')}
                </div>
              )}
              <DateField
                id="ed-f-startsOn"
                label={say('inv.ed.panel.starts_on')}
                optional
                value={form.startsOn}
                onChange={(e) => set({ startsOn: e.currentTarget.value })}
                error={errors.startsOn}
                locale={locale}
              />
            </div>
          </>
        )}
        <Note>{note}</Note>
      </div>
    </SidePanel>
  )
}
