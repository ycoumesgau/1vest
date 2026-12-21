'use client'

import { type ReactNode, useRef, useState } from 'react'
import { useFormStatus } from 'react-dom'
import { saveDelays } from '../actions'

export type DelayLine = {
  kind: string
  task: string
  role: string
  delay: number
  alert: number
  delayLabel: string
  alertLabel: string
}

/**
 * The table of BO-94 « File de travail » (D3 v98 `BO-94-file`): a delay and an alert per kind of
 * task, typed in working days. « Enregistrer » is held, with « Aucun changement à enregistrer »
 * beside it, until a value differs from the one `core` holds.
 */
export function DelaysForm({
  lines,
  words,
  children,
}: {
  lines: DelayLine[]
  words: {
    title: string
    caption: string
    kind: string
    role: string
    delay: string
    alert: string
    save: string
    unchanged: string
  }
  /** The lead over the table and the note under it. */
  children: [ReactNode, ReactNode]
}) {
  const form = useRef<HTMLFormElement>(null)
  const [changed, setChanged] = useState(false)
  const check = () => {
    const data = form.current ? new FormData(form.current) : null
    setChanged(
      Boolean(data) &&
        lines.some(
          (l) =>
            String(data?.get(`d-${l.kind}`) ?? '').trim() !== String(l.delay) ||
            String(data?.get(`a-${l.kind}`) ?? '').trim() !== String(l.alert),
        ),
    )
  }
  return (
    <form
      ref={form}
      action={saveDelays}
      className="iv-box"
      aria-labelledby="bo94w-titre"
      onInput={check}
    >
      <div className="iv-box__head">
        <h2 className="iv-box__title" id="bo94w-titre">
          {words.title}
        </h2>
      </div>
      <div className="bo-stack">
        {children[0]}
        {/* biome-ignore lint/a11y/useSemanticElements: the design system's scrolling region is a div */}
        {/* biome-ignore lint/a11y/noNoninteractiveTabindex: the scrolling region takes the focus */}
        <div className="iv-datatable-wrap" tabIndex={0} role="region" aria-labelledby="bo94w-types">
          <table className="iv-datatable iv-datatable--dense">
            <caption id="bo94w-types" className="iv-sr">
              {words.caption}
            </caption>
            <thead>
              <tr>
                <th scope="col">{words.kind}</th>
                <th scope="col" style={{ width: 160 }}>
                  {words.role}
                </th>
                <th scope="col" style={{ width: 130 }}>
                  {words.delay}
                </th>
                <th scope="col" style={{ width: 200 }}>
                  {words.alert}
                </th>
              </tr>
            </thead>
            <tbody>
              {lines.map((l) => (
                <tr key={l.kind}>
                  <td>
                    <b>{l.task}</b>
                  </td>
                  <td>{l.role}</td>
                  <td>
                    <div className="iv-input bo-w-rate">
                      <input
                        name={`d-${l.kind}`}
                        type="text"
                        inputMode="numeric"
                        defaultValue={l.delay}
                        aria-label={l.delayLabel}
                      />
                    </div>
                  </td>
                  <td>
                    <div className="iv-input bo-w-rate">
                      <input
                        name={`a-${l.kind}`}
                        type="text"
                        inputMode="numeric"
                        defaultValue={l.alert}
                        aria-label={l.alertLabel}
                      />
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {children[1]}
      </div>
      <div className="iv-box__foot">
        <Save label={words.save} held={!changed} />
        {!changed && <span className="iv-muted">{words.unchanged}</span>}
      </div>
    </form>
  )
}

function Save({ label, held }: { label: string; held: boolean }) {
  const { pending } = useFormStatus()
  const off = held || pending
  return (
    <button
      type="submit"
      className="iv-button iv-button--primary"
      aria-disabled={off || undefined}
      aria-busy={pending || undefined}
      onClick={(event) => {
        if (off) event.preventDefault()
      }}
    >
      {label}
    </button>
  )
}
