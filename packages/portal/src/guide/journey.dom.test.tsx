// @vitest-environment happy-dom
import { ChatPanel } from '@1vest/ui'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DemoBar } from '../client'
import { openJourneys } from './client'
import {
  aheadOf,
  answered,
  blankBefore,
  blankCode,
  bubbleOf,
  clearance,
  covers,
  detour,
  dodgeFor,
  dropZone,
  FOLLOW_MS,
  fileAsked,
  formGesture,
  type GuidePlay,
  type GuideStep,
  gestureOf,
  JourneyGuide,
  keepLifted,
  liftOver,
  liftOverModal,
  mirrored,
  offered,
  otherSide,
  REFRESH_WAIT_MS,
  reaches,
  roomUnderSheet,
  scrollClear,
  showsOf,
  stepGesture,
  submitOf,
} from './journey'

/**
 * The guide of a journey in a page (PRD 50, DL-04 to DL-07, DL-09, DL-11; D0 v129; step G3): an
 * exploration's step validated on the state of the page, « Étape suivante » that opens then and
 * makes no gesture, a relay offered and never forced, a move not recorded said with « Réessayer »,
 * the end on the last step with its follow-ups and its link.
 */
const nav = vi.hoisted(() => {
  const nav = {
    path: '/',
    refreshed: 0,
    // One router for every render, as Next.js gives it.
    router: {
      push() {},
      replace() {},
      back() {},
      refresh() {
        nav.refreshed += 1
      },
    },
  }
  return nav
})
vi.mock('next/navigation', () => ({
  usePathname: () => nav.path,
  useRouter: () => nav.router,
}))

const face = (name: string) => ({ name, role: 'Rôle', app: 'Espace' })
const step = (n: number, extra: Partial<GuideStep> = {}): GuideStep => ({
  app: 'investor',
  profile: 'client-1',
  at: '/',
  reach: '^/portefeuille$',
  label: `Étape ${n}`,
  instruction: `Instruction ${n}`,
  face: face('Camille Vasseur'),
  ...extra,
})
const play = (extra: Partial<GuidePlay> = {}): GuidePlay => ({
  run: 'r1',
  journey: 'X1',
  kind: 'explore',
  title: 'Mon portefeuille',
  step: 1,
  steps: [step(1), step(2, { reach: '^/documents$' })],
  seen: ['Vu 1', 'Vu 2'],
  links: { home: 'https://1vest.app', seen: 'https://1vest.app/parcours/vu' },
  video: false,
  others: false,
  free: [],
  next: [],
  // The corner the cases below were written for; the default is tested on its own.
  corner: 'bottom-left',
  ...extra,
})

let root: Root | undefined
const calls: { url: string; body: unknown }[] = []
let answer: (body: Record<string, unknown>) => unknown = () => ({})
let status = 200
const posts: { action: string; fields: Record<string, string> }[] = []

// The demonstration mailbox's lines, newest first.
let mails: { id: string; to: string; subject: string; at: string; how: string }[] = []
beforeEach(() => {
  mails = []
  window.localStorage.clear()
  calls.length = 0
  nav.refreshed = 0
  posts.length = 0
  status = 200
  window.sessionStorage.clear()
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      const body = init?.body ? JSON.parse(String(init.body)) : null
      calls.push({ url, body })
      if (url.startsWith('/parcours/boite')) return new Response(JSON.stringify({ items: mails }))
      return new Response(JSON.stringify(answer(body ?? {})), { status })
    }),
  )
  // A form the guide posts (« Reprendre » after a relay, a follow-up): recorded, not sent.
  vi.spyOn(HTMLFormElement.prototype, 'submit').mockImplementation(function (
    this: HTMLFormElement,
  ) {
    posts.push({
      action: this.getAttribute('action') ?? '',
      fields: Object.fromEntries(
        [...this.querySelectorAll('input')].map((input) => [input.name, input.value]),
      ),
    })
  })
})
afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  document.body.innerHTML = ''
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

function render(value: GuidePlay, page = '') {
  // A guide rendered before in the same test is unmounted: none left with its timers running
  // past the test file's end.
  act(() => root?.unmount())
  const host = document.createElement('div')
  host.innerHTML = `<main>${page}</main>`
  document.body.append(host)
  const layer = document.createElement('div')
  document.body.append(layer)
  root = createRoot(layer)
  act(() => root?.render(<JourneyGuide play={value} audience="investor" locale="fr" />))
}
const next = () =>
  [...document.querySelectorAll<HTMLButtonElement>('.iv-guidecard__foot button')].at(-1)
const settle = () => act(async () => await new Promise((r) => setTimeout(r, 0)))
/** The bubble, and what the page shows (the example's fields, a piece asked), two frames on. */
const drawn = async () => {
  await settle()
  await act(async () => await new Promise((r) => setTimeout(r, 50)))
  await settle()
}
const moves = () => calls.filter((c) => c.url === '/parcours/etape').map((c) => c.body)

describe('a step validated on the page reached (PRD 4.1, rule 3)', () => {
  it('reads a pathname against the step, and finds the gesture in the page first', () => {
    expect(reaches(step(1), '/portefeuille')).toBe(true)
    expect(reaches(step(1), '/portefeuille/x')).toBe(false)
    document.body.innerHTML = `
      <div class="iv-guidecard"><a href="/portefeuille">x</a></div>
      <nav><a href="/portefeuille">Portefeuille</a></nav>
      <main><a href="/portefeuille" id="here">Voir</a><a href="/documents">Docs</a></main>`
    for (const a of document.querySelectorAll('a'))
      a.getClientRects = () => [{}] as unknown as DOMRectList
    expect(gestureOf(step(1))?.id).toBe('here')
    document.querySelector('main')?.remove()
    expect(gestureOf(step(1))?.closest('nav')).not.toBe(null)
  })

  it('points the way back to the step’s page when no link of the page reaches it (8 December)', () => {
    // X1's step 4 from a fund's line: no link to the look-through view, the portfolio's leads there.
    window.history.replaceState(null, '', '/portefeuille/l1')
    const s = step(4, { at: '/portefeuille', reach: '^/portefeuille/transparence$' })
    document.body.innerHTML = `
      <nav><a href="/" id="home">Accueil</a><a href="/portefeuille" id="nav">Portefeuille</a></nav>
      <main><a href="/portefeuille" id="crumb">Portefeuille</a><a href="/documents">Docs</a></main>`
    for (const a of document.querySelectorAll('a'))
      a.getClientRects = () => [{}] as unknown as DOMRectList
    const way = gestureOf(s)
    expect(way?.id).toBe('crumb')
    expect(way && detour(s, way)).toBe(true)
    // Its section when the page it opens is not linked (X6: a fund's page, from the funds' list).
    const fund = step(3, { at: '/fonds/f1', reach: '^/fonds/f1$' })
    document.body.innerHTML = '<nav><a href="/fonds" id="funds">Fonds</a></nav><main></main>'
    for (const a of document.querySelectorAll('a'))
      a.getClientRects = () => [{}] as unknown as DOMRectList
    expect(gestureOf(fund)?.id).toBe('funds')
    // Never the page shown: on the portfolio, a link to it is no way.
    window.history.replaceState(null, '', '/fonds')
    expect(gestureOf(fund)).toBe(null)
    // Nor on the page the step opens, which links to itself: X1's step 4 on the portfolio.
    window.history.replaceState(null, '', '/portefeuille')
    document.body.innerHTML =
      '<nav><a href="/portefeuille" id="self">Portefeuille</a></nav><main></main>'
    for (const a of document.querySelectorAll('a'))
      a.getClientRects = () => [{}] as unknown as DOMRectList
    expect(gestureOf(s)).toBe(null)
    window.history.replaceState(null, '', '/')
  })

  it('never points at an anchor of the page shown (« Aller au contenu », J2)', () => {
    window.history.replaceState(null, '', '/clients/nouveau')
    const s = step(1, { at: '/clients/nouveau', reach: '^/clients/nouveau$' })
    document.body.innerHTML = `<a href="#contenu" id="skip">Aller au contenu</a>
      <main id="contenu"><a href="/clients/nouveau#haut" id="top">Haut</a></main>`
    for (const a of document.querySelectorAll('a'))
      a.getClientRects = () => [{}] as unknown as DOMRectList
    expect(gestureOf(s)).toBe(null)
    window.history.replaceState(null, '', '/')
  })

  it('points at the one main button of a page passed on the way, when no link leads on', () => {
    // J1's step 4: the run's client, after her first code, on INV-04 « Bienvenue ».
    window.history.replaceState(null, '', '/bienvenue')
    const s = step(4, { at: '/souscriptions/o1', reach: '^/souscriptions/o1$', file: 'signed' })
    const shownAll = () => {
      for (const e of document.querySelectorAll('button'))
        e.getClientRects = () => [{}] as unknown as DOMRectList
    }
    document.body.innerHTML = `<main><button type="button" class="iv-segmented__item">Français</button>
      <button type="button" class="iv-button iv-button--primary" id="accept">J'ai lu</button>
      <div class="iv-guidecard"><button class="iv-button iv-button--primary">Étape suivante</button></div>
      <button class="iv-button iv-button--primary" id="hidden">Caché</button></main>`
    shownAll()
    // The guide's own button and a button not shown are never the page's way on.
    const hidden = document.getElementById('hidden') as HTMLElement
    hidden.getClientRects = () => [] as unknown as DOMRectList
    expect(gestureOf(s)?.id).toBe('accept')
    // An exploration's step reads a page: never a button guessed (« Souscrire »).
    expect(gestureOf({ ...s, file: undefined })).toBe(null)
    // Two: which one leads on is not known, no gesture is guessed.
    document
      .querySelector('main')
      ?.insertAdjacentHTML(
        'beforeend',
        '<button class="iv-button iv-button--primary">Autre</button>',
      )
    shownAll()
    expect(gestureOf(s)).toBe(null)
    // On its own page, a step that shows a page is the page's, never a button's.
    window.history.replaceState(null, '', '/souscriptions/o1')
    document.body.innerHTML = '<main><button class="iv-button iv-button--primary">x</button></main>'
    shownAll()
    expect(gestureOf({ ...s, file: undefined }, document, true)).toBe(null)
    // A step that waits on its file, on its page with no link on (J1's INV-50): its one button
    // that can be pressed, « Continuer » disabled until « Tout est exact ».
    window.history.replaceState(null, '', '/souscrire/o1/informations')
    const sign = step(4, {
      at: '/souscriptions/o1',
      reach: '^(?:/souscriptions/o1|/souscrire/o1/[a-z-]+)$',
      file: 'signed',
    })
    document.body.innerHTML = `<main><button class="iv-button iv-button--primary" id="ok">Tout est exact</button>
      <button class="iv-button iv-button--primary" disabled>Continuer</button>
      <button class="iv-button iv-button--primary" aria-disabled="true">Envoyer</button>
      <a href="/souscrire/o1/informations" id="self">Vos informations</a></main>`
    shownAll()
    for (const a of document.querySelectorAll('a'))
      a.getClientRects = () => [{}] as unknown as DOMRectList
    expect(gestureOf(sign, document, true)?.id).toBe('ok')
    window.history.replaceState(null, '', '/')
  })

  it('never points a page of the step already passed, and leads on (the replay of 8 December)', () => {
    const all = () => {
      for (const e of document.querySelectorAll('a, button'))
        e.getClientRects = () => [{}] as unknown as DOMRectList
    }
    // J5's adviser: « Synthèse » and « Portefeuille » are both the step's; from the second, the
    // first passed is never pointed again, « Demander un rachat » is.
    window.history.replaceState(null, '', '/clients/h1/portefeuille')
    const redeem = step(1, {
      app: 'partner',
      at: '/clients/h1/portefeuille',
      reach: '^/clients/h1(?:/portefeuille|/rachat)?$',
      file: 'prepared',
    })
    document.body.innerHTML = `<main><a href="/clients/h1" id="summary">Synthèse</a>
      <a href="/clients/h1/rachat" id="redeem">Demander un rachat</a></main>`
    all()
    // On the page the step opens, a link up from it is never the way on (after #1019): not
    // « Synthèse », passed or not.
    expect(gestureOf(redeem, document, true)?.id).toBe('redeem')
    expect(gestureOf(redeem, document, true, { seen: new Set(['/clients/h1']) })?.id).toBe('redeem')
    // From another of the step's pages, « Synthèse », the way to it is still pointed.
    window.history.replaceState(null, '', '/clients/h1')
    document.body.innerHTML = `<main><a href="/clients/h1/portefeuille" id="folio">Portefeuille</a></main>`
    all()
    expect(gestureOf(redeem, document, true)?.id).toBe('folio')
    // Up from another of the step's pages than the one it opens, a link the step reaches is
    // still the way (only the page it opens leads on, never up).
    window.history.replaceState(null, '', '/clients/h1/portefeuille/lignes')
    const lines = step(1, {
      app: 'partner',
      at: '/clients/h1/rachat',
      reach: '^/clients/h1(?:/portefeuille(?:/lignes)?|/rachat)?$',
    })
    document.body.innerHTML = `<main><a href="/clients/h1/portefeuille" id="up">Portefeuille</a></main>`
    all()
    expect(gestureOf(lines, document, true)?.id).toBe('up')
    // J4's PAR-20-relation: « Tableau de bord » leads up, the invitation's button leads on.
    window.history.replaceState(null, '', '/clients/relations/r1')
    const relation = step(3, {
      app: 'partner',
      at: '/clients/relations/r1',
      reach: '^(?:/|/clients/relations/r1)$',
      file: 'welcomed',
    })
    document.body.innerHTML = `<nav><a href="/" id="home">Tableau de bord</a></nav>
      <main><form><button class="iv-button iv-button--primary" id="invite">Inviter</button></form></main>`
    all()
    expect(gestureOf(relation, document, true)?.id).toBe('invite')
    window.history.replaceState(null, '', '/clients/h1/portefeuille')
    // The page shown is always passed: another of its tabs is still a way.
    document.body.innerHTML =
      '<main><a href="/clients/h1/portefeuille?onglet=rachats" id="tab">Rachats</a></main>'
    all()
    const here = new Set(['/clients/h1/portefeuille'])
    expect(gestureOf(redeem, document, true, { seen: here })?.id).toBe('tab')
    // J3's « Avant de commencer »: « Fermer » leads to the home page passed, never pointed; the
    // rail's « Commencer » is the way on.
    window.history.replaceState(null, '', '/dossier/avant-de-commencer')
    const file = step(2, {
      at: '/dossier/avant-de-commencer',
      reach: '^(?:/|/dossier/[a-z-]+)$',
      file: 'submitted',
    })
    document.body.innerHTML = `<main><a href="/" id="close">Fermer</a>
      <button class="iv-button iv-button--primary iv-journey__next" id="go">Commencer</button></main>`
    all()
    expect(gestureOf(file, document, true, { seen: new Set(['/']) })?.id).toBe('go')
    // Locked, the rail's foot is no way on.
    document.getElementById('go')?.classList.add('is-locked')
    expect(gestureOf(file, document, true, { seen: new Set(['/']) })).toBe(null)
    // J1's client on INV-50, confirmed: the rail's « Continuer » is a link, to a page of the step.
    window.history.replaceState(null, '', '/souscrire/o1/informations')
    const sign = step(4, {
      at: '/souscriptions/o1',
      reach: '^(?:/souscriptions/o1|/souscrire/o1/[a-z-]+)$',
      file: 'signed',
    })
    document.body.innerHTML = `<main><a href="/souscriptions/o1" id="back">Fermer</a>
      <a href="/souscrire/o1/fonds" class="iv-button iv-button--primary iv-journey__next" id="on">Continuer</a></main>`
    all()
    // After a reload (nothing passed known), the rail's foot still comes before « Fermer ».
    expect(gestureOf(sign, document, true)?.id).toBe('on')
    // Two feet: which one leads on is not known, none is guessed.
    document
      .querySelector('main')
      ?.insertAdjacentHTML(
        'beforeend',
        '<a href="/souscrire/o1/montant" class="iv-button iv-journey__next">Autre</a>',
      )
    all()
    expect(gestureOf(sign, document, true)?.id).toBe('back')
    // Away from the step's pages (J5's adviser on « Clients »), the way back is pointed, passed
    // or not; never a button of the page.
    window.history.replaceState(null, '', '/clients')
    document.body.innerHTML = `<main><a href="/clients/h1" id="row">Arnevault</a>
      <button class="iv-button iv-button--primary" id="new">Nouveau client</button></main>`
    all()
    const away = { play: true, seen: new Set(['/clients/h1', '/clients/h1/portefeuille']) }
    expect(gestureOf(redeem, document, false, away)?.id).toBe('row')
    // J4's home page, one of the step's pages: the way to the one it opens, by its section.
    window.history.replaceState(null, '', '/')
    const ask = step(1, {
      at: '/profil/conseiller',
      reach: '^(?:/|/profil/conseiller)$',
      file: 'asked',
    })
    document.body.innerHTML = `<nav><a href="/profil" id="profile">Profil</a></nav>
      <main><a href="/" id="home">Accueil</a></main>`
    all()
    expect(gestureOf(ask, document, true)?.id).toBe('profile')
    // J3's home page after the order opened and closed (the eleventh replay): « Souscrire » was
    // passed during the step, and it is the only way back to the page the step opens.
    const subscribe = step(3, {
      at: '/souscrire',
      reach: '^(?:/|/souscrire|/souscrire/fonds/[^/]+)$',
      file: 'tested',
    })
    document.body.innerHTML = `<nav><a href="/souscrire" id="subscribe">Souscrire</a></nav>
      <main><a href="/portefeuille" id="folio">Portefeuille</a></main>`
    all()
    const passed = { seen: new Set(['/', '/souscrire', '/souscrire/fonds/f1']) }
    expect(gestureOf(subscribe, document, true, passed)?.id).toBe('subscribe')
    // The page's one main button is a way of its own: it comes first (J1's « Tout est exact »).
    document
      .querySelector('main')
      ?.insertAdjacentHTML(
        'beforeend',
        '<button class="iv-button iv-button--primary" id="main">Tout est exact</button>',
      )
    all()
    expect(gestureOf(subscribe, document, true, passed)?.id).toBe('main')
    // BO-21's « Marquer comme vu » sits in a side panel that leaves the page usable: the step's
    // own gesture is looked for there, never in a modal dialog (J1, the eleventh replay's review).
    window.history.replaceState(null, '', '/souscriptions/o1')
    const control = step(5, {
      app: 'backoffice',
      at: '/souscriptions/o1',
      reach: '^/souscriptions/o1$',
      file: 'checked',
      points: 'button[form="bo21-vu"]:not([data-seen])',
    })
    const sheet = (modal: boolean) => {
      document.body.innerHTML = `<main><a href="/souscriptions/o1?onglet=ordre" id="tab">Ordre</a></main>
        <div class="iv-sidepanel" role="dialog" aria-modal="${modal}">
        <button type="submit" form="bo21-vu" id="vu">Marquer comme vu</button></div>`
      all()
      return gestureOf(control, document, true)?.id
    }
    expect([sheet(false), sheet(true)]).toEqual(['vu', 'tab'])
    // J10's « Bienvenue » for a step of a journey to play that waits on no file: its one button.
    window.history.replaceState(null, '', '/bienvenue')
    const open = step(2, {
      at: '/profil/dossier/mise-a-jour',
      reach: '^/profil/dossier/mise-a-jour$',
    })
    document.body.innerHTML = `<main><button class="iv-button iv-button--primary" id="accept">J'ai lu</button></main>`
    all()
    expect(gestureOf(open, document, false, { play: true })?.id).toBe('accept')
    expect(gestureOf(open, document, false)).toBe(null)
    window.history.replaceState(null, '', '/')
  })

  it('points past a link to the page shown, to the step’s next alternative (J2’s step 2)', () => {
    const s = step(2, {
      at: '/clients/h1/remplir/identite',
      reach: '^(?:/clients/h1/remplir/[a-z]+|/clients/h1)$',
      points: 'a[href$="/remplir/envoi"] || .iv-journey__next',
      file: 'invited',
    })
    const page = `<main><nav><a href="/clients/h1/remplir/identite" id="first">Identité</a>
      <a href="/clients/h1/remplir/envoi" id="send">Vérification et envoi</a></nav>
      <button class="iv-button iv-button--primary iv-journey__next" id="next">Suite</button></main>`
    const paint = () => {
      for (const e of document.querySelectorAll('a, button'))
        e.getClientRects = () => [{}] as unknown as DOMRectList
    }
    // On « Coordonnées »: « Vérification et envoi », never the rail's first page.
    window.history.replaceState(null, '', '/clients/h1/remplir/coordonnees')
    document.body.innerHTML = page
    paint()
    expect(gestureOf(s, document, true)?.id).toBe('send')
    // On « Vérification et envoi »: its link leads nowhere, « Envoyer au client » does.
    window.history.replaceState(null, '', '/clients/h1/remplir/envoi')
    expect(gestureOf(s, document, true)?.id).toBe('next')
    window.history.replaceState(null, '', '/')
  })

  it('lifts the card over a side panel’s button once the panel has slid in', () => {
    // BO-80's « Simuler un virement reçu », the foot of a panel that slides in from the right
    // (the replay of 12 December after #1040): found off to the right, under the card 300 ms on.
    vi.useFakeTimers()
    try {
      window.innerHeight = 900
      document.body.innerHTML = `<div class="iv-sidepanel" style="position: fixed; right: 0">
        <div class="iv-sidepanel__foot"><a id="sim" href="/operations?ordre=o1&simuler=virement">x</a></div></div>
        <div class="iv-guidedock" style="bottom: 24px"></div>`
      const box = (top: number, bottom: number, left: number, right: number) =>
        ({ top, bottom, left, right }) as DOMRect
      const sim = document.getElementById('sim') as HTMLElement
      const dock = document.querySelector('.iv-guidedock') as HTMLElement
      // The card where its `bottom` puts it, 368 px tall: a lifted card is no longer over the
      // target, and is put back before it is measured again.
      dock.getBoundingClientRect = () => {
        const bottom = 900 - Number.parseInt(dock.style.bottom, 10)
        return box(bottom - 368, bottom, 1056, 1416)
      }
      sim.getBoundingClientRect = () => box(840, 884, 1700, 1926)
      const stop = keepLifted(sim, dock)
      expect(dock.style.bottom).toBe('24px')
      sim.getBoundingClientRect = () => box(840, 884, 1190, 1416)
      vi.advanceTimersByTime(400)
      expect(dock.style.bottom).toBe('68px')
      // Measured again while lifted (settled, a resize): still lifted, never stacked.
      vi.advanceTimersByTime(800)
      window.dispatchEvent(new Event('resize'))
      expect(dock.style.bottom).toBe('68px')
      stop()
      expect(dock.style.bottom).toBe('24px')
      // Stopped: measured no more, by a timer or a resize.
      vi.advanceTimersByTime(1200)
      window.dispatchEvent(new Event('resize'))
      expect(dock.style.bottom).toBe('24px')
    } finally {
      vi.useRealTimers()
    }
  })

  it('lifts the card again as a pinned bar rises with its section’s end', () => {
    // INV-48's « Confirmer avec un code », in the bar pinned at the bottom of the page's section
    // (the replay of 12 December after #1047): near the section's end, a scroll lifts the bar off
    // the screen's bottom and under a card lifted for where it was.
    vi.useFakeTimers({
      toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame', 'cancelAnimationFrame'],
    })
    try {
      window.innerHeight = 900
      document.body.innerHTML = `<main id="page"><section><div class="iv-actionbar" style="position: sticky; bottom: 0">
        <button id="code">Confirmer avec un code</button></div></section></main>
        <div class="iv-guidedock" style="bottom: 24px"><p id="text">x</p></div>`
      const box = (top: number, bottom: number, left: number, right: number) =>
        ({ top, bottom, left, right }) as DOMRect
      const code = document.getElementById('code') as HTMLElement
      const dock = document.querySelector('.iv-guidedock') as HTMLElement
      dock.getBoundingClientRect = () => {
        const bottom = 900 - Number.parseInt(dock.style.bottom, 10)
        return box(bottom - 368, bottom, 1056, 1416)
      }
      code.getBoundingClientRect = () => box(849, 893, 1162, 1376)
      const added = vi.spyOn(window, 'addEventListener')
      const removed = vi.spyOn(window, 'removeEventListener')
      const stop = keepLifted(code, dock)
      expect(dock.style.bottom).toBe('59px')
      const at = (top: number) => {
        code.getBoundingClientRect = () => box(top, top + 44, 1162, 1376)
      }
      // Two scrolls in a frame, from the page's scrolling element: measured once, at the frame.
      const page = document.getElementById('page') as HTMLElement
      at(792)
      page.dispatchEvent(new Event('scroll'))
      page.dispatchEvent(new Event('scroll'))
      expect(dock.style.bottom).toBe('59px')
      vi.advanceTimersByTime(20)
      expect(dock.style.bottom).toBe('116px')
      // The bar rises on as the visitor scrolls on: measured again at each frame.
      at(692)
      document.dispatchEvent(new Event('scroll'))
      vi.advanceTimersByTime(20)
      expect(dock.style.bottom).toBe('216px')
      // A scroll inside the card: the card left as it is.
      at(792)
      document.getElementById('text')?.dispatchEvent(new Event('scroll'))
      vi.advanceTimersByTime(20)
      expect(dock.style.bottom).toBe('216px')
      // Stopped with frames due (two scrolls in a frame): measured no more, by them or by a
      // later scroll.
      document.dispatchEvent(new Event('scroll'))
      document.dispatchEvent(new Event('scroll'))
      stop()
      expect(dock.style.bottom).toBe('24px')
      vi.advanceTimersByTime(20)
      document.dispatchEvent(new Event('scroll'))
      vi.advanceTimersByTime(20)
      expect(dock.style.bottom).toBe('24px')
      // Its scroll listener taken off with it.
      const listener = added.mock.calls.find(([type]) => type === 'scroll')?.[1]
      expect(
        removed.mock.calls.some(([type, fn, options]) => {
          return type === 'scroll' && fn === listener && (options as { capture?: boolean })?.capture
        }),
      ).toBe(true)
    } finally {
      vi.useRealTimers()
    }
  })

  it('lifts the card over a target the page pins under it, and puts it back', () => {
    // J3's « Commencer », in the sticky action bar at the bottom of the screen (8 December).
    window.innerHeight = 900
    document.body.innerHTML = `<main><div class="iv-actionbar" style="position: sticky; bottom: 0">
      <button id="go">Commencer</button></div><p id="free">x</p></main>
      <div class="iv-guidedock" style="bottom: 24px"></div>`
    const box = (top: number, bottom: number, left: number, right: number) =>
      ({ top, bottom, left, right }) as DOMRect
    const go = document.getElementById('go') as HTMLElement
    const dock = document.querySelector('.iv-guidedock') as HTMLElement
    go.getBoundingClientRect = () => box(850, 890, 1200, 1340)
    dock.getBoundingClientRect = () => box(380, 876, 1040, 1400)
    const back = liftOver(go, dock)
    expect(dock.style.bottom).toBe('58px')
    expect(dock.style.maxHeight).toBe('818px')
    back()
    expect(dock.style.bottom).toBe('24px')
    expect(dock.style.maxHeight).toBe('')
    // At 390 px, the card is the bottom sheet, full width: lifted the same.
    window.innerHeight = 844
    go.getBoundingClientRect = () => box(790, 834, 16, 374)
    dock.getBoundingClientRect = () => box(500, 844, 0, 390)
    const sheet = liftOver(go, dock)
    expect(dock.style.bottom).toBe('62px')
    sheet()
    window.innerHeight = 900
    dock.getBoundingClientRect = () => box(380, 876, 1040, 1400)
    // Above the card: left as it is.
    go.getBoundingClientRect = () => box(300, 340, 1200, 1340)
    liftOver(go, dock)
    expect(dock.style.bottom).toBe('24px')
    // Too little room above the target for the card to stay readable: left as it is.
    go.getBoundingClientRect = () => box(150, 190, 1200, 1340)
    dock.getBoundingClientRect = () => box(100, 876, 1040, 1400)
    liftOver(go, dock)
    expect(dock.style.bottom).toBe('24px')
    dock.getBoundingClientRect = () => box(380, 876, 1040, 1400)
    // Beside the card: left as it is.
    go.getBoundingClientRect = () => box(850, 890, 300, 420)
    liftOver(go, dock)
    expect(dock.style.bottom).toBe('24px')
    // A target that scrolls with the page: the page's to scroll, the card stays.
    const free = document.getElementById('free') as HTMLElement
    free.getBoundingClientRect = () => box(850, 890, 1200, 1340)
    liftOver(free, dock)
    expect(dock.style.bottom).toBe('24px')
  })

  it('points at the tab the step opens on, on another tab of its page (X1’s step 5)', () => {
    const reports = step(5, {
      at: '/documents?onglet=fonds',
      reach: '^/documents/[^/]+$',
      points: '.iv-apptab[id$="-tab-funds"]',
    })
    const page = `<main><div role="tablist">
      <button role="tab" class="iv-apptab" id="t-tab-mine">Mes documents</button>
      <button role="tab" class="iv-apptab" id="t-tab-funds">Documents des fonds</button></div>
      <a href="/documents/mine-1" id="mine">Bulletin</a></main>
      <nav><a href="/documents" id="menu">Documents</a></nav>`
    const paint = () => {
      for (const e of document.querySelectorAll('a, button'))
        e.getClientRects = () => [{}] as unknown as DOMRectList
    }
    // « Mes documents », opened by the menu: the funds' tab, not one of her own documents.
    window.history.replaceState(null, '', '/documents')
    document.body.innerHTML = page
    paint()
    expect(gestureOf(reports)?.id).toBe('t-tab-funds')
    // The funds' tab open: a report of a fund.
    window.history.replaceState(null, '', '/documents?onglet=fonds')
    document.body.innerHTML = '<main><a href="/documents/report-1" id="report">Rapport</a></main>'
    paint()
    expect(gestureOf(reports)?.id).toBe('report')
    // Empty « Mes documents »: never left without a gesture.
    window.history.replaceState(null, '', '/documents')
    document.body.innerHTML = page.replace('<a href="/documents/mine-1" id="mine">Bulletin</a>', '')
    paint()
    expect(gestureOf(reports)?.id).toBe('t-tab-funds')
    window.history.replaceState(null, '', '/')
  })

  it('says the step on its own gesture, the way only away from its page', () => {
    // Claire's step 3: a source she cites opens another page, on the step's own page.
    const source = step(3, { reach: '^/assistante$', clicks: '.iv-source' })
    document.body.innerHTML =
      '<main><a class="iv-source" href="/fonds/f1" id="src">VCE 3</a></main>'
    const link = document.getElementById('src')
    const on = { form: false, filledHere: false }
    expect(bubbleOf(source, link, { ...on, here: true })).toBe('step')
    expect(bubbleOf(source, link, { ...on, here: false })).toBe('way')
    expect(bubbleOf(source, link, { form: true, filledHere: false, here: true })).toBe('fill')
    expect(bubbleOf(source, link, { form: true, filledHere: true, here: true })).toBe('send')
    // A piece to drop before any field shows (INV-106): the drop zone says so.
    document.body.innerHTML =
      '<main><form id="f"><label id="zone">Choisir un fichier <input type="file"></label></form></main>'
    const zone = document.getElementById('zone')
    expect(bubbleOf(source, zone, { form: true, filledHere: false, here: true })).toBe('drop')
    expect(
      bubbleOf(source, document.getElementById('f'), { form: true, filledHere: false, here: true }),
    ).toBe('fill')
  })

  it('once filled with no button to send it, leaves the bubble to the step (INV-79)', () => {
    document.body.innerHTML = `<main><form><input type="radio" name="rachat" value="all" checked id="all">
      <button type="button" id="code">Recevoir le code</button></form></main>`
    for (const e of document.querySelectorAll('input, button'))
      e.getClientRects = () => [{}] as unknown as DOMRectList
    const example = { page: '^/portefeuille/p1/rachat$', fields: { rachat: 'all' } }
    expect(formGesture(example, false)?.id).toBe('all')
    expect(formGesture(example, true)).toBe(null)
  })

  it('reads the example’s answers on the page, typed by hand or filled (INV-106)', () => {
    document.body.innerHTML = `<main>
      <input type="radio" name="other" value="yes"><input type="radio" name="other" value="no" id="no">
      <input type="radio" name="mode" value="read" checked><input type="radio" name="mode" value="type" id="type">
      <select name="civility"><option value="M.">M.</option><option value="Mme">Mme</option></select>
      <input name="lastName" value=""><input type="checkbox" name="ok" id="ok"></main>`
    const ask = (fields: Record<string, string | boolean>) => answered({ fields })
    expect(ask({ other: 'no' })).toBe(false)
    ;(document.getElementById('no') as HTMLInputElement).checked = true
    expect(ask({ other: 'no' })).toBe(true)
    // Asked with none ticked, any answer is one (« Oui » by hand, the review after the fifth
    // replay); answered ahead by the page (J2's entry mode), only the example's.
    expect(ask({ other: 'yes' })).toBe(true)
    expect([ask({ mode: 'type' }), ask({ mode: 'read' })]).toEqual([false, true])
    ;(document.getElementById('type') as HTMLInputElement).checked = true
    expect(ask({ mode: 'type' })).toBe(true)
    expect([ask({ civility: 'Mme' }), ask({ civility: 'M.' })]).toEqual([false, true])
    expect(ask({ lastName: 'Arnaud' })).toBe(false)
    ;(document.querySelector('[name="lastName"]') as HTMLInputElement).value = 'Moi'
    expect(ask({ lastName: 'Arnaud' })).toBe(true)
    expect(ask({ ok: true })).toBe(false)
    ;(document.getElementById('ok') as HTMLInputElement).checked = true
    expect([ask({ ok: true }), ask({ missing: 'x' }), answered(undefined)]).toEqual([
      true,
      false,
      false,
    ])
  })

  it('answered, a step that names its way on points it, not the form again (J10, step 3)', () => {
    window.history.replaceState(null, '', '/profil/dossier/mise-a-jour')
    document.body.innerHTML = `<main><form><section id="u-identity">
      <label><input type="radio" name="inv-id-other" value="yes" id="yes"></label>
      <label><input type="radio" name="inv-id-other" value="no" id="no"></label>
      <button type="button" class="iv-button iv-button--primary" id="identity">Confirmer</button>
      </section><button id="send">Envoyer</button></form></main>`
    for (const e of document.querySelectorAll('input, button, label'))
      e.getClientRects = () => [{}] as unknown as DOMRectList
    const update = step(3, {
      at: '/profil/dossier/mise-a-jour',
      reach: '^/profil/dossier/mise-a-jour$',
      file: 'updated',
      points: '#u-identity .iv-button--primary || .iv-confirmbar .iv-button',
    })
    const example = {
      page: '^/profil/dossier/mise-a-jour$',
      piece: { kind: 'identity' },
      fields: { 'inv-id-other': 'no' },
    }
    const on = {
      step: update,
      example,
      here: true,
      audience: 'investor' as const,
      play: true,
      seen: new Set<string>(),
    }
    expect(stepGesture({ ...on, filledHere: false })).toMatchObject({ form: true, filled: false })
    expect(stepGesture({ ...on, filledHere: false }).el?.id).toBe('yes')
    // Answered by hand: the step's own way on.
    ;(document.getElementById('no') as HTMLInputElement).checked = true
    const by = stepGesture({ ...on, filledHere: false })
    expect([by.el?.id, by.form, by.filled]).toEqual(['identity', false, true])
    // A step that names none sends the form, filled.
    const plain = stepGesture({ ...on, step: { ...update, points: undefined }, filledHere: true })
    expect([plain.el?.id, plain.form]).toEqual(['send', true])
    // What it points at hidden, or only in the guide's card: the form's own button.
    const identity = document.getElementById('identity')
    if (identity) identity.getClientRects = () => [] as unknown as DOMRectList
    const hidden = stepGesture({ ...on, filledHere: true })
    expect([hidden.el?.id, hidden.form]).toEqual(['send', true])
    const card = document.createElement('div')
    card.className = 'iv-guidecard'
    card.innerHTML = '<div class="iv-confirmbar"><button class="iv-button">Confirmer</button></div>'
    document.body.append(card)
    for (const e of card.querySelectorAll('button'))
      e.getClientRects = () => [{}] as unknown as DOMRectList
    const guide = stepGesture({ ...on, filledHere: true })
    expect([guide.el?.id, guide.form]).toEqual(['send', true])
    card.remove()
    // A page of the step without what it points at (J5's sign-in): the form's own button.
    document.getElementById('u-identity')?.remove()
    const elsewhere = stepGesture({ ...on, filledHere: true })
    expect([elsewhere.el?.id, elsewhere.form]).toEqual(['send', true])
    window.history.replaceState(null, '', '/')
  })

  it('points again at a field of the example the page draws anew empty once filled (INV-41)', () => {
    window.history.replaceState(null, '', '/dossier/identite')
    const page = (checked: '' | 'yes' | 'no') => {
      const radio = (v: string) =>
        `<label><input type="radio" name="inv-id-other" value="${v}" id="other-${v}"${checked === v ? ' checked' : ''}> ${v}</label>`
      document.body.innerHTML = `<main><label>Nom <input name="lastName" value="A"></label>
        <fieldset><legend>Autre nationalité ?</legend>${radio('yes')}${radio('no')}</fieldset>
        <button type="button" class="iv-button iv-button--primary iv-journey__next" id="go"${checked ? '' : ' aria-disabled="true"'}>Continuer</button></main>`
      for (const e of document.querySelectorAll('input, button, fieldset, main, label'))
        e.getClientRects = () => [{}] as unknown as DOMRectList
    }
    const on = {
      step: step(2, { at: '/dossier/identite', reach: '^/dossier/[a-z-]+$', file: 'submitted' }),
      example: {
        page: '^/dossier/identite$',
        piece: { kind: 'identity' },
        blocks: [{ kind: 'identity', data: {} }],
        fields: { 'inv-id-other': 'no' },
      },
      here: true,
      audience: 'investor' as const,
      play: true,
      seen: new Set<string>(),
      filledHere: true,
    }
    // Filled before the piece was read, the answer drawn anew empty: its example's answer.
    page('')
    expect(stepGesture(on).el?.id).toBe('other-no')
    // Answered, whichever way: the rail's « Continuer ».
    page('yes')
    expect(stepGesture(on).el?.id).toBe('go')
    page('no')
    expect(stepGesture(on).el?.id).toBe('go')
    // An exploration guesses nothing (PRD 6.6); away from the step's pages, nothing either.
    page('')
    expect(stepGesture({ ...on, play: false }).el?.id).not.toBe('other-no')
    expect(stepGesture({ ...on, here: false }).el?.id).not.toBe('other-no')
    window.history.replaceState(null, '', '/')
  })

  // J2, J3 after #1030: the card's front read and every value accepted, « Continuer » waited for
  // its back, and the bubble rested on the page (« Déposer l'exemple » was gone).
  it('points at the back a card still asks once the page is filled, by the example or by hand', () => {
    window.history.replaceState(null, '', '/dossier/identite')
    const page = (back: boolean, answered = true) => {
      document.body.innerHTML = `<main><section><p>Carte nationale d’identité</p>${
        back
          ? '<div class="iv-drop" id="back"><p>Glissez ici le verso</p><input type="file" hidden></div>'
          : ''
      }</section><fieldset><input type="radio" name="inv-id-other" value="yes">
        <input type="radio" name="inv-id-other" value="no"${answered ? ' checked' : ''}></fieldset>
        <div class="iv-drop" id="outside"><input type="file" disabled></div>
        <button type="button" class="iv-button iv-button--primary iv-journey__next" id="go"${back ? ' aria-disabled="true"' : ''}>Continuer</button></main>`
      for (const e of document.querySelectorAll('input, button, main, div, section, fieldset'))
        e.getClientRects = () => [{}] as unknown as DOMRectList
    }
    const on = {
      step: step(2, { at: '/dossier/identite', reach: '^/dossier/[a-z-]+$', file: 'submitted' }),
      example: {
        page: '^/dossier/identite$',
        piece: { kind: 'identity' },
        fields: { 'inv-id-other': 'no' },
      },
      here: true,
      audience: 'investor' as const,
      play: true,
      seen: new Set<string>(),
      filledHere: true,
    }
    page(true)
    const asked = stepGesture(on)
    expect([
      asked.el?.id,
      bubbleOf(on.step, asked.el, { ...asked, filledHere: true, here: true }),
    ]).toEqual(['back', 'drop'])
    // Answered by hand, « Remplir avec un exemple » never pressed: the back all the same.
    expect(stepGesture({ ...on, filledHere: false }).el?.id).toBe('back')
    // Not in an exploration, nor away from the step's pages; a disabled field is no zone.
    expect(stepGesture({ ...on, play: false }).el?.id).not.toBe('back')
    expect(stepGesture({ ...on, here: false }).el?.id).not.toBe('back')
    // Nothing answered yet: the page's own field leads, not the back.
    page(true, false)
    expect(stepGesture({ ...on, filledHere: false }).el?.id).not.toBe('back')
    // Its back filed: the rail's « Continuer ».
    page(false)
    expect(stepGesture(on).el?.id).toBe('go')
    // The example also fills the block (`FILE_PAGES`), the page saving as typed: the rail's
    // « Continuer » all the same, not the page marked again to fill (the replay after #1031).
    const filling = { ...on.example, blocks: [{ kind: 'identity', data: {} }] }
    const block = { ...on, step: { ...on.step, examples: [filling] }, example: filling }
    expect(stepGesture(block).el?.id).toBe('go')
    // A step that names its own gesture keeps it, filled, beside a free rail.
    document.querySelector('main')?.insertAdjacentHTML('beforeend', '<a href="/x" id="own">Lui</a>')
    const own = document.getElementById('own') as HTMLElement
    own.getClientRects = () => [{}] as unknown as DOMRectList
    expect(stepGesture({ ...block, step: { ...block.step, points: '#own' } }).el?.id).toBe('own')
    expect(stepGesture({ ...block, step: { ...block.step, clicks: '#own' } }).el?.id).toBe('own')
    // A step whose own gesture is on another of its pages (J2, J3: the summary's): a page of
    // blocks led as without it, filled by « Continuer », unfilled by the page to fill.
    const elsewhere = { ...block, step: { ...block.step, points: '#summary-only' } }
    expect(stepGesture(elsewhere).el?.id).toBe('go')
    // Answered by hand, the block's own fields unmeasured (a reading that gave nothing): the page
    // to fill, not « Continuer ». Nothing answered yet, the same; held, the back's zone.
    expect(stepGesture({ ...block, filledHere: false }).el?.id).not.toBe('go')
    page(false, false)
    expect(stepGesture({ ...block, filledHere: false }).el?.id).not.toBe('go')
    expect(stepGesture({ ...elsewhere, filledHere: false }).el).toBe(
      stepGesture({ ...block, filledHere: false }).el,
    )
    page(true)
    expect(stepGesture(block).el?.id).toBe('back')
    // A piece of one side (BO-82's notice), whose zone stays to add another: the step's way on.
    page(true)
    const notice = {
      ...on,
      step: { ...on.step, points: '#go' },
      example: { ...on.example, piece: { kind: 'notice' } },
    }
    expect(stepGesture(notice).el?.id).toBe('go')
    // A page of blocks only (INV-42), its rail always free: the page to fill, then « Continuer ».
    const blocksOnly = { page: '^/dossier/situation$', blocks: [{ kind: 'situation', data: {} }] }
    window.history.replaceState(null, '', '/dossier/situation')
    document.body.innerHTML = `<main><p>Situation</p><input name="income">
      <button type="button" class="iv-button iv-button--primary iv-journey__next" id="go">Continuer</button></main>`
    for (const e of document.querySelectorAll('input, button, main'))
      e.getClientRects = () => [{}] as unknown as DOMRectList
    const situation = {
      ...on,
      step: { ...on.step, examples: [blocksOnly] },
      example: blocksOnly,
      filledHere: false,
    }
    expect(stepGesture(situation).el?.tagName).toBe('MAIN')
    expect(stepGesture({ ...situation, filledHere: true }).el?.id).toBe('go')
    // The same with the step's gesture on another of its pages (the summary's, J2, J3).
    const away = { ...situation, step: { ...situation.step, points: '#summary-only' } }
    expect(stepGesture(away).el?.tagName).toBe('MAIN')
    expect(stepGesture({ ...away, filledHere: true }).el?.id).toBe('go')
    window.history.replaceState(null, '', '/dossier/identite')
    // The file field the sample goes in: free, outside the guide, a PDF's before a camera's.
    document.body.innerHTML = `<main><input type="file" id="off" disabled>
      <input type="file" id="camera" accept="image/jpeg,image/png"><input type="file" id="pdf"></main>
      <div class="iv-guidecard"><input type="file" id="mine"></div>`
    expect(fileAsked()?.id).toBe('pdf')
    document.getElementById('pdf')?.remove()
    expect(fileAsked()?.id).toBe('camera')
    document.getElementById('camera')?.remove()
    expect(fileAsked()).toBeNull()
    // Outside `main`, or in the guide, no zone.
    document.body.innerHTML = `<div class="iv-drop" id="far"><input type="file"></div><main></main>`
    for (const e of document.querySelectorAll('div, main'))
      e.getClientRects = () => [{}] as unknown as DOMRectList
    expect(dropZone()).toBeNull()
    // « Déposer l'exemple »: until deposited, then once more for a drop zone, never a third time.
    const at = '/dossier/identite'
    expect([
      offered(null, at, 'step'),
      offered({ path: at, times: 1 }, at, 'step'),
      offered({ path: at, times: 1 }, at, 'drop'),
      offered({ path: at, times: 2 }, at, 'drop'),
      offered({ path: '/dossier/banque', times: 2 }, at, 'step'),
    ]).toEqual([true, false, true, false, true])
    // A page with no file field left asks no piece: never offered (J10's update, both sides in).
    expect([
      offered(null, at, 'step', false),
      offered({ path: at, times: 1 }, at, 'drop', false),
    ]).toEqual([false, false])
    window.history.replaceState(null, '', '/')
  })

  it('points at each value the reading proposed before the page goes on (J3, INV-41)', () => {
    window.history.replaceState(null, '', '/dossier/identite')
    const proposed = (id: string, state = '') =>
      `<div class="iv-proposed inv-proposed${state}"><label>Nom <input name="${id}" value="A"></label>
      <p class="iv-proposed__tag">Lu sur votre document</p>${state ? '' : `<div><button type="button" class="iv-button" id="ok-${id}">Accepter</button></div>`}</div>`
    const page = (first: string) => {
      document.body.innerHTML = `<main><form>${proposed('lastName', first)}${proposed('firstNames')}
        <button type="submit" id="send">Continuer</button></form></main>`
      for (const e of document.querySelectorAll('input, button'))
        e.getClientRects = () => [{}] as unknown as DOMRectList
    }
    const on = {
      step: step(2, { at: '/dossier/identite', reach: '^/dossier/[a-z-]+$', file: 'submitted' }),
      example: {
        page: '^/dossier/identite$',
        piece: { kind: 'identity' },
        fields: { lastName: 'A' },
      },
      here: true,
      audience: 'investor' as const,
      play: true,
      seen: new Set<string>(),
      filledHere: true,
    }
    page('')
    expect(stepGesture(on).el?.id).toBe('ok-lastName')
    // Accepted, or typed over: the next one; none left, the page goes on.
    page(' iv-proposed--accepted')
    expect(stepGesture(on).el?.id).toBe('ok-firstNames')
    document.getElementById('ok-firstNames')?.parentElement?.remove()
    expect(stepGesture(on).el?.id).toBe('send')
    // Hidden, or the guide's own: never pointed.
    page('')
    const first = document.getElementById('ok-lastName')
    if (first) first.getClientRects = () => [] as unknown as DOMRectList
    expect(stepGesture(on).el?.id).toBe('ok-firstNames')
    page('')
    const card = document.createElement('div')
    card.className = 'iv-guidecard'
    card.append(document.querySelector('.iv-proposed') as Element)
    document.body.prepend(card)
    expect(stepGesture(on).el?.id).toBe('ok-firstNames')
    // Away from the step's pages, or in an exploration (which guesses no button): none pointed.
    expect(stepGesture({ ...on, here: false }).el?.id).not.toBe('ok-firstNames')
    expect(stepGesture({ ...on, play: false }).el?.id).not.toBe('ok-firstNames')
    window.history.replaceState(null, '', '/')
  })

  it('invites to fill a form the step’s example fills, then to submit it', () => {
    document.body.innerHTML = `
      <main><form><label>Nom <input name="lastName" id="name"></label>
      <button type="button" id="other">Annuler</button><button id="send">Commencer le dossier</button></form></main>`
    for (const e of document.querySelectorAll('input, button'))
      e.getClientRects = () => [{}] as unknown as DOMRectList
    const example = { page: '^/clients/nouveau$', fields: { lastName: 'Arnaud' } }
    expect(formGesture(example, false)?.id).toBe('name')
    expect(formGesture(example, true)?.id).toBe('send')
    expect(formGesture(undefined, false)).toBe(null)
  })

  it('points the page’s own form, never the hidden sign-out form before it (J6)', () => {
    // INV-106: a block the guide fills (`blocks`), the shell's sign-out form first in `main`.
    document.body.innerHTML = `<main><form data-signout="true" hidden id="out"></form>
      <form id="tax"><input id="tin"></form></main>`
    // A hidden element has no box in a browser (happy-dom draws one).
    document.getElementById('out')!.getClientRects = () => [] as unknown as DOMRectList
    document.getElementById('tax')!.getClientRects = () => [{}] as unknown as DOMRectList
    const example = {
      page: '^/profil/dossier/mise-a-jour$',
      blocks: [{ kind: 'tax_residence', data: {} }],
    }
    expect(formGesture(example, false)?.id).toBe('tax')
    // No form shown: none, and the step's own way on leads.
    document.getElementById('tax')!.getClientRects = () => [] as unknown as DOMRectList
    expect(formGesture(example, false)).toBe(null)
  })

  it('invites to fill nothing on a page of the step without the example’s fields (J9)', () => {
    // BO-84's preview of the quarter: a form to launch it, none of the example's fields.
    document.body.innerHTML = `<main><form id="go"><button id="launch">Lancer</button></form></main>`
    for (const e of document.querySelectorAll('form, button'))
      e.getClientRects = () => [{}] as unknown as DOMRectList
    const example = {
      page: '^/partenaires/retrocessions/lancer$',
      fields: { quarter: '2026-07-01' },
    }
    expect(formGesture(example, false)).toBe(null)
    // A page that saves its blocks as one types keeps its form as the place to fill.
    expect(formGesture({ ...example, blocks: [] }, false)?.id).toBe('go')
  })

  it('keeps « Étape suivante » shut until then, and it makes no gesture', async () => {
    nav.path = '/'
    render(play())
    expect(next()?.getAttribute('aria-disabled')).toBe('true')
    act(() => next()?.click())
    await settle()
    expect(moves()).toEqual([])
  })

  it('opens it on the step’s page, and moves one step forward on this page', async () => {
    nav.path = '/portefeuille'
    answer = () => ({ step: 2, href: '/parcours/reprendre?run=r1' })
    render(play())
    expect(next()?.getAttribute('aria-disabled')).toBe(null)
    act(() => next()?.click())
    await settle()
    expect(moves()).toEqual([{ step: 2 }])
    expect(document.querySelector('.iv-guidecard__do')?.textContent).toBe('Instruction 2')
    // The next step's pages read again: the order the step before created (J1, step 2).
    expect(nav.refreshed).toBe(1)
  })

  it('reads a step again while its pages name an id its file had not, once per address', async () => {
    nav.path = '/souscriptions/o1/montant'
    // `core` gives a step whose id is not known yet no page to reach (`stepsFor`).
    const unresolved = () => play({ steps: [step(1, { reach: '^$' })] })
    render(unresolved())
    await settle()
    expect(nav.refreshed).toBe(1)
    // The page read again brings the same step: no second read on the same address.
    act(() => root?.render(<JourneyGuide play={unresolved()} audience="investor" locale="fr" />))
    await settle()
    expect(nav.refreshed).toBe(1)
    nav.path = '/souscriptions/o1/envoi'
    act(() => root?.render(<JourneyGuide play={unresolved()} audience="investor" locale="fr" />))
    await settle()
    expect(nav.refreshed).toBe(2)
    nav.refreshed = 0
    // Read again, the step points nothing until its new steps come, then its gesture again: the
    // gesture of the step as it was would lead astray (J2's identity page, after #1033).
    nav.path = '/souscriptions/o1/signature'
    window.history.replaceState(null, '', nav.path)
    render(unresolved(), '<a id="home" href="/">Accueil</a>')
    await act(async () => await new Promise((r) => setTimeout(r, 60)))
    const home = () => Boolean(document.getElementById('home')?.getAttribute('aria-describedby'))
    expect([nav.refreshed, home()]).toEqual([1, false])
    act(() => root?.render(<JourneyGuide play={unresolved()} audience="investor" locale="fr" />))
    await act(async () => await new Promise((r) => setTimeout(r, 60)))
    expect(home()).toBe(true)
    // A read that never answers keeps the bubble back no longer than `REFRESH_WAIT_MS`.
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    try {
      render(unresolved(), '<a id="home" href="/">Accueil</a>')
      await act(async () => {
        vi.advanceTimersByTime(REFRESH_WAIT_MS - 100)
      })
      await act(async () => await new Promise<void>((r) => requestAnimationFrame(() => r())))
      expect(home()).toBe(false)
      await act(async () => {
        vi.advanceTimersByTime(200)
      })
    } finally {
      vi.useRealTimers()
    }
    await act(async () => await new Promise((r) => setTimeout(r, 60)))
    expect(home()).toBe(true)
    nav.refreshed = 0
    // A group of the pattern (`(?:`) is no id.
    render(play({ steps: [step(1, { reach: '^/souscriptions/(?:montant|envoi)$' })] }))
    await settle()
    expect(nav.refreshed).toBe(0)
  })
})

describe('the guide on the pages passed, and on a journey to play (the replay of 8 December)', () => {
  const wait = () => act(async () => await new Promise((r) => setTimeout(r, 60)))
  const pointed = (id: string) =>
    Boolean(document.getElementById(id)?.getAttribute('aria-describedby'))
  const go = (path: string, page: string) => {
    nav.path = path
    window.history.replaceState(null, '', path)
    const main = document.querySelector('main')
    if (main) main.innerHTML = page
  }

  // The kit's `Button` locks by `aria-disabled` (INV-49's « Continuer »), a plain button by
  // `disabled`: either one taken off in place, no node added, moves the bubble on.
  it.each([
    ['aria-disabled', 'aria-disabled="true"'],
    ['disabled', 'disabled'],
  ])(
    'moves on to the rail’s « Continuer » once it is set free in place, by %s (INV-49)',
    async (attribute, locked) => {
      const rects = vi
        .spyOn(Element.prototype, 'getClientRects')
        .mockImplementation(() => [{}] as unknown as DOMRectList)
      const steps = [
        step(1, {
          app: 'investor',
          at: '/souscrire/o1/fonds',
          reach: '^/souscrire/o1/[a-z-]+$',
          file: 'signed',
        }),
        step(2),
      ]
      go('/souscrire/o1/fonds', '')
      render(
        play({ kind: 'play', steps, validated: false }),
        `<button class="iv-button iv-button--primary" id="kid">Ouvrir</button>
      <button class="iv-button iv-button--primary iv-journey__next" id="go" ${locked}>Continuer</button>`,
      )
      for (let i = 0; i < 5; i++) await wait()
      expect([pointed('kid'), pointed('go')]).toEqual([true, false])
      // The document opened, the page read again: « Continuer » free, no node added.
      act(() => document.getElementById('go')?.removeAttribute(attribute))
      await wait()
      expect([pointed('kid'), pointed('go')]).toEqual([false, true])
      rects.mockRestore()
    },
  )

  it('never points again a page of the step it passed, also after a reload', async () => {
    const rects = vi
      .spyOn(Element.prototype, 'getClientRects')
      .mockImplementation(() => [{}] as unknown as DOMRectList)
    window.sessionStorage.clear()
    const steps = [
      step(1, {
        app: 'investor',
        at: '/clients/h1/portefeuille',
        reach: '^/clients/h1(?:/portefeuille|/rachat)?$',
        file: 'prepared',
      }),
      step(2),
    ]
    const value = play({ kind: 'play', steps, validated: false })
    go('/clients/h1', '')
    render(value, '<a href="/clients/h1/portefeuille" id="pf">Portefeuille</a>')
    await wait()
    expect(pointed('pf')).toBe(true)
    const portfolio =
      '<a href="/clients/h1" id="sum">Synthèse</a><a href="/clients/h1/rachat" id="redeem">Demander un rachat</a>'
    go('/clients/h1/portefeuille', portfolio)
    act(() => root?.render(<JourneyGuide play={value} audience="investor" locale="fr" />))
    await wait()
    expect([pointed('sum'), pointed('redeem')]).toEqual([false, true])
    // A reload: the pages passed are the tab's, for this run's step.
    act(() => root?.unmount())
    root = undefined
    document.body.innerHTML = ''
    go('/clients/h1/portefeuille', '')
    render(value, portfolio)
    await wait()
    expect([pointed('sum'), pointed('redeem')]).toEqual([false, true])
    // Another run at the same step starts with no page passed.
    act(() => root?.unmount())
    root = undefined
    document.body.innerHTML = ''
    go('/clients/h1', '')
    render({ ...value, run: 'r2' }, '<a href="/clients/h1/portefeuille" id="pf">Portefeuille</a>')
    await wait()
    expect(pointed('pf')).toBe(true)
    rects.mockRestore()
    window.sessionStorage.clear()
  })

  it('guesses the one button of a page with no link for a journey to play, never for a reading', async () => {
    const rects = vi
      .spyOn(Element.prototype, 'getClientRects')
      .mockImplementation(() => [{}] as unknown as DOMRectList)
    // J10's step 2, which waits on no file, on INV-04 « Bienvenue ».
    const steps = [step(1, { at: '/profil/x', reach: '^/profil/x$' }), step(2)]
    const accept = '<button class="iv-button iv-button--primary" id="accept">J’ai lu</button>'
    go('/bienvenue', '')
    render(play({ kind: 'play', steps }), accept)
    await wait()
    expect(pointed('accept')).toBe(true)
    act(() => root?.unmount())
    root = undefined
    document.body.innerHTML = ''
    render(play({ kind: 'play', steps, reading: true }), accept)
    await wait()
    expect(pointed('accept')).toBe(false)
    rects.mockRestore()
  })
})

describe('a modal window (PRD 4.1, rule 9; D0 v120, ruling 2)', () => {
  it('folds the card into its pill while it is open, and opens it again after', async () => {
    nav.path = '/portefeuille'
    render(play())
    expect(document.querySelector('section.iv-guidecard')).not.toBe(null)
    const scrim = document.createElement('div')
    scrim.setAttribute('role', 'dialog')
    scrim.setAttribute('aria-modal', 'true')
    act(() => document.body.append(scrim))
    await settle()
    expect(document.querySelector('section.iv-guidecard')).toBe(null)
    expect(document.querySelector('.iv-guidedock--pill .iv-guidepill')).not.toBe(null)
    act(() => scrim.remove())
    await settle()
    expect(document.querySelector('section.iv-guidecard')).not.toBe(null)
  })

  it('keeps the pill off the window’s action it would cover, and puts it back after', async () => {
    nav.path = '/portefeuille'
    const box = (top: number, bottom: number, left: number, right: number) =>
      ({ top, bottom, left, right }) as DOMRect
    const rects = vi
      .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
      .mockImplementation(function (this: HTMLElement) {
        if (this.classList.contains('iv-guidedock')) return box(830, 876, 1216, 1416)
        if (this.id === 'next') return box(828, 872, 1233, 1408)
        return box(0, 0, 0, 0)
      })
    render(play())
    const scrim = document.createElement('div')
    scrim.setAttribute('role', 'dialog')
    scrim.setAttribute('aria-modal', 'true')
    act(() => document.body.append(scrim))
    await settle()
    const dock = document.querySelector<HTMLElement>('.iv-guidedock')
    expect(dock?.style.transform).toBe('')
    // « Document suivant » comes with the document read, after the window opened.
    act(() => {
      scrim.innerHTML = '<button id="next">Document suivant</button>'
      ;(scrim.firstElementChild as HTMLElement).getClientRects = () =>
        [{}] as unknown as DOMRectList
    })
    await settle()
    await new Promise((r) => setTimeout(r, 50))
    await settle()
    expect(dock?.style.transform).toBe(`translateY(${-(876 - 828 + 8)}px)`)
    act(() => scrim.remove())
    await settle()
    expect(dock?.isConnected && dock.style.transform).not.toBe(`translateY(${-(876 - 828 + 8)}px)`)
    rects.mockRestore()
  })

  it('keeps the pill in a top corner below the window’s action it would cover', async () => {
    nav.path = '/portefeuille'
    const box = (top: number, bottom: number, left: number, right: number) =>
      ({ top, bottom, left, right }) as DOMRect
    const rects = vi
      .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
      .mockImplementation(function (this: HTMLElement) {
        if (this.classList.contains('iv-guidedock')) return box(16, 62, 1216, 1416)
        if (this.id === 'close') return box(20, 60, 1233, 1408)
        return box(0, 0, 0, 0)
      })
    render(play({ corner: 'top-right' }))
    const scrim = document.createElement('div')
    scrim.setAttribute('role', 'dialog')
    scrim.setAttribute('aria-modal', 'true')
    scrim.innerHTML = '<button id="close">Fermer le document</button>'
    ;(scrim.firstElementChild as HTMLElement).getClientRects = () => [{}] as unknown as DOMRectList
    act(() => document.body.append(scrim))
    await settle()
    await new Promise((r) => setTimeout(r, 50))
    await settle()
    expect(document.querySelector<HTMLElement>('.iv-guidedock')?.style.transform).toBe(
      `translateY(${60 + 8 - 16}px)`,
    )
    act(() => scrim.remove())
    rects.mockRestore()
  })
})

describe('a relay (PRD 4.2, DL-09)', () => {
  it('is offered, never forced: nothing moves until the visitor goes', async () => {
    nav.path = '/portefeuille'
    answer = () => ({ step: 2, href: 'https://partner.1vest.app/parcours/reprendre?run=r1' })
    render(
      play({
        steps: [
          step(1),
          step(2, {
            app: 'partner',
            profile: 'adviser',
            face: face('Julien Abadie'),
            relay: {
              who: 'Julien Abadie, conseiller',
              what: 'Espace partenaires : Étape 2',
              action: 'Passer à l’espace partenaires',
            },
          }),
        ],
      }),
    )
    act(() => next()?.click())
    await settle()
    expect(moves()).toEqual([])
    const offer = document.querySelector('.iv-guidecard__relay')
    expect(offer?.textContent?.includes('Julien Abadie')).toBe(true)
    // Drawn on the step it hands over to, with no « Étape suivante » and no status line.
    expect(document.querySelector('.iv-guidecard__do')?.textContent).toBe('Instruction 2')
    expect(document.querySelector('.iv-guidecard__foot .iv-button')).toBe(null)
    expect(document.querySelector('.iv-guidecard__status')).toBe(null)
    const later = [...(offer?.querySelectorAll('button') ?? [])].at(-1)
    act(() => later?.click())
    expect(document.querySelector('.iv-guidecard__relay')).toBe(null)
    act(() => next()?.click())
    await settle()
    act(() => document.querySelector<HTMLButtonElement>('.iv-guidecard__relay button')?.click())
    await settle()
    expect(moves()).toEqual([{ step: 2 }])
    expect(document.querySelector('.iv-guiderelay--app')).not.toBe(null)
  })

  it('then posts « Reprendre » there: a form, never an address opened', async () => {
    nav.path = '/portefeuille'
    const href = 'https://partner.1vest.app/parcours/reprendre?run=r1'
    answer = () => ({ step: 2, href })
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query.includes('reduce'),
      media: query,
      addEventListener() {},
      removeEventListener() {},
    }))
    const assign = vi.fn()
    vi.stubGlobal('location', { ...window.location, assign })
    render(
      play({
        steps: [
          step(1),
          step(2, {
            app: 'backoffice',
            profile: 'staff-admin',
            face: face('Camille Rochebrune'),
            relay: { who: 'Camille Rochebrune', what: 'Back-office : 2', action: 'Passer' },
          }),
        ],
      }),
    )
    act(() => next()?.click())
    await settle()
    act(() => document.querySelector<HTMLButtonElement>('.iv-guidecard__relay button')?.click())
    await settle()
    for (const button of document.querySelectorAll<HTMLButtonElement>('.iv-guiderelay button'))
      act(() => button.click())
    await act(async () => await new Promise((r) => setTimeout(r, 50)))
    expect(posts.map((p) => p.action)).toEqual([href])
    // The guide's corner goes with the relay, so the next application draws it there (D0 v137).
    expect(posts[0]?.fields.corner).toBe('bottom-left')
    expect(assign).not.toHaveBeenCalled()
  })

  it('says, for another role here, that the visitor stays in this application (D0 v129)', async () => {
    nav.path = '/portefeuille'
    render(
      play({
        steps: [
          step(1),
          step(2, {
            profile: 'other-client',
            face: face('Isabelle Kerjean'),
            relay: {
              who: 'Isabelle Kerjean, conformité',
              what: 'Espace investisseur : Étape 2',
              action: 'Continuer avec Isabelle Kerjean',
              hint: 'Vous restez dans l’espace investisseur ; le guide ouvre le profil d’Isabelle Kerjean.',
            },
          }),
        ],
      }),
    )
    act(() => next()?.click())
    expect(document.querySelector('.iv-guidecard__relay .iv-guidecard__hint')?.textContent).toBe(
      'Vous restez dans l’espace investisseur ; le guide ouvre le profil d’Isabelle Kerjean.',
    )
  })
})

describe('a step done on the state of its page (X2)', () => {
  it('waits for what the page must show, then validates it', async () => {
    nav.path = '/assistante'
    render(
      play({
        steps: [step(1, { reach: '^/assistante$', shows: '.iv-bubble--user' }), step(2)],
      }),
    )
    expect(next()?.getAttribute('aria-disabled')).toBe('true')
    const asked = document.createElement('div')
    asked.className = 'iv-bubble iv-bubble--user'
    await act(async () => {
      document.querySelector('main')?.append(asked)
      await new Promise((r) => setTimeout(r, 0))
    })
    expect(next()?.getAttribute('aria-disabled')).toBe(null)
  })

  it('validates a step that asks for a click on the click, not on the page', async () => {
    nav.path = '/assistante'
    render(
      play({
        steps: [step(1, { reach: '^/assistante$', clicks: '.iv-source' }), step(2)],
      }),
      '<a class="iv-source" href="#s">Source</a>',
    )
    expect(next()?.getAttribute('aria-disabled')).toBe('true')
    act(() => document.querySelector<HTMLAnchorElement>('main .iv-source')?.click())
    expect(next()?.getAttribute('aria-disabled')).toBe(null)
  })

  it('points the bubble at what the step asks for on its page, outside the guide', () => {
    document.body.innerHTML = `
      <div class="iv-guidecard"><button class="ask">x</button></div>
      <main><a href="/assistante">Claire</a><div class="iv-suggest"><button id="q">Question</button></div></main>`
    for (const e of document.querySelectorAll('a, button'))
      e.getClientRects = () => [{}] as unknown as DOMRectList
    const s = step(1, { reach: '^/assistante$', points: '.iv-suggest button' })
    expect(gestureOf(s, document, true)?.id).toBe('q')
    expect(gestureOf(s, document, false)?.getAttribute('href')).toBe('/assistante')
    expect(showsOf({ shows: '.ask' })).toBe(false)
  })

  it('points at the form the example fills on its page, not at « Retour » (PRD 4.1 rule 1)', () => {
    nav.path = '/operations/centralisation'
    window.history.replaceState(null, '', '/operations/centralisation')
    document.body.innerHTML = `<main><a href="/operations">Retour</a>
      <form id="f"><input name="part" /></form></main>`
    for (const e of document.querySelectorAll('a, form'))
      e.getClientRects = () => [{}] as unknown as DOMRectList
    const s = step(1, {
      reach: '^/operations(?:/centralisation)?$',
      examples: [{ page: '^/operations/centralisation$', fields: { part: 'c' } }],
    })
    expect(gestureOf(s, document, true)?.id).toBe('f')
    // Elsewhere, the link that leads to the step's page.
    expect(gestureOf({ ...s, examples: [] }, document, true)?.getAttribute('href')).toBe(
      '/operations',
    )
  })

  it('points at the first alternative shown, then a link that leads on (J8, J9)', () => {
    const s = step(1, {
      reach: '^/operations/echeances(?:/[^/]+)?$',
      points: 'form#amount || form#announce || a.new',
    })
    const page = (html: string) => {
      document.body.innerHTML = `<main>${html}</main>`
      for (const e of document.querySelectorAll('a, form'))
        e.getClientRects = () => [{}] as unknown as DOMRectList
    }
    page(
      '<a href="/operations/echeances">Retour</a><form id="announce"></form><form id="amount"></form>',
    )
    expect(gestureOf(s, document, true)?.id).toBe('amount')
    page('<a href="/operations/echeances">Retour</a><form id="announce"></form>')
    expect(gestureOf(s, document, true)?.id).toBe('announce')
    // The list: no form to fill, the link that opens it; with none, the step's own links.
    page(
      '<a href="/operations/echeances/1">Un</a><a class="new" href="/operations/echeances/annoncer">Annoncer</a>',
    )
    expect(gestureOf(s, document, true)?.className).toBe('new')
    page('<a href="/operations/echeances/1">Un</a>')
    expect(gestureOf(s, document, true)?.getAttribute('href')).toBe('/operations/echeances/1')
  })
})

describe('a move not recorded (D0 v129)', () => {
  it('keeps the step, says so with « Réessayer », and moves on the retry', async () => {
    nav.path = '/portefeuille'
    status = 503
    answer = () => ({})
    render(play())
    act(() => next()?.click())
    await settle()
    expect(document.querySelector('.iv-guidecard__fail')?.getAttribute('role')).toBe('alert')
    expect(document.querySelector('.iv-guidecard__foot .iv-button')).toBe(null)
    status = 200
    answer = () => ({ step: 2, href: '/parcours/reprendre?run=r1' })
    act(() => document.querySelector<HTMLButtonElement>('.iv-guidecard__fail button')?.click())
    await settle()
    expect(document.querySelector('.iv-guidecard__fail')).toBe(null)
    expect(document.querySelector('.iv-guidecard__do')?.textContent).toBe('Instruction 2')
  })
})

describe('the end (DL-11)', () => {
  it('ends on the last step only, then shows what was seen', async () => {
    nav.path = '/documents'
    answer = () => ({ ended: true })
    render(play({ step: 2 }))
    expect(next()?.textContent).toBe('Terminer le parcours')
    act(() => next()?.click())
    await settle()
    expect(moves()).toEqual([{ end: true }])
    expect(document.querySelector('.iv-journeyend')).not.toBe(null)
  })

  it('stays on the step when the end is refused, and says so', async () => {
    nav.path = '/documents'
    status = 422
    render(play({ step: 2 }))
    act(() => next()?.click())
    await settle()
    expect(document.querySelector('.iv-journeyend')).toBe(null)
    expect(document.querySelector('.iv-guidecard__fail b')?.textContent).toBe(
      'Le parcours n’a pas pu être terminé.',
    )
  })

  it('offers its follow-ups, says one that could not start, and copies the link', async () => {
    nav.path = '/documents'
    answer = (body) => (body.end ? { ended: true } : {})
    const writeText = vi.fn(async () => undefined)
    vi.stubGlobal('navigator', { ...navigator, share: undefined, clipboard: { writeText } })
    render(
      play({
        step: 2,
        next: [
          { id: 'X5', entry: 'head', kind: 'Un métier pas encore joué', title: 'R', meta: 'X5' },
        ],
      }),
    )
    act(() => next()?.click())
    await settle()
    expect(
      [...document.querySelectorAll('.iv-journeyend__seen li')].map((li) => li.textContent),
    ).toEqual(['Vu 1', 'Vu 2'])
    status = 404
    act(() => document.querySelector<HTMLButtonElement>('.iv-followup button')?.click())
    await settle()
    expect(document.querySelector('.iv-followup--failed .iv-followup__fail')).not.toBe(null)
    expect(posts).toEqual([])
    const share = [
      ...document.querySelectorAll<HTMLButtonElement>('.iv-journeyend__acts button'),
    ][0]
    act(() => share?.click())
    await settle()
    expect(writeText).toHaveBeenCalledWith('https://1vest.app#parcours-X1')
    expect(document.querySelector('.iv-journeyend__copied')?.getAttribute('role')).toBe('status')
  })
})

describe('a journey to play: the step done on its file, the example, the sample piece', () => {
  const fileStep = (n: number, extra: Partial<GuideStep> = {}) =>
    step(n, { app: 'partner', profile: 'adviser', reach: '^/x$', file: 'attested', ...extra })

  it('makes no gesture back to a step whose next page the visitor is already on (J2)', () => {
    const created = fileStep(1, { reach: '^/clients/nouveau$', file: 'created' })
    const fill = step(2, { app: 'partner', reach: '^/clients/c1/remplir/[a-z]+$' })
    const at = '/clients/c1/remplir/identite'
    expect(aheadOf(created, fill, at, 'partner')).toBe(true)
    expect(aheadOf(created, fill, '/clients', 'partner')).toBe(false)
    // A step done on its page has no file to wait on: it is not left behind.
    expect(aheadOf(step(1), fill, at, 'partner')).toBe(false)
    expect(aheadOf(created, undefined, at, 'partner')).toBe(false)
    // J5: the next step is the back office's, whose home is `/` too; on the investor home the
    // client's step keeps its gesture (« Portefeuille »).
    const redeem = fileStep(1, {
      app: 'investor',
      reach: '^(?:/|/portefeuille)$',
      file: 'received',
    })
    const office = step(2, { app: 'backoffice', reach: '^(?:/|/operations/rachats)$' })
    expect(aheadOf(redeem, office, '/', 'investor')).toBe(false)
    // Nor on a page both steps reach in one application.
    const same = { ...office, app: 'investor' as const }
    expect(aheadOf(redeem, same, '/', 'investor')).toBe(false)
    // A page of the next step only, but in another application than the one shown.
    const line = fileStep(1, { app: 'investor', reach: '^/portefeuille$', file: 'received' })
    expect(aheadOf(line, same, '/', 'investor')).toBe(true)
    expect(aheadOf(line, office, '/', 'investor')).toBe(false)
  })

  it('waits on the file, read again, then opens « Étape suivante » wherever the visitor is', async () => {
    let done = false
    answer = (body) => (body.check ? { step: 1, validated: done } : {})
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
    try {
      render(play({ kind: 'play', steps: [fileStep(1), fileStep(2)], validated: false }))
      await settle()
      expect(moves()).toEqual([{ check: true }])
      expect(next()?.getAttribute('aria-disabled')).toBe('true')
      done = true
      await act(async () => {
        vi.advanceTimersByTime(4000)
      })
      await settle()
      // Read on, done, while the next step is played in the same seat (`ahead`).
      expect(moves().length).toBeGreaterThanOrEqual(2)
      expect(moves().every((m) => (m as { check?: boolean }).check === true)).toBe(true)
      expect(next()?.getAttribute('aria-disabled')).toBe(null)
    } finally {
      vi.useRealTimers()
    }
  })

  it('follows the visitor who went on in the page: as far as the file went, never through a relay', async () => {
    // J1: the adviser chose the client and the fund, then went on in the page to send the order,
    // without « Étape suivante » (the owner on 15 December 2026).
    answer = (body) =>
      body.check ? { step: 1, validated: true, ahead: 3 } : body.step ? { step: body.step } : {}
    const relay = fileStep(4, { profile: 'run-client', app: 'investor' })
    render(
      play({
        kind: 'play',
        steps: [fileStep(1), fileStep(2), fileStep(3), relay],
        validated: true,
      }),
    )
    await settle()
    expect(moves()).toEqual([{ check: true }])
    // The step shows validated a moment, then the guide moves on its own.
    await act(async () => await new Promise((r) => setTimeout(r, FOLLOW_MS + 100)))
    await settle()
    expect(moves()).toContainEqual({ step: 3 })
    expect(document.querySelector('.iv-guidecard')?.textContent).toContain('Instruction 3')
    expect(nav.refreshed).toBeGreaterThan(0)
  })

  it('follows an exploration to the next step’s page reached in the same seat', async () => {
    answer = (body) => (body.step ? { step: body.step } : {})
    nav.path = '/documents'
    render(play())
    await act(async () => await new Promise((r) => setTimeout(r, FOLLOW_MS + 100)))
    await settle()
    expect(moves()).toEqual([{ step: 2 }])
    // A page of the step itself, or the next step's in another seat: the guide stays.
    calls.length = 0
    nav.path = '/portefeuille'
    render(play())
    nav.path = '/documents'
    render(play({ steps: [step(1), step(2, { reach: '^/documents$', profile: 'other' })] }))
    await act(async () => await new Promise((r) => setTimeout(r, FOLLOW_MS + 100)))
    expect(moves()).toEqual([])
    nav.path = '/'
  })

  it('opens the mailbox once on the client’s step, signed out: the way into their account', async () => {
    nav.path = '/connexion'
    const client = step(2, {
      app: 'investor',
      profile: 'run-client',
      reach: '^/y$',
      file: 'signed',
    })
    // Every e-mail opened already (its link brought the visitor here): the mailbox stays closed.
    mails = [
      {
        id: 'm1',
        to: 'Client du dossier',
        subject: 'Invitation',
        at: new Date().toISOString(),
        how: 'link',
      },
    ]
    window.localStorage.setItem('iv_mailbox_opened', JSON.stringify(['m1']))
    render(play({ kind: 'play', steps: [fileStep(1), client], step: 2, validated: false }))
    await settle()
    expect(Boolean(document.querySelector('.iv-scrim--modal'))).toBe(false)
    // A new one: the mailbox opens, on it.
    window.localStorage.clear()
    render(play({ kind: 'play', steps: [fileStep(1), client], step: 2, validated: false }))
    await settle()
    expect(Boolean(document.querySelector('.iv-scrim--modal'))).toBe(true)
    expect(document.querySelector('.iv-demomail__item[aria-current]') !== null).toBe(true)
  })

  it('takes the file’s answer as it is served, and asks nothing more once done before a relay', async () => {
    const said = 'Étape validée : la souscription est renseignée.'
    const relay = fileStep(2, { profile: 'staff-middle-office', app: 'backoffice' })
    render(play({ kind: 'play', steps: [fileStep(1, { done: said }), relay], validated: true }))
    await settle()
    expect(next()?.getAttribute('aria-disabled')).toBe(null)
    expect(moves()).toEqual([])
    // The step's own sentence, as D0 v120 draws it for J1.
    expect(document.body.textContent?.includes(said)).toBe(true)
  })

  const form = `<form>
    <input name="amount" value="" />
    <input type="radio" name="paymentMethod" value="direct_debit" />
    <input type="radio" name="paymentMethod" value="transfer" />
    <input type="checkbox" name="suitable" />
    <input type="file" name="report" />
  </form>`

  it('offers « Remplir avec un exemple » only once the page shows its fields (PAR-62, INV-41)', async () => {
    nav.path = '/attestation/2026'
    render(
      play({
        kind: 'play',
        steps: [
          fileStep(1, {
            examples: [{ page: '^/attestation/2026$', fields: { 'services-range': true } }],
          }),
          fileStep(2),
        ],
        validated: false,
      }),
      '<form><input name="review" /></form>',
    )
    await drawn()
    // A page of the step without its fields (the owner on 15 December 2026: never a button for
    // a form the screen does not show).
    expect(document.querySelector('.iv-guidecard__example button')).toBeNull()
    // The part of the page with them drawn (a piece read, another tab): offered.
    act(() => {
      const box = document.createElement('input')
      box.type = 'checkbox'
      box.name = 'services-range'
      document.querySelector('main form')?.append(box)
    })
    await drawn()
    expect(document.querySelector('.iv-guidecard__example button')).not.toBeNull()
    // Drawn but hidden (a closed panel): not offered.
    act(() => {
      const box = document.querySelector<HTMLInputElement>('input[name="services-range"]')
      if (box) box.getClientRects = () => [] as unknown as DOMRectList
      document.querySelector('main')?.append(document.createElement('p'))
    })
    await drawn()
    expect(document.querySelector('.iv-guidecard__example button')).toBeNull()
  })

  it('fills the page shown with the example, never submits it, and marks the form', async () => {
    nav.path = '/souscriptions/o/montant'
    const submitted = vi.fn()
    render(
      play({
        kind: 'play',
        steps: [
          fileStep(1, {
            examples: [
              {
                page: '^/souscriptions/o/montant$',
                fields: { amount: '30 000', paymentMethod: 'transfer', suitable: true },
              },
              { page: '^/autre$', fields: { amount: '1' } },
            ],
          }),
          fileStep(2),
        ],
        validated: false,
      }),
      form,
    )
    document.querySelector('form')?.addEventListener('submit', submitted)
    await drawn()
    const typed = vi.fn()
    document.querySelector('input[name="amount"]')?.addEventListener('input', typed)
    const button = document.querySelector<HTMLButtonElement>('.iv-guidecard__example button')
    expect(button).not.toBeNull()
    act(() => button?.click())
    // The choices first, the rest once what they open is drawn (`fillExample`).
    await act(async () => await new Promise((r) => setTimeout(r, 150)))
    const value = (s: string) => document.querySelector<HTMLInputElement>(s)
    expect(value('input[name="amount"]')?.value).toBe('30 000')
    expect(typed).toHaveBeenCalled()
    expect(value('input[value="transfer"]')?.checked).toBe(true)
    expect(value('input[value="direct_debit"]')?.checked).toBe(false)
    expect(value('input[name="suitable"]')?.checked).toBe(true)
    expect(submitted).not.toHaveBeenCalled()
    expect(document.querySelector('form .iv-guidefilled')).not.toBeNull()
    expect(document.querySelector('.iv-guidecard__example button')).toBeNull()
    nav.path = '/'
  })

  it('fills a page that saves as it is typed with its blocks, and marks its main column', async () => {
    nav.path = '/dossier/situation'
    const block = { kind: 'wealth_and_source_of_funds', data: { incomeBand: '100k_to_150k' } }
    render(
      play({
        kind: 'play',
        steps: [fileStep(1, { examples: [{ page: '^/dossier/situation$', blocks: [block] }] })],
        validated: false,
      }),
      '<main><p>INV-42</p><select name="incomeBand"><option value=""></option></select></main>',
    )
    await drawn()
    const given: unknown[] = []
    const take = (e: Event) => given.push((e as CustomEvent).detail)
    window.addEventListener('ez:fill-block', take)
    try {
      act(() => document.querySelector<HTMLButtonElement>('.iv-guidecard__example button')?.click())
      await settle()
      expect(given).toEqual([block])
      expect(document.querySelector('main .iv-guidefilled')).not.toBeNull()
    } finally {
      window.removeEventListener('ez:fill-block', take)
      nav.path = '/'
    }
  })

  it('fills the blocks, then a field no block names (INV-41’s « autre nationalité »)', async () => {
    nav.path = '/dossier/identite'
    const block = { kind: 'identity', data: { lastName: 'A' } }
    render(
      play({
        kind: 'play',
        steps: [
          fileStep(1, {
            examples: [
              { page: '^/dossier/identite$', blocks: [block], fields: { 'inv-id-other': 'no' } },
            ],
          }),
        ],
        validated: false,
      }),
      `<main><fieldset><input type="radio" name="inv-id-other" value="yes">
      <input type="radio" name="inv-id-other" value="no"></fieldset></main>`,
    )
    await drawn()
    const given: unknown[] = []
    const take = (e: Event) => given.push((e as CustomEvent).detail)
    window.addEventListener('ez:fill-block', take)
    try {
      act(() => document.querySelector<HTMLButtonElement>('.iv-guidecard__example button')?.click())
      await settle()
      expect(given).toEqual([block])
      expect(
        document.querySelector<HTMLInputElement>('input[name="inv-id-other"][value="no"]')?.checked,
      ).toBe(true)
    } finally {
      window.removeEventListener('ez:fill-block', take)
      nav.path = '/'
    }
  })

  it('offers no example on a page the step does not name', () => {
    nav.path = '/ailleurs'
    render(
      play({
        kind: 'play',
        steps: [
          fileStep(1, { examples: [{ page: '^/souscriptions/o/montant$', fields: { a: '1' } }] }),
        ],
        validated: false,
      }),
      form,
    )
    expect(document.querySelector('.iv-guidecard__example')).toBeNull()
    nav.path = '/'
  })

  it('puts the sample piece in the page’s file field, as the visitor would choose it', async () => {
    nav.path = '/souscriptions/o/attestation'
    const chosen: File[][] = []
    class Picked {
      readonly list: File[] = []
      readonly items = { add: (f: File) => this.list.push(f) }
      get files() {
        return this.list as unknown as FileList
      }
    }
    vi.stubGlobal('DataTransfer', Picked)
    answer = () => ({})
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        calls.push({ url, body: init?.body ? JSON.parse(String(init.body)) : null })
        if (url === '/parcours/piece')
          return new Response(new Blob(['%PDF'], { type: 'application/pdf' }))
        return new Response(JSON.stringify({ items: [] }))
      }),
    )
    render(
      play({
        kind: 'play',
        steps: [
          fileStep(1, {
            examples: [{ page: '^/souscriptions/o/attestation$', piece: { kind: 'suitability' } }],
          }),
        ],
        validated: false,
      }),
      form,
    )
    const input = document.querySelector<HTMLInputElement>('input[type="file"]') as HTMLInputElement
    Object.defineProperty(input, 'files', {
      configurable: true,
      set: (files: File[]) => chosen.push(files),
    })
    const changed = vi.fn()
    input.addEventListener('change', changed)
    expect(document.querySelector('.iv-guidecard__piece b')?.textContent).toBe(
      'Rapport d’adéquation',
    )
    act(() => document.querySelector<HTMLButtonElement>('.iv-guidecard__piece button')?.click())
    await settle()
    await settle()
    expect(calls.find((c) => c.url === '/parcours/piece')?.body).toEqual({ kind: 'suitability' })
    expect(chosen[0]?.[0]?.name).toBe('Rapport d’adéquation.pdf')
    expect(changed).toHaveBeenCalledTimes(1)
    expect(document.querySelector('.iv-guidecard__piece')).toBeNull()
    nav.path = '/'
  })

  // A card's back (J2, J3 after #1030): the sample once more where the bubble shows the back's
  // zone, into that zone, and never a third time (a page that keeps its zone would loop).
  it('offers the sample again for a card’s back, into its zone, then no more', async () => {
    nav.path = '/dossier/identite'
    const chosen: string[] = []
    class Picked {
      readonly list: File[] = []
      readonly items = { add: (f: File) => this.list.push(f) }
      get files() {
        return this.list as unknown as FileList
      }
    }
    vi.stubGlobal('DataTransfer', Picked)
    answer = () => ({})
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) =>
        url === '/parcours/piece'
          ? new Response(new Blob(['%PDF'], { type: 'application/pdf' }))
          : new Response(JSON.stringify({ items: [] })),
      ),
    )
    render(
      play({
        kind: 'play',
        steps: [
          fileStep(1, {
            app: 'investor',
            reach: '^/dossier/identite$',
            examples: [
              {
                page: '^/dossier/identite$',
                piece: { kind: 'identity' },
                fields: { 'inv-id-other': 'no' },
              },
            ],
          }),
        ],
        validated: false,
      }),
      `<input type="file" id="front"><input type="radio" name="inv-id-other" value="no" checked>
      <div class="iv-drop" id="back"><input type="file" accept="image/*" id="camera"><input type="file" id="own"></div>`,
    )
    for (const e of document.querySelectorAll('main *, main'))
      (e as HTMLElement).getClientRects = () => [{}] as unknown as DOMRectList
    for (const input of document.querySelectorAll<HTMLInputElement>('input[type="file"]'))
      Object.defineProperty(input, 'files', {
        configurable: true,
        set: () => chosen.push(input.id),
      })
    const deposit = async () => {
      act(() => document.querySelector<HTMLButtonElement>('.iv-guidecard__piece button')?.click())
      await settle()
      await settle()
      await new Promise((r) => setTimeout(r, 50))
      await settle()
    }
    await settle()
    await deposit()
    expect(document.querySelector('.iv-guidecard__piece')).not.toBeNull()
    await deposit()
    expect(chosen).toEqual(['own', 'own'])
    expect(document.querySelector('.iv-guidecard__piece')).toBeNull()
    nav.path = '/'
  })

  it('offers no sample on a page with no file field left (J10’s update, both sides filed)', async () => {
    nav.path = '/profil/dossier/mise-a-jour'
    answer = () => ({})
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify({ items: [] }))),
    )
    const steps = [
      fileStep(1, {
        app: 'investor',
        reach: '^/profil/dossier/mise-a-jour$',
        examples: [{ page: '^/profil/dossier/mise-a-jour$', piece: { kind: 'identity' } }],
      }),
    ]
    render(
      play({ kind: 'play', steps, validated: false }),
      `<p>Carte nationale d’identité.pdf</p><button type="button" id="ok">Confirmer</button>`,
    )
    // The bubble, and what the page asks, are measured two frames after a change.
    const measured = async () => {
      await settle()
      await new Promise((r) => setTimeout(r, 50))
      await settle()
    }
    await measured()
    expect(document.querySelector('.iv-guidecard__piece')).toBeNull()
    // A file field on the page: offered.
    act(() => {
      const input = document.createElement('input')
      input.type = 'file'
      document.querySelector('main')?.append(input)
    })
    await measured()
    expect(document.querySelector('.iv-guidecard__piece')).not.toBeNull()
    nav.path = '/'
  })
})

describe('the bubble’s target under the guide’s card (X8, 8 December)', () => {
  const box = (top: number, bottom: number, left: number, right: number) =>
    ({ top, bottom, left, right }) as DOMRect
  const dock = box(560, 876, 1056, 1416) as { top: number } & DOMRect

  it('moves the pill off what a modal window asks, and back when it goes (INV-55’s viewer)', () => {
    const rect = (e: Element, r: [number, number, number, number]) => {
      ;(e as HTMLElement).getBoundingClientRect = () =>
        ({ top: r[0], bottom: r[1], left: r[2], right: r[3] }) as DOMRect
      ;(e as HTMLElement).getClientRects = () => [{}] as unknown as DOMRectList
    }
    document.body.innerHTML = `<div role="dialog" aria-modal="true"><button id="far">Page suivante</button>
      <button id="above">Agrandir</button><button id="next">Document suivant</button>
      <button id="close">Fermer</button></div><div class="iv-guidedock"><button id="own">Étape 4</button></div>`
    const dock = document.querySelector<HTMLElement>('.iv-guidedock') as HTMLElement
    dock.style.bottom = '24px'
    // The pill's own button, a button beside it, one above it, two under it: the higher of these.
    rect(dock, [790, 876, 1216, 1416])
    rect(document.getElementById('own') as Element, [790, 830, 1216, 1416])
    rect(document.getElementById('far') as Element, [820, 860, 1000, 1040])
    rect(document.getElementById('above') as Element, [300, 340, 1300, 1400])
    rect(document.getElementById('next') as Element, [828, 872, 1233, 1408])
    rect(document.getElementById('close') as Element, [850, 875, 1300, 1400])
    const back = liftOverModal(dock)
    expect(dock.style.transform).toBe(`translateY(${-(876 - 828 + 8)}px)`)
    // What `liftOver` sets meanwhile is its own: the pill puts back only its shift.
    dock.style.bottom = '100px'
    back()
    expect([dock.style.transform, dock.style.bottom]).toEqual(['', '100px'])
    dock.style.bottom = '24px'
    // At the top, below what it covers; nothing covered, or no modal window: left where it is.
    rect(dock, [16, 62, 1216, 1416])
    rect(document.getElementById('next') as Element, [20, 60, 1300, 1400])
    rect(document.getElementById('close') as Element, [30, 90, 1300, 1400])
    liftOverModal(dock, true)()
    const top = liftOverModal(dock, true)
    expect(dock.style.transform).toBe(`translateY(${90 + 8 - 16}px)`)
    top()
    rect(document.getElementById('close') as Element, [850, 875, 1300, 1400])
    rect(document.getElementById('next') as Element, [400, 440, 100, 200])
    liftOverModal(dock)
    document.querySelector('[role="dialog"]')?.removeAttribute('aria-modal')
    rect(document.getElementById('next') as Element, [828, 872, 1233, 1408])
    liftOverModal(dock)
    expect([dock.style.transform, dock.style.bottom]).toEqual(['', '24px'])
  })

  it('never moves the pill off the screen, nor over what it leaves room to clear', () => {
    const H = window.innerHeight
    const rect = (e: HTMLElement, r: [number, number], shown = true) => {
      e.getBoundingClientRect = () =>
        ({ top: r[0], bottom: r[1], left: 1250, right: 1400 }) as DOMRect
      e.getClientRects = () => (shown ? [{}] : []) as unknown as DOMRectList
    }
    // Each clause pushed to its limit: the pill, the buttons it covers, the corner.
    const cases: [string, [number, number], [number, number][], boolean, boolean][] = [
      ['above one at the bottom', [H - 46, H], [[H - 48, H - 4]], false, true],
      [
        'above the higher of two',
        [H - 46, H],
        [
          [H - 30, H - 4],
          [H - 44, H - 10],
        ],
        false,
        true,
      ],
      ['a window as high as the screen', [H - 46, H], [[0, H]], false, false],
      ['below one at the top', [0, 46], [[10, 50]], true, true],
      [
        'below the lower of two',
        [0, 46],
        [
          [10, 50],
          [20, 60],
        ],
        true,
        true,
      ],
      ['a window as high as the screen, at the top', [0, 46], [[0, H]], true, false],
    ]
    for (const [name, pill, buttons, top, clears] of cases) {
      document.body.innerHTML = `<div aria-modal="true">${buttons.map(() => '<button>b</button>').join('')}
        <button id="hidden">h</button></div><div class="iv-guidedock"></div>`
      const dock = document.querySelector<HTMLElement>('.iv-guidedock') as HTMLElement
      rect(dock, pill)
      document.querySelectorAll<HTMLElement>('[aria-modal] button:not(#hidden)').forEach((b, i) => {
        rect(b, buttons[i] as [number, number])
      })
      // A button the window hides, over the whole pill: never one to clear.
      rect(document.getElementById('hidden') as HTMLElement, [0, H], false)
      const back = liftOverModal(dock, top)
      const shift = Number(/translateY\((-?\d+)px\)/.exec(dock.style.transform)?.[1])
      const moved = [pill[0] + shift, pill[1] + shift] as const
      const over = buttons.some(([t, b]) => t < moved[1] && b > moved[0])
      expect([name, moved[0] >= 0 && moved[1] <= H, over]).toEqual([name, true, !clears])
      // Where it clears them, just past them, no further.
      if (clears)
        expect([name, top ? moved[0] : moved[1]]).toEqual([
          name,
          top
            ? Math.max(...buttons.map((b) => b[1])) + 8
            : Math.min(...buttons.map((b) => b[0])) - 8,
        ])
      back()
      expect([name, dock.style.transform]).toEqual([name, ''])
    }
  })

  it('scrolls by what a target under the card needs, and no more', () => {
    expect(clearance(box(800, 840, 1200, 1380), dock)).toBe(840 - 560 + 16)
    // Beside the card, above it, or far enough above it: nothing.
    expect(clearance(box(800, 840, 200, 400), dock)).toBe(0)
    expect(clearance(box(100, 140, 1200, 1380), dock)).toBe(0)
    expect(clearance(box(500, 540, 1200, 1380), dock)).toBe(0)
    // Just above the card, closer than the gap: brought clear of it.
    expect(clearance(box(510, 550, 1200, 1380), dock)).toBe(6)
    // Below the card, out of sight: nothing to scroll now (the room is `roomFor`'s).
    expect(clearance(box(1340, 1380, 1200, 1380), dock)).toBe(0)
  })

  it('sends the card to the other corner of its side for a target it covers, never the page longer', () => {
    // 1 440 × 900: the card at the bottom left (the default, 15 December), 360 × 500.
    const screen = { width: 1440, height: 900 }
    const left = box(376, 876, 24, 384)
    // « Vérification et envoi » in the rail, under the card: the other corner leaves it free.
    expect(dodgeFor(box(570, 616, 40, 280), left, screen, false)).toBe(true)
    // Measured again from the other corner (`dodged`): still covered where the visitor put it.
    expect(dodgeFor(box(570, 616, 40, 280), mirrored(left, 1440), screen, true)).toBe(true)
    // Clear of the card, or covered in both corners (a bar the width of the page): it stays.
    expect(dodgeFor(box(100, 140, 40, 280), left, screen, false)).toBe(false)
    expect(dodgeFor(box(800, 840, 40, 1400), left, screen, false)).toBe(false)
    // A form, more than half the screen high: its bubble names it, the card stays.
    expect(dodgeFor(box(200, 880, 40, 700), left, screen, false)).toBe(false)
    // Closer to the card than 16 px: covered all the same.
    expect(covers(box(360, 370, 40, 280), left)).toBe(true)
    expect(covers(box(300, 350, 40, 280), left)).toBe(false)
    expect(mirrored(left, 1440)).toEqual({ top: 376, bottom: 876, left: 1056, right: 1416 })
    expect(otherSide('bottom-left')).toBe('bottom-right')
    expect(otherSide('top-right')).toBe('top-left')
  })

  it('scrolls a target under the card clear once, within the page, never making it longer', () => {
    window.innerHeight = 900
    const target = document.createElement('button')
    const card = document.createElement('div')
    document.body.append(target)
    target.getBoundingClientRect = () => box(800, 840, 1200, 1380)
    card.getBoundingClientRect = () => dock
    const scrolled = vi.spyOn(window, 'scrollBy').mockImplementation(() => undefined)
    const root = document.scrollingElement ?? document.documentElement
    Object.defineProperty(root, 'scrollHeight', { configurable: true, value: 2000 })
    document.body.style.paddingBottom = ''
    scrollClear(target, card)
    expect(scrolled).toHaveBeenCalledWith(expect.objectContaining({ top: 296 }))
    expect(document.body.style.paddingBottom).toBe('')
    // At the page's end: no room below, nothing scrolled, nothing added.
    scrolled.mockClear()
    Object.defineProperty(root, 'scrollHeight', { configurable: true, value: 900 })
    scrollClear(target, card)
    expect(scrolled).not.toHaveBeenCalled()
    expect(document.body.style.paddingBottom).toBe('')
    // Clear of the card, no card, or a target that does not move with the page: left alone.
    Object.defineProperty(root, 'scrollHeight', { configurable: true, value: 2000 })
    target.getBoundingClientRect = () => box(100, 140, 1200, 1380)
    scrollClear(target, card)
    scrollClear(target, null)
    const bar = document.createElement('nav')
    bar.style.position = 'fixed'
    bar.append(target)
    document.body.append(bar)
    target.getBoundingClientRect = () => box(800, 840, 1200, 1380)
    scrollClear(target, card)
    expect(scrolled).not.toHaveBeenCalled()
    bar.remove()
    scrolled.mockRestore()
  })

  it('gives the phone’s sheet its room under the page once, only ever more while it is open', () => {
    const sheet = document.createElement('div')
    let height = 300
    sheet.getBoundingClientRect = () => box(844 - height, 844, 0, 390)
    document.body.style.paddingBottom = ''
    const back = roomUnderSheet(sheet)
    expect(document.body.style.paddingBottom).toBe('300px')
    back()
    expect(document.body.style.paddingBottom).toBe('')
    height = 200
    roomUnderSheet(null)()
    expect(document.body.style.paddingBottom).toBe('')
  })

  it('lifts the card over a side panel’s button found before the panel has slid in', async () => {
    // BO-80's « Simuler un virement reçu » at the foot of a panel sliding in from the right (the
    // replay of 12 December after #1040): off to the right when found, under the card once in.
    nav.path = '/operations'
    window.innerHeight = 900
    let left = 1700
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: HTMLElement,
    ) {
      if (this.classList.contains('iv-guidedock'))
        return this.getAttribute('data-corner')?.startsWith('top')
          ? box(24, 392, 1056, 1416)
          : box(508, 876, 1056, 1416)
      return this.id === 'sim' ? box(840, 884, left, left + 226) : box(0, 0, 0, 0)
    })
    render(
      play({
        steps: [step(1, { at: '/operations', reach: '^/operations$', clicks: '#sim' }), step(2)],
      }),
      '<div style="position: fixed; right: 0"><button type="button" id="sim">x</button></div>',
    )
    const sim = document.getElementById('sim')
    if (sim) sim.getClientRects = () => [{}] as unknown as DOMRectList
    await act(async () => {
      await new Promise((r) => setTimeout(r, 60))
    })
    expect(sim?.getAttribute('aria-describedby')).toBeTruthy()
    const card = document.querySelector<HTMLElement>('.iv-guidedock')
    expect(card?.style.bottom).toBe('')
    left = 1190
    await act(async () => {
      await new Promise((r) => setTimeout(r, 450))
    })
    expect(card?.style.bottom).toBe('68px')
    // Moved to a top corner: no longer over the target, never left stretched by the lift.
    act(() =>
      document.querySelector<HTMLButtonElement>('.iv-guidecard [aria-haspopup="menu"]')?.click(),
    )
    act(() => document.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]')[2]?.click())
    expect(card?.getAttribute('data-corner')).toBe('top-right')
    expect(card?.style.bottom).toBe('')
  })

  it('moves the card to the other corner for the step’s target, and back, never the page longer', async () => {
    nav.path = '/conformite/revues'
    const scrolled = vi.spyOn(window, 'scrollBy').mockImplementation(() => undefined)
    window.innerHeight = 900
    Object.defineProperty(document.documentElement, 'clientWidth', {
      configurable: true,
      value: 1440,
    })
    let at = box(800, 840, 1200, 1380)
    // The card where its corner puts it: at the right, or across at the left.
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: HTMLElement,
    ) {
      if (this.classList.contains('iv-guidedock'))
        return this.getAttribute('data-corner') === 'bottom-left'
          ? (mirrored(dock, 1440) as DOMRect)
          : dock
      return this.id === 'lift' ? at : box(0, 0, 0, 0)
    })
    render(
      play({
        corner: 'bottom-right',
        steps: [
          step(1, { at: '/conformite/revues', reach: '^/conformite/revues$', clicks: '#lift' }),
          step(2),
        ],
      }),
      '<button type="button" id="lift">Lever la restriction</button>',
    )
    const lift = document.getElementById('lift')
    if (lift) lift.getClientRects = () => [{}] as unknown as DOMRectList
    const dockOf = () => document.querySelector('.iv-guidedock')
    await act(async () => {
      await new Promise((r) => setTimeout(r, 60))
    })
    expect(lift?.getAttribute('aria-describedby')).toBeTruthy()
    // « Lever la restriction » under the card at the bottom right: the card goes left.
    expect(dockOf()?.getAttribute('data-corner')).toBe('bottom-left')
    expect(document.body.style.paddingBottom).toBe('')
    // Measured again from there, once the page settled: it stays left, nothing scrolled.
    await act(async () => {
      await new Promise((r) => setTimeout(r, 1300))
    })
    expect(dockOf()?.getAttribute('data-corner')).toBe('bottom-left')
    expect(scrolled).not.toHaveBeenCalled()
    // The target away from the visitor's corner (a resize): back where the visitor put it.
    at = box(100, 140, 1200, 1380)
    act(() => window.dispatchEvent(new Event('resize')))
    expect(dockOf()?.hasAttribute('data-corner')).toBe(false)
    expect(document.body.style.paddingBottom).toBe('')
  })
})

describe('the review of 16 December 2026', () => {
  const shownAll = () => {
    for (const e of document.querySelectorAll<HTMLElement>('body *'))
      e.getClientRects = () => [{}] as unknown as DOMRectList
  }

  it('points the code a form asks before its button, and says where the code is', () => {
    document.body.innerHTML = `<main><form><input id="c1" autocomplete="one-time-code" />
      <input id="c2" /><button id="go" class="iv-button iv-button--primary">Continuer</button></form></main>`
    shownAll()
    const go = document.getElementById('go') as HTMLElement
    const code = document.getElementById('c1') as HTMLInputElement
    expect(blankBefore(go)?.id).toBe('c1')
    expect(bubbleOf({ reach: '^/x$' }, code, { form: false, filledHere: false, here: false })).toBe(
      'code',
    )
    // Pointed by the step, the button gives way to its empty code.
    window.history.replaceState(null, '', '/connexion/code')
    const on = {
      step: step(4, { at: '/connexion/code', reach: '^/connexion/code$', points: '#go' }),
      here: true,
      audience: 'investor' as const,
      play: true,
      seen: new Set<string>(),
      filledHere: false,
    }
    expect(stepGesture(on).el?.id).toBe('c1')
    code.value = '1'
    expect(blankBefore(go)).toBe(null)
    expect(stepGesture(on).el?.id).toBe('go')
    window.history.replaceState(null, '', '/')
  })

  it('points a required field, box or choice left empty, never a link nor a plain button', () => {
    document.body.innerHTML = `<form><input id="opt" /><input id="name" required />
      <input id="ok" type="checkbox" required />
      <input id="r1" type="radio" name="r" value="a" required /><input type="radio" name="r" value="b" />
      <button id="send" type="submit">Envoyer</button><button id="plain" type="button">Aide</button>
      <a id="link" href="/x">Suite</a></form>`
    shownAll()
    const send = document.getElementById('send') as HTMLElement
    expect(blankBefore(send)?.id).toBe('name')
    // Pointed by the step, the button gives way to the field its form still asks.
    window.history.replaceState(null, '', '/x')
    const on = {
      step: step(2, { at: '/x', reach: '^/x$', points: '#send' }),
      here: true,
      audience: 'investor' as const,
      play: true,
      seen: new Set<string>(),
      filledHere: false,
    }
    // The form, under one bubble that invites to fill it, never its fields one by one (PRD 4.1
    // rule 1).
    const asked = stepGesture(on)
    expect(asked.el?.tagName).toBe('FORM')
    expect(
      bubbleOf(on.step, asked.el, { form: false, filledHere: false, here: true, ask: asked.ask }),
    ).toBe('field')
    window.history.replaceState(null, '', '/')
    ;(document.getElementById('name') as HTMLInputElement).value = 'A'
    expect(blankBefore(send)?.id).toBe('ok')
    ;(document.getElementById('ok') as HTMLInputElement).checked = true
    expect(blankBefore(send)?.id).toBe('r1')
    ;(document.querySelector('input[value="b"]') as HTMLInputElement).checked = true
    expect(blankBefore(send)).toBe(null)
    ;(document.getElementById('name') as HTMLInputElement).value = ''
    expect(blankBefore(document.getElementById('plain') as HTMLElement)).toBe(null)
    expect(blankBefore(document.getElementById('link') as HTMLElement)).toBe(null)
    // A field a step points itself (J9's « tout sélectionner »): the step's own sentence.
    expect(
      bubbleOf({ reach: '^/x$' }, document.getElementById('ok'), {
        form: false,
        filledHere: false,
        here: true,
      }),
    ).toBe('step')
  })

  it('points a side panel’s form before its foot button, which sends it by script (J7, BO-42)', () => {
    window.history.replaceState(null, '', '/conformite/entites/f1')
    document.body.innerHTML = `<div class="iv-sidepanel"><form id="bo42-close">
      <input type="radio" name="outcome" value="explained" checked />
      <textarea id="why" name="reason" required></textarea></form>
      <div class="iv-sidepanel__foot"><button type="button" id="close" class="iv-button iv-button--primary"
      aria-disabled="true">Clore le point</button></div></div>`
    shownAll()
    const close = document.getElementById('close') as HTMLElement
    expect(blankBefore(close)?.id).toBe('why')
    const on = {
      step: step(5, {
        at: '/conformite/entites/f1',
        reach: '^/conformite/entites/f1$',
        points: '.iv-sidepanel__foot .iv-button--primary',
      }),
      here: true,
      audience: 'backoffice' as const,
      play: true,
      seen: new Set<string>(),
      filledHere: false,
    }
    const asked = stepGesture(on)
    expect([asked.el?.id, asked.ask]).toEqual(['bo42-close', true])
    ;(document.getElementById('why') as HTMLTextAreaElement).value = 'Registre pas encore à jour'
    expect(stepGesture(on).el?.id).toBe('close')
    // A plain button outside a panel's foot asks nothing.
    document.body.innerHTML = `<form><textarea name="r" required></textarea>
      <button type="button" id="help">Aide</button></form>`
    shownAll()
    expect(blankBefore(document.getElementById('help') as HTMLElement)).toBe(null)
    window.history.replaceState(null, '', '/')
  })

  it('points the code a page asks, empty, before any link off it (J5’s redemption)', () => {
    window.history.replaceState(null, '', '/portefeuille/f1/rachat')
    document.body.innerHTML = `<main><nav><a id="out" href="/portefeuille">Portefeuille</a></nav>
      <section><input id="d1" autocomplete="one-time-code" /><input id="d2" autocomplete="one-time-code" />
      </section></main>`
    shownAll()
    const on = {
      step: step(1, {
        at: '/portefeuille',
        reach: '^(?:/portefeuille|/portefeuille/[^/]+(?:/rachat)?)$',
        points: 'a[href$="/rachat"]',
      }),
      example: { page: '^/portefeuille/[^/]+/rachat$', fields: { units: 'all' } },
      here: true,
      audience: 'investor' as const,
      play: true,
      seen: new Set<string>(),
      filledHere: true,
    }
    expect(blankCode()?.id).toBe('d1')
    expect(stepGesture(on).el?.id).toBe('d1')
    // Typing it: the visitor's, nothing pointed in it.
    ;(document.getElementById('d1') as HTMLInputElement).value = '6'
    expect(blankCode()).toBe(null)
    // An exploration guesses none.
    ;(document.getElementById('d1') as HTMLInputElement).value = ''
    expect(stepGesture({ ...on, play: false }).el?.id).not.toBe('d1')
    window.history.replaceState(null, '', '/')
  })

  it('a step that points a whole form points its button once filled (J8, J9)', () => {
    window.history.replaceState(null, '', '/operations/echeances/annoncer')
    document.body.innerHTML = `<main><form id="f" aria-labelledby="t"><h2 id="t">Annoncer</h2>
      <input name="due" value="2027-01-15" /><button id="go">Annoncer</button>
      <button id="drop" type="button">Abandonner</button></form></main>`
    shownAll()
    const on = {
      step: step(1, {
        at: '/operations/echeances/annoncer',
        reach: '^/operations/echeances(?:/[^/]+)?$',
        points: 'form[aria-labelledby="t"]',
      }),
      example: { page: '^/operations/echeances/annoncer$', fields: { due: ':in30' } },
      here: true,
      audience: 'backoffice' as const,
      play: true,
      seen: new Set<string>(),
    }
    expect(stepGesture({ ...on, filledHere: true }).el?.id).toBe('go')
    // Not filled yet: the form, to fill, never its button.
    ;(document.querySelector('input[name="due"]') as HTMLInputElement).value = ''
    const { example: _, ...bare } = on
    expect(stepGesture({ ...bare, filledHere: false }).el?.id).toBe('f')
    expect(submitOf(document.getElementById('f') as Element)?.id).toBe('go')
    window.history.replaceState(null, '', '/')
  })

  it('on another tab of the step’s page, takes the step’s alternatives in turn (X3)', () => {
    // « Voir cette entité » led to `/engagements?entite=e1`, an entity with no event: the
    // calendar's tab, and never a selector error that stops the guide (the replay after #1327).
    window.history.replaceState(null, '', '/engagements?entite=e1')
    document.body.innerHTML = `<main><a id="cal" href="/engagements/calendrier">Calendrier</a></main>`
    shownAll()
    const s = {
      at: '/engagements',
      reach: '^/engagements/calendrier/[^/]+$',
      points: 'a[href^="/engagements/calendrier/"] || a[href="/engagements/calendrier"]',
    }
    expect(gestureOf(s, document, false)?.id).toBe('cal')
    document.body.innerHTML = `<main><a id="cal" href="/engagements/calendrier">Calendrier</a>
      <a id="ev" href="/engagements/calendrier/c1">Appel de fonds</a></main>`
    shownAll()
    expect(gestureOf(s, document, false)?.id).toBe('ev')
    window.history.replaceState(null, '', '/')
  })

  it('moves the pill off the line a modal window’s foot says, not only its buttons', () => {
    document.body.innerHTML = `<div role="dialog" aria-modal="true"><div class="iv-docviewer__foot">
      <p id="where">Lisez jusqu’à la dernière page pour continuer.</p></div></div>
      <div class="iv-guidedock"></div>`
    const rect = (e: Element, r: [number, number, number, number]) => {
      ;(e as HTMLElement).getBoundingClientRect = () =>
        ({ top: r[0], bottom: r[1], left: r[2], right: r[3] }) as DOMRect
      ;(e as HTMLElement).getClientRects = () => [{}] as unknown as DOMRectList
    }
    const dock = document.querySelector<HTMLElement>('.iv-guidedock') as HTMLElement
    rect(dock, [830, 876, 24, 224])
    rect(document.getElementById('where') as Element, [840, 870, 40, 400])
    const back = liftOverModal(dock)
    expect(dock.style.transform).toBe(`translateY(${-(876 - 840 + 8)}px)`)
    back()
    expect(dock.style.transform).toBe('')
    // A window whose foot is a `footer`, not a class.
    document.body.innerHTML = `<div role="dialog" aria-modal="true"><footer>
      <p id="where">Lisez jusqu’à la dernière page pour continuer.</p></footer></div>
      <div class="iv-guidedock"></div>`
    const dock2 = document.querySelector<HTMLElement>('.iv-guidedock') as HTMLElement
    rect(dock2, [830, 876, 24, 224])
    rect(document.getElementById('where') as Element, [840, 870, 40, 400])
    liftOverModal(dock2)
    expect(dock2.style.transform).toBe(`translateY(${-(876 - 840 + 8)}px)`)
  })
})

describe('the guide in the corner the visitor chose (D0 v137)', () => {
  const box = (top: number, bottom: number, left: number, right: number) =>
    ({ top, bottom, left, right }) as DOMRect
  // The card at the top left, 24 px from the edges.
  const dock = box(24, 340, 24, 384)

  it('scrolls up for a target under a card at the top', () => {
    expect(clearance(box(100, 140, 100, 300), dock, 16, true)).toBe(340 + 16 - 100)
    // Below the card, closer than the gap: brought clear of it; far below or beside it: nothing.
    expect(clearance(box(350, 390, 100, 300), dock, 16, true)).toBe(6)
    expect(clearance(box(600, 640, 100, 300), dock, 16, true)).toBe(0)
    expect(clearance(box(100, 140, 600, 800), dock, 16, true)).toBe(0)
  })

  it('moves a card at the top to the other corner for a target under it, never adding room', async () => {
    nav.path = '/conformite/revues'
    document.body.style.paddingTop = ''
    Object.defineProperty(document.documentElement, 'clientWidth', {
      configurable: true,
      value: 1440,
    })
    const right = box(24, 340, 1056, 1416)
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: HTMLElement,
    ) {
      if (this.classList.contains('iv-guidedock'))
        return this.getAttribute('data-corner') === 'top-left'
          ? (mirrored(right, 1440) as DOMRect)
          : right
      return this.id === 'lift' ? box(100, 140, 1200, 1380) : box(0, 0, 0, 0)
    })
    render(
      play({
        corner: 'top-right',
        steps: [
          step(1, { at: '/conformite/revues', reach: '^/conformite/revues$', clicks: '#lift' }),
          step(2),
        ],
      }),
      '<button type="button" id="lift">Lever la restriction</button>',
    )
    const lift = document.getElementById('lift')
    if (lift) lift.getClientRects = () => [{}] as unknown as DOMRectList
    await act(async () => {
      await new Promise((r) => setTimeout(r, 60))
    })
    expect(document.querySelector('.iv-guidedock')?.getAttribute('data-corner')).toBe('top-left')
    expect(document.body.style.paddingTop).toBe('')
    expect(document.body.style.paddingBottom).toBe('')
  })

  it('opens at the top right of a desk when the visitor has not moved it (16 December)', () => {
    nav.path = '/'
    render(play({ corner: undefined }))
    expect(document.querySelector('.iv-guidedock')?.getAttribute('data-corner')).toBe('top-right')
  })

  it('opens where the run left it, moves by its menu, keeps the corner and says so', () => {
    nav.path = '/'
    render(play({ corner: 'top-left' }))
    const dockOf = () => document.querySelector('.iv-guidedock')
    expect(dockOf()?.getAttribute('data-corner')).toBe('top-left')
    act(() =>
      document.querySelector<HTMLButtonElement>('.iv-guidecard [aria-haspopup="menu"]')?.click(),
    )
    const radios = [...document.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]')]
    expect(radios.map((r) => [r.textContent, r.getAttribute('aria-checked')])).toEqual([
      ['En bas à droite', 'false'],
      ['En bas à gauche (par défaut)', 'false'],
      ['En haut à droite', 'false'],
      ['En haut à gauche', 'true'],
    ])
    act(() => radios[1]?.click())
    expect(dockOf()?.getAttribute('data-corner')).toBe('bottom-left')
    expect(document.cookie.includes(`iv_guide_corner=${play().run}.bottom-left`)).toBe(true)
    expect(dockOf()?.querySelector(':scope > .iv-sr[aria-live="polite"]')?.textContent).toBe(
      'Guide placé en bas à gauche.',
    )
    // At the bottom right, the kit's own place: no corner drawn.
    act(() =>
      document.querySelector<HTMLButtonElement>('.iv-guidecard [aria-haspopup="menu"]')?.click(),
    )
    act(() => document.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]')[0]?.click())
    expect(dockOf()?.hasAttribute('data-corner')).toBe(false)
  })
})

describe('X2’s question in the back office, where no question is proposed (D3 v152)', () => {
  // `core`'s `QUESTION_FIELD` (`domain/demo/steps.ts`), which its steps test holds.
  const FIELD = '.iv-chat__composer input, .iv-chat__composer textarea'

  it('points at the question field, typed or dictated', () => {
    nav.path = '/copilote'
    for (const dictated of [false, true]) {
      const host = document.createElement('main')
      document.body.replaceChildren(host)
      const r = createRoot(host)
      act(() =>
        r.render(
          <ChatPanel
            messages={[]}
            input={{ value: dictated ? 'Dicté' : '', onChange() {}, dictated }}
            onSend={() => undefined}
            locale="fr"
          />,
        ),
      )
      for (const e of document.querySelectorAll('input, textarea'))
        e.getClientRects = () => [{}] as unknown as DOMRectList
      const s = step(2, { reach: '^/copilote$', shows: '.iv-bubble--user', points: FIELD })
      expect(gestureOf(s, document, true)?.tagName).toBe(dictated ? 'TEXTAREA' : 'INPUT')
      act(() => r.unmount())
    }
  })
})

describe('the journeys’ panel while a journey plays (D0 v138)', () => {
  it('opens from « Suivre un parcours guidé » though the guide’s bar replaces the menu', async () => {
    answer = () => ({ journeys: [], progress: { done: 0, total: 0 } })
    const layer = document.createElement('div')
    document.body.append(layer)
    root = createRoot(layer)
    act(() =>
      root?.render(
        <DemoBar who="Camille Vasseur" play={{ play: play(), audience: 'investor' }} locale="fr" />,
      ),
    )
    await act(async () => openJourneys())
    expect(calls.some((c) => c.url.startsWith('/parcours/catalogue'))).toBe(true)
    // An empty answer is no catalogue: the panel offers « Réessayer ».
    expect(document.body.textContent?.includes('Réessayer')).toBe(true)
  })
})

describe('the Salesforce updates beside the guide (D0 v133)', () => {
  it('stack above the card only in a journey that declares them, and fold with it', () => {
    render(play())
    expect(document.querySelector('.iv-crmfeed') === null).toBe(true)
    render(play({ steps: [step(1, { crm: ['Opportunité créée.'] }), step(2)] }))
    const dock = document.querySelector('.iv-guidedock')
    expect(dock?.firstElementChild?.classList.contains('iv-crmfeed')).toBe(true)
    expect(dock?.querySelector('.iv-crmfeed__nowlist')?.textContent).toBe('Opportunité créée.')
    act(() => document.querySelector<HTMLButtonElement>('[aria-label="Replier le guide"]')?.click())
    expect(document.querySelector('.iv-crmfeed') === null).toBe(true)
    expect(document.querySelector('.iv-crmpill') === null).toBe(false)
  })
})
