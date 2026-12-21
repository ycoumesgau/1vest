'use client'

import { type Locale, type MessageKey, t } from '@1vest/i18n'
import { DocumentShelf } from '@1vest/portal/documents'
import {
  Badge,
  Button,
  Check,
  Dialog,
  DocumentOpener,
  DocumentRow,
  FieldGrid,
  fieldGridWide,
  fill,
  JourneyShell,
  type JourneyStep,
  KeyValue,
  List,
  Note,
  OtpField,
  PageColumns,
  Select,
  TextField,
} from '@1vest/ui'
import { useRouter } from 'next/navigation'
import { type ReactNode, useContext, useState } from 'react'
import { ASSOCIATIONS, REGISTRATION } from './registration'

type Step = 1 | 2 | 3
type Values = {
  siren: string
  status: string
  orias: string
  association: string
  phone: string
  website: string
  first: string
  last: string
  email: string
  headPhone: string
  emailCode: string
  accepted: boolean
  signCode: string
}
type Errors = Partial<Record<keyof Values, string>>

/** The one regulated status PAR-03 offers (D2 v172): a key, its label in each language. */
const STATUS = 'cif'

/** « h•••••@corvelle-patrimoine.example » (D1 INV-02). */
const masked = (email: string) => {
  const [local = '', domain = ''] = email.split('@')
  return `${local.slice(0, 1)}•••••@${domain}`
}

/**
 * PAR-03 « Inscription du cabinet » (D2 v172, board `PAR-03`): three steps, the firm, its head,
 * the agreement, then the demonstration's notice (state 4). Nothing is saved or sent (PRD
 * partner, section 8, « Montré mais pas exécuté »): the steps live in this page only, no code
 * is sent and any six digits pass. The firm is the board's, fictitious; its registry values are
 * read-only.
 */
export function JoinJourney({
  locale,
  start = 1,
  year,
}: {
  locale: Locale
  /** The step to open (`?etape=`), for a link back to it. */
  start?: Step
  /** The model's year, in Paris: « modèle 2026 ». */
  year: number
}) {
  const router = useRouter()
  const say = (key: MessageKey, values: Record<string, string | number> = {}) =>
    fill(t(key, locale), Object.fromEntries(Object.entries(values).map(([k, v]) => [k, `${v}`])))
  const [step, setStep] = useState<Step>(start)
  const [done, setDone] = useState(false)
  const [errors, setErrors] = useState<Errors>({})
  const [v, setValues] = useState<Values>({
    siren: REGISTRATION.siren,
    status: STATUS,
    orias: REGISTRATION.orias,
    association: '',
    phone: REGISTRATION.phone,
    website: REGISTRATION.website,
    first: REGISTRATION.head.first,
    last: REGISTRATION.head.last,
    email: REGISTRATION.head.email,
    headPhone: REGISTRATION.head.phone,
    emailCode: '',
    accepted: false,
    signCode: '',
  })
  const set =
    <K extends keyof Values>(key: K) =>
    (value: Values[K]) => {
      setValues((now) => ({ ...now, [key]: value }))
      setErrors((now) => ({ ...now, [key]: undefined }))
    }
  const text = (key: keyof Values) => ({
    value: v[key] as string,
    onChange: (event: { target: { value: string } }) => set(key)(event.target.value),
    error: errors[key],
  })

  /** What the step still lacks, by field; none moves on. */
  const check = (at: Step): Errors => {
    const e: Errors = {}
    const required = say('partner.join.error.required')
    if (at === 1) {
      if (v.siren.replace(/\s/g, '').length !== 9 || /\D/.test(v.siren.replace(/\s/g, '')))
        e.siren = say('partner.join.error.siren')
      if (!v.orias.trim()) e.orias = required
      if (!v.association) e.association = required
      if (!v.phone.trim()) e.phone = required
    }
    if (at === 2) {
      if (!v.first.trim()) e.first = required
      if (!v.last.trim()) e.last = required
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.email.trim()))
        e.email = say('partner.join.error.email')
      if (!v.headPhone.trim()) e.headPhone = required
      if (v.emailCode.length !== 6) e.emailCode = say('partner.join.error.code')
    }
    if (at === 3) {
      if (!v.accepted) e.accepted = say('partner.join.error.accept')
      if (v.signCode.length !== 6) e.signCode = say('partner.join.error.code')
    }
    return e
  }
  const go = (to: Step) => {
    setErrors({})
    setStep(to)
    window.scrollTo(0, 0)
    document.getElementById('contenu')?.focus()
  }
  const next = () => {
    const e = check(step)
    setErrors(e)
    if (Object.keys(e).length > 0) {
      // The first field in error takes the focus.
      requestAnimationFrame(() =>
        document
          .querySelector<HTMLElement>(
            '.iv-field--error input, .iv-field--error [role="combobox"], .iv-check input[aria-invalid="true"]',
          )
          ?.focus(),
      )
      return
    }
    if (step === 3) setDone(true)
    else go((step + 1) as Step)
  }

  const labels = [
    say('partner.join.step.firm'),
    say('partner.join.step.head'),
    say('partner.join.step.agreement'),
  ]
  const steps: JourneyStep[] = labels.map((label, i) => ({
    label,
    state: i + 1 < step ? 'done' : i + 1 === step ? 'current' : 'todo',
  }))
  const firm = REGISTRATION.name
  const name = `${v.first.trim()} ${v.last.trim()}`.trim()
  const box = (title: string, children: ReactNode, badge?: ReactNode) => (
    <section className="iv-box">
      <div className="iv-box__head">
        <h2 className="iv-box__title">{title}</h2>
        {badge}
      </div>
      {children}
    </section>
  )
  const after = box(
    say('partner.join.next'),
    <ol className="iv-t-footnote par-join__next">
      <li>{say('partner.join.next.1')}</li>
      <li>{say('partner.join.next.2')}</li>
      <li>{say('partner.join.next.3')}</li>
    </ol>,
  )

  const firmStep = (
    <PageColumns
      sideWidth="320px"
      main={
        <div className="iv-vstack par-join__main">
          {box(
            say('partner.firm.identity'),
            <FieldGrid>
              <TextField
                label={say('partner.firm.siren')}
                help={say('partner.join.siren.help')}
                inputMode="numeric"
                autoComplete="off"
                {...text('siren')}
                locale={locale}
              />
              <TextField
                label={say('partner.firm.legal_name')}
                value={firm}
                readOnly
                help={say('partner.firm.identity.badge')}
                locale={locale}
              />
              <TextField
                className={fieldGridWide}
                label={say('partner.join.seat')}
                value={say('partner.join.seat.value', { address: REGISTRATION.address })}
                readOnly
                help={say('partner.join.seat.registry')}
                locale={locale}
              />
            </FieldGrid>,
            <Badge tone="plain">{say('partner.firm.identity.badge')}</Badge>,
          )}
          {box(
            say('partner.firm.regulatory'),
            <>
              <FieldGrid>
                <Select
                  label={say('partner.firm.regulatory.status')}
                  options={[{ value: STATUS, label: say('partner.attest.printed.status.value') }]}
                  value={v.status}
                  onChange={(event) => set('status')(event.target.value)}
                  locale={locale}
                />
                <TextField
                  label={say('partner.firm.regulatory.number')}
                  help={say('partner.join.orias.help')}
                  {...text('orias')}
                  locale={locale}
                />
                <Select
                  label={say('partner.firm.regulatory.association')}
                  placeholder={say('partner.join.association.placeholder')}
                  help={say('partner.join.association.help')}
                  options={ASSOCIATIONS.map((a) => ({ value: a, label: a }))}
                  value={v.association}
                  onChange={(event) => set('association')(event.target.value)}
                  error={errors.association}
                  locale={locale}
                />
              </FieldGrid>
              <p className="iv-t-footnote iv-muted par-join__after">
                {say('partner.join.regulatory.note')}
              </p>
            </>,
          )}
          {box(
            say('partner.firm.contact'),
            <FieldGrid>
              <TextField
                label={say('partner.firm.contact.phone')}
                type="tel"
                autoComplete="tel"
                {...text('phone')}
                locale={locale}
              />
              <TextField
                label={say('partner.firm.contact.website')}
                optional
                type="url"
                autoComplete="url"
                {...text('website')}
                locale={locale}
              />
            </FieldGrid>,
          )}
        </div>
      }
      side={after}
    />
  )

  const codeHelp = (onAgain: () => void) => {
    const [before, rest] = t('partner.join.code.sent', locale).split('{{email}}')
    return (
      <>
        {before}
        <span className="iv-nowrap">{masked(v.email.trim())}</span>
        {rest}{' '}
        <button type="button" className="iv-link iv-portal-linkbutton" onClick={onAgain}>
          {say('partner.join.code.again')}
        </button>
      </>
    )
  }

  const headStep = (
    <PageColumns
      sideWidth="320px"
      main={
        <div className="iv-vstack par-join__main">
          {box(
            say('partner.join.head'),
            <FieldGrid>
              <TextField
                label={say('partner.join.head.first')}
                autoComplete="given-name"
                {...text('first')}
                locale={locale}
              />
              <TextField
                label={say('partner.join.head.last')}
                autoComplete="family-name"
                {...text('last')}
                locale={locale}
              />
              <TextField
                className={fieldGridWide}
                label={say('partner.join.head.email')}
                help={say('partner.join.head.email.help')}
                type="email"
                autoComplete="email"
                {...text('email')}
                locale={locale}
              />
              <TextField
                label={say('partner.join.head.phone')}
                type="tel"
                autoComplete="tel"
                {...text('headPhone')}
                locale={locale}
              />
            </FieldGrid>,
          )}
          {box(
            say('partner.join.verify'),
            <OtpField
              label={say('partner.join.code')}
              value={v.emailCode}
              onChange={set('emailCode')}
              help={codeHelp(() => set('emailCode')(''))}
              error={errors.emailCode}
              locale={locale}
            />,
          )}
        </div>
      }
      side={after}
    />
  )

  const agreementStep = (
    <PageColumns
      sideWidth="320px"
      main={
        <div className="iv-vstack par-join__main">
          {box(
            say('partner.join.agreement'),
            <>
              <List>
                <DocumentShelf
                  documents={[
                    {
                      href: '/inscription/convention',
                      title: say('partner.join.agreement.doc', { year }),
                      meta: say('partner.join.agreement.meta'),
                      made: true,
                    },
                  ]}
                  locale={locale}
                >
                  <AgreementModel
                    title={say('partner.join.agreement.doc', { year })}
                    meta={say('partner.join.agreement.meta')}
                    locale={locale}
                  />
                </DocumentShelf>
              </List>
              <KeyValue
                className="par-join__terms"
                items={[
                  {
                    label: say('partner.join.agreement.signatory'),
                    value: say('partner.join.agreement.signatory.value', { name, firm }),
                  },
                  {
                    label: say('partner.join.agreement.term'),
                    value: say('partner.join.agreement.term.value'),
                  },
                  {
                    label: say('partner.join.agreement.funds'),
                    value: say('partner.join.agreement.funds.value'),
                  },
                  {
                    label: say('partner.join.agreement.rates'),
                    value: say('partner.join.agreement.rates.value'),
                  },
                ]}
              />
            </>,
          )}
          {box(
            say('partner.join.signature'),
            <div className="iv-vstack par-join__sign">
              <div className={errors.accepted ? 'iv-field iv-field--error' : 'iv-field'}>
                <Check
                  label={say('partner.join.accept', { firm })}
                  checked={v.accepted}
                  onChange={(event) => set('accepted')(event.target.checked)}
                  aria-invalid={errors.accepted ? true : undefined}
                  aria-describedby={errors.accepted ? 'par-join-accept-error' : undefined}
                />
                {errors.accepted && (
                  <p className="iv-field__error" id="par-join-accept-error">
                    {errors.accepted}
                  </p>
                )}
              </div>
              <OtpField
                label={say('partner.join.code')}
                value={v.signCode}
                onChange={set('signCode')}
                help={codeHelp(() => set('signCode')(''))}
                error={errors.signCode}
                locale={locale}
              />
            </div>,
          )}
        </div>
      }
      side={box(
        say('partner.join.summary'),
        <>
          <KeyValue
            stacked
            items={[
              { label: say('partner.join.summary.name'), value: firm },
              {
                label: say('partner.join.summary.siren'),
                value: say('partner.join.summary.siren.value', { siren: v.siren.trim() }),
              },
              {
                label: say('partner.join.summary.status'),
                value: say('partner.join.summary.status.value', { orias: v.orias.trim() }),
              },
              { label: say('partner.join.summary.head'), value: name },
            ]}
          />
          <p className="iv-t-footnote par-join__after">
            <button type="button" className="iv-link iv-portal-linkbutton" onClick={() => go(1)}>
              {say('partner.join.summary.edit')}
            </button>
          </p>
        </>,
      )}
    />
  )

  return (
    <>
      <JourneyShell
        railTitle={say('partner.join.title')}
        railLabel={say('partner.join.rail')}
        steps={steps}
        heading="h1"
        title={labels[step - 1]}
        fields={step === 3 ? undefined : 'required'}
        later={
          step === 1
            ? { label: say('partner.join.cancel'), onClick: () => router.push('/connexion') }
            : { label: say('partner.join.back'), onClick: () => go((step - 1) as Step) }
        }
        next={{
          label: say(step === 3 ? 'partner.join.sign' : 'partner.join.continue'),
          onClick: next,
        }}
        locale={locale}
      >
        <div className="iv-vstack par-join__body">
          <Note>{say('partner.join.demo')}</Note>
          {step === 1 ? firmStep : step === 2 ? headStep : agreementStep}
        </div>
      </JourneyShell>
      <Dialog
        open={done}
        onClose={() => setDone(false)}
        title={say('partner.join.demo.title')}
        wide
        stack
        actions={
          <>
            <Button variant="secondary" onClick={() => router.push('/connexion')}>
              {say('partner.join.demo.close')}
            </Button>
            <a className="iv-button iv-button--primary" href="/connexion#profils-demo">
              {say('partner.join.demo.choose')}
            </a>
          </>
        }
        locale={locale}
      >
        <p>{say('partner.join.demo.saved')}</p>
        <p>{say('partner.join.demo.profiles')}</p>
        <p className="iv-t-footnote iv-muted">{say('partner.join.demo.contact')}</p>
      </Dialog>
    </>
  )
}

/**
 * PAR-03 step 3's model agreement (D2 v174): « Aperçu » opens it in the viewer (D2 v213
 * PAR-visionneuse), never in a tab.
 */
function AgreementModel({ title, meta, locale }: { title: string; meta: string; locale: Locale }) {
  const shelf = useContext(DocumentOpener)
  return (
    <DocumentRow
      title={title}
      type="PDF"
      meta={meta}
      onPreview={() => shelf?.open('/inscription/convention')}
      locale={locale}
    />
  )
}
