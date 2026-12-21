// The guided journeys' catalogue (D0 v120, DL-01, DL-02, DL-16) in a DOM (happy-dom): the count
// in words, the chips that filter by profession, a journey with entries started as the chosen
// profession, « Préparation du dossier… » then « Réessayer » when the file could not be made.
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { PersonaPicker } from './business/brand'
import {
  AppRelay,
  DemoMailButton,
  DemoMailbox,
  GuideCard,
  type JourneyCardData,
  JourneyCatalog,
  JourneyEnd,
  JourneyProgress,
  RoleRelay,
} from './business/guide'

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

const mount = (node: React.ReactNode) => {
  act(() => root?.unmount())
  document.body.innerHTML = '<div class="iv-app"></div>'
  root = createRoot(document.body.firstElementChild as HTMLElement)
  act(() => root?.render(node))
}
const button = (text: string, index?: number) =>
  index === undefined
    ? [...document.querySelectorAll('button')].find((b) => b.textContent?.trim().startsWith(text))
    : [...document.querySelectorAll('button')].filter((b) =>
        b.textContent?.trim().startsWith(text),
      )[index]
const titles = () =>
  [...document.querySelectorAll('.iv-journeycard__title')].map((t) => t.textContent)

const journey = (id: string, extra: Partial<JourneyCardData> = {}): JourneyCardData => ({
  id,
  kind: 'explore',
  title: id,
  minutes: 5,
  spaces: ['investor'],
  who: 'Camille Vasseur, investisseuse',
  professions: ['retail'],
  progress: { state: 'new' },
  ...extra,
})
const J1 = journey('J1', {
  kind: 'play',
  professions: ['adviser', 'retail', 'middle'],
  entries: [
    { id: 'adviser', label: 'Conseiller : préparer la souscription', professions: ['adviser'] },
    { id: 'client', label: 'Client : signer', professions: ['retail'] },
    { id: 'middle', label: 'Middle office : contrôler', professions: ['middle'] },
  ],
})
const catalogue = [journey('X1'), J1, journey('X3', { professions: ['institutional'] })]

describe('JourneyCatalog (D0 v120)', () => {
  it('counts its journeys in words, and filters them by the chosen profession', () => {
    mount(<JourneyCatalog journeys={catalogue} onStart={async () => true} />)
    expect(document.querySelector('.iv-journeys__lead')?.textContent).toContain('Trois parcours')
    expect(titles()).toEqual(['X1', 'J1', 'X3'])
    act(() => button('Middle office')?.click())
    expect(titles()).toEqual(['J1'])
    expect(button('Middle office')?.getAttribute('aria-pressed')).toBe('true')
    act(() => button('Conseiller')?.click())
    expect(titles()).toEqual(['J1'])
    act(() => button('Tous les parcours')?.click())
    expect(titles()).toEqual(['X1', 'J1', 'X3'])
  })

  it('says so when no journey is open for a profession, and brings all of them back', () => {
    mount(<JourneyCatalog journeys={catalogue} onStart={async () => true} />)
    act(() => button('Commercial')?.click())
    expect(document.querySelector('.iv-journeys__empty')).not.toBeNull()
    act(() => button('Voir tous les parcours')?.click())
    expect(titles()).toHaveLength(3)
  })

  it('starts a journey with entries as the chosen profession, or offers the entries', async () => {
    const onStart = vi.fn(async () => true)
    mount(<JourneyCatalog journeys={[J1]} onStart={onStart} />)
    act(() => button('Commencer')?.click())
    // No profession chosen: the menu of entries, not a start.
    expect(onStart).not.toHaveBeenCalled()
    const items = [...document.querySelectorAll('[role=menuitem]')].map((i) => i.textContent)
    expect(items).toEqual(J1.entries?.map((e) => e.label))
    act(() => button('Middle office')?.click())
    await act(async () => button('Commencer')?.click())
    expect(onStart).toHaveBeenLastCalledWith('J1', 'middle')
  })

  it('shows « Préparation du dossier… », then « Réessayer » that starts again the same entry', async () => {
    let finish: (ok: boolean) => void = () => undefined
    const onStart = vi.fn(() => new Promise<boolean>((resolve) => (finish = resolve)))
    mount(<JourneyCatalog journeys={[J1]} onStart={onStart} initialProfession="retail" />)
    await act(async () => button('Commencer')?.click())
    expect(button('Préparation du dossier')?.getAttribute('aria-disabled')).toBe('true')
    await act(async () => finish(false))
    expect(button('Préparation du dossier')).toBeUndefined()
    await act(async () => button('Réessayer')?.click())
    expect(onStart).toHaveBeenCalledTimes(2)
    expect(onStart).toHaveBeenLastCalledWith('J1', 'client')
    await act(async () => finish(true))
    expect(button('Réessayer')).toBeUndefined()
  })

  it('reads a journey already played, says it is opening, then « Réessayer » (DL-16)', async () => {
    let finish: (ok: boolean) => void = () => undefined
    const onRead = vi.fn(() => new Promise<boolean>((resolve) => (finish = resolve)))
    const J8 = journey('J8', { kind: 'play', availability: 'played', professions: ['middle'] })
    mount(<JourneyCatalog journeys={[J8]} onStart={vi.fn()} onRead={onRead} />)
    await act(async () => button('Lire le parcours')?.click())
    expect(button('Lire le parcours')?.getAttribute('aria-disabled')).toBe('true')
    await act(async () => finish(false))
    expect(document.querySelector('[role="alert"]')?.textContent).toContain('La lecture')
    await act(async () => button('Réessayer')?.click())
    expect(onRead).toHaveBeenCalledTimes(2)
    await act(async () => finish(true))
    expect(button('Lire le parcours')?.getAttribute('aria-disabled')).toBe(null)
  })

  it('offers no start on a journey whose daily test failed (DL-16)', () => {
    const onStart = vi.fn(async () => true)
    mount(
      <JourneyCatalog
        journeys={[journey('X1', { availability: 'off' }), journey('X2')]}
        onStart={onStart}
      />,
    )
    const off = document.querySelector('.iv-journeys__grid li button') as HTMLElement
    act(() => off.click())
    expect(onStart).not.toHaveBeenCalled()
    expect(off.getAttribute('aria-disabled')).toBe('true')
  })
})

describe('JourneyCatalog when the day’s files to play are used up (D0 v130)', () => {
  // Not the platform's own ceilings: the numbers shown are the ones `core` sends.
  const full = { whose: 'mine' as const, perVisitor: 7, perDay: 90 }
  it('says it once, the ceiling as configured, and offers no start nor replay', () => {
    const onStart = vi.fn(async () => true)
    const J2 = journey('J2', { kind: 'play', full, progress: { state: 'done' } })
    const names = 'conseiller, client, middle office'
    mount(
      <JourneyCatalog
        journeys={[journey('X1'), { ...J1, full, entryNames: names }, J2]}
        onStart={onStart}
      />,
    )
    const notices = document.querySelectorAll('.iv-journeys__full')
    expect(notices.length).toBe(1)
    expect(notices[0]?.textContent).toContain('Chaque visiteur peut en préparer 7 par jour.')
    for (const [label, index] of [
      ['Commencer', 1],
      ['Rejouer', 0],
    ] as const) {
      const off = button(label, index) as HTMLElement
      act(() => off.click())
      expect([off.getAttribute('aria-disabled'), document.querySelector('[role=menu]')]).toEqual([
        'true',
        null,
      ])
    }
    expect(onStart).not.toHaveBeenCalled()
    expect(document.body.textContent).toContain('Plus de dossier aujourd’hui')
    // The journey played to its end keeps « Terminé », and is not greyed as the new one is.
    const card = (id: string) => document.getElementById(`parcours-${id}`)
    expect([
      card('J2')?.textContent?.includes('Terminé'),
      card('J2')?.classList.contains('is-off'),
      card('J1')?.classList.contains('is-off'),
    ]).toEqual([true, false, true])
    // Its entries are still named (D0 v130 draws the line on the cards it greys).
    expect(card('J1')?.querySelector('.iv-journeycard__entries')?.textContent).toContain(names)
    // A journey to explore still starts.
    expect(button('Commencer', 0)?.getAttribute('aria-disabled')).toBe(null)
  })

  it('keeps « Reprendre » open on a journey in progress, its file already prepared', () => {
    const onResume = vi.fn()
    const doing = { ...J1, full: { ...full, whose: 'all' as const } }
    doing.progress = { state: 'doing', step: 3, steps: 8 }
    const J3 = journey('J3', { kind: 'play', full: { ...full, whose: 'all' } })
    mount(<JourneyCatalog journeys={[doing, J3]} onStart={async () => true} onResume={onResume} />)
    const off = document.getElementById('parcours-J3')
    expect([
      off?.textContent?.includes('Complet aujourd’hui'),
      off?.textContent?.includes('Les dossiers à jouer préparés aujourd’hui sont tous pris.'),
    ]).toEqual([true, true])
    act(() => button('Reprendre')?.click())
    expect(onResume).toHaveBeenCalledWith('J1')
    expect(document.body.textContent).toContain('Votre dossier est déjà prêt')
    expect(document.querySelector('.iv-journeys__full')?.textContent).toContain(
      'La démonstration en prépare 90 par jour',
    )
  })
})

describe('DemoMailButton (D0 v164)', () => {
  it('names the new e-mails it counts, « 9+ » from ten, and gives its button when pressed', () => {
    const pressed = vi.fn()
    mount(
      <div className="iv-webshell__end">
        <DemoMailButton count={0} onOpen={pressed} locale="fr" />
        <DemoMailButton count={1} expanded controls="box" onOpen={pressed} locale="fr" />
        <DemoMailButton count={12} onOpen={pressed} locale="en" />
        <DemoMailButton count={9} onOpen={pressed} locale="fr" />
        <DemoMailButton count={10} onOpen={pressed} locale="fr" />
      </div>,
    )
    const buttons = [...document.querySelectorAll<HTMLButtonElement>('.iv-mailbtn__btn')]
    expect(buttons.map((b) => b.getAttribute('aria-label'))).toEqual([
      'Boîte de démonstration',
      'Boîte de démonstration, 1 nouvel e-mail',
      'Demonstration mailbox, more than 9 new e-mails',
      'Boîte de démonstration, 9 nouveaux e-mails',
      'Boîte de démonstration, plus de 9 nouveaux e-mails',
    ])
    expect(buttons.map((b) => b.querySelector('.iv-iconbtn__badge')?.textContent ?? null)).toEqual([
      null,
      '1',
      '9+',
      '9',
      '9+',
    ])
    expect(buttons.map((b) => b.getAttribute('aria-expanded'))).toEqual([
      'false',
      'true',
      'false',
      'false',
      'false',
    ])
    expect(buttons[1]?.getAttribute('aria-controls')).toBe('box')
    expect(buttons[0]?.hasAttribute('aria-controls')).toBe(false)
    expect(document.querySelector('.iv-mailbtn__tip')?.getAttribute('aria-hidden')).toBe('true')
    act(() => buttons[1]?.click())
    expect(pressed).toHaveBeenCalledWith(buttons[1])
  })
})

describe('DemoMailbox (D0 v120)', () => {
  it('filters its messages by recipient, and opens one', () => {
    const onOpenItem = vi.fn()
    mount(
      <DemoMailbox
        open
        onClose={() => undefined}
        items={[
          {
            id: 'a',
            to: 'Camille Vasseur',
            subject: 'Une souscription vous attend',
            time: '14:02',
          },
          { id: 'b', to: 'Julien Abadie', subject: 'Votre code de connexion', time: '13:58' },
        ]}
        onOpenItem={onOpenItem}
      />,
    )
    const subjects = () =>
      [...document.querySelectorAll('.iv-demomail__itext b')].map((s) => s.textContent)
    expect(subjects()).toEqual(['Une souscription vous attend', 'Votre code de connexion'])
    act(() => button('Julien Abadie')?.click())
    expect(subjects()).toEqual(['Votre code de connexion'])
    act(() => (document.querySelector('.iv-demomail__item') as HTMLElement | null)?.click())
    expect(onOpenItem).toHaveBeenCalledWith('b')
  })

  it('never shows a list it could not read as empty: « Réessayer », then « Lecture… » (v127)', () => {
    const onRetry = vi.fn()
    const show = (list: 'loading' | 'failed') =>
      mount(
        <DemoMailbox
          open
          onClose={() => undefined}
          items={[]}
          onOpenItem={() => undefined}
          list={list}
          onRetry={onRetry}
        />,
      )
    show('failed')
    const alert = document.querySelector('.iv-demomail__none--failed[role="alert"]')
    expect(alert?.textContent?.includes('Les e-mails n’ont pas pu être lus.')).toBe(true)
    expect(document.body.textContent?.includes('Aucun e-mail')).toBe(false)
    act(() => button('Réessayer')?.click())
    expect(onRetry).toHaveBeenCalledTimes(1)
    show('loading')
    const status = document.querySelector('.iv-demomail__none[role="status"]')
    expect(status?.textContent).toBe('Lecture des e-mails…')
    expect(document.body.textContent?.includes('Aucun e-mail')).toBe(false)
  })
})

describe('GuideCard during a journey (D0 v120, v129)', () => {
  const card = (extra: Partial<Parameters<typeof GuideCard>[0]> = {}) => (
    <GuideCard
      journey="J"
      step={1}
      steps={['Un', 'Deux']}
      instruction="Faites."
      validated
      folded={false}
      menu={{ items: [] }}
      onFold={() => undefined}
      onNext={() => undefined}
      onMailbox={() => undefined}
      {...extra}
    />
  )

  it('puts « Quitter le parcours » under the switch, last in its menu', () => {
    const left = vi.fn()
    mount(
      card({
        menu: {
          items: [{ icon: 'flag', label: 'Ma progression', onSelect: () => undefined }],
          others: { on: false, onToggle: () => undefined },
          after: [{ icon: 'logout', label: 'Quitter le parcours', onSelect: left }],
        },
      }),
    )
    act(() => document.querySelector<HTMLButtonElement>('[aria-haspopup="menu"]')?.click())
    const items = [...document.querySelectorAll('[role="menu"] [role^="menuitem"]')]
    expect(items.at(-1)?.textContent?.trim()).toBe('Quitter le parcours')
    act(() => (items.at(-1) as HTMLElement | undefined)?.click())
    expect(left).toHaveBeenCalledTimes(1)
  })

  it('says a step not recorded, with « Réessayer » in place of « Étape suivante »', () => {
    const retry = vi.fn()
    mount(card({ failed: { onRetry: retry } }))
    const alert = document.querySelector('.iv-guidecard__fail')
    expect(alert?.getAttribute('role')).toBe('alert')
    expect(alert?.querySelector('b')?.textContent).toBe(
      'Le guide n’a pas pu passer à l’étape suivante.',
    )
    expect(button('Étape suivante')).toBe(undefined)
    act(() => button('Réessayer')?.click())
    expect(retry).toHaveBeenCalledTimes(1)
    mount(card({ last: true, step: 2, failed: { onRetry: retry } }))
    expect(document.querySelector('.iv-guidecard__fail b')?.textContent).toBe(
      'Le parcours n’a pas pu être terminé.',
    )
  })

  it('says, for another role here, where the visitor stays', () => {
    mount(
      card({
        relay: {
          who: 'Isabelle Kerjean, conformité',
          what: 'Back-office : lever',
          action: 'Continuer avec Isabelle Kerjean',
          hint: 'Vous restez dans le back-office.',
          onGo: () => undefined,
        },
      }),
    )
    expect(document.querySelector('.iv-guidecard__relay .iv-guidecard__hint')?.textContent).toBe(
      'Vous restez dans le back-office.',
    )
  })
})

describe('JourneyEnd (D0 v120, v129)', () => {
  const end = (extra: Partial<Parameters<typeof JourneyEnd>[0]> = {}) => (
    <JourneyEnd
      open
      onClose={() => undefined}
      kind="explore"
      title="X1"
      seen={['Vu']}
      next={[{ kind: 'Un défi', title: 'J2', meta: 'J2 · 15 min', onStart: () => undefined }]}
      free={[]}
      onShare={() => undefined}
      onHome={() => undefined}
      {...extra}
    />
  )

  it('opens on its success badge and its title, the follow-ups in as many columns (D0 v165)', () => {
    mount(end({ kind: 'play' }))
    const dialog = document.querySelector('[role="dialog"].iv-journeyend--v165')
    expect(dialog).not.toBe(null)
    const title = document.getElementById(dialog?.getAttribute('aria-labelledby') ?? '')
    expect([title?.tagName, title?.textContent]).toEqual(['H2', 'X1'])
    expect(document.querySelector('.iv-journeyend__kicker')?.textContent).toBe('Parcours terminé')
    const badge = document.querySelector('.iv-journeyend__badge')
    expect(badge?.getAttribute('aria-hidden')).toBe('true')
    expect(badge?.querySelectorAll('.iv-journeyend__burst path').length).toBe(8)
    expect(
      [
        badge?.querySelector('.iv-journeyend__ring'),
        badge?.querySelector('.iv-journeyend__tick'),
      ].map(Boolean),
    ).toEqual([true, true])
    expect(document.querySelectorAll('section.iv-journeyend__sec').length).toBe(2)
    expect(document.querySelector('.iv-journeyend__next--n1')).not.toBe(null)
    const f = (title: string) => ({ kind: 'K', title, meta: 'M', onStart: () => undefined })
    mount(end({ next: [f('A'), f('B')] }))
    expect(document.querySelector('.iv-journeyend__next--n2')).not.toBe(null)
    mount(end({ next: [f('A'), f('B'), f('C')], free: ['Lire le journal'] }))
    expect(document.querySelector('.iv-journeyend__next--n3')).not.toBe(null)
    expect(document.querySelectorAll('section.iv-journeyend__sec').length).toBe(3)
  })

  it('closes by « Fermer »', () => {
    const closed = vi.fn()
    mount(end({ onClose: closed }))
    act(() => document.querySelector<HTMLButtonElement>('.iv-journeyend__top .iv-iconbtn')?.click())
    expect(closed).toHaveBeenCalledTimes(1)
  })

  it('lays one follow-up alone, and says one that could not start with « Réessayer »', () => {
    mount(end())
    expect(document.querySelector('.iv-journeyend__next--one')).not.toBe(null)
    mount(
      end({
        next: [
          { kind: 'Un défi', title: 'J2', meta: 'J2', failed: true, onStart: () => undefined },
          { kind: 'Un métier', title: 'X5', meta: 'X5', onStart: () => undefined },
        ],
      }),
    )
    expect(document.querySelector('.iv-journeyend__next--one')).toBe(null)
    const failed = document.querySelector('.iv-followup--failed')
    expect(failed?.querySelector('[role="alert"]')?.textContent).toBe(
      'Ce parcours n’a pas pu démarrer.',
    )
    expect(failed?.querySelector('button')?.textContent).toBe('Réessayer')
  })

  it('says « Lien copié » once the link is copied, and nothing when it was shared', async () => {
    mount(end({ onShare: async () => false }))
    await act(async () => button('Envoyer ce parcours')?.click())
    expect(document.querySelector('.iv-journeyend__copied')).toBe(null)
    mount(end({ onShare: async () => true }))
    await act(async () => button('Envoyer ce parcours')?.click())
    expect(button('Lien copié')).not.toBe(undefined)
    expect(document.querySelector('.iv-journeyend__copied')?.getAttribute('role')).toBe('status')
  })
})

describe('a journey opened from elsewhere (DL-03, DL-11)', () => {
  it('names each card of the catalogue, for the link « Envoyer ce parcours à un collègue »', () => {
    mount(<JourneyCatalog journeys={catalogue} onStart={async () => true} />)
    expect(document.getElementById('parcours-J1')?.classList.contains('iv-journeycard')).toBe(true)
  })

  it('starts a journey of the picker from its link, which leads to the catalogue without script', () => {
    const start = vi.fn()
    mount(
      <PersonaPicker
        groups={[
          {
            id: 'investor',
            title: 'Espace investisseur',
            personas: [
              {
                id: 'client-1',
                name: 'Camille Vasseur',
                role: 'Cliente',
                story: 'Six fonds.',
                guided: {
                  journeys: [
                    { kind: 'explore', title: 'X1', href: '/demo#parcours-X1', onStart: start },
                  ],
                  free: [],
                },
              },
            ],
          },
        ]}
        onPick={() => undefined}
      />,
    )
    const link = document.querySelector<HTMLAnchorElement>('.iv-persona__jlink')
    expect(link?.getAttribute('href')).toBe('/demo#parcours-X1')
    const click = new MouseEvent('click', { bubbles: true, cancelable: true })
    act(() => {
      link?.dispatchEvent(click)
    })
    expect([start.mock.calls.length, click.defaultPrevented]).toEqual([1, true])
  })

  it('heads a profile with no journey too, then says so (D0 v120)', () => {
    mount(
      <PersonaPicker
        groups={[
          {
            id: 'investor',
            title: 'Espace investisseur',
            personas: [
              {
                id: 'lp-admin',
                name: 'Hugo Castagné',
                role: 'Administrateur',
                story: 'Gère l’équipe.',
                guided: { journeys: [], free: ['Inviter un membre'] },
              },
            ],
          },
        ]}
        onPick={() => undefined}
      />,
    )
    const group = document.querySelector('.iv-persona__journeys')
    expect([...(group?.children ?? [])].map((c) => c.className).slice(0, 2)).toEqual([
      'iv-persona__jhead',
      'iv-persona__jnone',
    ])
  })
})

describe('AppRelay and RoleRelay, animated (D0 v120; the pace, PRD 50, 4.2)', () => {
  // The animated version: no reduced motion; fake timers, both restored after each test.
  let media: { mockRestore: () => void } | undefined
  const animated = () => {
    vi.useFakeTimers()
    media = vi
      .spyOn(window, 'matchMedia')
      .mockReturnValue({ matches: false, addEventListener() {}, removeEventListener() {} } as never)
  }
  afterEach(() => {
    media?.mockRestore()
    vi.useRealTimers()
  })
  // One frame per `act`: each frame's timer is set by the effect of the one before.
  const step = (ms: number) => act(() => vi.advanceTimersByTime(ms))
  const skip = () =>
    act(() =>
      document
        .querySelector<HTMLButtonElement>('.iv-guiderelay__skip, .iv-guiderole .iv-button')
        ?.click(),
    )
  const app = (onDone: () => void) =>
    mount(
      <AppRelay from="investor" to="backoffice" who="Sarah Benali" onDone={onDone} locale="fr" />,
    )

  it('holds each frame its own time, the diagram about 3.4 s', () => {
    animated()
    const done = vi.fn()
    app(done)
    // The frame on screen: the page stepped back or forward, else where the file stands. A
    // frame still shows 1 ms before its time is up, and gives way to the next one at that time.
    const frame = () =>
      document.querySelector('.iv-guiderelay__page.is-front') !== null
        ? 'front'
        : document.querySelector('.iv-ecosys') === null
          ? 'back'
          : (document.querySelector('.iv-guiderelay__cap')?.textContent ?? '')
    const seen: string[] = [frame()]
    for (const ms of [400, 1000, 1000, 1400]) {
      step(ms - 1)
      expect(frame()).toBe(seen.at(-1))
      step(1)
      expect(frame() !== seen.at(-1)).toBe(true)
      seen.push(frame())
    }
    expect(seen[0]).toBe('back')
    expect(seen.at(-1)).toBe('front')
    expect(new Set(seen.slice(1, 4)).size).toBe(3)
    step(399)
    expect(done).not.toHaveBeenCalled()
    step(1)
    expect(done).toHaveBeenCalledTimes(1)
    // A click on « Passer » after the end, while the other application loads, posts nothing more.
    skip()
    expect(done).toHaveBeenCalledTimes(1)
    // Still here 8 s later (the post was cancelled or failed): « Passer » works again.
    step(7999)
    skip()
    expect(done).toHaveBeenCalledTimes(1)
    step(1)
    skip()
    expect(done).toHaveBeenCalledTimes(2)
  })

  it('ends at a click anywhere or at Escape (D0 v139), once', () => {
    animated()
    const clicked = vi.fn()
    app(clicked)
    step(400)
    act(() => document.querySelector<HTMLElement>('.iv-guiderelay__over')?.click())
    expect(clicked).toHaveBeenCalledTimes(1)
    const escaped = vi.fn()
    app(escaped)
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    })
    expect(escaped).toHaveBeenCalledTimes(1)
    skip()
    expect(escaped).toHaveBeenCalledTimes(1)
  })

  it('works again when the page comes back from the browser cache', () => {
    animated()
    const done = vi.fn()
    app(done)
    skip()
    skip()
    expect(done).toHaveBeenCalledTimes(1)
    act(() => {
      window.dispatchEvent(Object.assign(new Event('pageshow'), { persisted: true }))
    })
    skip()
    expect(done).toHaveBeenCalledTimes(2)
  })

  it('ends at « Passer » for good: no frame after it, no second end', () => {
    animated()
    const done = vi.fn()
    app(done)
    step(400)
    step(1000)
    const said = document.querySelector('.iv-guiderelay__cap')?.textContent
    skip()
    skip()
    expect(done).toHaveBeenCalledTimes(1)
    step(1000)
    expect(document.querySelector('.iv-guiderelay__cap')?.textContent).toBe(said)
    for (let i = 0; i < 6; i += 1) step(1500)
    expect(done).toHaveBeenCalledTimes(1)
  })

  it('turns the role card, and ends once, whether by its time or by « Passer »', () => {
    animated()
    const from = { name: 'Sarah Benali', role: 'Middle office', app: 'Back-office' }
    const to = { name: 'Isabelle Kerjean', role: 'Conformité', app: 'Back-office' }
    const timed = vi.fn()
    mount(<RoleRelay from={from} to={to} onDone={timed} locale="fr" />)
    step(1600)
    skip()
    expect(timed).toHaveBeenCalledTimes(1)
    const skipped = vi.fn()
    mount(<RoleRelay from={from} to={to} onDone={skipped} locale="fr" />)
    skip()
    skip()
    step(2000)
    expect(skipped).toHaveBeenCalledTimes(1)
  })
})

describe('AppRelay, still (D0 v125, « Version fixe »)', () => {
  it('keeps the page stepped back, and draws the file arrived on the space it goes to', () => {
    mount(
      <AppRelay
        from="investor"
        to="backoffice"
        who="Sarah Benali"
        still
        onDone={() => {}}
        locale="fr"
      />,
    )
    expect(document.querySelector('.iv-guiderelay__page.is-back')).not.toBe(null)
    // D0 v165's reduced version: the whole way lit, the file arrived, nothing travels.
    expect(
      document.querySelector('.iv-ecosys--reduced .iv-ecosys__mover')?.getAttribute('transform'),
    ).toBe('translate(320 352)')
    expect(document.querySelector('.iv-ecosys__route--done')).not.toBe(null)
    expect(document.querySelector('animateMotion')).toBe(null)
    expect(document.querySelector('.iv-ecosys--play')).toBe(null)
  })
})

describe('AppRelay, the file’s travel (D0 v165)', () => {
  let media: { mockRestore: () => void } | undefined
  const animated = () => {
    vi.useFakeTimers()
    media = vi
      .spyOn(window, 'matchMedia')
      .mockReturnValue({ matches: false, addEventListener() {}, removeEventListener() {} } as never)
  }
  afterEach(() => {
    media?.mockRestore()
    vi.useRealTimers()
  })
  const step = (ms: number) => act(() => vi.advanceTimersByTime(ms))
  it('slides the file once along its way through the core, one diagram through the frames', () => {
    animated()
    mount(
      <AppRelay from="partner" to="backoffice" who="Sarah Benali" onDone={() => {}} locale="fr" />,
    )
    step(400)
    const diagram = document.querySelector('.iv-ecosys')
    expect(diagram?.classList.contains('iv-ecosys--travel')).toBe(true)
    expect(diagram?.classList.contains('iv-ecosys--play')).toBe(true)
    const route = document.querySelector('.iv-ecosys__route')
    expect([route?.getAttribute('d'), route?.getAttribute('pathLength')]).toEqual([
      'M496 186L320 272L320 352',
      '1',
    ])
    const motion = document.querySelector('.iv-ecosys__mover animateMotion')
    expect([
      motion?.getAttribute('path'),
      motion?.getAttribute('keyPoints'),
      motion?.getAttribute('dur'),
      motion?.getAttribute('fill'),
    ]).toEqual(['M496 186L320 272L320 352', '0;0;0.71;0.71;1;1', '2300ms', 'freeze'])
    // The way's share at the core sets where the trail waits (1 − 0.71).
    expect((route as SVGElement | null)?.style.getPropertyValue('--iv-route-core')).toBe('0.29')
    expect(
      [...document.querySelectorAll('.iv-ecosys__node')].map((n) => n.getAttribute('class')),
    ).toEqual(['iv-ecosys__node', 'iv-ecosys__node is-from', 'iv-ecosys__node is-to'])
    // Through « core » and « to », the same diagram: the travel runs on, never drawn again.
    step(1000)
    step(1000)
    expect(document.querySelector('.iv-ecosys')).toBe(diagram)
    expect(document.querySelector('.iv-ecosys__mover animateMotion')).toBe(motion)
  })
})

describe('JourneyProgress (D0 v120)', () => {
  it('writes a count in words in lower case inside a sentence', () => {
    mount(
      <JourneyProgress
        done={1}
        total={8}
        collections={[
          { id: 'spaces', done: 1, of: 3 },
          { id: 'professions', done: 1, of: 7 },
        ]}
        locale="fr"
      />,
    )
    const text = document.body.textContent ?? ''
    expect([text.includes('Les trois espaces'), text.includes('des sept métiers')]).toEqual([
      true,
      true,
    ])
  })
})
