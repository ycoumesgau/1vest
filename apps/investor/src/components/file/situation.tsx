'use client'

import type { Locale } from '@1vest/i18n'
import {
  Check,
  Combobox,
  type ComboEntry,
  fill,
  formatDate,
  Icon,
  type JourneyStep,
  TextArea,
  TextField,
} from '@1vest/ui'
import { useRouter } from 'next/navigation'
import { type ReactNode, useEffect, useMemo, useState } from 'react'
import { dayInParis, hourSaid, situationComplete } from '../../lib/dossier-edits'
import { Journey, type JourneyTexts } from '../journey'
import { SaveLine, StepHead } from './step-head'
import { type Save, useBlock } from './use-block'

export type Choice = { value: string; label: string }

/** A question of « Vos revenus et votre patrimoine »: its field, legend, help and bands. */
export type Band = { field: string; legend: string; help: string; options: Choice[] }

export type SituationTexts = {
  title: string
  lead: string
  activity: string
  status: string
  profession: string
  professionHelp: string
  sector: string
  sectorHelp: string
  /** The sector's help for « Dirigeant(e) d'entreprise »: « Celui de votre entreprise. » */
  sectorHelpOwn: string
  company: string
  companyPlaceholder: string
  companyHelp: string
  other: string
  originTitle: string
  origin: string
  originHelp: string
  legal: string
  money: string
  reuse: string
}

/** The statuses whose sector is not asked (D1 6.75: hidden for « Sans activité », « Étudiante »). */
export const NO_SECTOR = ['not_working', 'student']

/**
 * The occupations the field suggests (INV-43, investor PRD 1.14): Insee's PCS 2020 in French,
 * agreed with the civility, ISCO-08 in English; loaded on this step only. The answer stays free.
 */
function useProfessions(locale: Locale, feminine: boolean) {
  const [list, setList] = useState<readonly string[]>([])
  useEffect(() => {
    let live = true
    void import('@1vest/places/professions').then((lists) => {
      if (!live) return
      setList(
        locale === 'fr'
          ? lists.PROFESSIONS_FR.map((p) => (feminine ? p.feminine : p.masculine))
          : lists.PROFESSIONS_EN,
      )
    })
    return () => {
      live = false
    }
  }, [locale, feminine])
  return list
}

/**
 * INV-43 « Situation professionnelle et financière » (D1 `Situation`, `MSituation`): the
 * status, the occupation and its sector, the origin of the wealth, then the four bands. Every
 * answer is saved as it is given (the block whole, `core`'s rule); « Continuer » saves what
 * waits, then goes on.
 */
export function Situation({
  steps,
  next,
  initial,
  savedAt,
  save,
  statuses,
  sectors,
  origins,
  bands,
  feminine,
  texts,
  journey,
  inline,
  kept,
  locale,
}: {
  /** The journey's rail and next step; none in place (`inline`). */
  steps?: JourneyStep[]
  next?: string
  initial: Record<string, unknown>
  savedAt: string | null
  save: Save
  statuses: Choice[]
  sectors: Choice[]
  origins: Choice[]
  bands: Band[]
  feminine: boolean
  texts: SituationTexts
  journey?: JourneyTexts
  /**
   * In place in INV-106 « Le reste de votre dossier » (D1 v228): the fields alone, saved as they
   * are given, with no rail, heading or « Continuer ».
   */
  inline?: boolean
  /**
   * In place in an update she opened (#974, D1 suite v16 `MiseAJourOuverte`): once she saved it
   * in this update (`since`), « Enregistré à 10 h 42. Vos changements sont gardés au fil de la
   * saisie. » at its foot, « le {date} » on another day.
   */
  kept?: { since: string; at?: string; on: string; act?: ReactNode }
  locale: Locale
}) {
  const router = useRouter()
  const block = useBlock(initial, save, savedAt, {
    kind: 'wealth_and_source_of_funds',
    complete: situationComplete,
  })
  const { data, change } = block
  const [leaving, setLeaving] = useState(false)
  const professions = useProfessions(locale, feminine)
  const profession = typeof data.profession === 'string' ? data.profession : null
  const professionEntries = useMemo<ComboEntry[]>(() => {
    const names = new Set(professions)
    if (profession) names.add(profession)
    return [...names].map((name) => ({ value: name, label: name }))
  }, [professions, profession])
  const sectorEntries = useMemo<ComboEntry[]>(
    () => sectors.map((s) => ({ value: s.value, label: s.label })),
    [sectors],
  )
  const status = typeof data.professionalStatus === 'string' ? data.professionalStatus : null
  const origin = Array.isArray(data.sourceOfFunds) ? (data.sourceOfFunds as string[]) : []

  const set = (field: string, value: unknown) => {
    const nextData = { ...data }
    if (value === null || value === undefined || value === '') delete nextData[field]
    else nextData[field] = value
    // What a status or an origin no longer asks goes with it (`core`'s rules too): the sector of
    // someone without a job or a student, the company of someone who runs none, the detail of
    // « Autre » once unticked.
    if (field === 'professionalStatus') {
      if (NO_SECTOR.includes(value as string)) delete nextData.sector
      if (value !== 'executive') delete nextData.company
    }
    if (field === 'sourceOfFunds' && !(value as string[]).includes('other'))
      delete nextData.sourceOfFundsDetail
    change(nextData)
  }
  const toggleOrigin = (value: string, on: boolean) =>
    set(
      'sourceOfFunds',
      origins.map((o) => o.value).filter((v) => (v === value ? on : origin.includes(v))),
    )

  const goOn = async () => {
    setLeaving(true)
    if ((await block.settle()) && next) router.push(next)
    else setLeaving(false)
  }

  const saveLine = <SaveLine view={block.view} onRetry={() => void block.retry()} locale={locale} />
  const body = (
    <>
      <div className="inv-file-cols inv-file-cols--situation">
        <section className="inv-stack inv-gap20" aria-labelledby="inv-sit-activity">
          <h2 className="iv-t-headline" id="inv-sit-activity">
            {texts.activity}
          </h2>
          <fieldset className="inv-qset">
            <legend className="iv-field__label">{texts.status}</legend>
            <div className="inv-qset__grid">
              {statuses.map((s) => (
                <Check
                  key={s.value}
                  type="radio"
                  name="inv-sit-status"
                  value={s.value}
                  label={s.label}
                  checked={status === s.value}
                  onChange={() => set('professionalStatus', s.value)}
                />
              ))}
            </div>
          </fieldset>
          {status === 'executive' && (
            <TextField
              id="inv-sit-company"
              label={texts.company}
              placeholder={texts.companyPlaceholder}
              help={texts.companyHelp}
              maxLength={200}
              value={typeof data.company === 'string' ? data.company : ''}
              onChange={(event) => set('company', event.currentTarget.value)}
              locale={locale}
            />
          )}
          <Combobox
            id="inv-sit-profession"
            label={texts.profession}
            help={texts.professionHelp}
            entries={professionEntries}
            value={profession}
            onChange={(value) => set('profession', value)}
            free
            limit={50}
            locale={locale}
          />
          {!(status && NO_SECTOR.includes(status)) && (
            <Combobox
              id="inv-sit-sector"
              label={texts.sector}
              help={status === 'executive' ? texts.sectorHelpOwn : texts.sectorHelp}
              entries={sectorEntries}
              value={typeof data.sector === 'string' ? data.sector : null}
              onChange={(value) => set('sector', value)}
              locale={locale}
            />
          )}
        </section>
        <div className="inv-stack inv-gap24 inv-sit-origin">
          <section className="inv-stack inv-gap16" aria-labelledby="inv-sit-origin">
            <h2 className="iv-t-headline" id="inv-sit-origin">
              {texts.originTitle}
            </h2>
            <fieldset className="inv-qset" aria-describedby="inv-sit-origin-help">
              <legend className="iv-field__label">{texts.origin}</legend>
              <p className="iv-field__help" id="inv-sit-origin-help">
                {texts.originHelp}
              </p>
              <div className="inv-qset__grid">
                {origins.map((o) => (
                  <Check
                    key={o.value}
                    value={o.value}
                    label={o.label}
                    checked={origin.includes(o.value)}
                    onChange={(event) => toggleOrigin(o.value, event.currentTarget.checked)}
                  />
                ))}
              </div>
              {origin.includes('other') && (
                <TextArea
                  id="inv-sit-other"
                  label={texts.other}
                  rows={2}
                  maxLength={500}
                  value={
                    typeof data.sourceOfFundsDetail === 'string' ? data.sourceOfFundsDetail : ''
                  }
                  onChange={(text) => set('sourceOfFundsDetail', text)}
                  locale={locale}
                />
              )}
            </fieldset>
          </section>
          <p className="iv-note">
            <Icon name="lock" />
            <span>{texts.legal}</span>
          </p>
        </div>
      </div>
      <hr className="inv-file-rule" />
      <section className="inv-stack inv-gap24" aria-labelledby="inv-sit-money">
        <h2 className="iv-t-headline" id="inv-sit-money">
          {texts.money}
        </h2>
        {bands.map((band) => (
          <fieldset
            key={band.field}
            className="inv-qset"
            aria-describedby={`inv-sit-${band.field}-help`}
          >
            <legend className="iv-field__label">{band.legend}</legend>
            <p className="iv-field__help" id={`inv-sit-${band.field}-help`}>
              {band.help}
            </p>
            <div className="inv-qset__grid inv-qset__grid--3">
              {band.options.map((o) => (
                <Check
                  key={o.value}
                  type="radio"
                  name={`inv-sit-${band.field}`}
                  value={o.value}
                  label={o.label}
                  checked={data[band.field] === o.value}
                  onChange={() => set(band.field, o.value)}
                />
              ))}
            </div>
          </fieldset>
        ))}
        <p className="iv-note">
          <Icon name="info" />
          <span>{texts.reuse}</span>
        </p>
      </section>
    </>
  )
  const at = block.view.at
  const keptLine =
    kept && inline && block.view.state === 'saved' && at && at >= kept.since
      ? kept.at && dayInParis(at) === dayInParis(new Date())
        ? fill(kept.at, { time: hourSaid(at, locale) })
        : fill(kept.on, { date: formatDate(at, locale) })
      : null
  if (inline)
    return (
      <div className="inv-stack inv-gap16">
        {body}
        {keptLine ? (
          <div className="iv-box__foot">
            <p className="iv-confirm__done inv-grow">
              <Icon name="check-circle" />
              {keptLine}
            </p>
            {kept?.act}
          </div>
        ) : (
          saveLine
        )}
      </div>
    )
  return (
    <Journey
      fields="required"
      steps={steps ?? []}
      save={saveLine}
      next={{ href: next ?? '', onClick: () => void goOn(), busy: leaving }}
      texts={journey as JourneyTexts}
      locale={locale}
    >
      <div className="inv-journey-body inv-top">
        <StepHead
          title={texts.title}
          lead={texts.lead}
          view={block.view}
          onRetry={() => void block.retry()}
          locale={locale}
        />
        {body}
      </div>
    </Journey>
  )
}
