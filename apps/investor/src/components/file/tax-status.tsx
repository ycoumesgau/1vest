'use client'

import type { Locale } from '@1vest/i18n'
import {
  Button,
  Check,
  Combobox,
  type ComboEntry,
  FieldGrid,
  HelpLink,
  HelpPanel,
  Icon,
  IllustrationSlot,
  type JourneyStep,
  Outcome,
  TextArea,
  TextButton,
  TextField,
  Toast,
  Toasts,
  WithHelp,
} from '@1vest/ui'
import { useRouter } from 'next/navigation'
import { type ReactNode, useEffect, useRef, useState } from 'react'
import { inCountry } from '../../lib/country-in'
import type { Asked } from '../contact-actions'
import {
  type Channel,
  ContactRequest,
  type ContactTexts,
  type OpenRequest,
} from '../contact-request'
import { Journey, type JourneyTexts } from '../journey'
import { DayField } from './day-field'
import { SaveLine } from './step-head'
import { type Save, type SaveView, useBlock } from './use-block'

export type TaxTexts = {
  title: string
  /** Under the title on a phone (D1 `MResidenceFiscale`). */
  lead: string
  residence: string
  country: string
  proposed: string
  unsure: string
  tin: string
  /** « Votre numéro fiscal {in} », once there are several countries. */
  tinIn: string
  /** In place in INV-106 (D1 v228 `MiseAJour`): « Numéro fiscal {in} », the field's placeholder. */
  tinPlaceholder?: string
  tinFrance: string
  tinWhere: string
  tinNone: string
  tinHas: string
  /** « Pourquoi n'avez-vous pas de numéro fiscal {in} ? » */
  notIn: string
  notInAny: string
  reasons: { value: string; label: string }[]
  reasonDetail: string
  add: string
  addHelp: string
  /** « Deuxième pays » to « Cinquième pays ». */
  nth: string[]
  nthCountry: string
  remove: string
  removed: string
  undo: string
  why: string
  us: string
  usYes: string
  usYesText: string
  yes: string
  no: string
  pepTitle: string
  pepSelf: string
  pepSelfHelp: string
  pepClose: string
  pep: {
    close: string
    self: string
    name: string
    link: string
    links: ComboEntry[]
    function: string
    country: string
    started: string
    ended: string
    ongoing: string
    note: string
    /** « JJ/MM/AAAA » under a date, and its error. */
    dateHelp: string
    dateError: string
  }
  certTitle: string
  cert: string
  certText: string
  help: {
    title: string
    unsure: string
    home: string
    work: string
    interests: string
    treaty: string
    answered: string
    still: string
    stillNote: string
    note: string
    tin: {
      title: string
      where: string
      france: string
      notice: string
      taxReturn: string
      online: string
      other: string
      otherText: string
      none: string
      noneText: string
    }
    us: { title: string; why: string; who: string; whoText: string; items: string[] }
    pep: {
      title: string
      why: string
      functions: string
      items: string[]
      close: string
      closeText: string
    }
  }
}

/** The help's topics, each opened by its link (D1 v202: four helps beside the step). */
export const TOPICS = {
  unsure: 'inv-tax-help-unsure',
  tin: 'inv-tax-help-tin',
  us: 'inv-tax-help-us',
  pep: 'inv-tax-help-pep',
} as const
/** The help's topic « Je ne suis pas sûr(e) de ma résidence fiscale ». */
export const UNSURE_TOPIC = TOPICS.unsure
type Help = keyof typeof TOPICS

/** At most five countries of tax residence (`core`'s `residences`, D1 « Jusqu'à 5 pays »). */
export const MAX_COUNTRIES = 5

type Residence = { country?: string; tin?: string; noTinReason?: string; noTinOther?: string }
type Row = { key: number; noNumber: boolean }
type Details = {
  function?: string
  country?: string
  startedOn?: string
  endedOn?: string
  /** The relative's only (`core`'s `pep_status.relative`). */
  name?: string
  link?: string
}
type Part = 'details' | 'relative'

/** A row or the details without their empty fields, as `core` keeps them. */
function clean<T extends Record<string, unknown>>(row: T): T {
  const out = { ...row }
  for (const key of Object.keys(out)) if (out[key] === undefined || out[key] === '') delete out[key]
  return out
}

/**
 * What the head says of two blocks saved apart: the failure first, then the save under way,
 * else the later of the two times.
 */
export function bothViews(a: SaveView, b: SaveView): SaveView {
  const state =
    a.state === 'error' || b.state === 'error'
      ? 'error'
      : a.state === 'saving' || b.state === 'saving'
        ? 'saving'
        : 'saved'
  const at = [a.at, b.at].filter(Boolean).sort().at(-1) ?? null
  return { state, at, fields: { ...a.fields, ...b.fields } }
}

/**
 * INV-44 « Résidence fiscale et statut » (D1 `ResidenceFiscale`, v202 `ResidenceFiscaleNumero`,
 * `ResidenceFiscalePays`, `ResidenceFiscaleEtatsUnis`, `ResidenceFiscaleFonction`,
 * `MResidenceFiscale`): the countries where the client pays income tax, up to five, the first
 * proposed from the tax address, each with its number or the reason there is none; the United
 * States question, whose « Oui » ends on the assisted path; the prominent public function, for
 * the client or a relative, with its details; the self-certification. Four helps beside the
 * step, each opened by its link; « Je ne suis toujours pas sûr(e) » records the doubt. Two blocks,
 * `tax_residence` and `pep_status`, each saved whole as it is answered.
 */
/** No PEP block inline: nothing to save. */
const INLINE_PEP = {
  initial: {},
  savedAt: null,
  save: async () => ({ ok: true as const, at: new Date().toISOString() }),
}

export function TaxStatus({
  steps = [],
  next = '',
  tax,
  pep = INLINE_PEP,
  countries,
  texts,
  journey,
  contact,
  inline,
  edit,
  locale,
}: {
  steps?: JourneyStep[]
  next?: string
  tax: { initial: Record<string, unknown>; savedAt: string | null; save: Save; proposed: boolean }
  pep?: { initial: Record<string, unknown>; savedAt: string | null; save: Save }
  countries: ComboEntry[]
  texts: TaxTexts
  journey?: JourneyTexts
  /** INV-106: the residence and the certification alone, in the update's card. */
  inline?: boolean
  /**
   * INV-106 opened from « Résidence fiscale et statut » (#954, D1 suite v12
   * `MiseAJourFiscalite`): in place, the PEP questions too, the way to a move abroad, and what a
   * change of PEP status sets off.
   */
  edit?: {
    move: { text: string; label: string; href: string }
    /** Becoming exposed, or a relative: the review by compliance, and a piece it may ask. */
    review: string
    /** No longer exposed: the function counts for a year after its end. */
    left: string
  }
  /**
   * A « Oui » on the United States (D1 v212 `ResidenceFiscaleEtatsUnisContact`): « Demander à
   * être contactée » opens the box under the Outcome, in the step.
   */
  contact?: {
    email: string
    phone: string | null
    open: OpenRequest | null
    ask: (input: { channel: Channel; message: string }) => Promise<Asked>
    texts: ContactTexts
  }
  locale: Locale
}) {
  const router = useRouter()
  const taxBlock = useBlock(tax.initial, tax.save, tax.savedAt, {
    unsaved: tax.proposed,
    kind: 'tax_residence',
  })
  const pepBlock = useBlock(pep.initial, pep.save, pep.savedAt, { kind: 'pep_status' })
  const [help, setHelp] = useState<Help | null>(null)
  const [leaving, setLeaving] = useState(false)
  // Opened, the box stays: the Outcome loses its button; a request still open shows it at once.
  const [asking, setAsking] = useState(Boolean(contact?.open))
  const [proposed, setProposed] = useState(tax.proposed)

  const data = taxBlock.data
  const given = Array.isArray(data.residences) ? (data.residences as Residence[]) : []
  const rows: Residence[] = given.length ? given : [{}]
  const keys = useRef(0)
  const [meta, setMeta] = useState<Row[]>(() =>
    rows.map((r) => ({ key: keys.current++, noNumber: Boolean(r.noTinReason) })),
  )
  const [undo, setUndo] = useState<{ row: Residence; meta: Row; at: number } | null>(null)
  // The element to focus once the rows are drawn: a box added, the button after a removal.
  const focusNext = useRef<string | null>(null)
  useEffect(() => {
    if (!focusNext.current) return
    document.getElementById(focusNext.current)?.focus()
    focusNext.current = null
  })

  const setTax = (patch: Record<string, unknown>) => taxBlock.change({ ...data, ...patch })
  const setRows = (next: Residence[]) => setTax({ residences: next.map(clean) })
  const setRow = (i: number, patch: Residence) =>
    setRows(rows.map((row, j) => (j === i ? { ...row, ...patch } : row)))
  const nameOf = (iso?: string) => countries.find((c) => c.value === iso)?.label
  const inOf = (iso?: string) => {
    const name = nameOf(iso)
    return iso && name ? inCountry(iso, name, locale) : null
  }

  const add = () => {
    const row = { key: keys.current++, noNumber: false }
    setMeta([...meta, row])
    setRows([...rows, {}])
    setUndo(null)
    focusNext.current = `inv-tax-country-${row.key}`
  }
  const remove = (i: number) => {
    const gone = meta[i]
    if (!gone) return
    setUndo({ row: rows[i] ?? {}, meta: gone, at: i })
    setMeta(meta.filter((_, j) => j !== i))
    setRows(rows.filter((_, j) => j !== i))
    focusNext.current = 'inv-tax-add'
  }
  const restore = () => {
    if (!undo || rows.length >= MAX_COUNTRIES) return setUndo(null)
    const at = Math.min(undo.at, rows.length)
    setMeta([...meta.slice(0, at), undo.meta, ...meta.slice(at)])
    setRows([...rows.slice(0, at), undo.row, ...rows.slice(at)])
    focusNext.current = `inv-tax-country-${undo.meta.key}`
    setUndo(null)
  }
  const noNumber = (i: number, on: boolean) => {
    const row = meta[i]
    if (!row) return
    setMeta(meta.map((m, j) => (j === i ? { ...m, noNumber: on } : m)))
    setRow(i, on ? { tin: undefined } : { noTinReason: undefined, noTinOther: undefined })
    focusNext.current = on ? `inv-tax-reason-${row.key}-0` : `inv-tax-tin-${row.key}`
  }

  const pepData = pepBlock.data
  // Two blocks (`core`'s `pep_status`): her own function in `details` when she answers « Oui »,
  // the relative's in `relative` when a relative holds one; both at once when both are « Oui ».
  const partOf = (part: Part): Details =>
    typeof pepData[part] === 'object' && pepData[part] !== null ? (pepData[part] as Details) : {}
  const own = partOf('details')
  const relative = partOf('relative')
  const [ongoing, setOngoing] = useState<Record<Part, boolean>>({
    details: Boolean(own.startedOn) && !own.endedOn,
    relative: Boolean(relative.startedOn) && !relative.endedOn,
  })
  const setAnswer = (field: 'isPep' | 'closeToPep', value: boolean) => {
    const nextData: Record<string, unknown> = { ...pepData, [field]: value }
    if (nextData.isPep !== true) delete nextData.details
    if (nextData.closeToPep !== true) delete nextData.relative
    pepBlock.change(nextData)
  }
  const setPart = (part: Part, patch: Details) => {
    const next = clean({ ...partOf(part), ...patch })
    const nextData: Record<string, unknown> = { ...pepData, [part]: next }
    if (Object.keys(next).length === 0) delete nextData[part]
    pepBlock.change(nextData)
  }
  const links =
    relative.link && !texts.pep.links.some((l) => l.value === relative.link)
      ? [...texts.pep.links, { value: relative.link, label: relative.link }]
      : texts.pep.links

  const view = bothViews(taxBlock.view, pepBlock.view)
  const retry = () => {
    if (taxBlock.view.state === 'error') void taxBlock.retry()
    if (pepBlock.view.state === 'error') void pepBlock.retry()
  }
  const goOn = async () => {
    setLeaving(true)
    const [a, b] = await Promise.all([taxBlock.settle(), pepBlock.settle()])
    if (a && b) router.push(next)
    else setLeaving(false)
  }
  const yesNo = (name: string, value: unknown, onPick: (value: boolean) => void) => (
    <div className="iv-hstack inv-yesno">
      <Check
        type="radio"
        name={name}
        label={texts.yes}
        checked={value === true}
        onChange={() => onPick(true)}
      />
      <Check
        type="radio"
        name={name}
        label={texts.no}
        checked={value === false}
        onChange={() => onPick(false)}
      />
    </div>
  )
  const link = (kind: Help, label: ReactNode) => (
    <HelpLink open={help === kind} controls={TOPICS[kind]} onClick={() => setHelp(kind)}>
      {label}
    </HelpLink>
  )

  /** The details of a function: hers (`inv-tax-pep-…`) or her relative's (`inv-tax-rel-…`). */
  const pepBox = (part: Part) => {
    const d = partOf(part)
    const at = part === 'details' ? 'inv-tax-pep' : 'inv-tax-rel'
    return (
      <section
        className="iv-box inv-stack inv-gap16 inv-tax-country"
        aria-labelledby={`${at}-details`}
      >
        <h3 className="iv-t-headline" id={`${at}-details`}>
          {part === 'relative' ? texts.pep.close : texts.pep.self}
        </h3>
        <FieldGrid>
          {part === 'relative' && (
            <>
              <TextField
                id={`${at}-name`}
                label={texts.pep.name}
                maxLength={200}
                autoComplete="off"
                value={d.name ?? ''}
                onChange={(event) => setPart(part, { name: event.currentTarget.value })}
                locale={locale}
              />
              <Combobox
                id={`${at}-link`}
                label={texts.pep.link}
                entries={links}
                value={d.link ?? null}
                onChange={(value) => setPart(part, { link: value ?? undefined })}
                free
                locale={locale}
              />
            </>
          )}
          <TextField
            id={`${at}-function`}
            label={texts.pep.function}
            maxLength={200}
            value={d.function ?? ''}
            onChange={(event) => setPart(part, { function: event.currentTarget.value })}
            locale={locale}
          />
          <Combobox
            id={`${at}-country`}
            label={texts.pep.country}
            entries={countries}
            first={['FR']}
            value={d.country ?? null}
            onChange={(value) => setPart(part, { country: value ?? undefined })}
            locale={locale}
          />
          <DayField
            id={`${at}-started`}
            label={texts.pep.started}
            value={d.startedOn}
            onDay={(startedOn) => setPart(part, { startedOn })}
            help={texts.pep.dateHelp}
            error={texts.pep.dateError}
            locale={locale}
          />
          <DayField
            key={ongoing[part] ? 'ongoing' : 'ended'}
            id={`${at}-ended`}
            label={texts.pep.ended}
            value={d.endedOn}
            onDay={(endedOn) => setPart(part, { endedOn })}
            disabled={ongoing[part]}
            help={texts.pep.dateHelp}
            error={texts.pep.dateError}
            locale={locale}
          />
          <div aria-hidden="true" />
          <Check
            className="inv-tax-ongoing"
            label={texts.pep.ongoing}
            checked={ongoing[part]}
            onChange={(event) => {
              const on = event.currentTarget.checked
              setOngoing((now) => ({ ...now, [part]: on }))
              if (on) setPart(part, { endedOn: undefined })
            }}
          />
        </FieldGrid>
        <p className="iv-note">
          <Icon name="lock" />
          <span>{texts.pep.note}</span>
        </p>
      </section>
    )
  }

  /** A country's number, or, after « Je n'ai pas de numéro », why there is none. */
  const number = (row: Residence, i: number, label: string) => {
    const key = meta[i]?.key ?? i
    if (!meta[i]?.noNumber)
      return (
        <div className="inv-stack inv-gap8">
          <TextField
            id={`inv-tax-tin-${key}`}
            label={label}
            help={row.country === 'FR' ? texts.tinFrance : undefined}
            inputMode={row.country === 'FR' ? 'numeric' : undefined}
            placeholder={
              inline && texts.tinPlaceholder && inOf(row.country)
                ? texts.tinPlaceholder.replace('{in}', inOf(row.country) as string)
                : undefined
            }
            maxLength={40}
            value={row.tin ?? ''}
            onChange={(event) => setRow(i, { tin: event.currentTarget.value })}
            locale={locale}
          />
          <div className="iv-hstack inv-tax-links">
            {link('tin', texts.tinWhere)}
            <Button variant="tertiary" size="sm" onClick={() => noNumber(i, true)}>
              {texts.tinNone}
            </Button>
          </div>
        </div>
      )
    const where = inOf(row.country)
    return (
      <>
        <fieldset className="inv-qset">
          <legend className="iv-field__label">
            {where ? texts.notIn.replace('{in}', where) : texts.notInAny}
          </legend>
          {texts.reasons.map((reason, n) => (
            <Check
              key={reason.value}
              id={`inv-tax-reason-${key}-${n}`}
              type="radio"
              name={`inv-tax-reason-${key}`}
              label={reason.label}
              checked={row.noTinReason === reason.value}
              onChange={() =>
                setRow(i, {
                  noTinReason: reason.value,
                  ...(reason.value === 'other' ? {} : { noTinOther: undefined }),
                })
              }
            />
          ))}
          {row.noTinReason === 'other' && (
            <TextArea
              id={`inv-tax-reason-${key}-text`}
              label={texts.reasonDetail}
              rows={2}
              maxLength={500}
              value={row.noTinOther ?? ''}
              onChange={(text) => setRow(i, { noTinOther: text })}
              locale={locale}
            />
          )}
        </fieldset>
        <div>
          <Button variant="tertiary" size="sm" onClick={() => noNumber(i, false)}>
            {texts.tinHas}
          </Button>
        </div>
      </>
    )
  }

  const first = rows[0] ?? {}
  const firstIn = inOf(first.country)
  const panels: Record<Help, { title: string; note?: string; topics: TopicList }> = {
    unsure: {
      title: texts.help.title,
      note: texts.help.note,
      topics: [
        {
          id: TOPICS.unsure,
          title: texts.unsure,
          children: (
            <>
              <p>{texts.help.unsure}</p>
              <ul>
                <li>{texts.help.home}</li>
                <li>{texts.help.work}</li>
                <li>{texts.help.interests}</li>
              </ul>
              <p className="inv-mt8">{texts.help.treaty}</p>
              <div className="iv-hstack inv-help-actions">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setTax({ uncertain: false })
                    setHelp(null)
                  }}
                >
                  {texts.help.answered}
                </Button>
                <Button
                  variant="tertiary"
                  size="sm"
                  onClick={() => {
                    setTax({ uncertain: true })
                    setHelp(null)
                  }}
                >
                  {texts.help.still}
                </Button>
              </div>
              <p className="inv-mt8">{texts.help.stillNote}</p>
            </>
          ),
        },
      ],
    },
    tin: {
      title: texts.help.tin.title,
      topics: [
        {
          id: TOPICS.tin,
          title: texts.help.tin.where,
          children: (
            <>
              <p>{texts.help.tin.france}</p>
              <ul>
                <li>{texts.help.tin.notice}</li>
                <li>{texts.help.tin.taxReturn}</li>
              </ul>
              <p className="inv-mt8">{texts.help.tin.online}</p>
            </>
          ),
        },
        {
          id: `${TOPICS.tin}-other`,
          title: texts.help.tin.other,
          children: <p>{texts.help.tin.otherText}</p>,
        },
        {
          id: `${TOPICS.tin}-none`,
          title: texts.help.tin.none,
          children: <p>{texts.help.tin.noneText}</p>,
        },
      ],
    },
    us: {
      title: texts.help.us.title,
      note: texts.help.note,
      topics: [
        { id: TOPICS.us, title: texts.why, children: <p>{texts.help.us.why}</p> },
        {
          id: `${TOPICS.us}-who`,
          title: texts.help.us.who,
          children: (
            <>
              <p>{texts.help.us.whoText}</p>
              <ul>
                {texts.help.us.items.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </>
          ),
        },
      ],
    },
    pep: {
      title: texts.help.pep.title,
      topics: [
        { id: TOPICS.pep, title: texts.why, children: <p>{texts.help.pep.why}</p> },
        {
          id: `${TOPICS.pep}-functions`,
          title: texts.help.pep.functions,
          children: (
            <ul>
              {texts.help.pep.items.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          ),
        },
        {
          id: `${TOPICS.pep}-close`,
          title: texts.help.pep.close,
          children: <p>{texts.help.pep.closeText}</p>,
        },
      ],
    },
  }
  const open = help ? panels[help] : null
  const panel = open ? (
    <HelpPanel
      title={open.title}
      target={help ? TOPICS[help] : undefined}
      onClose={() => setHelp(null)}
      note={open.note}
      topics={open.topics}
      locale={locale}
    />
  ) : null

  const residence = (
    <section className="inv-stack inv-gap16" aria-labelledby="inv-tax-residence">
      {/* In place, the box's own title says what it is (D1 v228 `MiseAJour`). */}
      <h2 className={inline ? 'iv-sr' : 'iv-t-headline'} id="inv-tax-residence">
        {texts.residence}
      </h2>
      <div className="inv-stack inv-gap8">
        <Combobox
          id={`inv-tax-country-${meta[0]?.key ?? 0}`}
          label={texts.country}
          // One country: « Ajouter un autre pays » inline in its help (D1 v199, v212).
          help={
            rows.length === 1 ? (
              <>
                {proposed && `${texts.proposed} `}
                <TextButton id="inv-tax-add" onClick={add}>
                  {texts.add}
                </TextButton>
              </>
            ) : undefined
          }
          entries={countries}
          first={['FR']}
          value={first.country ?? null}
          onChange={(value) => {
            setProposed(false)
            setRow(0, { country: value ?? undefined })
          }}
          locale={locale}
        />
        <div>{link('unsure', texts.unsure)}</div>
      </div>
      {edit && (
        <p className="iv-note">
          <Icon name="home" />
          <span>
            {edit.move.text}{' '}
            <a className="iv-link" href={edit.move.href}>
              {edit.move.label}
            </a>
          </span>
        </p>
      )}
      {number(
        first,
        0,
        rows.length > 1 && firstIn ? texts.tinIn.replace('{in}', firstIn) : texts.tin,
      )}
      {rows.slice(1).map((row, n) => {
        const i = n + 1
        const key = meta[i]?.key ?? i
        const where = inOf(row.country)
        return (
          <section
            key={key}
            className="iv-box inv-stack inv-gap16 inv-tax-country"
            aria-labelledby={`inv-tax-country-${key}-title`}
          >
            <div className="iv-hstack inv-tax-country__head">
              <h3 className="iv-t-headline" id={`inv-tax-country-${key}-title`}>
                {texts.nth[n]}
              </h3>
              <Button variant="tertiary" size="sm" icon="delete" onClick={() => remove(i)}>
                {texts.remove}
              </Button>
            </div>
            <Combobox
              id={`inv-tax-country-${key}`}
              label={texts.nthCountry}
              entries={countries}
              first={['FR']}
              value={row.country ?? null}
              onChange={(value) => setRow(i, { country: value ?? undefined })}
              locale={locale}
            />
            {number(row, i, where ? texts.tinIn.replace('{in}', where) : texts.tin)}
          </section>
        )
      })}
      {/* From a second country, its own row and the limit (D1 v202 `ResidenceFiscalePays`). */}
      {rows.length > 1 && rows.length < MAX_COUNTRIES && (
        <div className="inv-stack inv-gap4">
          <div>
            <Button id="inv-tax-add" variant="tertiary" size="sm" icon="add" onClick={add}>
              {texts.add}
            </Button>
          </div>
          <p className="iv-field__help">{texts.addHelp}</p>
        </div>
      )}
      <fieldset className="inv-qset">
        <legend className="iv-field__label">{texts.us}</legend>
        {yesNo('inv-tax-us', data.usPerson, (usPerson) => setTax({ usPerson }))}
        {!inline && <div>{link('us', texts.why)}</div>}
        {data.usPerson === true && (
          <div className="inv-mt8">
            <Outcome title={texts.usYes}>
              {texts.usYesText}
              {contact && !asking && (
                <span className="inv-outcome-act">
                  <Button variant="secondary" size="sm" onClick={() => setAsking(true)}>
                    {contact.texts.ask}
                  </Button>
                </span>
              )}
            </Outcome>
            {contact && asking && (
              <div className="inv-mt12">
                <ContactRequest
                  email={contact.email}
                  phone={contact.phone}
                  open={contact.open}
                  ask={contact.ask}
                  texts={contact.texts}
                  headingLevel="h3"
                  focus={!contact.open}
                  locale={locale}
                />
              </div>
            )}
          </div>
        )}
      </fieldset>
    </section>
  )
  // A change of PEP status in her update (#954): who reviews it, or the year after its end.
  const was = pep.initial
  const becomes =
    (pepData.isPep === true && was.isPep !== true) ||
    (pepData.closeToPep === true && was.closeToPep !== true)
  const leaves =
    (pepData.isPep === false && was.isPep === true) ||
    (pepData.closeToPep === false && was.closeToPep === true)
  const pepSection = (
    <section className="inv-stack inv-gap16" aria-labelledby="inv-tax-pep">
      <h2 className="iv-t-headline" id="inv-tax-pep">
        {texts.pepTitle}
      </h2>
      <fieldset className="inv-qset" aria-describedby="inv-tax-pep-help">
        <legend className="iv-field__label">{texts.pepSelf}</legend>
        {yesNo('inv-tax-pep-self', pepData.isPep, (value) => setAnswer('isPep', value))}
        <p className="iv-field__help" id="inv-tax-pep-help">
          {texts.pepSelfHelp}
        </p>
        <div>{link('pep', texts.why)}</div>
      </fieldset>
      <fieldset className="inv-qset">
        <legend className="iv-field__label">{texts.pepClose}</legend>
        {yesNo('inv-tax-pep-close', pepData.closeToPep, (value) => setAnswer('closeToPep', value))}
      </fieldset>
      {edit && leaves && (
        <p className="iv-note">
          <Icon name="info" />
          <span>{edit.left}</span>
        </p>
      )}
      {pepData.isPep === true && pepBox('details')}
      {pepData.closeToPep === true && pepBox('relative')}
      {edit && becomes && (
        <p className="iv-note">
          <Icon name="shield-check" />
          <span>{edit.review}</span>
        </p>
      )}
    </section>
  )
  const certification = (
    <section className="iv-box inv-stack inv-gap8" aria-labelledby="inv-tax-cert">
      <h2 className="iv-t-headline" id="inv-tax-cert">
        {texts.certTitle}
      </h2>
      <Check
        label={texts.cert}
        description={texts.certText}
        checked={data.selfCertification === true}
        onChange={(event) => setTax({ selfCertification: event.currentTarget.checked })}
      />
    </section>
  )
  const undoToast = (
    <Toasts>
      {undo && (
        <Toast
          icon="check"
          action={{ label: texts.undo, onClick: restore }}
          onClose={() => setUndo(null)}
          locale={locale}
        >
          {texts.removed}
        </Toast>
      )}
    </Toasts>
  )
  // INV-106 (D1 v228 `MiseAJour`): the residence and the certification inside the update's
  // card, saved as they go; no rail, no PEP block, no illustration.
  if (inline) {
    return (
      <WithHelp help={panel} onClose={() => setHelp(null)}>
        <div className="inv-stack inv-gap16 inv-tax">
          {residence}
          {edit && pepSection}
          {/* The certification is the box's last line, no frame of its own; the save is said
              only when it fails. */}
          <Check
            label={texts.cert}
            description={texts.certText}
            checked={data.selfCertification === true}
            onChange={(event) => setTax({ selfCertification: event.currentTarget.checked })}
          />
          {view.state === 'error' && <SaveLine view={view} onRetry={retry} locale={locale} />}
        </div>
        {undoToast}
      </WithHelp>
    )
  }
  return (
    <Journey
      fields="required"
      steps={steps}
      title={texts.title}
      save={<SaveLine view={view} onRetry={retry} locale={locale} />}
      next={{ href: next, onClick: () => void goOn(), busy: leaving }}
      texts={journey as JourneyTexts}
      locale={locale}
    >
      <WithHelp help={panel} onClose={() => setHelp(null)}>
        <div className="inv-stack inv-gap28 inv-tax">
          <div className="inv-phone-head">
            <div className="iv-illuhead">
              <IllustrationSlot size="md" />
              <h2>{texts.title}</h2>
              <p>{texts.lead}</p>
            </div>
          </div>
          {residence}
          {pepSection}
          {certification}
        </div>
      </WithHelp>
      {undoToast}
    </Journey>
  )
}

type TopicList = { id: string; title: ReactNode; children: ReactNode }[]
