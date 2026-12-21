// @vitest-environment happy-dom
// The tab's title names the page, then the space (RGAA 8.6): from the page's heading of level 1,
// followed when the heading is drawn or renamed after the page loaded.

import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { DocumentTitle, pageHeading, pagePart, titleFor } from './document-title'

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

let root: Root | undefined
let host: HTMLElement

beforeEach(() => {
  document.title = 'Back-office'
  host = document.createElement('div')
  document.body.append(host)
})

afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  document.body.innerHTML = ''
})

/** A page whose heading React renders again in place (a record named once read). */
function Page({ title }: { title: string }) {
  return (
    <>
      <DocumentTitle space="Back-office" />
      <h1>{title}</h1>
    </>
  )
}

const frame = () => new Promise((done) => requestAnimationFrame(() => done(null)))

describe('the tab title', () => {
  it('names the page before the space, and the space alone without a heading', () => {
    expect(titleFor('  Pilotage\n ', 'Back-office')).toBe('Pilotage – Back-office')
    expect(titleFor(null, 'Back-office')).toBe('Back-office')
    expect(titleFor('', 'Back-office')).toBe('Back-office')
    // The space's own home, titled with its name, is not named twice.
    expect(titleFor('Back-office', 'Back-office')).toBe('Back-office')
  })

  it('reads the first heading of level 1 a person perceives', () => {
    document.body.innerHTML =
      '<div hidden><h1>Caché</h1></div><div aria-hidden="true"><h1>Ignoré</h1></div><div inert><h1>Inerte</h1></div><main><h1>Souscription SOUS-1</h1></main>'
    expect(pageHeading(document)).toBe('Souscription SOUS-1')
    document.body.innerHTML = '<main><h2>Sans titre</h2></main>'
    expect(pageHeading(document)).toBeNull()
  })

  it('reads a heading without its (i), its bubble open or not (D2 v210)', () => {
    document.body.innerHTML =
      '<main><h1>Clients<span class="iv-infotip"><button aria-label="À propos du nombre de clients"></button><span class="iv-infotip__bubble" role="status">Un client est une personne.</span></span></h1></main>'
    expect(pageHeading(document)).toBe('Clients')
  })

  it('sets the title at once, then follows a heading renamed after the load', async () => {
    host.innerHTML = '<h1>Pilotage</h1>'
    const mount = document.createElement('div')
    document.body.append(mount)
    root = createRoot(mount)
    act(() => root?.render(<DocumentTitle space="Back-office" />))
    expect(document.title).toBe('Pilotage – Back-office')
    const h1 = host.querySelector('h1') as HTMLElement
    h1.textContent = 'Souscription SOUS-590EFBDB'
    await act(frame)
    await act(frame)
    expect(document.title).toBe('Souscription SOUS-590EFBDB – Back-office')
  })

  it("names the page again when the framework writes the space's title back", async () => {
    document.title = 'Espace investisseurs'
    host.innerHTML = '<h1>Portefeuille</h1>'
    const mount = document.createElement('div')
    document.body.append(mount)
    root = createRoot(mount)
    act(() => root?.render(<DocumentTitle space="Espace investisseurs" />))
    expect(document.title).toBe('Portefeuille – Espace investisseurs')
    document.title = 'Espace investisseurs'
    await act(frame)
    await act(frame)
    expect(document.title).toBe('Portefeuille – Espace investisseurs')
  })

  it('follows a heading React renders again with a new text, in place', async () => {
    root = createRoot(host)
    act(() => root?.render(<Page title="Souscriptions" />))
    expect(document.title).toBe('Souscriptions – Back-office')
    act(() => root?.render(<Page title="Souscription SOUS-1" />))
    await act(frame)
    await act(frame)
    expect(document.title).toBe('Souscription SOUS-1 – Back-office')
  })

  it("follows the head's title text changed in place to the space's name", async () => {
    const title = document.createElement('title')
    title.textContent = 'Back-office'
    document.head.replaceChildren(title)
    host.innerHTML = '<h1>Pilotage</h1>'
    root = createRoot(document.createElement('div'))
    act(() => root?.render(<DocumentTitle space="Back-office" />))
    expect(document.title).toBe('Pilotage – Back-office')
    ;(document.head.querySelector('title')?.firstChild as Text).data = 'Back-office'
    await act(frame)
    await act(frame)
    expect(document.title).toBe('Pilotage – Back-office')
  })

  it('keeps a title a page set itself', async () => {
    document.title = 'Une plateforme de souscription aux fonds, en démonstration'
    host.innerHTML = '<h1>Démonstration</h1>'
    root = createRoot(document.createElement('div'))
    act(() => root?.render(<DocumentTitle space="Espace investisseurs" />))
    expect(document.title).toBe('Une plateforme de souscription aux fonds, en démonstration')
    host.querySelector('h1')?.append(' ici')
    await act(frame)
    await act(frame)
    expect(document.title).toBe('Une plateforme de souscription aux fonds, en démonstration')
  })

  it("names the part a page marks before the section's heading (RGAA 8.6)", () => {
    expect(titleFor('Opérations', 'Back-office', 'Annoncer une échéance')).toBe(
      'Annoncer une échéance – Opérations – Back-office',
    )
    // A part that is the heading itself is not named twice.
    expect(titleFor('Montant', 'Espace partenaires', 'Montant')).toBe(
      'Montant – Espace partenaires',
    )
    document.body.innerHTML =
      '<div hidden><span data-page-title="Caché"></span></div><ol><li><span aria-current="step" data-page-title="Montant"><span>2</span>Montant</span></li></ol><h2 data-page-title="">Autre</h2>'
    expect(pagePart(document)).toBe('Montant')
    document.body.innerHTML = '<h2 data-page-title="">Annoncer une échéance</h2>'
    expect(pagePart(document)).toBe('Annoncer une échéance')
    document.body.innerHTML = '<h2>Rien</h2>'
    expect(pagePart(document)).toBeNull()
  })

  it('follows the current step as it changes', async () => {
    document.title = 'Espace partenaires'
    host.innerHTML = '<h1>Souscription de Jean</h1><span data-page-title="Montant"></span>'
    root = createRoot(document.createElement('div'))
    act(() => root?.render(<DocumentTitle space="Espace partenaires" />))
    expect(document.title).toBe('Montant – Souscription de Jean – Espace partenaires')
    host.querySelector('span')?.setAttribute('data-page-title', 'Envoi')
    await act(frame)
    await act(frame)
    expect(document.title).toBe('Envoi – Souscription de Jean – Espace partenaires')
  })
})
