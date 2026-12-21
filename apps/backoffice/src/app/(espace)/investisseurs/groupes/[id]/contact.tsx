'use client'

import type { Locale } from '@1vest/i18n'
import { Dialog, Icon, StatusBanner, TextField } from '@1vest/ui'
import { type FormEvent, Fragment, useState } from 'react'
import { formatsOf } from '../../../../../lib/formats'
// The pure rules, not `lib/groups`, whose reads hold the portal's server code.
import {
  CONTACT_FIELDS,
  type ContactField,
  type ContactRefusal,
  contactChanges,
} from '../../../../../lib/group-rules'
import type { ContactValues } from '../../../../../lib/groups'
import { resetContact, saveContact } from './actions'

const entryOf = (values: ContactValues | null): Record<ContactField, string> => ({
  name: values?.name ?? '',
  position: values?.position ?? '',
  email: values?.email ?? '',
  phone: values?.phone ?? '',
})

const LABEL: Record<ContactField, string> = {
  name: 'bo.grp.sf.contact.name',
  position: 'bo.grp.sf.contact.position',
  email: 'bo.grp.sf.contact.email',
  phone: 'bo.grp.sf.contact.phone',
}

/**
 * « Contact 1vest » for who may correct it (D3 v226 `BO-32-groupe-etats` 3 and 5: sales,
 * middle office, administrators; v240 `BO-32-contact-etats`): the contact the client's card
 * names, its four fields and « Enregistrer »; an empty form says the card is not shown, a filled
 * one where its values come from. Under a field the correction changed, the account's value;
 * under « Fonction », that Salesforce does not give it. A correction over an account can be
 * dropped: « Reprendre les valeurs de Salesforce », after « Enregistrer », asks first and lists
 * what changes. While it saves, the fields are read only and the other button off.
 */
export function ContactForm({
  groupId,
  contact,
  fromSalesforce,
  origin,
  hasAccount,
  locale,
}: {
  groupId: string
  contact: ContactValues | null
  /** The group has a Salesforce account: « Fonction » says it is typed here. */
  hasAccount: boolean
  /** The account owner's values, beside a correction; null without one. */
  fromSalesforce: ContactValues | null
  /** The line that says where the values come from; null for an empty form. */
  origin: string | null
  locale: Locale
}) {
  const { say } = formatsOf(locale)
  const [entry, setEntry] = useState(() => entryOf(contact))
  const [refusal, setRefusal] = useState<ContactRefusal | null>(null)
  const [busy, setBusy] = useState(false)
  const [asking, setAsking] = useState(false)
  const set = (field: ContactField) => (value: string) => {
    setEntry((now) => ({ ...now, [field]: value }))
    // A field typed again loses its refusal; the others keep theirs.
    setRefusal((now) =>
      now?.fields[field] ? { ...now, fields: { ...now.fields, [field]: undefined } } : now,
    )
  }
  // v240 1: under a field the correction changed, its value in Salesforce.
  const helpOf = (field: ContactField): string | undefined => {
    if (field === 'position') return hasAccount ? say('bo.grp.sf.contact.help.position') : undefined
    if (!fromSalesforce || !contact) return undefined
    const account = fromSalesforce[field]?.trim() || null
    if ((contact[field]?.trim() || null) === account) return undefined
    return account
      ? say('bo.grp.sf.contact.help.corrected', { value: account })
      : field === 'phone'
        ? say('bo.grp.sf.contact.help.corrected.nophone')
        : undefined
  }
  const save = async (event: FormEvent) => {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    setRefusal(null)
    const refused = await saveContact(groupId, entry).catch(
      () => ({ fields: {}, failed: true }) as ContactRefusal,
    )
    // A redirect leaves for the tab with its toast; a refusal comes back under its field.
    if (refused) setRefusal(refused)
    setBusy(false)
  }
  return (
    <>
      <form className="iv-box" id="contact" onSubmit={save} noValidate>
        <div className="iv-box__head">
          <h2 className="iv-box__title">{say('bo.grp.sf.contact')}</h2>
        </div>
        {refusal?.failed && (
          <StatusBanner tone="error" locale={locale}>
            {say('bo.grp.sf.contact.error.failed')}
          </StatusBanner>
        )}
        <div className="bo-stack">
          {CONTACT_FIELDS.map((field) => {
            const error = refusal?.fields[field]
            return (
              <TextField
                key={field}
                label={say(LABEL[field])}
                name={field}
                type={field === 'email' ? 'email' : field === 'phone' ? 'tel' : 'text'}
                autoComplete="off"
                value={entry[field]}
                onChange={(event) => set(field)(event.target.value)}
                error={error ? say(`bo.grp.sf.contact.error.${error}`) : undefined}
                help={helpOf(field)}
                readOnly={busy}
                maxLength={field === 'email' ? 254 : field === 'phone' ? 30 : 120}
                locale={locale}
              />
            )
          })}
          <p className="iv-note">
            <Icon name="info" />
            <span>{origin ?? say('bo.grp.sf.contact.none')}</span>
          </p>
        </div>
        <div className="iv-box__foot">
          <button
            type="submit"
            className="iv-button iv-button--primary"
            aria-disabled={busy || undefined}
            aria-busy={busy || undefined}
          >
            {busy ? (
              <>
                <span className="iv-spinner iv-spinner--sm" aria-hidden="true" />
                <span className="iv-sr">{say('bo.grp.sf.contact.saving')}</span>
              </>
            ) : (
              say('bo.grp.sf.contact.save')
            )}
          </button>
          {fromSalesforce && (
            <button
              type="button"
              className="iv-button iv-button--secondary"
              disabled={busy}
              onClick={() => setAsking(true)}
            >
              {say('bo.grp.sf.contact.reset')}
            </button>
          )}
        </div>
      </form>
      {asking && contact && fromSalesforce && (
        <ResetDialog
          groupId={groupId}
          corrected={contact}
          account={fromSalesforce}
          onClose={() => setAsking(false)}
          locale={locale}
        />
      )}
    </>
  )
}

/**
 * « Reprendre les valeurs de Salesforce ? » (v226 3, v240 6): what changes, field by field, and
 * what the client's card then shows without a position or a phone.
 */
function ResetDialog({
  groupId,
  corrected,
  account,
  onClose,
  locale,
}: {
  groupId: string
  corrected: ContactValues
  account: ContactValues
  onClose: () => void
  locale: Locale
}) {
  const { say } = formatsOf(locale)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const changes = contactChanges(entryOf(corrected), entryOf(account))
  const emptied = (field: ContactField) =>
    changes.some((c) => c.field === field && c.after === null)
  const note =
    emptied('position') && emptied('phone')
      ? 'bo.grp.sf.reset.noboth'
      : emptied('position')
        ? 'bo.grp.sf.reset.noposition'
        : emptied('phone')
          ? 'bo.grp.sf.reset.nophone'
          : null
  const go = async () => {
    if (busy) return
    setBusy(true)
    setFailed(false)
    const answer = await resetContact(groupId).catch(() => ({ failed: true }) as const)
    if (answer) {
      setFailed(true)
      setBusy(false)
    }
  }
  return (
    <Dialog
      open
      phoneSheet
      onClose={onClose}
      title={say('bo.grp.sf.reset.title')}
      locale={locale}
      actions={
        <>
          <button type="button" className="iv-button iv-button--tertiary" onClick={onClose}>
            {say('bo.grp.sf.reset.cancel')}
          </button>
          <button
            type="button"
            className="iv-button iv-button--primary"
            aria-disabled={busy || undefined}
            aria-busy={busy || undefined}
            onClick={() => void go()}
          >
            {busy ? (
              <>
                <span className="iv-spinner iv-spinner--sm" aria-hidden="true" />
                <span className="iv-sr">{say('bo.grp.sf.reset.busy')}</span>
              </>
            ) : (
              say('bo.grp.sf.reset.go')
            )}
          </button>
        </>
      }
    >
      {failed && (
        <StatusBanner tone="error" locale={locale}>
          {say('bo.grp.sf.reset.failed')}
        </StatusBanner>
      )}
      <p>{say('bo.grp.sf.reset.text')}</p>
      <dl className="iv-kv iv-kv--stacked">
        {changes.map((c) => (
          <Fragment key={c.field}>
            <dt>{say(LABEL[c.field])}</dt>
            <dd>
              {c.after === null
                ? say('bo.grp.sf.reset.becomes.empty', { before: c.before ?? '' })
                : c.before === null
                  ? say('bo.grp.sf.reset.becomes.from.empty', { after: c.after })
                  : say('bo.grp.sf.reset.becomes', { before: c.before, after: c.after })}
            </dd>
          </Fragment>
        ))}
      </dl>
      {note && <p className="bo-sub">{say(note)}</p>}
    </Dialog>
  )
}
