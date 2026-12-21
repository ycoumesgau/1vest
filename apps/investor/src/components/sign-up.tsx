'use client'

import { type Locale, t } from '@1vest/i18n'
import {
  Check,
  FieldGrid,
  FieldsNote,
  Link,
  PhoneField,
  phoneMessage,
  phoneProblem,
  phoneValueOf,
  SignIn,
  StatusBanner,
  TextField,
} from '@1vest/ui'
import NextLink from 'next/link'
import { useActionState, useId } from 'react'
import type { SignUpState } from '../lib/sign-up'

/**
 * INV-05's card (D1 v182 `CreationCompte`, `CreationCompteRefus`): the demonstration notice under
 * the lead, the four details and the consent; a refusal keeps every field as typed.
 */
export function SignUpForm({
  action,
  locale,
}: {
  action: (state: SignUpState, data: FormData) => Promise<SignUpState>
  locale: Locale
}) {
  const [state, submit, pending] = useActionState(action, { values: {}, errors: {} })
  const consentError = useId()
  const say = (key: Parameters<typeof t>[0]) => t(key, locale)
  const error = (field: keyof SignUpState['errors']) => {
    const key = state.errors[field]
    return key ? say(key) : undefined
  }
  const v = state.values
  // The phone's refusal says why for the country the number names, as the field does on leaving.
  const phoneFault = () => {
    if (!state.errors.phone) return undefined
    const shown = phoneValueOf(v.phone ?? '', undefined, locale)
    return phoneMessage(phoneProblem(shown) ?? 'invalid', shown.country, locale)
  }
  return (
    <SignIn
      title={say('inv.signup.title')}
      mark={null}
      action={submit}
      busy={pending}
      links={
        <>
          <Link alone className="iv-t-footnote" href="/connexion">
            {say('inv.signup.have')}
          </Link>
          <Link alone className="iv-t-footnote" href="/aide-connexion">
            {say('portal.signin.help')}
          </Link>
        </>
      }
      locale={locale}
    >
      {state.banner === 'daily' && (
        <StatusBanner tone="error" title={say('inv.signup.refused.title')}>
          {say('inv.signup.refused.before')}
          <NextLink className="iv-nowrap" href="/connexion#profils-demo">
            {say('inv.signup.refused.link')}
          </NextLink>
          {say('inv.signup.refused.after')}
        </StatusBanner>
      )}
      {state.banner === 'codes' && (
        <StatusBanner tone="warning" title={say('inv.signup.codes.title')}>
          {say('inv.signup.codes')}
        </StatusBanner>
      )}
      {state.banner === 'unavailable' && (
        <StatusBanner tone="warning">{say('portal.signin.error.unavailable')}</StatusBanner>
      )}
      <p className="iv-t-subhead iv-muted">{say('inv.signup.lead')}</p>
      <StatusBanner title={say('inv.signup.demo.title')}>{say('inv.signup.demo')}</StatusBanner>
      <FieldsNote locale={locale} />
      <TextField
        label={say('inv.signup.email')}
        name="email"
        type="email"
        autoComplete="email"
        defaultValue={v.email}
        help={say('ui.mail.security')}
        error={error('email')}
        locale={locale}
      />
      <FieldGrid>
        <TextField
          label={say('inv.signup.first')}
          name="firstNames"
          autoComplete="given-name"
          defaultValue={v.firstNames}
          error={error('firstNames')}
          locale={locale}
        />
        <TextField
          label={say('inv.signup.last')}
          name="lastName"
          autoComplete="family-name"
          defaultValue={v.lastName}
          error={error('lastName')}
          locale={locale}
        />
      </FieldGrid>
      <PhoneField
        label={say('inv.signup.phone')}
        name="phone"
        defaultValue={v.phone}
        error={phoneFault()}
        locale={locale}
      />
      <div className={error('consent') ? 'iv-field iv-field--error' : undefined}>
        <Check
          name="consent"
          defaultChecked={v.consent}
          aria-invalid={error('consent') ? true : undefined}
          aria-describedby={error('consent') ? consentError : undefined}
          label={
            <>
              {say('inv.signup.consent.before')}
              <NextLink className="iv-link" href="/mentions-legales">
                {say('inv.signup.consent.terms')}
              </NextLink>
              {say('inv.signup.consent.between')}
              <NextLink className="iv-link" href="/donnees-personnelles">
                {say('inv.signup.consent.privacy')}
              </NextLink>
              {say('inv.signup.consent.after')}
            </>
          }
        />
        {error('consent') && (
          <p className="iv-field__error" id={consentError}>
            {error('consent')}
          </p>
        )}
      </div>
      <button
        className="iv-button iv-button--primary iv-button--block"
        type="submit"
        aria-disabled={pending || undefined}
      >
        {say('inv.signup.submit')}
      </button>
    </SignIn>
  )
}
