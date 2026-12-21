'use client'

import type { Locale } from '@1vest/i18n'
import { Check, KeyValue, Select, StatusBanner, TextField } from '@1vest/ui'
import Link from 'next/link'
import { type ReactNode, useId, useState } from 'react'
import { neverOffered, withoutPureRegistered } from '../../../../lib/eligibility'
import { SegmentedField } from './fields'

const KINDS = [
  'natural_person',
  'legal_person',
  'insurer',
  'financial_institution',
  'management_team',
] as const
const ROUTES = [
  'pure_registered',
  'securities_account',
  'unit_linked',
  'lux_unit_linked',
  'pea_pme',
] as const
const BASES = ['initial', 'cumulated'] as const
const RETROCESSIONS = ['standard', 'reduced', 'none'] as const

/** The fields of « Qui peut souscrire » that carry a help line (a document's words or a rule). */
export type WhoField =
  | 'subscriberKinds'
  | 'professionalOnly'
  | 'minimum'
  | 'minimumBasis'
  | 'retrocessionKind'
  | 'holdingRoutes'
  | 'source'

export type WhoWords = {
  access: string
  /** The fund's rule, as its legal form sets it, and the line under it. */
  accessValue: string
  accessNote: string
  /** No document read gives the fund's form: « Non publiée » in grey (D3 v165, state 8). */
  accessUnread?: boolean
  kinds: string
  kindLabels: Record<(typeof KINDS)[number], string>
  never: { title: string; text: string }
  /**
   * Holding routes without the pure registered form (D3 v165, state 7): its sentence, with the
   * class's open orders when it has some, and the link to them.
   */
  routesNever: { title: string; text: string; link?: string }
  professional: string
  professionalSmall: string
  professionalHelp: string
  minimumIn: string
  inAmount: string
  inUnits: string
  minimum: string
  minimumPlaceholder: string
  unitsSuffix: string
  minimumHelp: string
  minimumUnitsHelp: string
  minimumNone: string
  basis: string
  basisChoose: string
  basisLabels: Record<(typeof BASES)[number], string>
  basisHelp: Record<(typeof BASES)[number], string>
  /** « Maximum de souscription », « Sans minimum pour », « Sans frais » (#790, D3 v186). */
  maximum: string
  maximumNone: string
  maximumHelp: string
  waiver: string
  waiverAif: string
  waiverAifSmall: string
  waiverHelp: string
  noFee: string
  noFeeHelp: string
  retrocession: string
  retrocessionLabels: Record<(typeof RETROCESSIONS)[number], string>
  routes: string
  /** Under the routes when a life insurance route is checked: it is outside the demonstration. */
  routesLifeInsurance: string
  routeLabels: Record<(typeof ROUTES)[number], string>
  document: string
  documentChoose: string
  article: string
  articlePlaceholder: string
  /** « Ajouter une part »'s lines under a field no document's words fill yet (D3 v163). */
  add: { kinds: string; retrocession: string; article: string }
}

export type WhoValue = {
  kinds: readonly string[]
  professionalOnly: boolean
  /** « 20 000,00 », as the field writes it, or a number of units. */
  minimum: string
  inUnits: boolean
  basis: string | null
  /** « 249 999,00 », as the field writes it; empty, none. */
  maximum?: string
  waiveAif?: boolean
  noDistributionFee?: boolean
  retrocession: string | null
  routes: readonly string[]
  documentId: string | null
  article: string | null
}

/**
 * « Qui peut souscrire » (#616; D3 v163 `BO-61-fonds`, `BO-61-part`, `BO-61-eligibilite-etats`):
 * the fund's rule, read only, then the class's subscribers, the minimum and its basis, the
 * retrocession, the holding routes and where the conditions are read. Under each field, the
 * document's words when they were read (`notes`), or else the line the design gives it.
 * « Jamais proposée » shows as soon as the subscribers checked do not subscribe on the platform.
 * `add` is « Ajouter une part »: its fields start empty, with their guiding lines.
 */
export function WhoMaySubscribe({
  words: w,
  value,
  notes,
  documents,
  disabled,
  add,
  helpOf,
  openOrders,
  locale,
}: {
  words: WhoWords
  value: WhoValue
  /** BO-20 filtered on the class's orders in progress; none in « Ajouter une part ». */
  openOrders?: string
  notes: Partial<Record<WhoField, string>>
  documents: { value: string; label: string }[]
  disabled?: boolean
  add?: boolean
  /** A line that wins over the others (« Lu page 1 du DIC. »), from a KID's reading. */
  helpOf?: (field: WhoField) => ReactNode | undefined
  locale: Locale
}) {
  const id = useId()
  const [kinds, setKinds] = useState<readonly string[]>(value.kinds)
  const [professional, setProfessional] = useState(value.professionalOnly)
  const [inUnits, setInUnits] = useState(value.inUnits)
  const [minimum, setMinimum] = useState(value.minimum)
  const [basis, setBasis] = useState(value.basis ?? '')
  const never = neverOffered(kinds)
  const line = (field: WhoField, fallback?: ReactNode) =>
    helpOf?.(field) ?? notes[field] ?? fallback
  // The rules' words of a minimum quote an amount (« vingt mille (20.000) euros »): a minimum
  // in units, saved or chosen, is not what they say.
  const minimumLine =
    (inUnits ? helpOf?.('minimum') : line('minimum')) ??
    (inUnits ? w.minimumUnitsHelp : !add && minimum.trim() === '' ? w.minimumNone : w.minimumHelp)
  const basisLine =
    helpOf?.('minimumBasis') ??
    notes.minimumBasis ??
    (basis === 'initial' || basis === 'cumulated' ? w.basisHelp[basis] : undefined)
  // « Ajouter une part » says only where the box was read (D3 v163 `BO-61-part-lue`).
  const professionalLine = [
    line('professionalOnly'),
    professional && !add ? w.professionalHelp : null,
  ]
    .filter(Boolean)
    .map((x, i) => (i === 0 ? x : [' ', x]))
  const kindsHelp = line('subscriberKinds', add ? w.add.kinds : undefined)
  const [routes, setRoutes] = useState<readonly string[]>(value.routes)
  const lifeInsurance = routes.some((r) => r === 'unit_linked' || r === 'lux_unit_linked')
  const routesLine = [line('holdingRoutes'), lifeInsurance ? w.routesLifeInsurance : null]
    .filter(Boolean)
    .map((x, i) => (i === 0 ? x : [' ', x]))
  const routesHelp = routesLine.length > 0 ? routesLine : undefined
  // A route checked, none of them the pure registered form: the platform records no unit (state 7).
  const noPureRegistered = withoutPureRegistered(routes)
  const retroHelp = line('retrocessionKind', add ? w.add.retrocession : undefined)
  return (
    <>
      <KeyValue
        stacked
        className="bo-access"
        items={[
          {
            label: w.access,
            value: (
              <>
                {w.accessUnread ? <span className="iv-muted">{w.accessValue}</span> : w.accessValue}
                {w.accessNote && <small>{w.accessNote}</small>}
              </>
            ),
          },
        ]}
      />
      <fieldset
        className="iv-fieldset bo61-wide"
        aria-describedby={kindsHelp ? `${id}-kinds-help` : undefined}
      >
        <legend className="iv-field__label">{w.kinds}</legend>
        <div className="bo-checkgrid">
          {KINDS.map((k) => (
            <Check
              key={k}
              name="kind"
              value={k}
              label={w.kindLabels[k]}
              defaultChecked={value.kinds.includes(k)}
              disabled={disabled}
              onChange={(event) => {
                const on = event.currentTarget.checked
                setKinds((was) => (on ? [...was, k] : was.filter((x) => x !== k)))
              }}
            />
          ))}
        </div>
        {kindsHelp && (
          <span className="iv-field__help" id={`${id}-kinds-help`}>
            {kindsHelp}
          </span>
        )}
      </fieldset>
      {never && (
        <StatusBanner className="bo61-wide" title={w.never.title} locale={locale}>
          {w.never.text}
        </StatusBanner>
      )}
      <div className="iv-field bo-fill">
        <Check
          name="professional"
          value="1"
          label={w.professional}
          description={w.professionalSmall}
          defaultChecked={value.professionalOnly}
          disabled={disabled}
          aria-describedby={professionalLine.length > 0 ? `${id}-pro-help` : undefined}
          onChange={(event) => setProfessional(event.currentTarget.checked)}
        />
        {professionalLine.length > 0 && (
          <span className="iv-field__help" id={`${id}-pro-help`}>
            {professionalLine}
          </span>
        )}
      </div>
      <div className="bo-cols bo-cols--2">
        <div className="bo-stack">
          <SegmentedField
            name="minimumIn"
            legend={w.minimumIn}
            value={value.inUnits ? 'units' : 'amount'}
            options={[
              { value: 'amount', label: w.inAmount },
              { value: 'units', label: w.inUnits },
            ]}
            disabled={disabled}
            onChange={(next) => setInUnits(next === 'units')}
          />
          <TextField
            className="bo-fill"
            label={w.minimum}
            name="minimum"
            inputMode={inUnits ? 'numeric' : 'decimal'}
            suffix={inUnits ? w.unitsSuffix : '€'}
            placeholder={w.minimumPlaceholder}
            help={minimumLine}
            defaultValue={value.minimum}
            disabled={disabled}
            locale={locale}
            onChange={(event) => setMinimum(event.currentTarget.value)}
          />
          <TextField
            className="bo-fill"
            label={w.maximum}
            name="maximum"
            inputMode="decimal"
            suffix="€"
            help={(value.maximum ?? '').trim() === '' && !add ? w.maximumNone : w.maximumHelp}
            defaultValue={value.maximum ?? ''}
            disabled={disabled}
            locale={locale}
          />
          <fieldset className="iv-fieldset" aria-describedby={`${id}-waiver-help`}>
            <legend className="iv-field__label">{w.waiver}</legend>
            <Check
              name="waiveAif"
              value="1"
              label={w.waiverAif}
              description={w.waiverAifSmall}
              defaultChecked={value.waiveAif}
              disabled={disabled}
            />
            <span className="iv-field__help" id={`${id}-waiver-help`}>
              {w.waiverHelp}
            </span>
          </fieldset>
        </div>
        <div className="bo-stack">
          <Select
            className="bo-fill"
            label={w.basis}
            name="minimumBasis"
            placeholder={w.basisChoose}
            defaultValue={value.basis ?? ''}
            help={basisLine}
            options={BASES.map((b) => ({ value: b, label: w.basisLabels[b] }))}
            disabled={disabled}
            locale={locale}
            onChange={(event) => setBasis(event.currentTarget.value)}
          />
          <SegmentedField
            name="retrocession"
            legend={w.retrocession}
            value={value.retrocession ?? ''}
            options={RETROCESSIONS.map((r) => ({ value: r, label: w.retrocessionLabels[r] }))}
            help={retroHelp}
            disabled={disabled}
          />
          <div className="iv-field bo-fill">
            <Check
              name="noDistributionFee"
              value="1"
              label={w.noFee}
              defaultChecked={value.noDistributionFee}
              disabled={disabled}
              aria-describedby={`${id}-nofee-help`}
            />
            <span className="iv-field__help" id={`${id}-nofee-help`}>
              {w.noFeeHelp}
            </span>
          </div>
        </div>
      </div>
      <fieldset
        className="iv-fieldset bo61-wide"
        aria-describedby={routesHelp ? `${id}-routes-help` : undefined}
      >
        <legend className="iv-field__label">{w.routes}</legend>
        <div className="bo-checkgrid">
          {ROUTES.map((r) => (
            <Check
              key={r}
              name="route"
              value={r}
              label={w.routeLabels[r]}
              defaultChecked={value.routes.includes(r)}
              disabled={disabled}
              onChange={(event) => {
                const on = event.currentTarget.checked
                setRoutes((was) => (on ? [...was, r] : was.filter((x) => x !== r)))
              }}
            />
          ))}
        </div>
        {routesHelp && (
          <span className="iv-field__help" id={`${id}-routes-help`}>
            {routesHelp}
          </span>
        )}
      </fieldset>
      {noPureRegistered && (
        <StatusBanner
          className="bo61-wide"
          tone="warning"
          title={w.routesNever.title}
          locale={locale}
        >
          {w.routesNever.text}
          {w.routesNever.link && openOrders && (
            <>
              {' '}
              <Link className="iv-link" href={openOrders}>
                {w.routesNever.link}
              </Link>
            </>
          )}
        </StatusBanner>
      )}
      <div className="bo-cols bo-cols--2">
        <Select
          className="bo-fill"
          label={w.document}
          name="sourceDocument"
          placeholder={w.documentChoose}
          defaultValue={value.documentId ?? ''}
          options={documents}
          disabled={disabled}
          locale={locale}
        />
        <TextField
          className="bo-fill"
          label={w.article}
          name="sourceArticle"
          placeholder={w.articlePlaceholder}
          help={helpOf?.('source') ?? (add ? w.add.article : undefined)}
          defaultValue={value.article ?? ''}
          maxLength={200}
          disabled={disabled}
          locale={locale}
        />
      </div>
    </>
  )
}
