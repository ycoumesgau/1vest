// The home's lines of what 1vest asks on her file (D1 suite v11 `DossierDemande`, #934).

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it } from 'vitest'
import type { InvestorFile } from '@/lib/core'
import { texts } from '@/lib/text'
import { homeAsks, homeEmailed } from './home-asks'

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

const x = texts('fr')
const file = {
  id: 'file-1',
  status: 'info_requested',
  requirements: [],
  requests: [
    {
      id: 'r-1',
      subscriptionId: null,
      requirementId: null,
      investorFileId: 'file-1',
      templateKey: null,
      subject: 'Précisez l’origine de votre dernier versement',
      addresseeUserId: 'u-1',
      addresseeRole: 'investor',
      dueOn: '2026-12-09',
      status: 'open',
      answeredAt: null,
      createdAt: '2026-12-02T10:12:00Z',
    },
  ],
} as unknown as InvestorFile

describe('#934 the home’s lines', () => {
  it('one line per ask, its button to the answer page', () => {
    const host = document.createElement('div')
    document.body.append(host)
    root = createRoot(host)
    act(() => root?.render(<ul>{homeAsks(file, x, 'u-1')}</ul>))
    expect(host.textContent?.includes(x.say('inv.asks.home.answer'))).toBe(true)
    const go = [...host.querySelectorAll('a')].find((a) => a.textContent === 'Répondre')
    expect(go?.getAttribute('href')).toBe('/profil/dossier/demandes/r-1')
    expect(homeAsks(null, x, 'u-1')).toEqual([])
  })

  it('the home lists them', () => {
    // The home has no test of its own (its reads are many): its one call is checked here.
    const home = readFileSync(join(__dirname, '..', 'app', '(espace)', 'page.tsx'), 'utf8')
    expect(home.includes('expected.push(...homeAsks(file, x, me?.user.id ?? null))')).toBe(true)
  })
})

describe('#985 an ask she said she sent by e-mail', () => {
  const said = {
    ...file,
    requests: [
      { ...file.requests[0], sentByEmailAt: '2026-12-04T08:00:00Z' },
      { ...file.requests[0], id: 'r-2', subject: 'Votre avis d’imposition' },
    ],
  } as unknown as InvestorFile

  it('leaves the lines; the others stay', () => {
    const host = document.createElement('div')
    document.body.append(host)
    root = createRoot(host)
    act(() => root?.render(<ul>{homeAsks(said, x, 'u-1')}</ul>))
    const hrefs = [...host.querySelectorAll('a')].map((a) => a.getAttribute('href'))
    expect(hrefs).toEqual(['/profil/dossier/demandes/r-2'])
  })

  it('becomes the card « Document envoyé par e-mail », to its answer page', () => {
    const card = homeEmailed(said, x, 'u-1')
    expect(card?.title).toBe(x.say('inv.home.emailed.title'))
    expect(card?.href).toBe('/profil/dossier/demandes/r-1')
    expect(card?.body.includes(x.day('2026-12-04T08:00:00Z'))).toBe(true)
    expect(card?.go).toBe(x.say('inv.asks.emailed.see'))
  })

  it('no card when nothing was said sent, nor with no file', () => {
    expect(homeEmailed(file, x, 'u-1')).toBe(null)
    expect(homeEmailed(null, x, 'u-1')).toBe(null)
  })

  it('the home shows the card in « Votre dossier », after the others', () => {
    const home = readFileSync(join(__dirname, '..', 'app', '(espace)', 'page.tsx'), 'utf8')
    expect(home.includes('const emailed = homeEmailed(file, x, me?.user.id ?? null)')).toBe(true)
    expect(home.includes(') : emailed ? (')).toBe(true)
    expect(home.includes('piece.card || emailed)')).toBe(true)
  })
})
