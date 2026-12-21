'use client'

import type { Locale } from '@1vest/i18n'
import {
  RadioCard,
  RadioCards,
  SegmentedControl,
  Select,
  StatusBanner,
  TextArea,
  TextField,
} from '@1vest/ui'
import Link from 'next/link'
import { useActionState, useEffect, useRef, useState } from 'react'
import { formatsOf } from '../../../../lib/formats'
import type { LpInvitations } from '../../../../lib/lp-invitations'
import { usePhone } from '../../documents/depot/cancel'
import { invite } from './actions'

/** What « Inviter » of an « À inviter » row fills in (D3 v226 frame 6): group, fund and amount. */
export type Prefill = {
  subscriptionId: string
  groupId: string
  fundId: string
  amount: string
}

/** « Comparaison sans casse ni accents » [P], as `core` compares a new group's name. */
const keyOf = (name: string) =>
  name
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()

/** The fields in the order of the form: the first refused one takes the focus. */
const ORDER = [
  'clientGroupId',
  'newGroupName',
  'fundId',
  'amount',
  'contact',
  'contact.name',
  'contact.email',
  'contact.position',
  'message',
] as const

/**
 * BO-23 « Inviter un investisseur institutionnel » (D3 v152 `BO-23-nouvelle`, v226 frames 2 to 4,
 * `-390` frame 1): the group, existing or new, the open institutional fund, the amount, the
 * contact, one of the group's people or a new one, and the message. Each refusal under its field,
 * the focus on the first.
 */
export function InviteForm({
  read,
  prefill,
  locale,
}: {
  read: Pick<LpInvitations, 'groups' | 'funds'>
  prefill: Prefill | null
  locale: Locale
}) {
  const w = formatsOf(locale)
  const { say } = w
  const phone = usePhone()
  const [mode, setMode] = useState<'existing' | 'new'>('existing')
  const [groupId, setGroup] = useState(prefill?.groupId ?? '')
  const [newName, setNewName] = useState('')
  const [fundId, setFund] = useState(prefill?.fundId ?? '')
  const [amount, setAmount] = useState(prefill?.amount ?? '')
  const [contact, setContact] = useState('')
  const [person, setPerson] = useState({ name: '', email: '', position: '' })
  // A person of the group whose position no invitation gave: asked under the cards, as for a new one.
  const [position, setPosition] = useState('')
  const [message, setMessage] = useState(say('bo.lpi.message.template'))
  const [sent, act, sending] = useActionState(invite, null)
  const form = useRef<HTMLFormElement>(null)
  const group = read.groups.find((g) => g.id === groupId)
  const contacts = mode === 'existing' ? (group?.contacts ?? []) : []
  const chosen = contacts[Number(contact)]
  const isNewContact = mode === 'new' || contact === 'new'
  const noFund = read.funds.length === 0
  // « Inviter » of a row sends on its subscription while its group and fund stay those of the row.
  const onRow =
    prefill && mode === 'existing' && groupId === prefill.groupId && fundId === prefill.fundId
  const fields = sent?.fields ?? {}
  useEffect(() => {
    if (!sent?.fields) return
    const first = ORDER.find((k) => sent.fields?.[k])
    // A refused field of a person chosen among the group's has no field of its own: their cards.
    const at =
      form.current?.querySelector<HTMLElement>(`[data-field="${first}"]`) ??
      form.current?.querySelector<HTMLElement>('[data-field="contact"]')
    at?.querySelector<HTMLElement>('input, textarea, [role="combobox"], button')?.focus()
  }, [sent])
  const error = (key: string) => {
    const code = fields[key]
    if (!code) return undefined
    if (key === 'newGroupName' && code === 'taken') {
      const same = read.groups.find((g) => keyOf(g.name) === keyOf(newName))
      return say('bo.lpi.error.newGroupName.taken', { name: same?.name ?? newName.trim() })
    }
    return say(`bo.lpi.error.${key}.${code}`) || say('bo.lpi.error.field')
  }
  const formError =
    sent?.error ??
    (fields.subscriptionId ? 'not_to_invite' : null) ??
    (Object.keys(fields).some((k) => !(ORDER as readonly string[]).includes(k)) ? 'failed' : null)
  const message$ = (
    <div data-field="message">
      <TextArea
        name="message"
        label={say('bo.lpi.message')}
        optional
        rows={5}
        value={message}
        onChange={setMessage}
        help={say('bo.lpi.message.help')}
        error={error('message')}
        locale={locale}
      />
    </div>
  )
  return (
    <form ref={form} action={act} className="iv-box" aria-labelledby="bo23-titre" noValidate>
      <div className="iv-box__head">
        <h2 className="iv-box__title" id="bo23-titre" data-page-title="">
          {say('bo.lpi.title')}
        </h2>
      </div>
      <input type="hidden" name="groupMode" value={mode} />
      {onRow && <input type="hidden" name="subscriptionId" value={prefill.subscriptionId} />}
      <div className="bo-stack bo-stack--lg">
        <div className="bo-stack">
          <SegmentedControl
            className="bo-start"
            label={say('bo.lpi.group')}
            value={mode}
            onChange={setMode}
            options={[
              { value: 'existing', label: say('bo.lpi.group.existing') },
              { value: 'new', label: say('bo.lpi.group.new') },
            ]}
          />
          {mode === 'existing' ? (
            <div data-field="clientGroupId">
              <Select
                name="clientGroupId"
                label={say('bo.lpi.group')}
                placeholder={say('bo.lpi.group.choose')}
                value={groupId}
                onChange={(e) => {
                  setGroup(e.target.value)
                  setContact('')
                }}
                options={read.groups.map((g) => ({ value: g.id, label: g.name }))}
                error={error('clientGroupId')}
                locale={locale}
              />
            </div>
          ) : (
            <div data-field="newGroupName">
              <TextField
                name="newGroupName"
                label={say('bo.lpi.group.name')}
                help={say('bo.lpi.group.name.help')}
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                error={error('newGroupName')}
                autoComplete="off"
                locale={locale}
              />
            </div>
          )}
        </div>
        <div data-field="fundId">
          {noFund ? (
            <div className="iv-field">
              <span className="iv-field__label">{say('bo.lpi.fund')}</span>
              <StatusBanner tone="info" title={say('bo.lpi.fund.none')} locale={locale}>
                {say('bo.lpi.fund.none.text')}
              </StatusBanner>
            </div>
          ) : (
            <Select
              name="fundId"
              label={say('bo.lpi.fund')}
              placeholder={say('bo.lpi.fund.choose')}
              value={fundId}
              onChange={(e) => setFund(e.target.value)}
              options={read.funds.map((f) => ({ value: f.id, label: f.name }))}
              help={say('bo.lpi.fund.help')}
              error={error('fundId')}
              locale={locale}
            />
          )}
        </div>
        <div data-field="amount">
          <TextField
            name="amount"
            label={say('bo.lpi.amount')}
            optional
            help={say('bo.lpi.amount.help')}
            inputMode="decimal"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            error={error('amount')}
            autoComplete="off"
            locale={locale}
          />
        </div>
        {mode === 'new' ? (
          <fieldset className="bo23-person" data-field="contact">
            <legend className="iv-field__label">
              {say('bo.lpi.contact')}
              <small>{say('bo.lpi.contact.newGroup')}</small>
            </legend>
            <NewPerson person={person} onChange={setPerson} error={error} locale={locale} />
          </fieldset>
        ) : (
          <div data-field="contact">
            <RadioCards
              legend={
                <>
                  {say('bo.lpi.contact')}
                  <small>
                    {group
                      ? say('bo.lpi.contact.help', { group: group.name })
                      : say('bo.lpi.contact.help.none')}
                  </small>
                </>
              }
              error={
                error('contact') ??
                (chosen ? (error('contact.name') ?? error('contact.email')) : undefined)
              }
              more={
                chosen && !chosen.position ? (
                  <div data-field="contact.position">
                    <TextField
                      label={say('bo.lpi.person.position')}
                      value={position}
                      onChange={(e) => setPosition(e.target.value)}
                      error={error('contact.position')}
                      autoComplete="off"
                      locale={locale}
                    />
                  </div>
                ) : (
                  contact === 'new' && (
                    <div className="bo-stack">
                      <NewPerson
                        person={person}
                        onChange={setPerson}
                        error={error}
                        locale={locale}
                      />
                      {group && (
                        <p className="bo-sub">
                          {say('bo.lpi.contact.added', { group: group.name })}
                        </p>
                      )}
                    </div>
                  )
                )
              }
            >
              {contacts.map((c, i) => (
                <RadioCard
                  key={`${c.email}-${c.name}`}
                  name="contact"
                  value={String(i)}
                  checked={contact === String(i)}
                  onChange={() => {
                    setContact(String(i))
                    setPosition('')
                  }}
                  label={c.name}
                  description={
                    phone
                      ? (c.position ?? undefined)
                      : [c.position, c.email].filter(Boolean).join(' · ')
                  }
                  meta={
                    c.accessSince
                      ? phone
                        ? say('bo.lpi.contact.access.short')
                        : say('bo.lpi.contact.access', { date: w.date(c.accessSince) })
                      : phone
                        ? undefined
                        : say('bo.lpi.contact.noAccess')
                  }
                />
              ))}
              <RadioCard
                name="contact"
                value="new"
                checked={contact === 'new'}
                onChange={() => setContact('new')}
                label={say('bo.lpi.contact.new')}
                description={say('bo.lpi.contact.new.desc')}
              />
            </RadioCards>
          </div>
        )}
        {isNewContact ? (
          <>
            <input type="hidden" name="contact" value="new" />
            <input type="hidden" name="name" value={person.name} />
            <input type="hidden" name="email" value={person.email} />
            <input type="hidden" name="position" value={person.position} />
          </>
        ) : (
          chosen && (
            <>
              <input type="hidden" name="contactName" value={chosen.name} />
              <input type="hidden" name="contactEmail" value={chosen.email} />
              <input type="hidden" name="contactPosition" value={chosen.position ?? position} />
            </>
          )
        )}
        {phone ? (
          <details className="bo23-message" open={Boolean(fields.message)}>
            <summary>
              {say('bo.lpi.message')} <span className="iv-muted">{say('bo.lpi.optional')}</span>
            </summary>
            {message$}
          </details>
        ) : (
          message$
        )}
        {formError && (
          <p className="iv-field__error" role="alert">
            {say(`bo.lpi.error.${formError}`) ||
              say(`bo.error.${formError}`) ||
              say('bo.error.failed')}
          </p>
        )}
      </div>
      <div className="iv-box__foot">
        <div className="bo-actions bo23-actions">
          <button
            type="submit"
            className="iv-button iv-button--primary"
            aria-busy={sending || undefined}
            aria-disabled={noFund || undefined}
            aria-describedby={noFund ? 'bo23-nofund' : undefined}
            onClick={(e) => {
              if (sending || noFund) e.preventDefault()
            }}
          >
            {say('bo.lpi.send')}
          </button>
          {noFund && (
            <span className="iv-sr" id="bo23-nofund">
              {say('bo.lpi.fund.none')}
            </span>
          )}
          <Link className="iv-button iv-button--tertiary" href="/souscriptions">
            {say('bo.lpi.cancel')}
          </Link>
        </div>
      </div>
    </form>
  )
}

/** « Nouveau contact »: name, e-mail and position, each refused under its own field. */
function NewPerson({
  person,
  onChange,
  error,
  locale,
}: {
  person: { name: string; email: string; position: string }
  onChange: (next: { name: string; email: string; position: string }) => void
  error: (key: string) => string | undefined
  locale: Locale
}) {
  const { say } = formatsOf(locale)
  const field = (key: 'name' | 'email' | 'position', type = 'text') => (
    <div data-field={`contact.${key}`}>
      <TextField
        label={say(`bo.lpi.person.${key}`)}
        type={type}
        value={person[key]}
        onChange={(e) => onChange({ ...person, [key]: e.target.value })}
        error={error(`contact.${key}`)}
        autoComplete="off"
        locale={locale}
      />
    </div>
  )
  return (
    <div className="bo-stack">
      {field('name')}
      {field('email', 'email')}
      {field('position')}
    </div>
  )
}
