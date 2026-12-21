// D0 v103 in a DOM (happy-dom), read against its previews (#446): ChatPanel's list and actions in
// an answer, its role line, « Vos conversations » in the head, the view in the thread, the day's
// cap over a field that is off; ConversationList, its search, its empty states and its delete.
import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { type ChatMessage, ChatPanel, ViewContainer } from './business/assistant'
import { type ConversationGroup, ConversationList } from './business/conversations'

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

let root: Root | undefined
afterEach(() => {
  act(() => root?.unmount())
  root = undefined
})
function mount(node: ReactNode) {
  document.body.innerHTML = '<div class="iv-app"></div>'
  root = createRoot(document.body.firstElementChild as HTMLElement)
  act(() => root?.render(node))
}
const q = <T extends Element = HTMLElement>(selector: string) =>
  document.querySelector<T>(selector) as T
const all = (selector: string) => [...document.querySelectorAll<HTMLElement>(selector)]
const text = (el: Element | null) => (el?.textContent ?? '').replace(/[  ]/g, ' ')
const click = (el: Element) => act(() => (el as HTMLElement).click())
const type = (input: HTMLInputElement, value: string) =>
  act(() => {
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
    set?.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })

const answer: ChatMessage[] = [
  { id: 'q', from: 'user', text: 'Quels dossiers attendent ?' },
  {
    id: 'a',
    from: 'ai',
    paragraphs: ['Trois souscriptions attendent :', { list: ['Camille', 'Hugo'] }, 'Voilà.'],
    sources: [{ icon: 'folder', label: 'Dossiers en contrôle', href: '/files' }],
    actions: [{ label: 'Ouvrir la liste des souscriptions', href: '/subscriptions' }],
  },
  {
    id: 'v',
    from: 'view',
    view: <ViewContainer inThread title="Vue" meta="Au 30/09/2026." locale="fr" />,
  },
]

const panel = (extra: Partial<Parameters<typeof ChatPanel>[0]> = {}) => (
  <ChatPanel
    messages={answer}
    input={{ value: 'Ma question', onChange: () => {} }}
    onSend={() => {}}
    locale="fr"
    {...extra}
  />
)

function Link(props: { href: string; className: string; children: ReactNode }) {
  return <a data-link="" {...props} />
}

describe('ChatPanel, D0 v103', () => {
  it('draws a list between paragraphs, then the sources, then the actions as links', () => {
    mount(panel())
    const bubble = all('.iv-bubble--ai')[0] as HTMLElement
    const order = [...bubble.children].map((el) => el.className || el.tagName)
    expect(order).toEqual([
      'iv-bubble__by',
      'P',
      'iv-bubble__list',
      'P',
      'iv-sources',
      'iv-bubble__actions',
    ])
    expect(all('.iv-bubble__list li').map(text)).toEqual(['Camille', 'Hugo'])
    const action = q<HTMLAnchorElement>('.iv-bubble__actions a')
    expect(action.className).toBe('iv-button iv-button--secondary iv-button--sm')
    expect(action.getAttribute('href')).toBe('/subscriptions')
  })

  it('puts a view in the log, right after its answer, with the full width class', () => {
    mount(panel())
    const log = q('.iv-chat__log')
    const view = log.querySelector('section.iv-view.iv-chat__view')
    expect(view !== null).toBe(true)
    expect(view?.previousElementSibling?.classList.contains('iv-bubble--ai')).toBe(true)
  })

  it('names the region and the head by the role, with the short R11 in the back office', () => {
    mount(
      panel({
        role: { line: 'Copilote middle office', region: 'Claire, copilote middle office' },
        office: true,
      }),
    )
    expect(q('section.iv-chat').getAttribute('aria-label')).toBe('Claire, copilote middle office')
    expect(text(q('.iv-chat__role'))).toBe('Copilote middle office')
    expect(text(q('.iv-chat__ai'))).toBe('Mes réponses sont informatives.')
    expect(q('.iv-chat__call')).toBe(null)
  })

  it('keeps « Assistante 1vest » and the full R11 without a role', () => {
    mount(panel())
    expect(q('section.iv-chat').getAttribute('aria-label')).toBe('Claire, assistante 1vest')
    expect(text(q('.iv-chat__role'))).toBe('Assistante 1vest')
    expect(text(q('.iv-chat__ai')).startsWith('Je suis Claire')).toBe(true)
  })

  it('adds « Vos conversations » after « Appel vidéo », before the close; the page has an h1', () => {
    const onHistory = vi.fn()
    mount(panel({ onVideo: () => {}, onClose: () => {}, onHistory, fullScreen: true }))
    const head = [...q('.iv-chat__head').children].map(
      (el) => el.getAttribute('aria-label') ?? el.className,
    )
    expect(head).toEqual([
      'iv-chat__title',
      'iv-button iv-button--secondary iv-button--sm iv-chat__call',
      'Vos conversations',
      'Fermer l’assistante',
    ])
    expect(q('.iv-chat__title').tagName).toBe('H1')
    click(q('[aria-label="Vos conversations"]'))
    expect(onHistory).toHaveBeenCalledTimes(1)
  })

  it('names the suggestions that follow an answer by their caption (D2 v156 « Pour continuer »)', () => {
    const onSuggest = vi.fn()
    mount(panel({ suggestions: ['Quand signer ?'], suggestionsTitle: 'Pour continuer', onSuggest }))
    const group = q('.iv-suggest[role="group"]')
    expect(group.getAttribute('aria-label')).toBe('Pour continuer')
    expect(text(group.firstElementChild)).toBe('Pour continuer')
    expect(group.firstElementChild?.className).toBe('iv-t-caption iv-muted iv-suggest__title')
    click(group.querySelector('button') as HTMLElement)
    expect(onSuggest).toHaveBeenCalledWith('Quand signer ?')
  })

  it('keeps the welcome’s suggestions a plain row, and draws the actions with `linkAs`', () => {
    mount(panel({ suggestions: ['Mes documents'], linkAs: Link }))
    expect(q('.iv-suggest').getAttribute('role')).toBe(null)
    expect(q('.iv-suggest__title')).toBe(null)
    expect(q('.iv-bubble__actions a[data-link]').getAttribute('href')).toBe('/subscriptions')
  })

  it('keeps the title an h3 off the page', () => {
    mount(panel())
    expect(q('.iv-chat__title').tagName).toBe('H3')
  })

  it('at the cap: the message over the field, the field, dictation and send off, no suggestion', () => {
    const onSend = vi.fn()
    mount(
      panel({
        capped: <p id="cap">Limite du jour atteinte.</p>,
        onSend,
        onDictate: () => {},
        suggestions: ['Mes documents'],
      }),
    )
    expect(q('.iv-chat__notice-wrap > #cap') !== null).toBe(true)
    expect(
      q('.iv-chat__notice-wrap').nextElementSibling?.classList.contains('iv-chat__composer'),
    ).toBe(true)
    const field = q<HTMLInputElement>('.iv-chat__composer input')
    expect(field.disabled).toBe(true)
    expect(field.placeholder).toBe('Reprise demain')
    expect(field.value).toBe('')
    expect(all('.iv-chat__composer button').every((b) => (b as HTMLButtonElement).disabled)).toBe(
      true,
    )
    expect(q('.iv-suggest')).toBe(null)
    act(() => q('.iv-chat__composer').dispatchEvent(new Event('submit', { bubbles: true })))
    expect(onSend).not.toHaveBeenCalled()
    // The thread stays usable: its sources and actions are links still.
    expect(q('.iv-bubble__actions a').getAttribute('href')).toBe('/subscriptions')
  })

  it('at the cap, a dictated question and a listening dictation give way to the field, off', () => {
    const onSend = vi.fn()
    mount(
      panel({
        capped: <p id="cap">Limite du jour atteinte.</p>,
        input: { value: 'Dictée', onChange: () => {}, dictated: true },
        dictation: { heard: 'mes parts', onCancel: () => {}, onFinish: () => {} },
        onSend,
      }),
    )
    expect(q('.iv-chat__composer textarea')).toBe(null)
    expect(q('.iv-chat__composer--dictating')).toBe(null)
    const field = q<HTMLInputElement>('.iv-chat__composer input')
    expect(field.disabled).toBe(true)
    expect(field.value).toBe('')
    act(() => q('.iv-chat__composer').dispatchEvent(new Event('submit', { bubbles: true })))
    expect(onSend).not.toHaveBeenCalled()
  })
})

const groups: ConversationGroup[] = [
  {
    heading: 'Aujourd’hui',
    rows: [
      { id: 'a', title: 'Tâches que personne n’a prises', when: '10:02', href: '/c/a' },
      { id: 'b', title: 'Ce qui m’attend ce matin', when: '09:41', href: '/c/b' },
    ],
  },
  { heading: 'Hier', rows: [{ id: 'c', title: 'Paiement d’Agathe', when: '17:12', href: '/c/c' }] },
]

describe('ConversationList, D0 v103', () => {
  it('is a nav named by its title, a heading per day naming its list, the open row current', () => {
    mount(
      <ConversationList
        title="Conversations"
        groups={groups}
        current="b"
        onNew={() => {}}
        note="Vos conversations restent 90 jours."
        locale="fr"
      />,
    )
    const nav = q('nav.iv-box.iv-convs')
    expect(text(document.getElementById(nav.getAttribute('aria-labelledby') ?? ''))).toBe(
      'Conversations',
    )
    const lists = all('ul.iv-convs__list')
    expect(
      lists.map((l) => text(document.getElementById(l.getAttribute('aria-labelledby') ?? ''))),
    ).toEqual(['Aujourd’hui', 'Hier'])
    expect(all('[aria-current="page"]').map((a) => a.getAttribute('href'))).toEqual(['/c/b'])
    expect(text(q('.iv-convs__note'))).toBe('Vos conversations restent 90 jours.')
    expect(text(q('.iv-convs__head .iv-button'))).toBe('Nouvelle')
  })

  it('filters at each key, accents aside, says the count, and offers to clear when nothing matches', () => {
    mount(<ConversationList title="Conversations" groups={groups} searchable locale="fr" />)
    type(q<HTMLInputElement>('input[type="search"]'), 'TACHES')
    expect(all('.iv-convs__t').map(text)).toEqual(['Tâches que personne n’a prises'])
    expect(all('.iv-convs__group').map(text)).toEqual(['Aujourd’hui'])
    expect(text(q('.iv-sr[role="status"]'))).toBe('Conversations trouvées : 1')
    type(q<HTMLInputElement>('input[type="search"]'), 'Montclar')
    expect(text(q('.iv-convs__none[role="status"] p'))).toBe(
      'Aucune conversation ne contient « Montclar ».',
    )
    click(q('.iv-convs__none button'))
    expect(all('.iv-convs__t').length).toBe(3)
  })

  it('says there is none yet, with no search field', () => {
    mount(<ConversationList title="Conversations" groups={[]} searchable locale="fr" />)
    expect(text(q('.iv-convs__none p')).startsWith('Aucune conversation pour l’instant.')).toBe(
      true,
    )
    expect(q('input[type="search"]')).toBe(null)
  })

  it('bare: no box nor title, the nav named by the title, no « Nouvelle »', () => {
    mount(
      <ConversationList
        title="Vos conversations"
        groups={groups}
        bare
        onNew={() => {}}
        locale="fr"
      />,
    )
    const nav = q('nav.iv-convs')
    expect(nav.classList.contains('iv-box')).toBe(false)
    expect(nav.classList.contains('iv-convs--bare')).toBe(true)
    expect(nav.getAttribute('aria-label')).toBe('Vos conversations')
    expect(q('h2')).toBe(null)
    expect(q('[data-convs-new]')).toBe(null)
  })

  it('asks before deleting; once deleted, a toast, and the focus on the next row', async () => {
    let list = groups
    const onDelete = vi.fn(async (row: { id: string }) => {
      list = list.map((g) => ({ ...g, rows: g.rows.filter((r) => r.id !== row.id) }))
      return true
    })
    const page = () => (
      <ConversationList title="Conversations" groups={list} onDelete={onDelete} locale="fr" />
    )
    mount(page())
    const del = q('[aria-label="Supprimer la conversation « Tâches que personne n’a prises »"]')
    click(del)
    expect(onDelete).not.toHaveBeenCalled()
    const dialog = q('[role="alertdialog"]')
    expect(text(dialog.querySelector('h2'))).toBe('Supprimer la conversation ?')
    expect(text(dialog).includes('« Tâches que personne n’a prises » disparaît')).toBe(true)
    const confirm = [...dialog.querySelectorAll('button')].find((b) => text(b) === 'Supprimer')
    await act(async () => confirm?.click())
    expect(onDelete).toHaveBeenCalledTimes(1)
    act(() => root?.render(page()))
    await act(async () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())))
    expect(q('[role="alertdialog"]')).toBe(null)
    expect(all('.iv-convs__t').map(text)).toEqual(['Ce qui m’attend ce matin', 'Paiement d’Agathe'])
    expect(text(q('.iv-toast'))).toBe('Conversation supprimée')
    expect(document.activeElement?.getAttribute('href')).toBe('/c/b')
  })

  const deleteLast = async () => {
    let list = groups
    const page = () => (
      <ConversationList
        title="Conversations"
        groups={list}
        onDelete={async (row) => {
          list = list.map((g) => ({ ...g, rows: g.rows.filter((r) => r.id !== row.id) }))
          return true
        }}
        locale="fr"
      />
    )
    mount(page())
    click(q('[aria-label="Supprimer la conversation « Paiement d’Agathe »"]'))
    const confirm = [...q('[role="alertdialog"]').querySelectorAll('button')].find(
      (b) => text(b) === 'Supprimer',
    )
    await act(async () => confirm?.click())
    act(() => root?.render(page()))
    await act(async () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())))
  }

  it('once the last row is deleted, the focus goes to the row before it', async () => {
    await deleteLast()
    expect(document.activeElement?.getAttribute('href')).toBe('/c/b')
  })

  it('once the only row is deleted, the focus goes to « Nouvelle », else to the list', async () => {
    let list: ConversationGroup[] = [{ heading: 'Hier', rows: [groups[1]?.rows[0] as never] }]
    const page = (bare: boolean) => (
      <ConversationList
        title="Conversations"
        groups={list}
        bare={bare}
        onNew={() => {}}
        onDelete={async () => {
          list = []
          return true
        }}
        locale="fr"
      />
    )
    for (const bare of [false, true]) {
      list = [{ heading: 'Hier', rows: [groups[1]?.rows[0] as never] }]
      mount(page(bare))
      click(q('.iv-convs__del'))
      const confirm = [...q('[role="alertdialog"]').querySelectorAll('button')].find(
        (b) => text(b) === 'Supprimer',
      )
      await act(async () => confirm?.click())
      act(() => root?.render(page(bare)))
      await act(async () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())))
      const expected = bare ? q('nav.iv-convs') : q('[data-convs-new]')
      expect(document.activeElement === expected).toBe(true)
      act(() => root?.unmount())
      root = undefined
    }
  })

  it('adds the application’s sentence on what a delete keeps', () => {
    mount(
      <ConversationList
        title="Conversations"
        groups={groups}
        onDelete={async () => true}
        confirmNote="Les vues épinglées restent."
        locale="fr"
      />,
    )
    click(q('.iv-convs__del'))
    expect(
      text(q('[role="alertdialog"] p')).endsWith('dont elle parlait. Les vues épinglées restent.'),
    ).toBe(true)
  })

  it('says a refused delete, and keeps the row', async () => {
    mount(
      <ConversationList
        title="Conversations"
        groups={groups}
        onDelete={async () => false}
        locale="fr"
      />,
    )
    click(q('.iv-convs__del'))
    const confirm = [...q('[role="alertdialog"]').querySelectorAll('button')].find(
      (b) => text(b) === 'Supprimer',
    )
    await act(async () => confirm?.click())
    expect(text(q('.iv-banner--error')).includes('La conversation n’a pas été supprimée.')).toBe(
      true,
    )
    expect(all('.iv-convs__t').length).toBe(3)
    expect(q('.iv-toast')).toBe(null)
  })
})
