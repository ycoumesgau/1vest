// What remains to do (D0 v35), in a DOM (happy-dom): the ActionBar at the bottom of a long page,
// the same status in a JourneyShell's foot, and the card that keeps the focus once confirmed.
import { act, type ReactNode, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ActionBar, type ActionLeft, ConfirmCard, ConfirmPage, JourneyShell } from './index'

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

let root: Root | undefined
const scrollIntoView = Element.prototype.scrollIntoView

afterEach(() => {
  Element.prototype.scrollIntoView = scrollIntoView
  act(() => root?.unmount())
  root = undefined
  document.body.innerHTML = ''
  vi.restoreAllMocks()
})

function mount(node: ReactNode) {
  document.body.innerHTML = '<div class="iv-app"></div>'
  root = createRoot(document.body.lastElementChild as HTMLElement)
  act(() => root?.render(node))
}
const q = <T extends HTMLElement = HTMLElement>(selector: string) =>
  document.querySelector<T>(selector)
const bar = () => q('.iv-actionbar') as HTMLElement
const finalButton = () => bar().querySelector('.iv-button') as HTMLButtonElement

/** A page of blocks to confirm, and its bar. */
function Page({
  start = 3,
  onSend,
  onNext,
  type,
}: {
  start?: number
  onSend?: () => void
  onNext?: () => void
  type?: 'submit'
}) {
  const names = ['Identité', 'Adresse et résidence fiscale', 'Profession', 'Situation familiale']
  const [left, setLeft] = useState(start)
  const first = names[names.length - left]
  return (
    <form onSubmit={(event) => event.preventDefault()}>
      {names.map((name, i) => (
        <section key={name} aria-labelledby={`b${i}`}>
          <h3 id={`b${i}`}>{name}</h3>
          <button type="button" onClick={() => setLeft((n) => n - 1)}>
            {'Confirmer'}
          </button>
          <button type="button" onClick={() => setLeft((n) => n + 1)}>
            {'Modifier'}
          </button>
        </section>
      ))}
      <ActionBar
        left={left}
        total={names.length}
        nature="blocks"
        next={first ? { name: first, href: `#b${names.indexOf(first)}` } : undefined}
        onNext={onNext}
        hint="Vous pouvez envoyer votre mise à jour."
        action={{ label: 'Envoyer la mise à jour', onClick: onSend, type }}
        width={720}
      />
    </form>
  )
}
const confirmIn = (i: number) =>
  act(() => (q(`section:nth-of-type(${i + 1}) button`) as HTMLButtonElement).click())

describe('ActionBar (D0 v35)', () => {
  it('says what remains, leads to it, and holds the final action locked', () => {
    mount(<Page />)
    expect(bar().tagName).toBe('SECTION')
    expect(bar().getAttribute('aria-label')).toBe('Ce qui reste à faire')
    expect(bar().getAttribute('style')).toBe('--iv-actionbar-width: 720px;')
    const track = bar().querySelector('.iv-actionbar__track') as HTMLElement
    expect(track.getAttribute('aria-hidden')).toBe('true')
    expect(track.querySelector('span')?.getAttribute('style')).toBe('--done: 25%;')
    const count = bar().querySelector('.iv-actionbar__count') as HTMLElement
    expect(count.getAttribute('role')).toBe('status')
    expect(count.textContent).toBe('Encore 3 blocs à confirmer')
    expect(count.querySelector('.iv-actionbar__num')?.textContent).toBe('3')
    const next = bar().querySelector('a.iv-link.iv-actionbar__next') as HTMLAnchorElement
    expect(next.getAttribute('href')).toBe('#b1')
    expect(next.textContent).toBe('Suivant : Adresse et résidence fiscale')
    expect(next.querySelector('.iv-actionbar__nextname')?.textContent).toBe(
      ' : Adresse et résidence fiscale',
    )
    const button = finalButton()
    expect(button.className).toBe('iv-button iv-button--primary is-locked')
    expect(button.getAttribute('aria-disabled')).toBe('true')
    expect(button.getAttribute('aria-describedby')).toBe(count.id)
    expect(
      Boolean(button.querySelector('.iv-i')?.getAttribute('style')?.includes('--iv-icon-lock')),
    ).toBe(true)
    expect(button.textContent).toBe('Envoyer la mise à jour')
    // The status comes before the button, in the reading order.
    expect(Boolean(count.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING)).toBe(
      true,
    )
  })

  it('a click on the locked button, or on « Suivant », goes to the next point, never in the void', () => {
    const sent = vi.fn()
    const scrolled: Element[] = []
    Element.prototype.scrollIntoView = function (this: Element) {
      scrolled.push(this)
    }
    mount(<Page onSend={sent} />)
    act(() => finalButton().click())
    expect(sent).not.toHaveBeenCalled()
    // The anchor is the block's title: the scroll goes to it, the focus to its first control.
    expect(scrolled).toEqual([q('#b1')])
    expect(document.activeElement).toBe(q('section:nth-of-type(2) button'))
    act(() => (q('body') as HTMLElement).focus())
    const next = q('.iv-actionbar__next') as HTMLAnchorElement
    const event = new MouseEvent('click', { bubbles: true, cancelable: true })
    act(() => {
      next.dispatchEvent(event)
    })
    expect(event.defaultPrevented).toBe(true)
    expect(document.activeElement).toBe(q('section:nth-of-type(2) button'))
    // With a modifier, the link is the browser's.
    const own = new MouseEvent('click', { bubbles: true, cancelable: true, ctrlKey: true })
    act(() => {
      next.dispatchEvent(own)
    })
    expect(own.defaultPrevented).toBe(false)
    const shift = new MouseEvent('click', { bubbles: true, cancelable: true, shiftKey: true })
    act(() => {
      next.dispatchEvent(shift)
    })
    expect(shift.defaultPrevented).toBe(false)
  })

  it('an escaped anchor is found; another page’s anchor is followed as a link', () => {
    const bar = (href: string) => (
      <>
        <section>
          <h3 id="bloc-é">{'Situation financière'}</h3>
          <button type="button">{'Compléter'}</button>
        </section>
        <ActionBar
          left={1}
          total={1}
          nature="blocks"
          next={{ name: 'Situation financière', href }}
          action={{ label: 'Envoyer' }}
        />
      </>
    )
    mount(bar('#bloc-%C3%A9'))
    const click = () => {
      const event = new MouseEvent('click', { bubbles: true, cancelable: true })
      act(() => {
        q('.iv-actionbar__next')?.dispatchEvent(event)
      })
      return event.defaultPrevented
    }
    expect(click()).toBe(true)
    expect(document.activeElement?.textContent).toBe('Compléter')
    act(() => root?.render(bar('/dossier#bloc-1')))
    expect(click()).toBe(false)
  })

  it('locked, a submit button submits nothing; `onNext` replaces the default move', () => {
    const submitted = vi.fn()
    const moved = vi.fn()
    mount(<Page type="submit" onNext={moved} />)
    q('form')?.addEventListener('submit', submitted)
    // It stays the form's default button: Enter in a field clicks it, and is caught there.
    expect(finalButton().getAttribute('type')).toBe('submit')
    const click = new MouseEvent('click', { bubbles: true, cancelable: true })
    act(() => {
      finalButton().dispatchEvent(click)
    })
    expect(click.defaultPrevented).toBe(true)
    expect(submitted).not.toHaveBeenCalled()
    expect(moved).toHaveBeenCalledTimes(1)
  })

  it('each gesture changes the count, said once and redrawn; at zero the button is freed, once', () => {
    const sent = vi.fn()
    mount(<Page onSend={sent} />)
    const count = bar().querySelector('.iv-actionbar__count') as HTMLElement
    const before = count.querySelector('.iv-actionbar__num')
    expect(before?.classList.contains('is-changing')).toBe(false)
    confirmIn(1)
    const num = count.querySelector('.iv-actionbar__num') as HTMLElement
    expect(num).not.toBe(before)
    expect(num.className).toBe('iv-actionbar__num is-changing')
    expect(count.textContent).toBe('Encore 2 blocs à confirmer')
    expect(bar().querySelector('.iv-actionbar__track span')?.getAttribute('style')).toBe(
      '--done: 50%;',
    )
    confirmIn(2)
    expect(count.textContent).toBe('Encore 1 bloc à confirmer')
    expect(bar().querySelector('.iv-actionbar__nextname')?.textContent).toBe(
      ' : Situation familiale',
    )
    confirmIn(3)
    // The same status region, now all done.
    expect(bar().querySelector('.iv-actionbar__count')).toBe(count)
    expect(count.textContent).toBe('Tout est confirmé')
    expect(
      Boolean(
        count.querySelector('.iv-i')?.getAttribute('style')?.includes('--iv-icon-check-circle'),
      ),
    ).toBe(true)
    expect(bar().querySelector('.iv-actionbar__next')).toBe(null)
    expect(bar().querySelector('.iv-actionbar__hint')?.textContent).toBe(
      'Vous pouvez envoyer votre mise à jour.',
    )
    const button = finalButton()
    expect(button.className).toBe('iv-button iv-button--primary is-unlocked')
    expect(button.hasAttribute('aria-disabled')).toBe(false)
    expect(button.hasAttribute('aria-describedby')).toBe(false)
    expect(button.querySelector('.iv-i')).toBe(null)
    act(() => button.click())
    expect(sent).toHaveBeenCalledTimes(1)
    expect(bar().querySelector('.iv-actionbar__track span')?.getAttribute('style')).toBe(
      '--done: 100%;',
    )
    // A block opened again brings the count up and locks the button again.
    act(() => (q('section:nth-of-type(4) button:last-child') as HTMLButtonElement).click())
    expect(count.textContent).toBe('Encore 1 bloc à confirmer')
    expect(finalButton().classList.contains('is-locked')).toBe(true)
  })

  it('a page with nothing left from the start shows an ordinary button, with no halo', () => {
    mount(<Page start={0} />)
    expect(finalButton().className).toBe('iv-button iv-button--primary')
    expect(bar().querySelector('.iv-actionbar__num')).toBe(null)
  })

  it('counts in the page’s unit, in French and English', () => {
    const texts = (nature: ActionLeft['nature'], left: number, locale?: 'en') => {
      mount(
        <ActionBar
          left={left}
          total={4}
          nature={nature}
          next={{ name: 'X', href: '#x' }}
          action={{ label: 'Valider' }}
          locale={locale}
        />,
      )
      const text = bar().querySelector('.iv-actionbar__count')?.textContent
      act(() => root?.unmount())
      root = undefined
      return text
    }
    expect(texts('documents', 2)).toBe('Encore 2 pièces à déposer')
    expect(texts('fields', 1)).toBe('Encore 1 champ à remplir')
    expect(texts('points', 3)).toBe('Encore 3 points à traiter')
    expect(texts('points', 0)).toBe('Tout est traité')
    expect(texts('blocks', 2, 'en')).toBe('2 blocks left to confirm')
    expect(texts('documents', 1, 'en')).toBe('1 document left to upload')
  })
})

function Step({ onNext }: { onNext: () => void }) {
  const [left, setLeft] = useState(2)
  return (
    <JourneyShell
      railTitle="Votre dossier"
      railLabel="Étapes du dossier"
      title="Vos justificatifs"
      steps={[{ label: 'Vos justificatifs', state: 'current' }]}
      later={{ label: 'Reprendre plus tard' }}
      next={{ label: 'Continuer', onClick: onNext }}
      left={{
        left,
        nature: 'documents',
        next: left ? { name: 'Justificatif de domicile', href: '#home' } : undefined,
      }}
    >
      <button type="button" id="home" onClick={() => setLeft((n) => n - 1)}>
        {'Déposer'}
      </button>
    </JourneyShell>
  )
}

describe('JourneyShell with what the step still waits for (D0 v35)', () => {
  it('the foot says it before « Continuer », which stays locked and leads to the next point', () => {
    const next = vi.fn()
    Element.prototype.scrollIntoView = () => undefined
    mount(<Step onNext={next} />)
    const foot = q('.iv-journey__foot') as HTMLElement
    expect([...foot.children].map((child) => child.className)).toEqual([
      'iv-button iv-button--tertiary',
      'iv-actionbar__status',
      'iv-button iv-button--primary iv-journey__next is-locked',
    ])
    expect(foot.querySelector('.iv-actionbar__count')?.textContent).toBe(
      'Encore 2 pièces à déposer',
    )
    const go = foot.querySelector('.iv-journey__next') as HTMLButtonElement
    expect(go.getAttribute('aria-disabled')).toBe('true')
    act(() => go.click())
    expect(next).not.toHaveBeenCalled()
    expect(document.activeElement).toBe(q('#home'))
    act(() => (q('#home') as HTMLButtonElement).click())
    act(() => (q('#home') as HTMLButtonElement).click())
    expect(foot.querySelector('.iv-actionbar__count')?.textContent).toBe('Tout est déposé')
    expect(go.className).toBe('iv-button iv-button--primary iv-journey__next is-unlocked')
    act(() => go.click())
    expect(next).toHaveBeenCalledTimes(1)
  })

  it('freed by the count but held by a box, « Continuer » names the box', () => {
    mount(
      <JourneyShell
        railTitle="Votre dossier"
        railLabel="Étapes du dossier"
        title="Le test"
        steps={[{ label: 'Le test', state: 'current' }]}
        next={{ label: 'Continuer', disabled: true, describedBy: 'box' }}
        left={{ left: 0, nature: 'points' }}
      >
        <p id="box">{'Cochez la case.'}</p>
      </JourneyShell>,
    )
    const go = q('.iv-journey__next') as HTMLButtonElement
    expect(go.disabled || go.getAttribute('aria-disabled') === 'true').toBe(true)
    expect(go.getAttribute('aria-describedby')).toBe('box')
  })

  it('without `left`, the foot is as before', () => {
    mount(
      <JourneyShell
        railTitle="Votre dossier"
        railLabel="Étapes du dossier"
        title="Le montant"
        steps={[{ label: 'Le montant', state: 'current' }]}
        next={{ label: 'Continuer' }}
      >
        {null}
      </JourneyShell>,
    )
    expect(q('.iv-actionbar__status')).toBe(null)
    expect(q('.iv-journey__next')?.className).toBe('iv-button iv-button--primary iv-journey__next')
  })

  it('a step without `left` forgets the last; locked, « Continuer » answers even when `disabled`', () => {
    const moved = vi.fn()
    const shell = (left: ActionLeft | undefined) => (
      <JourneyShell
        railTitle="Votre dossier"
        railLabel="Étapes du dossier"
        title="Vos justificatifs"
        steps={[{ label: 'Vos justificatifs', state: 'current' }]}
        next={{ label: 'Continuer', disabled: true }}
        left={left}
      >
        {null}
      </JourneyShell>
    )
    mount(shell({ left: 1, nature: 'documents', onNext: moved }))
    const next = q('.iv-journey__next') as HTMLButtonElement
    expect(next.disabled).toBe(false)
    act(() => next.click())
    expect(moved).toHaveBeenCalledTimes(1)
    act(() => root?.render(shell(undefined)))
    act(() => root?.render(shell({ left: 0, nature: 'documents' })))
    expect(q('.iv-journey__next')?.classList.contains('is-unlocked')).toBe(false)
  })
})

function Due() {
  const [done, setDone] = useState(false)
  return (
    <ConfirmPage due>
      <ConfirmCard
        id="c-address"
        title="Adresse"
        items={[{ label: 'Adresse', value: '12 rue des Lilas' }]}
        status={
          done ? { tone: 'success', label: 'À jour' } : { tone: 'warning', label: 'À confirmer' }
        }
        confirmedNow={done}
        onConfirm={() => setDone(true)}
        onEdit={() => undefined}
      />
    </ConfirmPage>
  )
}

/** A card whose confirmation comes back later (a server call), and a control elsewhere. */
let answer: (() => void) | undefined
function DueLater() {
  const [done, setDone] = useState(false)
  return (
    <ConfirmPage due>
      <ConfirmCard
        id="c-address"
        title="Adresse"
        items={[{ label: 'Adresse', value: '12 rue des Lilas' }]}
        status={
          done ? { tone: 'success', label: 'À jour' } : { tone: 'warning', label: 'À confirmer' }
        }
        confirmedNow={done}
        onConfirm={() => {
          answer = () => setDone(true)
        }}
        onEdit={() => undefined}
      />
      <button type="button" id="elsewhere">
        {'Profession'}
      </button>
    </ConfirmPage>
  )
}

describe('ConfirmPage where something is due (D0 v35)', () => {
  it('a confirmation that comes back once the reader has moved on leaves the focus where it is', () => {
    mount(<DueLater />)
    const confirm = q('.iv-confirm .iv-box__foot button') as HTMLButtonElement
    act(() => confirm.focus())
    act(() => confirm.click())
    const elsewhere = q('#elsewhere') as HTMLButtonElement
    act(() => elsewhere.focus())
    act(() => answer?.())
    expect(q('.iv-confirm .iv-box__foot button')?.textContent).toBe('Modifier')
    expect(document.activeElement).toBe(elsewhere)
  })

  it('no bar at the end of the list; after « Confirmer » the focus stays in the card, on « Modifier »', () => {
    mount(<Due />)
    expect(q('.iv-confirmbar')).toBe(null)
    const confirm = q('.iv-confirm .iv-box__foot button') as HTMLButtonElement
    expect(confirm.textContent).toBe('Confirmer')
    act(() => confirm.focus())
    act(() => confirm.click())
    const edit = q('.iv-confirm .iv-box__foot button') as HTMLButtonElement
    expect(edit.textContent).toBe('Modifier')
    expect(document.activeElement).toBe(edit)
  })
})

describe('JourneyShell with its last steps not offered (D1 v215 `MDossierEnvoyeHorsLigne`)', () => {
  it('counts the last step done, and names what the step says in place of a label', () => {
    const steps = [
      ...['A', 'B', 'C'].map((label) => ({ label, state: 'done' as const })),
      ...['D', 'E'].map((label) => ({ label, state: 'na' as const, meta: 'Avec notre équipe' })),
    ]
    mount(
      <JourneyShell railTitle="Votre souscription" railLabel="Étapes" steps={steps} locale="fr">
        <p>{'corps'}</p>
      </JourneyShell>,
    )
    expect(q('.iv-stepbar__count')?.textContent).toBe('Étape 3 sur 5')
    expect(q('.iv-stepbar__name')?.textContent).toBe('C')
    act(() => root?.unmount())
    mount(
      <JourneyShell
        railTitle="Votre souscription"
        railLabel="Étapes"
        steps={steps}
        stepName="Dossier envoyé"
        locale="fr"
      >
        <p>{'corps'}</p>
      </JourneyShell>,
    )
    expect(q('.iv-stepbar__name')?.textContent).toBe('Dossier envoyé')
    expect(document.querySelectorAll('.iv-stepbar__track .is-na').length).toBe(2)
  })
})

describe('JourneyShell where the journey stops (D1 v209 `TestBloque`)', () => {
  it('sets a secondary way out at the start of the foot, the main action at its end', () => {
    const steps = [{ label: 'A', state: 'current' as const }]
    const shell = (variant?: 'secondary') => (
      <JourneyShell
        railTitle="Votre souscription"
        railLabel="Étapes"
        steps={steps}
        next={{ label: 'Revenir à l’accueil', variant }}
        locale="fr"
      >
        <p>{'corps'}</p>
      </JourneyShell>
    )
    mount(shell('secondary'))
    const out = q('.iv-journey__foot .iv-button') as HTMLElement
    expect([out.textContent, out.classList.contains('iv-journey__next')]).toEqual([
      'Revenir à l’accueil',
      false,
    ])
    act(() => root?.unmount())
    mount(shell())
    expect(q('.iv-journey__foot .iv-button')?.classList.contains('iv-journey__next')).toBe(true)
  })
})
