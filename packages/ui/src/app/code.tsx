'use client'

import { type ReactNode, useId } from 'react'
import { cx, fill, tx, type WithLocale } from '../core'
import { Button } from './actions'

// Code to read in a back-office page (D0 v49): the « Documentation de l'API » of BO-93, read
// only, for a signed-in administrator. No syntax colouring, no code in an investor's or a firm's
// screen, never a real secret, key or token in an example.

/** A word of code in a sentence (`code.iv-code`): fixed width, on `surface-alt`, not translated. */
export function Code({ children }: { children: ReactNode }) {
  return (
    <code className="iv-code" translate="no">
      {children}
    </code>
  )
}

/** A block is named: by its title (« Réponse 200 », « Exemple d'appel »), or else by `label`. */
type CodeName = { title: string; label?: undefined } | { title?: undefined; label: string }

/**
 * CodeBlock (D0 v49): with `title`, `figure.iv-codeblock`, its head (the title and « Copier »,
 * named « Copier le code : {title} ») over `pre.iv-pre`; without, `pre.iv-pre` alone, named by
 * `label`. The block is a named region that takes the focus, so a line wider than its place
 * scrolls aside at the keyboard and is never cut. `wrap` (`.iv-pre--wrap`): a message, not code,
 * that goes to the line. « Copier » writes the code to the clipboard, then `onCopied`: the screen
 * confirms with a Toast, « Code copié. » (`ui.code.copied`). `onCopyFailed` is the kit's addition
 * (D0 draws no failure): the clipboard refused or is missing, and the screen says so in the page,
 * a StatusBanner (`ui.copy.failed`), never a toast, since it is to be read and acted on.
 */
export function CodeBlock({
  code,
  title,
  label,
  wrap,
  onCopied,
  onCopyFailed,
  locale,
}: {
  code: string
  wrap?: boolean
  /** Once the code is in the clipboard. */
  onCopied?: () => void
  /** The clipboard refused or is missing: the screen says so in a StatusBanner, not a toast. */
  onCopyFailed?: () => void
} & CodeName &
  WithLocale) {
  const id = useId()
  const pre = (
    // biome-ignore lint/a11y/useSemanticElements: the design system's scrolling region is a pre
    <pre
      className={cx('iv-pre', wrap && 'iv-pre--wrap')}
      // biome-ignore lint/a11y/noNoninteractiveTabindex: a block wider than its place scrolls at the keyboard
      tabIndex={0}
      role="region"
      aria-labelledby={title ? id : undefined}
      aria-label={title ? undefined : label}
    >
      <code translate="no">{code}</code>
    </pre>
  )
  if (!title) return pre
  const copy = () => {
    if (!navigator.clipboard) {
      onCopyFailed?.()
      return
    }
    navigator.clipboard.writeText(code).then(
      () => onCopied?.(),
      () => onCopyFailed?.(),
    )
  }
  return (
    <figure className="iv-codeblock">
      <figcaption className="iv-codeblock__head">
        <span id={id}>{title}</span>
        <Button variant="tertiary" size="sm" icon="copy" onClick={copy}>
          {tx('ui.copy', locale)}
          <span className="iv-sr">{fill(tx('ui.code.copy.what', locale), { title })}</span>
        </Button>
      </figcaption>
      {pre}
    </figure>
  )
}

export type ApiRoute = {
  key: string
  /** « GET », « POST »: written in full; a method that writes is also tinted. */
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
  /** « /subscriptions/{id}/payments ». */
  path: string
  /** What the route does: « Enregistrer un paiement reçu ». */
  what: string
  /** A precision: the filters, the role it asks (« Rôle : middle office »). */
  detail?: string
  /** The language of `what` when it is not the page's (the code's English, BO-93; RGAA 8.7). */
  lang?: string
}

/** The routes of a resource (D0 v49): one line each, the method, the path, what it does. */
export function Routes({ routes, label }: { routes: ApiRoute[]; label?: string }) {
  return (
    <ul className="iv-routes" aria-label={label}>
      {routes.map((route) => (
        <li key={route.key} className="iv-route">
          <span className={cx('iv-method', route.method !== 'GET' && 'iv-method--write')}>
            {route.method}
          </span>
          <Code>{route.path}</Code>
          <span className="iv-route__what" lang={route.lang}>
            {route.what}
            {route.detail && <small>{route.detail}</small>}
          </span>
        </li>
      ))}
    </ul>
  )
}
