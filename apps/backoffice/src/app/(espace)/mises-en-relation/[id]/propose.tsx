'use client'

import type { Locale } from '@1vest/i18n'
import { FILL_BLOCK_EVENT, Icon, RadioCard, RadioCards, Select, TextArea } from '@1vest/ui'
import Link from 'next/link'
import { type ReactNode, useEffect, useState } from 'react'
import { useFormStatus } from 'react-dom'
import { proposeRelation } from '../actions'

export type FirmChoice = {
  id: string
  title: string
  desc: string
  /** « Conseiller : Benoît Lormel » (D3 v100). */
  who: string
  /** « Les conseillers de … Aucun n'est choisi d'office. » (D3 v104 BO-25-relation-cabinet). */
  adviserHelp: string
  meta: string
  /** The firm she declined (D3 v99 `BO-25-relation-refusee`): listed, not to be chosen. */
  disabled?: boolean
  advisers: { id: string; name: string }[]
}

/**
 * « Proposer un conseiller » (D3 v98 `BO-25-relation`): a partner firm among those whose agreement
 * opens the class, none chosen by default; one of its advisers; the message from the template,
 * rewritten for the firm and adviser chosen until the person edits it. The server gives every
 * text, the messages per firm and adviser included: this form only chooses among them.
 */
export function ProposeForm({
  request,
  firms,
  messages,
  words,
  locale,
}: {
  request: string
  firms: FirmChoice[]
  /** The template's message for each firm and adviser: `messages[firmId][adviserId]`. */
  messages: Record<string, Record<string, string>>
  words: {
    title: string
    firm: string
    firmHelp: string
    /** A request with no fund (D3 v129): what is said under the firms, its link included. */
    anyNote?: ReactNode
    adviser: string
    adviserChoose: string
    message: string
    messageHelp: string
    /** The message's help while no adviser is chosen (D3 v104). */
    messageWait: string
    submit: string
    cancel: string
    missingFirm: string
    missingAdviser: string
    missingMessage: string
    /** Under the cards until a firm is chosen: the adviser and the message come after it. */
    prepare: string
    /** `core` refused the message (rule 9: an amount, a fund's name), said under it. */
    messageError?: string
  }
  locale: Locale
}) {
  const [firm, setFirm] = useState('')
  const [adviser, setAdviser] = useState('')
  const [message, setMessage] = useState('')
  const [edited, setEdited] = useState(false)
  const advisers = firms.find((f) => f.id === firm)?.advisers ?? []
  const choose = (nextFirm: string, nextAdviser: string) => {
    setFirm(nextFirm)
    setAdviser(nextAdviser)
    if (!edited) setMessage(messages[nextFirm]?.[nextAdviser] ?? '')
  }
  // « Remplir avec un exemple » (J4, DL-08): the firm and its adviser at once, as two clicks.
  useEffect(() => {
    const fill = (event: Event) => {
      const { kind, data } = (event as CustomEvent<{ kind?: string; data?: unknown }>).detail ?? {}
      if (kind !== 'introduction' || !data || typeof data !== 'object') return
      const { firm: f, adviser: a } = data as { firm?: unknown; adviser?: unknown }
      const chosen = firms.find((x) => x.id === f && !x.disabled)
      if (!chosen) return
      choose(chosen.id, chosen.advisers.some((x) => x.id === a) ? (a as string) : '')
    }
    window.addEventListener(FILL_BLOCK_EVENT, fill)
    return () => window.removeEventListener(FILL_BLOCK_EVENT, fill)
  })
  const missing = !firm
    ? words.missingFirm
    : !adviser
      ? words.missingAdviser
      : !message.trim()
        ? words.missingMessage
        : null
  return (
    <form action={proposeRelation} className="iv-box" aria-labelledby="bo25-titre">
      <input type="hidden" name="request" value={request} />
      <div className="iv-box__head">
        <h2 className="iv-box__title" id="bo25-titre">
          {words.title}
        </h2>
      </div>
      <div className="bo-stack bo-stack--lg">
        <RadioCards
          // Every firm in force, with no fund (D3 v129): two columns.
          className={words.anyNote ? 'bo-cards2' : undefined}
          legend={
            <>
              {words.firm}
              <small>{words.firmHelp}</small>
            </>
          }
        >
          {firms.map((f) => (
            <RadioCard
              key={f.id}
              name="firm"
              value={f.id}
              disabled={f.disabled}
              checked={firm === f.id}
              // #253: the application chooses no adviser, even a firm's only one.
              onChange={() => choose(f.id, '')}
              label={f.title}
              description={[f.desc, f.who].filter(Boolean)}
              meta={f.meta}
            />
          ))}
        </RadioCards>
        {words.anyNote}
        {!firm ? (
          <p className="iv-note">
            <Icon name="info" />
            <span>{words.prepare}</span>
          </p>
        ) : (
          <>
            <Select
              name="adviser"
              label={words.adviser}
              help={firms.find((f) => f.id === firm)?.adviserHelp}
              value={adviser}
              onChange={(event) => choose(firm, event.target.value)}
              placeholder={words.adviserChoose}
              options={advisers.map((a) => ({ value: a.id, label: a.name }))}
              locale={locale}
            />
            <TextArea
              name="message"
              className="bo-fill"
              label={words.message}
              help={adviser ? words.messageHelp : words.messageWait}
              rows={7}
              value={message}
              error={words.messageError}
              onChange={(next) => {
                setMessage(next)
                setEdited(true)
              }}
              locale={locale}
            />
          </>
        )}
      </div>
      <div className="iv-box__foot">
        <Submit label={words.submit} missing={missing} />
        <Link className="iv-button iv-button--tertiary" href="/">
          {words.cancel}
        </Link>
        {missing && (
          <p className="iv-note" id="bo25-manque" style={{ flex: 1, minWidth: 200 }}>
            <Icon name="info" />
            <span>{missing}</span>
          </p>
        )}
      </div>
    </form>
  )
}

/** Sent once, and held while a field is missing: it says why, beside it. */
function Submit({ label, missing }: { label: string; missing: string | null }) {
  const { pending } = useFormStatus()
  const held = Boolean(missing) || pending
  return (
    <button
      type="submit"
      className="iv-button iv-button--primary"
      aria-disabled={held || undefined}
      aria-busy={pending || undefined}
      aria-describedby={missing ? 'bo25-manque' : undefined}
      onClick={(event) => {
        if (held) event.preventDefault()
      }}
    >
      {label}
    </button>
  )
}
