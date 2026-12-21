// The institutional journey's pieces (D0 v36), in a DOM (happy-dom): PhaseBar, WhoActs,
// FoldCard, SubscriptionCard, and JourneyShell without rail.
import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  ActionBar,
  FoldCard,
  FoldCards,
  JourneyShell,
  PersonNeed,
  PhaseBar,
  type Phases,
  SubscriptionCard,
  SubscriptionCards,
  WhoActs,
} from './index'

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

function mount(node: ReactNode) {
  document.body.innerHTML = '<div class="iv-app"></div><button id="outside">x</button>'
  root = createRoot(document.body.firstElementChild as HTMLElement)
  act(() => root?.render(node))
}
const q = <T extends HTMLElement = HTMLElement>(selector: string) =>
  document.querySelector<T>(selector) as T
const all = (selector: string) => [...document.querySelectorAll<HTMLElement>(selector)]
const key = (name: string) =>
  act(() => {
    document.activeElement?.dispatchEvent(
      new KeyboardEvent('keydown', { key: name, bubbles: true }),
    )
  })
const icon = (node: Element | null) => node?.querySelector('.iv-i')?.getAttribute('style') ?? ''

const signatures =
  'Les signatures s’ouvrent une fois le dossier de l’entité approuvé par la conformité de 1vest.'
const acceptance =
  '1vest examine votre engagement une fois toutes les signatures nécessaires recueillies.'
const phases: Phases = [
  { name: 'Entité qui souscrit', state: 'done', href: '#entity' },
  { name: 'Dossier de l’entité', state: 'current', href: '#file' },
  { name: 'Engagement', state: 'open', href: '#commitment' },
  { name: 'Signatures', state: 'locked', why: signatures },
  { name: 'Acceptation par 1vest', state: 'locked', why: acceptance },
]

describe('PhaseBar (D0 v36)', () => {
  it('writes each phase’s state under its name; the phase on screen is the current step', () => {
    mount(<PhaseBar phases={phases} at={1} />)
    expect(q('nav.iv-phases').getAttribute('aria-label')).toBe('Étapes de la souscription')
    const items = all('.iv-phases__item')
    expect(items.map((item) => item.className)).toEqual([
      'iv-phases__item is-done',
      'iv-phases__item is-current',
      'iv-phases__item is-open',
      'iv-phases__item is-locked',
      'iv-phases__item is-locked',
    ])
    expect(all('.iv-phase__state').map((state) => state.textContent)).toEqual([
      'Terminée',
      'En cours',
      'Ouverte',
      'Pas encore ouverte',
      'Pas encore ouverte',
    ])
    // The dot: a check, a number, a lock; decorative, the list gives the rank.
    expect(icon(items[0]?.querySelector('.iv-phase__dot') ?? null)).toBe(
      '--i: var(--iv-icon-check);',
    )
    expect(items[2]?.querySelector('.iv-phase__dot')?.textContent).toBe('3')
    expect(icon(items[3]?.querySelector('.iv-phase__dot') ?? null).includes('lock')).toBe(true)
    expect(all('[aria-current="step"]').map((link) => link.textContent)).toEqual([
      '2Dossier de l’entitéEn cours',
    ])
    expect(items[1]?.querySelector('.iv-phase__dot')?.getAttribute('aria-hidden')).toBe('true')
    expect(items[0]?.querySelector('a')?.getAttribute('href')).toBe('#entity')
    // The phone's bar: the count, the phase on screen, the track, and what a press does.
    const toggle = q('.iv-phases__toggle')
    expect(toggle.querySelector('.iv-phases__count')?.textContent).toBe('Étape 2 sur 5')
    expect(toggle.querySelector('.iv-phases__now')?.textContent).toBe('Dossier de l’entité')
    expect(toggle.querySelector('.iv-sr')?.textContent).toBe('Voir les cinq étapes')
    expect(
      [...toggle.querySelectorAll('.iv-phasetrack > span')].map((span) => span.className),
    ).toEqual(['is-done', 'is-current', '', 'is-locked', 'is-locked'])
  })

  it('back on a finished phase, the line follows the reader and the state stays « Terminée »', () => {
    mount(<PhaseBar phases={phases} at={0} />)
    const link = q('[aria-current="step"]')
    expect(link.closest('li')?.className).toBe('iv-phases__item is-done')
    expect(q('.iv-phases__count').textContent).toBe('Étape 1 sur 5')
  })

  it('a phase not yet open is a button that answers: its reason describes it, a click shows it', () => {
    mount(<PhaseBar phases={phases} at={1} />)
    const [sign, accept] = all('button.iv-phase')
    if (!sign || !accept) throw new Error('two locked phases')
    const why = document.getElementById(sign.getAttribute('aria-describedby') ?? '') as HTMLElement
    expect(why.textContent).toBe(signatures)
    expect(sign.getAttribute('aria-controls')).toBe(why.id)
    expect(sign.hasAttribute('disabled')).toBe(false)
    expect(why.hidden).toBe(true)
    act(() => sign.click())
    expect(sign.getAttribute('aria-expanded')).toBe('true')
    expect(why.hidden).toBe(false)
    expect(why.className).toBe('iv-phase__why is-entering')
    // Another reason closes the first.
    act(() => accept.click())
    expect(why.hidden).toBe(true)
    expect(accept.getAttribute('aria-expanded')).toBe('true')
    expect(sign.getAttribute('aria-expanded')).toBe('false')
    // A click in the reason keeps it; a click elsewhere closes it.
    const acceptWhy = document.getElementById(accept.getAttribute('aria-controls') ?? '')
    act(() => acceptWhy?.click())
    expect(accept.getAttribute('aria-expanded')).toBe('true')
    act(() => q('#outside').click())
    expect(accept.getAttribute('aria-expanded')).toBe('false')
    // Escape closes it and gives the focus back to its button (a click may give it none).
    act(() => sign.click())
    expect(document.activeElement).toBe(document.body)
    key('Escape')
    expect(why.hidden).toBe(true)
    expect(document.activeElement).toBe(sign)
    // The same button closes it again.
    act(() => sign.click())
    act(() => sign.click())
    expect(why.hidden).toBe(true)
  })

  it('on a phone the bar opens the list; Escape or a phase chosen closes it', () => {
    const chosen = vi.fn((event: { preventDefault(): void }) => event.preventDefault())
    const withSelect: Phases = [
      phases[0],
      phases[1],
      { name: 'Engagement', state: 'open', href: '#commitment', onSelect: chosen },
      phases[3],
      phases[4],
    ]
    mount(<PhaseBar phases={withSelect} at={1} />)
    const nav = q('nav.iv-phases')
    const toggle = q<HTMLButtonElement>('.iv-phases__toggle')
    expect(toggle.getAttribute('aria-controls')).toBe(q('.iv-phases__list').id)
    expect(toggle.getAttribute('aria-expanded')).toBe('false')
    act(() => toggle.click())
    expect(nav.className).toBe('iv-phases is-open')
    expect(toggle.getAttribute('aria-expanded')).toBe('true')
    act(() => (all('.iv-phase')[0] as HTMLElement).focus())
    key('Escape')
    expect(nav.className).toBe('iv-phases')
    expect(toggle.getAttribute('aria-expanded')).toBe('false')
    expect(document.activeElement).toBe(toggle)
    act(() => toggle.click())
    act(() => (all('a.iv-phase')[2] as HTMLElement).click())
    expect(chosen).toHaveBeenCalledTimes(1)
    expect(nav.className).toBe('iv-phases')
    expect(toggle.getAttribute('aria-expanded')).toBe('false')
  })

  it('a reason open in the list closes first, then the list', () => {
    mount(<PhaseBar phases={phases} at={1} />)
    const toggle = q<HTMLButtonElement>('.iv-phases__toggle')
    act(() => toggle.click())
    const sign = all('button.iv-phase')[0] as HTMLButtonElement
    act(() => sign.click())
    act(() => sign.focus())
    key('Escape')
    expect(sign.getAttribute('aria-expanded')).toBe('false')
    expect(q('nav.iv-phases').className).toBe('iv-phases is-open')
    key('Escape')
    expect(q('nav.iv-phases').className).toBe('iv-phases')
    expect(document.activeElement).toBe(toggle)
  })

  it('the focus landing elsewhere closes what it opened; a click on text closes nothing', () => {
    mount(<PhaseBar phases={phases} at={1} />)
    const [sign, accept] = all('button.iv-phase') as HTMLButtonElement[]
    if (!sign || !accept) throw new Error('two locked phases')
    const why = document.getElementById(sign.getAttribute('aria-controls') ?? '') as HTMLElement
    const outside = q<HTMLButtonElement>('#outside')
    // A click that gave the focus to nothing (Safari), then the focus elsewhere: it closes.
    act(() => sign.click())
    act(() => outside.focus())
    expect(why.hidden).toBe(true)
    // With the focus on the phase, Tab to the next phase closes its reason.
    act(() => sign.focus())
    act(() => sign.click())
    act(() => accept.focus())
    expect(sign.getAttribute('aria-expanded')).toBe('false')
    // A click on the reason's text sends the focus to nothing: the reason stays.
    act(() => sign.focus())
    act(() => sign.click())
    act(() => sign.blur())
    expect(sign.getAttribute('aria-expanded')).toBe('true')
    // Escape from a field elsewhere closes it and leaves the focus in that field.
    act(() => outside.focus())
    act(() => sign.click())
    expect(why.hidden).toBe(false)
    key('Escape')
    expect(why.hidden).toBe(true)
    expect(document.activeElement).toBe(outside)
    // The list stays open while the focus moves in the bar, and closes when it leaves.
    const toggle = q<HTMLButtonElement>('.iv-phases__toggle')
    act(() => toggle.focus())
    act(() => toggle.click())
    act(() => (all('a.iv-phase')[0] as HTMLElement).focus())
    expect(q('nav.iv-phases').className).toBe('iv-phases is-open')
    act(() => outside.focus())
    expect(q('nav.iv-phases').className).toBe('iv-phases')
  })

  it('two bars on a page: a closed phase of the other bar closes this one’s reason', () => {
    mount(
      <>
        <PhaseBar phases={phases} at={1} />
        <PhaseBar phases={phases} at={1} />
      </>,
    )
    const [first, , second] = all('button.iv-phase') as HTMLButtonElement[]
    act(() => first?.click())
    act(() => second?.click())
    expect(first?.getAttribute('aria-expanded')).toBe('false')
    expect(second?.getAttribute('aria-expanded')).toBe('true')
  })

  it('a reason closes when its phase opens; the phase on screen is the step, even closed', () => {
    mount(<PhaseBar phases={phases} at={1} />)
    act(() => (all('button.iv-phase')[0] as HTMLButtonElement).click())
    const opened: Phases = [
      phases[0],
      phases[1],
      phases[2],
      { name: 'Signatures', state: 'current', href: '#sign' },
      phases[4],
    ]
    act(() => root?.render(<PhaseBar phases={opened} at={1} />))
    act(() => root?.render(<PhaseBar phases={phases} at={3} />))
    const sign = all('button.iv-phase')[0] as HTMLButtonElement
    expect(sign.getAttribute('aria-expanded')).toBe('false')
    expect(document.getElementById(sign.getAttribute('aria-controls') ?? '')?.hidden).toBe(true)
    expect(sign.getAttribute('aria-current')).toBe('step')
    expect(all('[aria-current="step"]').length).toBe(1)
  })

  it('a phase waiting for 1vest: an hourglass, its words, its segment', () => {
    const waiting: Phases = [
      phases[0],
      { name: 'Dossier de l’entité', state: 'waiting', href: '#file' },
      { name: 'Engagement', state: 'current', href: '#commitment' },
      phases[3],
      phases[4],
    ]
    mount(<PhaseBar phases={waiting} at={2} />)
    const item = all('.iv-phases__item')[1] as HTMLElement
    expect(item.className).toBe('iv-phases__item is-waiting')
    expect(
      icon(item.querySelector('.iv-phase__dot')?.parentElement ?? null).includes('hourglass'),
    ).toBe(true)
    expect(item.querySelector('.iv-phase__state')?.textContent).toBe('En attente de 1vest')
    expect(all('.iv-phasetrack > span').map((segment) => segment.className)).toEqual([
      'is-done',
      'is-waiting',
      'is-current',
      'is-locked',
      'is-locked',
    ])
  })

  it('in English', () => {
    mount(<PhaseBar phases={phases} at={1} locale="en" />)
    expect(q('nav.iv-phases').getAttribute('aria-label')).toBe('Subscription steps')
    expect(q('.iv-phases__count').textContent).toBe('Step 2 of 5')
    expect(all('.iv-phase__state')[3]?.textContent).toBe('Not open yet')
  })
})

describe('WhoActs (D0 v36)', () => {
  it('says what is awaited from the reader, with its count and a link to the first', () => {
    mount(
      <WhoActs who="me" band link={{ label: 'Voir les pièces', href: '#pieces' }}>
        {'3 pièces à fournir'}
      </WhoActs>,
    )
    const line = q('p.iv-whoacts')
    expect(line.className).toBe('iv-whoacts iv-whoacts--me iv-whoacts--band')
    expect(icon(line).includes('person')).toBe(true)
    expect(line.querySelector('.iv-whoacts__text')?.innerHTML).toBe(
      '<b>À vous&nbsp;:</b> 3 pièces à fournir <a class="iv-link" href="#pieces">Voir les pièces</a>',
    )
  })

  it('none: nobody acts, the sentence alone with the person icon (D1 suite v23, #1009)', () => {
    mount(<WhoActs who="none">{'Personne n’a d’action à faire sur cette souscription.'}</WhoActs>)
    const line = q('p.iv-whoacts')
    expect(line.className).toBe('iv-whoacts')
    expect(icon(line).includes('person')).toBe(true)
    expect(line.querySelector('.iv-whoacts__text')?.innerHTML).toBe(
      'Personne n’a d’action à faire sur cette souscription.',
    )
  })

  it('names a colleague, with initials, and says since when', () => {
    mount(
      <WhoActs who={{ name: 'Paul Estève' }} since="2026-11-24T10:00:00Z">
        {'2 pièces à fournir'}
      </WhoActs>,
    )
    const line = q('p.iv-whoacts')
    expect(line.className).toBe('iv-whoacts')
    expect(line.querySelector('.iv-avatar')?.outerHTML).toBe(
      '<span class="iv-avatar iv-avatar--sm" aria-hidden="true">PE</span>',
    )
    expect(line.querySelector('.iv-whoacts__text')?.textContent).toBe(
      'À Paul Estève : 2 pièces à fournir depuis le 24/11/2026',
    )
  })

  it('plain: a named colleague gets the person icon, never the avatar (D1 v270, v271)', () => {
    mount(
      <WhoActs who={{ name: 'Paul Estève' }} plain>
        {'Choisit l’entité qui souscrit'}
      </WhoActs>,
    )
    const line = q('p.iv-whoacts')
    expect(line.querySelector('.iv-avatar') === null).toBe(true)
    const icon = line.querySelector('.iv-i')
    expect(icon?.getAttribute('style')?.includes('--iv-icon-person') === true).toBe(true)
    expect(line.querySelector('.iv-whoacts__text')?.textContent).toBe(
      'À Paul Estève : Choisit l’entité qui souscrit',
    )
  })

  it('plain changes nothing for 1vest: the hourglass stays', () => {
    mount(
      <WhoActs who="onevest" plain>
        {'En revue'}
      </WhoActs>,
    )
    const icon = q('p.iv-whoacts').querySelector('.iv-i')
    expect(icon?.getAttribute('style')?.includes('--iv-icon-hourglass') === true).toBe(true)
  })

  it('without plain, a named colleague keeps the avatar and no icon', () => {
    mount(<WhoActs who={{ name: 'Paul Estève' }}>{'Choisit l’entité qui souscrit'}</WhoActs>)
    const line = q('p.iv-whoacts')
    expect(line.querySelector('.iv-avatar') !== null).toBe(true)
    expect(line.querySelector('.iv-i') === null).toBe(true)
  })

  it('for 1vest, the sentence alone and an hourglass; the date in figures (D1 (suite) v11)', () => {
    mount(
      <WhoActs who="onevest" since="2026-12-01T09:00:00Z">
        {'En revue par la conformité de 1vest'}
      </WhoActs>,
    )
    const line = q('p.iv-whoacts')
    expect(icon(line).includes('hourglass')).toBe(true)
    expect(line.querySelector('b')).toBe(null)
    expect(line.textContent).toBe('En revue par la conformité de 1vest depuis le 01/12/2026')
  })

  it('the day is the day in Paris, whatever the server’s time zone', () => {
    // 23:30 UTC on the 24th is 00:30 in Paris on the 25th.
    mount(
      <WhoActs who="onevest" since="2026-11-24T23:30:00Z">
        {'En revue'}
      </WhoActs>,
    )
    expect(q('p.iv-whoacts').textContent).toBe('En revue depuis le 25/11/2026')
  })

  it('a date that is not one drops the words, not the line', () => {
    mount(
      <WhoActs who="onevest" since="bad">
        {'En revue'}
      </WhoActs>,
    )
    expect(q('p.iv-whoacts').textContent).toBe('En revue')
  })

  it('in English', () => {
    mount(
      <WhoActs who={{ name: 'Paul Estève' }} since="2026-12-01T09:00:00Z" locale="en">
        {'2 documents to provide'}
      </WhoActs>,
    )
    expect(q('.iv-whoacts__text').textContent).toBe(
      'With Paul Estève: 2 documents to provide since 01/12/2026',
    )
  })
})

function People() {
  return (
    <FoldCards label="Personnes de l’entité">
      <FoldCard
        title="Aurélie Montclar"
        meta="Directrice générale · Signataire"
        lead={{ person: 'Aurélie Montclar' }}
        state={{ tone: 'warning', label: '1 pièce à fournir' }}
        due
        foot={<button type="button">{'Modifier'}</button>}
      >
        <p>{'Il manque la pièce d’identité.'}</p>
      </FoldCard>
      <FoldCard
        title="Hugues Montclar"
        meta="Président · Représentant légal"
        lead={{ person: 'Hugues Montclar' }}
        state="done"
      >
        <p>{'Passeport accepté.'}</p>
      </FoldCard>
      <FoldCard
        title="Auto-certification fiscale"
        meta="2 pièces"
        lead={{ icon: 'fact-check' }}
        state={{ tone: 'info', label: 'En cours de revue' }}
        flush
      >
        <p>{'Les pièces.'}</p>
      </FoldCard>
    </FoldCards>
  )
}

describe('FoldCard (D0 v36)', () => {
  it('what waits for the reader opens; a complete card is one line with its check', () => {
    mount(<People />)
    expect(q('ul.iv-foldcards').getAttribute('aria-label')).toBe('Personnes de l’entité')
    const cards = all('details.iv-foldcard') as HTMLDetailsElement[]
    expect(cards.map((card) => card.open)).toEqual([true, false, false])
    const [due, done, section] = cards
    expect(due?.querySelector('summary .iv-badge')?.outerHTML).toBe(
      '<span class="iv-badge iv-badge--warning">1 pièce à fournir</span>',
    )
    expect(due?.querySelector('.iv-foldcard__foot')?.textContent).toBe('Modifier')
    const state = done?.querySelector('.iv-foldcard__state') as HTMLElement
    expect(state.className).toBe('iv-foldcard__state iv-foldcard__state--done')
    expect(icon(state).includes('check-circle')).toBe(true)
    expect(state.querySelector('.iv-foldcard__statetext')?.textContent).toBe('Complète')
    expect(done?.querySelector('summary')?.textContent).toBe(
      'HMHugues MontclarPrésident · Représentant légalComplète',
    )
    expect(done?.querySelector('summary .iv-avatar')?.getAttribute('aria-hidden')).toBe('true')
    expect(icon(section?.querySelector('.iv-foldcard__lead') ?? null).includes('fact-check')).toBe(
      true,
    )
    expect(section?.querySelector('.iv-foldcard__body')?.className).toBe(
      'iv-foldcard__body iv-foldcard__body--flush',
    )
    // No button in a line: the actions are in the content.
    expect(all('summary button, summary a').length).toBe(0)
  })

  it('the reader’s gestures stay; a card that becomes due opens, one done folds', () => {
    const card = (due: boolean) => (
      <FoldCards label="Sections du dossier">
        <FoldCard
          title="Statuts"
          lead={{ icon: 'document' }}
          state={due ? { tone: 'warning', label: '1 pièce à fournir' } : 'done'}
          due={due}
        >
          <p>{'Contenu'}</p>
        </FoldCard>
      </FoldCards>
    )
    mount(card(false))
    const details = q<HTMLDetailsElement>('details.iv-foldcard')
    expect(details.open).toBe(false)
    act(() => {
      details.open = true
    })
    act(() => root?.render(card(false)))
    expect(details.open).toBe(true)
    act(() => {
      details.open = false
    })
    act(() => root?.render(card(true)))
    expect(details.open).toBe(true)
    act(() => root?.render(card(false)))
    expect(details.open).toBe(false)
  })
})

describe('PersonNeed (D0 v23, in the open card of a person)', () => {
  it('says what is missing and offers « Fournir »', () => {
    const provide = vi.fn()
    mount(<PersonNeed onAction={provide}>{'Il manque la pièce d’identité.'}</PersonNeed>)
    const need = q('.iv-personcard__need')
    expect(need.textContent).toBe('Il manque la pièce d’identité.Fournir')
    expect(icon(need).includes('warning')).toBe(true)
    act(() => q('.iv-personcard__need button').click())
    expect(provide).toHaveBeenCalledTimes(1)
  })

  it('draws a refused piece with the error icon and a secondary « Remplacer » ((suite) v32)', () => {
    const open = vi.fn()
    mount(
      <PersonNeed onAction={open} replace={{ label: 'Remplacer', expanded: false }}>
        {'1vest a refusé les pièces.'}
      </PersonNeed>,
    )
    const need = q('.iv-personcard__need')
    expect(need.textContent).toBe('1vest a refusé les pièces.Remplacer')
    expect(icon(need).includes('error')).toBe(true)
    const button = q('.iv-personcard__need button')
    expect(button.classList.contains('iv-button--secondary')).toBe(true)
    expect(button.getAttribute('aria-expanded')).toBe('false')
    act(() => button.click())
    expect(open).toHaveBeenCalledTimes(1)
  })
})

/** A portal's link (Next's `Link`), marked to be found. */
function Routed({ href, children, ...rest }: { href: string; children: ReactNode }) {
  return (
    <a data-routed="" href={href} {...rest}>
      {children}
    </a>
  )
}

describe('SubscriptionCard (D0 v36)', () => {
  it('names the card by its fund; « Reprendre » is the main button when it is the reader’s turn', () => {
    const resumed = vi.fn()
    mount(
      <SubscriptionCards>
        <SubscriptionCard
          fund="1vest Scale-up Fund IV"
          entity="Montclar Investissements SAS"
          phases={phases}
          at={1}
          who={{ who: 'me', children: '3 pièces à fournir' }}
          resume={{ onClick: resumed }}
        />
        <SubscriptionCard
          fund="1vest Direct Lending VIII"
          entity="SC Montclar Patrimoine"
          phases={phases}
          at={1}
          who={{ who: 'onevest', children: '1vest examine votre engagement' }}
          resume={{ href: '/souscriptions/2' }}
        />
      </SubscriptionCards>,
    )
    expect(q('ul.iv-subcards').getAttribute('aria-label')).toBe('Souscriptions en cours')
    const [mine, theirs] = all('article.iv-subcard')
    if (!mine || !theirs) throw new Error('two cards')
    const title = document.getElementById(mine.getAttribute('aria-labelledby') ?? '')
    expect(title?.outerHTML).toBe(
      `<h3 class="iv-subcard__fund" id="${title?.id}">1vest Scale-up Fund IV</h3>`,
    )
    expect(mine.querySelector('.iv-subcard__entity')?.textContent).toBe(
      'Montclar Investissements SAS',
    )
    const resume = mine.querySelector('button.iv-button') as HTMLButtonElement
    expect(resume.className).toBe('iv-button iv-button--primary')
    expect(resume.getAttribute('aria-label')).toBe(
      'Reprendre la souscription à 1vest Scale-up Fund IV',
    )
    expect(resume.textContent).toBe('Reprendre')
    act(() => resume.click())
    expect(resumed).toHaveBeenCalledTimes(1)
    expect(mine.querySelector('.iv-subcard__step')?.innerHTML).toBe(
      '<span>Étape 2 sur 5</span><b>Dossier de l’entité</b>',
    )
    expect(mine.querySelector('.iv-phasetrack')?.getAttribute('aria-hidden')).toBe('true')
    expect(mine.querySelector('.iv-whoacts')?.className).toBe('iv-whoacts iv-whoacts--me')
    const link = theirs.querySelector('a.iv-button') as HTMLAnchorElement
    expect(link.className).toBe('iv-button iv-button--secondary')
    expect(link.getAttribute('aria-label')).toBe(
      'Reprendre la souscription à 1vest Direct Lending VIII',
    )
    expect(link.getAttribute('href')).toBe('/souscriptions/2')
    expect(theirs.querySelector('.iv-whoacts')?.className).toBe('iv-whoacts')
  })

  it('says nobody can act any more with an error badge and its reason, no line « qui doit agir »', () => {
    mount(
      <SubscriptionCards>
        <SubscriptionCard
          fund="1vest Scale-up Fund IV"
          entity="Corbélie Participations SAS"
          phases={phases}
          at={3}
          who={{ who: 'onevest', children: '' }}
          resume={{ href: '/engagement/1/signatures' }}
          open
          stopped={{ label: 'Signature impossible', reason: 'dossier de l’entité refusé' }}
        />
      </SubscriptionCards>,
    )
    const card = q('article.iv-subcard')
    expect(card.querySelector('.iv-whoacts')).toBe(null)
    expect(card.querySelector('.iv-badge--error')?.textContent).toBe('Signature impossible')
    expect(card.querySelector('.iv-badge--error')?.parentElement?.textContent).toBe(
      'Signature impossible dossier de l’entité refusé',
    )
  })

  it('takes the portal’s link for « Reprendre »', () => {
    mount(
      <SubscriptionCards>
        <SubscriptionCard
          fund="1vest Scale-up Fund IV"
          entity="Ormelune"
          phases={phases}
          at={1}
          who={{ who: 'me', children: '2 pièces' }}
          resume={{ href: '/souscriptions/1' }}
          linkAs={Routed}
        />
      </SubscriptionCards>,
    )
    expect(all('[data-routed]').map((link) => link.className)).toEqual([
      'iv-button iv-button--primary',
    ])
  })
})

describe('SubscriptionCard, D1 v270 states (#723, #721 point 15)', () => {
  it('names the group with its icon, reads « Ouvrir » for a reader, and has no button without resume', () => {
    mount(
      <SubscriptionCards>
        <SubscriptionCard
          fund="1vest Scale-up Fund IV"
          entity="Groupe Montclar, entité à choisir"
          phases={phases}
          at={0}
          who={{ who: { name: 'Paul Estève' }, children: '1 entité à choisir' }}
          resume={{ href: '/souscriptions/1/entite' }}
          group
          open
        />
        <SubscriptionCard
          fund="1vest Scale-up Fund IV"
          entity="Groupe Montclar, entité à choisir"
          phases={phases}
          at={0}
          who={{ who: 'me', children: '1 entité à choisir' }}
          resume={{ href: '/souscriptions/1/entite' }}
          open
        />
        <SubscriptionCard
          fund="1vest Scale-up Fund IV"
          entity="Groupe Montclar, entité à choisir"
          phases={phases}
          at={0}
          who={{
            who: { name: 'Grégoire Aubertin-Lesueur, 1vest' },
            children: 'envoyer le dossier',
          }}
          group
        />
      </SubscriptionCards>,
    )
    const [reader, mine, sales] = all('article.iv-subcard')
    if (!reader || !mine || !sales) throw new Error('three cards')
    const icon = (card: Element) =>
      card.querySelector('.iv-subcard__entity .iv-i')?.getAttribute('style') ?? ''
    expect(icon(reader).includes('--iv-icon-graph')).toBe(true)
    expect(icon(mine).includes('--iv-icon-entity')).toBe(true)
    const open = reader.querySelector('a.iv-button') as HTMLAnchorElement
    expect(open.className).toBe('iv-button iv-button--secondary')
    expect(open.textContent).toBe('Ouvrir')
    expect(open.getAttribute('aria-label')).toBe('Ouvrir la souscription à 1vest Scale-up Fund IV')
    expect(open.getAttribute('href')).toBe('/souscriptions/1/entite')
    // « Ouvrir » stays secondary even on the reader's turn: nothing there waits for the reader.
    expect((mine.querySelector('a.iv-button') as HTMLAnchorElement).className).toBe(
      'iv-button iv-button--secondary',
    )
    expect(sales.querySelector('.iv-button')).toBe(null)
    expect(icon(sales).includes('--iv-icon-graph')).toBe(true)
    expect(sales.querySelector('.iv-whoacts__text')?.textContent).toBe(
      'À Grégoire Aubertin-Lesueur, 1vest\u00a0: envoyer le dossier',
    )
  })
})

describe('JourneyShell without rail, and the fixed foot (D0 v36)', () => {
  it('the phases take the rail’s place and open the column, before the title', () => {
    mount(
      <JourneyShell
        phases={
          <>
            <PhaseBar phases={phases} at={1} />
            <WhoActs who="me" band>
              {'3 pièces à fournir'}
            </WhoActs>
          </>
        }
        title="Dossier de Montclar Investissements SAS"
        next={{ label: 'Continuer' }}
        fixedFoot
      >
        <p>{'Contenu'}</p>
      </JourneyShell>,
    )
    const journey = q('.iv-journey')
    expect(journey.className).toBe('iv-journey iv-journey--phases')
    expect(q('.iv-journey__rail')).toBe(null)
    expect(q('.iv-stepbar')).toBe(null)
    expect(
      [...(q('.iv-journey__main').children as HTMLCollection)].map((node) => node.className),
    ).toEqual([
      'iv-phases',
      'iv-whoacts iv-whoacts--me iv-whoacts--band',
      'iv-journey__head',
      'iv-journey__body',
      'iv-journey__foot iv-journey__foot--fixed',
    ])
  })

  it('with a rail, as before', () => {
    mount(
      <JourneyShell
        railTitle="Votre dossier"
        railLabel="Étapes du dossier"
        steps={[{ label: 'Identité', state: 'current' }]}
        title="Identité"
        next={{ label: 'Continuer' }}
      >
        <p>{'Contenu'}</p>
      </JourneyShell>,
    )
    expect(q('.iv-journey').className).toBe('iv-journey')
    expect(q('.iv-journey__rail')).not.toBe(null)
    expect(q('.iv-journey__foot').className).toBe('iv-journey__foot')
  })

  it('the ActionBar takes the page’s side padding', () => {
    mount(
      <ActionBar
        left={1}
        total={2}
        nature="blocks"
        action={{ label: 'Envoyer' }}
        width={720}
        gutter={32}
      />,
    )
    expect(q('.iv-actionbar').getAttribute('style')).toBe(
      '--iv-actionbar-width: 720px; --iv-actionbar-gutter: 32px;',
    )
    // A gutter of zero is a gutter, not the default.
    act(() =>
      root?.render(
        <ActionBar left={1} total={2} nature="blocks" action={{ label: 'Envoyer' }} gutter={0} />,
      ),
    )
    expect(q('.iv-actionbar').getAttribute('style')).toBe('--iv-actionbar-gutter: 0px;')
  })
})
