'use client'

import { type Locale, type MessageKey, t } from '@1vest/i18n'
import { AddressLine } from '@1vest/portal/address-line'
import {
  Badge,
  ButtonLink,
  Check,
  CheckPoints,
  ChoiceGroup,
  Combobox,
  type ComboEntry,
  FieldGrid,
  fill,
  Icon,
  type JourneyStep,
  KeyValue,
  Mark,
  Note,
  Outcome,
  Select,
  StatusBanner,
  TextField,
} from '@1vest/ui'
import NextLink from 'next/link'
import { type ReactNode, startTransition, useActionState, useEffect, useRef, useState } from 'react'
import type { FileStepState, SendState } from '../app/(parcours)/clients/[id]/remplir/actions'
import { searchAddress } from '../app/(parcours)/clients/[id]/remplir/address-actions'
import { stepHref } from '../lib/client-file'
import {
  asksCompany,
  asksSector,
  type BankValues,
  type ContactValues,
  compactIban,
  type FileChoices,
  PROFESSIONAL_STATUSES,
  PROOF_TYPES,
  type ShownDocument,
  type SituationValues,
  type TaxValues,
  WEALTH_ORIGINS,
} from '../lib/file-blocks'
import { bankRead, contactRead } from '../lib/file-read-values'
import type { StepPoints } from '../lib/file-summary'
import { clearStatement, type MetStatement, meetingDay, readStatement } from '../lib/met-statement'
import {
  DocumentFirst,
  DocumentMeta,
  FileShell,
  fieldError,
  type ShellState,
  typed,
  useFileStep,
} from './client-file'
import { useStepReading } from './file-reading'

/** The fields of step 2 a reading of the proof of address can fill (#933). */
type CtKey = 'line1' | 'line2' | 'postalCode' | 'city' | 'country' | 'proofType' | 'proofDate'
const CT_READ: readonly string[] = [
  'line1',
  'line2',
  'postalCode',
  'city',
  'country',
  'proofType',
  'proofDate',
]

/** The host's three documents (D2 v120, PAR-24 · États des étapes, state 1). */
const HOST_DOCUMENTS = ['hostAttestation', 'hostIdentity', 'hostProof'] as const

type Action = (state: FileStepState, form: FormData) => Promise<FileStepState>

/** What every step of PAR-24 receives from its page. */
type StepProps = {
  action: Action
  steps: JourneyStep[]
  railTitle: string
  name: string
  female: boolean
  hidden: Record<string, string>
  /** The documents already on the file, by the input's name. */
  documents: Record<string, ShownDocument | null>
  locale: Locale
}

/** A gendered text: its `.f` form for a woman. */
const g = (key: string, female: boolean, locale: Locale) =>
  t((female ? `${key}.f` : key) as MessageKey, locale)

/**
 * BO-94's codes as options, each with its words; a code the catalogue has no words for is left
 * out, never shown as a code.
 */
export const labelled = (codes: readonly string[], prefix: string, locale: Locale) =>
  codes.flatMap((value) => {
    const label = t(`${prefix}.${value}` as MessageKey, locale) as string | undefined
    return label === undefined ? [] : [{ value, label }]
  })

/** « De moins de trois mois… » as drawn, or the age BO-94 sets. */
/** BO-94's longest age of a proof; a home insurance certificate's own, said apart when it differs. */
export const proofAge = (months: number, locale: Locale, insurance = months) =>
  insurance !== months
    ? t('partner.file.ct.proof_date.help.insurance', locale)
        .replace('{{months}}', String(months))
        .replace('{{insurance}}', String(insurance))
    : months === 3
      ? t('partner.file.ct.proof_date.help', locale)
      : t('partner.file.ct.proof_date.help.months', locale).replace('{{months}}', String(months))

/** The help under a field or a group the adviser typed: the mark, then a sentence. */
const help = (locale: Locale, more?: ReactNode) => (
  <>
    {typed(locale)}
    {more ? <> {more}</> : null}
  </>
)

/** A headed block of a step: an h2 and its fields. */
function Block({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section className="iv-vstack par-file__section" aria-labelledby={id}>
      <h2 id={id} className="iv-t-title-3">
        {title}
      </h2>
      {children}
    </section>
  )
}

/** A group of radios or checks, three per row (D2 v120), « Saisi par vous » under it. */
function Choices({
  legend,
  hint,
  type,
  name,
  options,
  value,
  onChange,
  error,
  columns = 3,
  mark,
  locale,
}: {
  /** In place of « Saisi par vous »: « Lu sur le document déposé » (D2 v208). */
  mark?: ReactNode
  legend: ReactNode
  hint?: string
  type: 'radio' | 'checkbox'
  name: string
  options: readonly { value: string; label: string }[]
  value: readonly string[]
  onChange: (value: string, on: boolean) => void
  error?: string
  columns?: 1 | 3
  locale: Locale
}) {
  return (
    <ChoiceGroup legend={legend} className="par-file__choices">
      {hint && <p className="iv-field__help">{hint}</p>}
      <div className={columns === 3 ? 'par-file__grid3' : 'par-file__grid1'}>
        {options.map((o) => (
          <Check
            key={o.value}
            type={type}
            name={name}
            value={o.value}
            checked={value.includes(o.value)}
            onChange={(event) => onChange(o.value, event.currentTarget.checked)}
            label={o.label}
          />
        ))}
      </div>
      {error && <p className="iv-field__error">{error}</p>}
      <p className="iv-field__help">{mark ?? typed(locale)}</p>
    </ChoiceGroup>
  )
}

/**
 * Step 2 « Coordonnées » (D2 v120, aligned on D1 v180 INV-42): the proof of address first, or
 * the host's three numbered documents; the home address, the proof's type and date, the tax
 * address, how to reach the client. The proof is read once filed (#933, D2 v120 « Lu sur le
 * justificatif de domicile »); a field nothing filled is « Saisi par vous ».
 */
export function ContactStep({
  initial,
  email,
  countries,
  choices,
  ...props
}: StepProps & {
  initial: ContactValues
  email: string
  countries: ComboEntry[]
  choices: FileChoices
}) {
  const { female, locale, documents } = props
  const [hosted, setHosted] = useState(initial.hosted)
  const fromRecord = initial.phoneFromRecord
  const { current, docs, shell } = useFileStep(
    props.action,
    props.hidden,
    hosted ? HOST_DOCUMENTS : ['document'],
  )
  const [country, setCountry] = useState<string | null>(initial.country)
  // The home address's fields a suggestion fills together (#709 point 6, as INV-42 rule 1).
  const [line1, setLine1] = useState(initial.line1)
  const [postalCode, setPostalCode] = useState(initial.postalCode)
  const [city, setCity] = useState(initial.city)
  const [sameTax, setSameTax] = useState(initial.sameTaxAddress)
  const [taxCountry, setTaxCountry] = useState(initial.taxCountry)
  // The proof read once filed (#933): the address, the proof's kind and day, for the adviser to check.
  const reading = useStepReading<CtKey>({
    fileId: props.hidden.fileId ?? '',
    piece: 'address',
    documentId: hosted ? null : (current?.filed?.document ?? null),
    toValues: (r) => contactRead(r, choices.proofTypes),
    controlled: {
      country: (v) => setCountry(v || null),
      line1: setLine1,
      postalCode: setPostalCode,
      city: setCity,
    },
    // Not given yet: « France », the list's first kind of proof.
    open: { country: 'FR', proofType: PROOF_TYPES[0] },
    shell,
    locale,
  })
  const readable = (name: string): name is CtKey => !hosted && CT_READ.includes(name)
  const err = (field: string) =>
    field === 'proofDate' && current?.fields?.proofDate === 'too_old'
      ? g('partner.file.error.too_old', female, locale)
      : fieldError(current, field, locale)
  const countryName = (code: string | null) =>
    countries.find((c) => c.value === code)?.label ?? code ?? ''
  const field = (
    name: keyof ContactValues,
    label: MessageKey,
    extra: { help?: ReactNode; inputMode?: 'numeric' | 'tel'; wide?: boolean } = {},
  ) => (
    <TextField
      key={readable(name) ? reading.keyOf(name) : name}
      label={t(label, locale)}
      name={name}
      defaultValue={
        readable(name) ? reading.valueOf(name, initial[name] as string) : (initial[name] as string)
      }
      onChange={
        readable(name) ? (event) => reading.touch(name, event.currentTarget.value) : undefined
      }
      help={
        readable(name)
          ? reading.mark(name, extra.help ?? typed(locale))
          : (extra.help ?? typed(locale))
      }
      error={err(name)}
      inputMode={extra.inputMode}
      className={extra.wide ? 'iv-fieldgrid__wide' : undefined}
      locale={locale}
    />
  )
  return (
    <FileShell {...props} title={t('partner.file.step.contact', locale)} state={shell}>
      <section className="iv-vstack par-file__section" aria-labelledby="par-ct-proof">
        <h2 id="par-ct-proof" className="iv-t-title-3">
          {t('partner.file.ct.proof', locale)}
        </h2>
        {!hosted && (
          <DocumentFirst
            title={t('partner.file.ct.proof', locale)}
            heading="none"
            name="document"
            doc={docs.of('document')}
            existing={documents.document ?? null}
            source={documents.document?.source ?? 'email'}
            receivedOn={documents.document?.receivedOn ?? ''}
            state={current}
            read={reading.row()}
            locale={locale}
          >
            <div className="iv-box iv-vstack par-file__box">
              <h3 className="iv-box__title">{t('partner.file.ct.accepted', locale)}</h3>
              <p className="iv-t-footnote">{t('partner.file.ct.accepted.body', locale)}</p>
            </div>
          </DocumentFirst>
        )}
        <Check
          name="hosted"
          checked={hosted}
          onChange={(event) => setHosted(event.currentTarget.checked)}
          label={g('partner.file.ct.hosted', female, locale)}
          description={t(
            hosted ? 'partner.file.ct.hosted.back' : 'partner.file.ct.hosted.small',
            locale,
          )}
        />
        {hosted && (
          <ol className="iv-vstack par-file__hosted">
            {(
              [
                ['hostAttestation', 'attestation'],
                ['hostIdentity', 'identity'],
                ['hostProof', 'proof'],
              ] as const
            ).map(([input, key], i) => (
              <li key={input}>
                <DocumentFirst
                  title={`${i + 1}. ${t(`partner.file.ct.host.${key}`, locale)}`}
                  heading="h3"
                  description={t(`partner.file.ct.host.${key}.small`, locale)}
                  name={input}
                  doc={docs.of(input)}
                  existing={documents[input] ?? null}
                  meta={false}
                  source="email"
                  receivedOn=""
                  state={current}
                  locale={locale}
                />
                {input === 'hostProof' && (
                  <div className="par-file__date">
                    {field('hostProofDate', 'partner.file.ct.proof_date', {
                      inputMode: 'numeric',
                      help: help(locale, t('partner.file.ct.proof_date.help', locale)),
                    })}
                  </div>
                )}
              </li>
            ))}
            <li>
              <DocumentMeta
                name="hostAttestation"
                source={documents.hostAttestation?.source ?? 'email'}
                receivedOn={documents.hostAttestation?.receivedOn ?? ''}
                state={current}
                locale={locale}
              />
            </li>
          </ol>
        )}
        {hosted && <Note>{t('partner.file.ct.host.note', locale)}</Note>}
      </section>
      <Block id="par-ct-details" title={t('partner.file.ct.details', locale)}>
        {hosted ? (
          <Note icon="edit">{t('partner.file.typed.note', locale)}</Note>
        ) : (
          reading.note(<Note icon="edit">{t('partner.file.typed.note', locale)}</Note>)
        )}
        <h3 className="iv-t-headline">{t('partner.file.ct.home', locale)}</h3>
        <FieldGrid>
          <AddressLine
            id="par-ct-line1"
            name="line1"
            label={t('partner.file.ct.line1', locale)}
            value={line1}
            onType={(text) => {
              setLine1(text)
              if (!hosted) reading.touch('line1', text)
            }}
            onPick={(found) => {
              setLine1(found.line1)
              setPostalCode(found.postalCode)
              setCity(found.city)
              setCountry('FR')
              // A choice is an edit, though no field sent a change: the step saves as on typing.
              if (shell.form.current) shell.edited(shell.form.current)
              if (!hosted) {
                reading.touch('line1', found.line1)
                reading.touch('postalCode', found.postalCode)
                reading.touch('city', found.city)
                reading.touch('country', 'FR')
              }
            }}
            // The base knows France only (investor PRD 1.10); elsewhere the address is typed.
            search={!country || country === 'FR' ? searchAddress : null}
            texts={{
              countOne: t('ui.combo.count.one', locale),
              countMany: t('ui.combo.count.many', locale),
            }}
            help={hosted ? typed(locale) : reading.mark('line1', typed(locale))}
            error={err('line1')}
            className="iv-fieldgrid__wide"
          />
          {field('line2', 'partner.file.ct.line2', {
            wide: true,
            help: t('partner.file.ct.line2.help', locale),
          })}
          <TextField
            label={t('partner.file.ct.postal', locale)}
            name="postalCode"
            value={postalCode}
            onChange={(event) => {
              setPostalCode(event.currentTarget.value)
              if (!hosted) reading.touch('postalCode', event.currentTarget.value)
            }}
            help={hosted ? typed(locale) : reading.mark('postalCode', typed(locale))}
            error={err('postalCode')}
            inputMode="numeric"
            locale={locale}
          />
          <TextField
            label={t('partner.file.ct.city', locale)}
            name="city"
            value={city}
            onChange={(event) => {
              setCity(event.currentTarget.value)
              if (!hosted) reading.touch('city', event.currentTarget.value)
            }}
            help={hosted ? typed(locale) : reading.mark('city', typed(locale))}
            error={err('city')}
            locale={locale}
          />
          <Combobox
            label={t('partner.file.ct.country', locale)}
            entries={countries}
            first={['FR']}
            value={country}
            onChange={(v) => {
              setCountry(v)
              reading.touch('country', v ?? '')
            }}
            name="country"
            help={hosted ? typed(locale) : reading.mark('country', typed(locale))}
            error={err('country')}
            locale={locale}
          />
        </FieldGrid>
        {!hosted && (
          <>
            <h3 className="iv-t-headline">{t('partner.file.ct.the_proof', locale)}</h3>
            <FieldGrid>
              <Select
                key={reading.keyOf('proofType')}
                label={t('partner.file.ct.proof_type', locale)}
                name="proofType"
                defaultValue={reading.valueOf('proofType', initial.proofType)}
                onChange={(event) => reading.touch('proofType', event.currentTarget.value)}
                className="iv-fieldgrid__wide"
                options={labelled(choices.proofTypes, 'partner.file.ct.proof_type', locale)}
                help={reading.mark('proofType', typed(locale))}
                locale={locale}
              />
              {field('proofDate', 'partner.file.ct.proof_date', {
                inputMode: 'numeric',
                help: help(
                  locale,
                  proofAge(choices.proofMaxMonths, locale, choices.homeInsuranceMonths),
                ),
              })}
            </FieldGrid>
          </>
        )}
        <h3 className="iv-t-headline">{t('partner.file.ct.tax', locale)}</h3>
        <Check
          name="sameTaxAddress"
          checked={sameTax}
          onChange={(event) => setSameTax(event.currentTarget.checked)}
          label={t('partner.file.ct.tax.same', locale)}
          description={g('partner.file.ct.tax.same.small', female, locale)}
        />
        {!sameTax && (
          <FieldGrid>
            {field('taxLine1', 'partner.file.ct.tax', { wide: true })}
            {field('taxPostalCode', 'partner.file.ct.postal', { inputMode: 'numeric' })}
            {field('taxCity', 'partner.file.ct.city')}
            <Combobox
              label={t('partner.file.ct.country', locale)}
              entries={countries}
              first={['FR']}
              value={taxCountry}
              onChange={setTaxCountry}
              name="taxCountry"
              help={typed(locale)}
              error={err('taxCountry')}
              locale={locale}
            />
          </FieldGrid>
        )}
        {!sameTax && taxCountry && country && taxCountry !== country && (
          <StatusBanner tone="warning" wide>
            {fill(g('partner.file.ct.tax.abroad', female, locale), {
              home: countryName(country),
              tax: countryName(taxCountry),
            })}
          </StatusBanner>
        )}
        <h3 className="iv-t-headline">{g('partner.file.ct.reach', female, locale)}</h3>
        <FieldGrid>
          {field('phone', 'partner.file.ct.mobile', {
            inputMode: 'tel',
            // « Repris de sa fiche » only when the number does come from the client's record.
            help: fromRecord
              ? help(locale, t('partner.file.ct.mobile.help', locale))
              : typed(locale),
          })}
          <TextField
            label={t('partner.file.ct.email', locale)}
            value={email}
            readOnly
            help={g('partner.file.ct.email.help', female, locale)}
            locale={locale}
          />
        </FieldGrid>
      </Block>
    </FileShell>
  )
}

/**
 * Step 3 « Situation professionnelle et financière » (D2 v120, aligned on D1 v180 INV-43): the
 * status as seven radios, the profession, the sector (not for « Sans activité » or « Étudiant »),
 * the company (a director only), the origins of wealth, the four bands, three per row. No
 * document: every answer is « Saisi par vous ».
 */
export function SituationStep({
  initial,
  choices,
  evidence = null,
  fromReading = [],
  ...props
}: StepProps & {
  /**
   * The answers saved from the document dropped in PAR-22 (D2 v208 `PAR-23-situation-etats`
   * state 3), by name, or all of them: each still as the reading gave it is « Lu sur le document
   * déposé ».
   */
  fromReading?: 'all' | readonly string[]
  initial: SituationValues
  choices: FileChoices
  /** The evidence of the origin of wealth 1vest asks, while it waits (D2 v121, state 5). */
  evidence?: { id: string; reason: string | null } | null
}) {
  const { female, locale } = props
  const sectors = labelled(choices.sectors, 'partner.file.sector', locale)
  const { current, docs, shell } = useFileStep(
    props.action,
    props.hidden,
    evidence ? ['evidence'] : [],
  )
  const [status, setStatus] = useState(initial.professionalStatus)
  const [sector, setSector] = useState(initial.sector)
  const [origins, setOrigins] = useState<string[]>(initial.sourceOfFunds)
  const [bands, setBands] = useState({
    incomeBand: initial.incomeBand,
    netWealthBand: initial.netWealthBand,
    financialAssetsBand: initial.financialAssetsBand,
    debtServiceBand: initial.debtServiceBand,
  })
  const err = (field: string) => fieldError(current, field, locale)
  const deposited = (key: string, kept: boolean) =>
    (fromReading === 'all' || fromReading.includes(key)) && kept ? (
      <Mark icon="document" text={t('partner.file.mark.deposited', locale)} />
    ) : undefined
  const band = (
    key: keyof typeof bands,
    label: MessageKey,
    hint: string,
    codes: readonly string[],
  ) => (
    <Choices
      legend={t(label, locale)}
      hint={hint}
      type="radio"
      name={key}
      options={labelled(codes, 'partner.file.band', locale)}
      value={[bands[key]]}
      onChange={(value) => setBands((b) => ({ ...b, [key]: value }))}
      mark={deposited(key, Boolean(initial[key]) && bands[key] === initial[key])}
      error={err(key)}
      locale={locale}
    />
  )
  return (
    <FileShell {...props} title={t('partner.file.step.situation', locale)} state={shell}>
      <Block id="par-st-activity" title={t('partner.file.st.activity', locale)}>
        <div className="par-file__split">
          <Choices
            legend={t('partner.file.st.status', locale)}
            type="radio"
            name="professionalStatus"
            columns={1}
            options={PROFESSIONAL_STATUSES.map((s) => ({
              value: s,
              label: g(`partner.file.st.status.${s}`, female, locale),
            }))}
            value={[status]}
            onChange={(value) => setStatus(value)}
            error={err('professionalStatus')}
            locale={locale}
          />
          <div className="iv-vstack par-file__stack">
            <TextField
              label={
                <>
                  {t('partner.file.st.profession', locale)}{' '}
                  <small>{t('partner.file.st.profession.small', locale)}</small>
                </>
              }
              name="profession"
              defaultValue={initial.profession}
              help={typed(locale)}
              error={err('profession')}
              locale={locale}
            />
            {asksSector(status) && (
              <Combobox
                label={t('partner.file.st.sector', locale)}
                entries={sectors}
                value={sector}
                onChange={setSector}
                name="sector"
                help={help(locale, t('partner.file.st.sector.help', locale))}
                error={err('sector')}
                locale={locale}
              />
            )}
            {asksCompany(status) && (
              <TextField
                label={t('partner.file.st.company', locale)}
                name="company"
                defaultValue={initial.company}
                help={help(locale, t('partner.file.st.company.help', locale))}
                error={err('company')}
                locale={locale}
              />
            )}
          </div>
        </div>
      </Block>
      <Block id="par-st-origin" title={t('partner.file.st.origin', locale)}>
        <Choices
          legend={t('partner.file.st.origin.legend', locale)}
          hint={t('partner.file.st.origin.help', locale)}
          type="checkbox"
          name="sourceOfFunds"
          options={WEALTH_ORIGINS.map((o) => ({
            value: o,
            label: t(`partner.file.st.origin.${o}`, locale),
          }))}
          value={origins}
          onChange={(value, on) =>
            setOrigins((all) => (on ? [...all, value] : all.filter((v) => v !== value)))
          }
          mark={deposited(
            'sourceOfFunds',
            initial.sourceOfFunds.length > 0 &&
              [...origins].sort().join() === [...initial.sourceOfFunds].sort().join(),
          )}
          error={err('sourceOfFunds')}
          locale={locale}
        />
        {origins.includes('other') && (
          <TextField
            label={t('partner.file.st.origin.detail', locale)}
            name="sourceOfFundsDetail"
            defaultValue={initial.sourceOfFundsDetail}
            help={typed(locale)}
            error={err('sourceOfFundsDetail')}
            locale={locale}
          />
        )}
        {evidence ? (
          <div className="iv-vstack par-file__stack">
            <input type="hidden" name="evidence.requirement" value={evidence.id} />
            <div className="iv-hstack par-file__evidence-head">
              <h3 className="iv-t-headline">{t('partner.file.st.evidence', locale)}</h3>
              <Badge tone="warning">{t('partner.file.st.evidence.due', locale)}</Badge>
            </div>
            <p className="iv-t-footnote iv-muted">
              {evidence.reason
                ? fill(t('partner.file.st.evidence.asked.reason', locale), {
                    reason: evidence.reason,
                  })
                : t('partner.file.st.evidence.asked', locale)}
            </p>
            <DocumentFirst
              title={t('partner.file.st.evidence', locale)}
              heading="none"
              name="evidence"
              doc={docs.of('evidence')}
              existing={null}
              meta={false}
              source="email"
              receivedOn=""
              state={current}
              locale={locale}
            >
              <p className="iv-t-footnote iv-muted">
                {t('partner.file.st.evidence.examples', locale)}
              </p>
            </DocumentFirst>
          </div>
        ) : (
          <p className="iv-t-footnote iv-muted">
            {g('partner.file.st.origin.evidence', female, locale)}
          </p>
        )}
        <Note icon="lock">{g('partner.file.st.origin.why', female, locale)}</Note>
      </Block>
      <hr className="par-file__rule" />
      <Block id="par-st-money" title={t('partner.file.st.money', locale)}>
        {band(
          'incomeBand',
          'partner.file.st.income',
          t('partner.file.st.income.help', locale),
          choices.bands.income,
        )}
        {band(
          'netWealthBand',
          'partner.file.st.wealth',
          g('partner.file.st.wealth.help', female, locale),
          choices.bands.netWealth,
        )}
        {band(
          'financialAssetsBand',
          'partner.file.st.financial',
          t('partner.file.st.financial.help', locale),
          choices.bands.financialAssets,
        )}
        {band(
          'debtServiceBand',
          'partner.file.st.loans',
          t('partner.file.st.loans.help', locale),
          choices.bands.debtService,
        )}
        <Note icon="info">{g('partner.file.st.money.note', female, locale)}</Note>
      </Block>
    </FileShell>
  )
}

/** The countries of the European Union and the European Economic Area, by IBAN prefix. */
const EEA = new Set(
  'AT BE BG HR CY CZ DK EE FI FR DE GR HU IE IT LV LT LU MT NL PL PT RO SK SI ES SE IS LI NO GF GP MQ RE YT PM BL MF'.split(
    ' ',
  ),
)

/**
 * Step 5 « Coordonnées bancaires » (D2 v120, INV-45): the bank details first, then the IBAN, the
 * BIC once `core` derives it, the holder, « compte joint »; what to know about this account. An
 * account outside the EU and the EEA can be saved, with the assisted route said (state 8).
 */
export function BankStep({
  initial,
  points = [],
  ...props
}: StepProps & {
  initial: BankValues
  /** The block's points as `core` last read them: the holder's name a little different (state 7). */
  points?: { field: string; code: string }[]
}) {
  const { female, locale, documents } = props
  const { current, docs, shell } = useFileStep(props.action, props.hidden, ['document'])
  const [iban, setIban] = useState(initial.iban)
  const [joint, setJoint] = useState(initial.jointAccount)
  // The RIB read once filed (#933): the IBAN and the holder, for the adviser to check; the BIC
  // stays core's, derived from the IBAN.
  const reading = useStepReading<'iban' | 'accountHolder'>({
    fileId: props.hidden.fileId ?? '',
    piece: 'bank',
    documentId: current?.filed?.document ?? null,
    toValues: bankRead,
    controlled: { iban: setIban },
    shell,
    locale,
  })
  const prefix = compactIban(iban).slice(0, 2)
  const outside = /^[A-Z]{2}$/.test(prefix) && !EEA.has(prefix)
  const err = (field: string) => fieldError(current, field, locale)
  return (
    <FileShell {...props} title={t('partner.file.step.bank', locale)} state={shell}>
      <DocumentFirst
        title={g('partner.file.bk.rib', female, locale)}
        name="document"
        doc={docs.of('document')}
        existing={documents.document ?? null}
        source={documents.document?.source ?? 'email'}
        receivedOn={documents.document?.receivedOn ?? ''}
        state={current}
        read={reading.row()}
        locale={locale}
      >
        <p className="iv-t-footnote iv-muted">{t('partner.file.bk.rib.kept', locale)}</p>
      </DocumentFirst>
      <Block id="par-bk-account" title={t('partner.file.bk.account', locale)}>
        {reading.note(<Note icon="edit">{t('partner.file.typed.note', locale)}</Note>)}
        <FieldGrid>
          <TextField
            label={t('partner.file.bk.iban', locale)}
            name="iban"
            value={iban}
            onChange={(event) => {
              setIban(event.currentTarget.value)
              reading.touch('iban', event.currentTarget.value)
            }}
            className="iv-fieldgrid__wide"
            autoComplete="off"
            spellCheck={false}
            help={reading.mark('iban', typed(locale))}
            error={err('iban')}
            locale={locale}
          />
          {/* Read only, derived by core from the IBAN (D2 v120); empty until core derives it. */}
          <TextField
            label={t('partner.file.bk.bic', locale)}
            value={initial.bic}
            readOnly
            help={t('partner.file.bk.bic.help', locale)}
            locale={locale}
          />
          <TextField
            key={reading.keyOf('accountHolder')}
            label={t('partner.file.bk.holder', locale)}
            name="accountHolder"
            defaultValue={reading.valueOf('accountHolder', initial.accountHolder)}
            onChange={(event) => reading.touch('accountHolder', event.currentTarget.value)}
            help={reading.mark('accountHolder', typed(locale))}
            error={err('accountHolder')}
            locale={locale}
          />
        </FieldGrid>
        {points.some((p) => p.field === 'accountHolder' && p.code === 'company_account') && (
          <StatusBanner tone="error" wide title={t('partner.file.bk.company', locale)}>
            {t('partner.file.bk.company.body', locale)}
          </StatusBanner>
        )}
        {points.some((p) => p.field === 'accountHolder' && p.code === 'holder_name') && (
          <StatusBanner tone="warning" wide title={t('partner.file.bk.holder.differs', locale)}>
            {t('partner.file.bk.holder.differs.body', locale)}
          </StatusBanner>
        )}
        {outside && (
          <StatusBanner tone="warning" wide>
            {t('partner.file.bk.iban.outside', locale)}
          </StatusBanner>
        )}
        <Check
          name="jointAccount"
          checked={joint}
          onChange={(event) => setJoint(event.currentTarget.checked)}
          label={t('partner.file.bk.joint', locale)}
        />
      </Block>
      <section className="iv-box iv-vstack par-file__box" aria-labelledby="par-bk-know">
        <h2 id="par-bk-know" className="iv-box__title">
          {t('partner.file.bk.know', locale)}
        </h2>
        <ul className="iv-t-footnote par-file__list">
          <li>{g('partner.file.bk.know.own', female, locale)}</li>
          <li>{t('partner.file.bk.know.eu', locale)}</li>
          <li>{g('partner.file.bk.know.use', female, locale)}</li>
        </ul>
        <Note icon="lock">{g('partner.file.bk.know.change', female, locale)}</Note>
      </section>
    </FileShell>
  )
}

/** A line of « Résidence fiscale et statut » the client alone answers (D2 PAR-24 · États, 1). */
function ClientOnly({ title, meta, locale }: { title: string; meta: string; locale: Locale }) {
  return (
    <li className="iv-req">
      <span className="iv-req__icon">
        <Icon name="lock" />
      </span>
      <div>
        <p className="iv-req__title">{title}</p>
        <p className="iv-req__meta">
          <Badge tone="info">{t('partner.file.step.tax.meta', locale)}</Badge> {meta}
        </p>
      </div>
    </li>
  )
}

/**
 * Step 4 « Résidence fiscale et statut » (D2 PAR-24 · États, state 1): the country and the tax
 * number, « Saisi par vous, à confirmer par le client »; what only the client may answer is
 * shown, not filled.
 */
export function TaxStep({
  initial,
  countries,
  ...props
}: StepProps & { initial: TaxValues; countries: ComboEntry[] }) {
  const { female, locale } = props
  const { current, shell } = useFileStep(props.action, props.hidden, [])
  const [country, setCountry] = useState(initial.taxCountry)
  const err = (field: string) => fieldError(current, field, locale)
  return (
    <FileShell {...props} title={t('partner.file.step.tax', locale)} state={shell}>
      <section
        className="iv-vstack par-file__section"
        aria-label={t('partner.file.step.tax', locale)}
      >
        <FieldGrid>
          <Combobox
            label={t('partner.file.tx.country', locale)}
            entries={countries}
            first={['FR']}
            value={country}
            onChange={setCountry}
            name="taxCountry"
            help={<Mark icon="edit" text={t('partner.file.mark.to_confirm', locale)} />}
            error={err('taxCountry')}
            locale={locale}
          />
          <TextField
            label={t('partner.file.tx.tin', locale)}
            name="tin"
            inputMode={country === 'FR' ? 'numeric' : undefined}
            defaultValue={initial.tin}
            help={country === 'FR' ? t('partner.file.tx.tin.fr', locale) : undefined}
            error={err('tin')}
            locale={locale}
          />
        </FieldGrid>
        <ul className="iv-reqs iv-flat">
          <ClientOnly
            title={t('partner.file.tx.us', locale)}
            meta={t('partner.file.tx.client_only', locale)}
            locale={locale}
          />
          <ClientOnly
            title={g('partner.file.tx.pep', female, locale)}
            meta={t('partner.file.tx.client_only', locale)}
            locale={locale}
          />
          <ClientOnly
            title={t('partner.file.tx.certification', locale)}
            meta={t('partner.file.tx.certification.meta', locale)}
            locale={locale}
          />
        </ul>
      </section>
    </FileShell>
  )
}

/**
 * Step 6 « Vérification et envoi » (D2 PAR-24 · États, states 2 and 3): what the file holds,
 * what the client receives, « Envoyer au client »; once sent, the outcome.
 */
export function SendStep({
  action,
  summary,
  points,
  adviser,
  adviserId,
  ...props
}: Omit<StepProps, 'action'> & {
  action: (state: SendState, form: FormData) => Promise<SendState>
  summary: { label: string; value: ReactNode }[]
  /** The adviser signed in, named in the statement's line of the summary. */
  adviser: string
  /** Their user id, under which step 1 kept the statement. */
  adviserId: string
  /** What `core` reads still open in each block (partner PRD PAR-24, rule 3). */
  points: StepPoints[]
}) {
  const { female, locale, name } = props
  const [sent, submit, busy] = useActionState(action, null)
  const form = useRef<HTMLFormElement | null>(null)
  const fileId = props.hidden.fileId ?? ''
  // Step 1's statement and note, kept in this tab until they go with the file (PR #256).
  const [statement, setStatement] = useState<MetStatement | null>(null)
  useEffect(() => setStatement(readStatement(fileId, adviserId)), [fileId, adviserId])
  useEffect(() => {
    if (sent?.sent) clearStatement(fileId, adviserId)
  }, [sent, fileId, adviserId])
  const met = statement ? meetingDay(statement) : null
  const metInvalid = (met && 'error' in met) || Boolean(sent?.fields?.metInPersonOn)
  const rows = [...summary]
  if (statement?.stated && met && 'iso' in met) {
    rows.splice(Math.min(2, rows.length), 0, {
      label: t('partner.file.sum.met', locale),
      value: fill(t('partner.file.sum.met.value', locale), {
        date: statement.on,
        adviser,
      }),
    })
  }
  if (sent?.sent) {
    return (
      <div className="par-file-sent">
        <Outcome state="resolved" title={fill(t('partner.file.sent.title', locale), { name })}>
          {g('partner.file.sent.body', female, locale)}
        </Outcome>
      </div>
    )
  }
  const state: ShellState = {
    current: sent?.error ? { error: sent.error } : null,
    go: (form) => {
      // A statement whose day cannot be is held: sending without it would drop it unsaid.
      if (met && 'error' in met) return
      const data = new FormData(form)
      if (met && 'iso' in met) data.set('metInPersonOn', met.iso)
      if (statement?.note.trim()) data.set('note', statement.note.trim())
      data.set('locale', locale)
      startTransition(() => submit(data))
    },
    busy,
    // Nothing is typed on this step: nothing to save as one types.
    save: null,
    edited: () => {},
    form,
  }
  return (
    <FileShell
      {...props}
      title={t('partner.file.step.send', locale)}
      state={state}
      send={t('partner.file.send', locale)}
    >
      {metInvalid && (
        <StatusBanner tone="warning" wide>
          {t('partner.file.send.met_invalid', locale)}
        </StatusBanner>
      )}
      {sent?.fields?.note && (
        <StatusBanner tone="warning" wide>
          {t('partner.file.send.note_invalid', locale)}
        </StatusBanner>
      )}
      <CheckPoints
        level={2}
        title={t('partner.file.points.title', locale)}
        summary={
          points.length === 0
            ? t('partner.file.points.done', locale)
            : points.length === 1
              ? t('partner.file.points.one', locale)
              : fill(t('partner.file.points.many', locale), { count: String(points.length) })
        }
        points={points.map((point) => ({
          id: point.step,
          title: t(`partner.file.step.${point.step}`, locale),
          compare: (
            <ul className="par-file__list">
              {point.lines.map((line) => (
                <li key={line.text}>{line.text}</li>
              ))}
            </ul>
          ),
          actions: point.fixable ? (
            <ButtonLink
              href={stepHref(props.hidden.holderId ?? '', point.step)}
              variant="secondary"
              size="sm"
              as={NextLink}
            >
              {t('partner.file.points.fix', locale)}
            </ButtonLink>
          ) : (
            <span className="iv-t-footnote iv-muted">
              {t('partner.file.points.client', locale)}
            </span>
          ),
        }))}
        locale={locale}
      />
      <div className="iv-confirm">
        <KeyValue items={rows.map((s) => ({ label: s.label, value: s.value, key: s.label }))} />
      </div>
      <Note icon="mail">{g('partner.file.send.note', female, locale)}</Note>
    </FileShell>
  )
}
