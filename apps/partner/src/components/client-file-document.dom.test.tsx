// @vitest-environment happy-dom
// PAR-24 (D2 v120): a document `core` refused to take says why (#897): the file no longer open to
// the adviser (403, 404, 409 from `prepareFileDocument`) as the situation that changed, the
// demonstration's cap as its limit; the browser's own failures keep the screen's words.
import { t } from '@1vest/i18n'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }))

const { DocumentFirst } = await import('./client-file')

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

let root: Root | undefined
afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  document.body.innerHTML = ''
})

const said = (error: string) => {
  document.body.innerHTML = '<div></div>'
  root = createRoot(document.body.firstElementChild as HTMLElement)
  act(() =>
    root?.render(
      <DocumentFirst
        title="Pièce d’identité"
        name="identityDoc"
        doc={{
          file: null,
          take: () => undefined,
          sending: false,
          progress: 0,
          error,
          cancel: () => undefined,
        }}
        existing={null}
        meta={false}
        source=""
        receivedOn=""
        state={null}
        locale="fr"
      />,
    ),
  )
  return document.querySelector('[role="alert"]')?.textContent ?? ''
}

describe('PAR-24, a document core refused (#897)', () => {
  it('says the situation changed for a file no longer open, the cap as a limit', () => {
    expect(said('closed')).toBe(t('ui.refusal.changed', 'fr'))
    expect(said('limit')).toBe(t('ui.refusal.limit', 'fr'))
  })

  it('keeps the screen’s words for the browser’s own failures', () => {
    expect(said('unavailable')).toBe(t('partner.file.doc.error.unavailable', 'fr'))
    expect(said('no-such-code')).toBe(t('partner.file.doc.error.unavailable', 'fr'))
  })
})
