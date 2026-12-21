// D0 v80, v82 and v83: a control's summary on a plain line, each count's icon in its status's
// colour; a tab's count of control points, coloured by the most critical; the count to look at in
// the owner's words.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { act, type ReactNode, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Keys } from './app/detail'
import { AppTabs, AppTabsNav, type TabPoints } from './app/tabs'
import { DictationProvider } from './app/textarea'
import { type CheckCounts, CheckList, CheckSummary } from './business/control'
import { RequestThread } from './business/subscription'
import type { DictationEngine } from './dictation'

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const sheet = readFileSync(join(__dirname, '../design-system/components/bundle.css'), 'utf8')

let root: Root | undefined
let host: HTMLElement

afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  host?.remove()
})

function render(node: ReactNode) {
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root?.render(node))
}

/** Each count of a summary: its class and its words. */
function summary(counts: CheckCounts, locale?: 'en') {
  render(<CheckSummary label="Contrôle" counts={counts} locale={locale} />)
  return [...host.querySelectorAll('.iv-checks__sum > span')].map((span) => [
    span.className,
    span.textContent,
  ])
}

describe('CheckSummary (D0 v80, v82, v83)', () => {
  it('a plain line: only the icons take a colour, never a pill', () => {
    expect(summary({ ok: 11, look: 2, seen: 1, block: 1 })).toEqual([
      ['iv-checks__pill--ok', '11 conformes'],
      ['iv-checks__pill--look', '1 à regarder et 1 vu'],
      ['iv-checks__pill--block', '1 bloquant'],
    ])
    for (const span of host.querySelectorAll('.iv-checks__sum > span'))
      expect(span.querySelector('.iv-i--sm') !== null).toBe(true)
    // The sheet colours the icon of each count, and draws no pill for them.
    for (const kind of ['ok', 'look', 'block', 'info', 'none'])
      expect(sheet.includes(`.iv-checks__pill--${kind} .iv-i{color:`)).toBe(true)
    expect(/\.iv-checks__pill--[a-z]+\{/.test(sheet)).toBe(false)
  })

  it('« à regarder » stays orange once all are seen, in the owner’s words', () => {
    expect(summary({ ok: 11, look: 3, seen: 0, block: 0 })[1]).toEqual([
      'iv-checks__pill--look',
      '3 à regarder',
    ])
    expect(summary({ ok: 11, look: 3, seen: 2, block: 0 })[1]).toEqual([
      'iv-checks__pill--look',
      '1 à regarder et 2 vus',
    ])
    expect(summary({ ok: 11, look: 3, seen: 3, block: 0 })[1]).toEqual([
      'iv-checks__pill--look',
      '3 vus',
    ])
    expect(summary({ ok: 11, look: 1, seen: 1, block: 0 })[1]).toEqual([
      'iv-checks__pill--look',
      '1 vu',
    ])
    expect(host.querySelector('.iv-checks__pill--look .iv-i')?.getAttribute('style')).toContain(
      'visibility',
    )
    // Seen lines are among those to look at: never more than all, never fewer than none.
    expect(summary({ ok: 1, look: 2, seen: 3, block: 0 })[1]?.[1]).toBe('2 vus')
    expect(summary({ ok: 1, look: 2, seen: -1, block: 0 })[1]?.[1]).toBe('2 à regarder')
    expect(summary({ ok: 1, look: 2, seen: Number.NaN, block: 0 })[1]?.[1]).toBe('2 à regarder')
    expect(summary({ ok: 1, look: 3, seen: 2, block: 0 }, 'en')[1]?.[1]).toBe(
      '1 to look at and 2 seen',
    )
  })

  it('nothing blocking is said with a muted icon; information in blue, when there is some', () => {
    expect(summary({ ok: 10, look: 0, seen: 0, block: 0, info: 2 })).toEqual([
      ['iv-checks__pill--ok', '10 conformes'],
      ['iv-checks__pill--none', 'Aucun bloquant'],
      ['iv-checks__pill--info', '2 informations'],
    ])
    expect(summary({ ok: 10, look: 0, seen: 0, block: 0, info: 1 })[2]?.[1]).toBe('1 information')
    expect(host.querySelector('.iv-checks__sum--alone')).not.toBe(null)
  })

  it('whole counts only; an unknown blocking count is never « Aucun bloquant »', () => {
    expect(summary({ ok: -1, look: 2.5, seen: 0, block: Number.NaN, info: 1.5 })).toEqual([
      ['iv-checks__pill--ok', '0 conforme'],
      ['iv-checks__pill--look', '2 à regarder'],
      ['iv-checks__pill--info', '1 information'],
    ])
    expect(summary({ ok: 3, look: 0, seen: 0, block: -1 }).map(([name]) => name)).toEqual([
      'iv-checks__pill--ok',
    ])
  })

  it('at the head of a CheckList, its counts read from the lines, information included', () => {
    render(
      <CheckList
        label="Contrôle de la souscription"
        lines={[
          { n: 1, label: 'Montant', source: 'Ordre', result: 'ok' },
          { n: 2, label: 'Pièce', source: 'Dossier', result: 'info' },
          {
            n: 3,
            label: 'Adresse',
            source: 'Justificatif',
            result: 'look',
            ack: { seen: true, onSeen: () => undefined, comment: '', onComment: () => undefined },
          },
        ]}
      />,
    )
    const first = host.querySelector('ul.iv-checks > li')
    expect(first?.classList.contains('iv-checks__sum')).toBe(true)
    expect([...(first?.querySelectorAll(':scope > span') ?? [])].map((s) => s.textContent)).toEqual(
      ['1 conforme', '1 vu', 'Aucun bloquant', '1 information'],
    )
    // A line's result stays a pill.
    expect(host.querySelector('.iv-checkrow .iv-result--info')).not.toBe(null)
  })
})

/** A tab's count, from its points: its classes, its number, its words. */
function tabCount(points: TabPoints, locale?: 'en', space: 'client' | 'office' = 'office') {
  render(
    <AppTabs
      label="Fiche"
      value="a"
      onChange={() => undefined}
      space={space}
      locale={locale}
      tabs={[
        { id: 'a', label: 'Identité', panel: null },
        { id: 'b', label: 'Contrôle', points, panel: null },
      ]}
    />,
  )
  const count = host.querySelectorAll('.iv-apptab')[1]?.querySelector('.iv-apptab__count')
  if (!count) return null
  return [
    count.className,
    count.querySelector('[aria-hidden="true"]')?.textContent,
    count.querySelector('.iv-sr')?.textContent,
  ]
}

describe('a tab’s count of control points (D0 v80, v82)', () => {
  it('the total of the points left, red with one blocking point, read in full', () => {
    expect(tabCount({ block: 1, look: 3, info: 1 })).toEqual([
      'iv-apptab__count iv-apptab__count--block',
      '5',
      ', 5 points : 1 bloquant, 3 à regarder, 1 information',
    ])
    expect(tabCount({ block: 2 })?.[2]).toBe(', 2 points : 2 bloquants')
  })

  it('orange with one to look at and none blocking; blue with information only', () => {
    expect(tabCount({ look: 2, info: 1 })).toEqual([
      'iv-apptab__count iv-apptab__count--todo',
      '3',
      ', 3 points : 2 à regarder, 1 information',
    ])
    expect(tabCount({ info: 1 })).toEqual([
      'iv-apptab__count iv-apptab__count--info',
      '1',
      ', 1 point : 1 information',
    ])
    expect(tabCount({ info: 2 })?.[2]).toBe(', 2 points : 2 informations')
  })

  it('no count once all comply; a negative or not a number counts nothing', () => {
    expect(tabCount({ block: 0, look: 0, info: 0 })).toBe(null)
    expect(tabCount({})).toBe(null)
    expect(tabCount({ block: -1, look: Number.NaN, info: 1 })?.[1]).toBe('1')
    // A count is whole; infinity counts nothing.
    expect(tabCount({ block: 1.5, look: Number.POSITIVE_INFINITY })?.slice(1)).toEqual([
      '1',
      ', 1 point : 1 bloquant',
    ])
  })

  it('once all comply, the unread count shows again: one count, never none for both', () => {
    render(
      <AppTabs
        label="Fiche"
        value="a"
        onChange={() => undefined}
        tabs={[{ id: 'a', label: 'Contrôle', points: { block: 0 }, count: 2, panel: null }]}
      />,
    )
    const count = host.querySelector('.iv-apptab__count')
    expect([count?.className, count?.querySelector('.iv-sr')?.textContent]).toEqual([
      'iv-apptab__count',
      ', 2 non lus',
    ])
  })

  it('in English', () => {
    expect(tabCount({ block: 1, look: 3, info: 1 }, 'en')?.[2]).toBe(
      ', 5 points: 1 blocking, 3 to look at, 1 for information',
    )
  })

  it('two digits, then « 99+ » at most, the number said in full (D0 v88)', () => {
    expect(tabCount({ look: 120 })?.slice(1)).toEqual(['99+', ', 120 points : 120 à regarder'])
    render(
      <AppTabs
        label="Fiche"
        value="a"
        onChange={() => undefined}
        tabs={[{ id: 'a', label: 'Messages', count: 140, panel: null }]}
      />,
    )
    const count = host.querySelector('.iv-apptab__count')
    expect([
      count?.querySelector('[aria-hidden="true"]')?.textContent,
      count?.querySelector('.iv-sr')?.textContent,
    ]).toEqual(['99+', ', 140 non lus'])
  })

  it('in a client’s space, the client’s words: never « bloquant » (D0 v89)', () => {
    expect(tabCount({ block: 1, look: 3, info: 1 }, undefined, 'client')?.slice(1)).toEqual([
      '5',
      ', 4 actions : 1 urgente, 3 à faire, 1 information à lire',
    ])
    expect(tabCount({ block: 2 }, undefined, 'client')?.[2]).toBe(', 2 actions urgentes')
    expect(tabCount({ look: 1 }, 'en', 'client')?.[2]).toBe(', 1 action to take')
  })

  it('a page tab counts its points the same way; unread stays neutral', () => {
    render(
      <AppTabsNav
        label="Dossier"
        tabs={[
          { href: '#a', label: 'Contrôle', points: { look: 1 }, current: true },
          { href: '#b', label: 'Messages', count: 2 },
        ]}
      />,
    )
    expect([...host.querySelectorAll('.iv-apptab__count')].map((c) => c.className)).toEqual([
      'iv-apptab__count iv-apptab__count--todo',
      'iv-apptab__count',
    ])
  })
})

describe('RequestThread’s reply (D0 v81)', () => {
  it('a TextArea with dictation: « réponse à une demande »', () => {
    let heard: ((words: string) => void) | undefined
    const engine: DictationEngine = (on) => {
      heard = on.words
      return () => undefined
    }
    let value = 'Ci-joint'
    render(
      <DictationProvider engine={engine}>
        <RequestThread
          id="req"
          title="Justificatif de domicile"
          meta="Demandé le 21/11/2026."
          messages={[]}
          reply={{ value, onChange: (next) => (value = next) }}
          onReply={() => undefined}
        />
      </DictationProvider>,
    )
    const field = host.querySelector('.iv-composer .iv-textarea textarea') as HTMLTextAreaElement
    const mic = host.querySelector('.iv-composer button.iv-dictate') as HTMLButtonElement
    expect(document.getElementById(`${field.id}-dictate`)?.textContent).toBe(
      'Dicter : Votre réponse',
    )
    act(() => mic.click())
    act(() => heard?.('la facture'))
    expect(value).toBe('Ci-joint la facture')
  })
})

describe('RequestThread’s reply (D0 v84)', () => {
  it('one line that grows with its text; Enter goes to the line, Ctrl or ⌘ with Enter sends', () => {
    const onReply = vi.fn()
    render(
      <RequestThread
        id="req"
        title="Justificatif de domicile"
        meta="Demandé le 21/11/2026."
        messages={[]}
        reply={{ value: '', onChange: () => undefined }}
        onReply={onReply}
      />,
    )
    const field = host.querySelector('.iv-composer textarea') as HTMLTextAreaElement
    expect(field.getAttribute('rows')).toBe('1')
    expect(field.style.height).toBe(`${field.scrollHeight}px`)
    const press = (init: KeyboardEventInit) => {
      const event = new KeyboardEvent('keydown', {
        key: 'Enter',
        bubbles: true,
        cancelable: true,
        ...init,
      })
      act(() => {
        field.dispatchEvent(event)
      })
      return event.defaultPrevented
    }
    expect(press({})).toBe(false)
    expect(onReply).not.toHaveBeenCalled()
    expect(press({ ctrlKey: true })).toBe(true)
    expect(press({ metaKey: true })).toBe(true)
    expect(onReply).toHaveBeenCalledTimes(2)
  })
})

/**
 * A screen that holds the reply, empties it once sent, and keeps what it sent; « Clore » closes
 * the request and « Rouvrir » opens it again.
 */
function Replying({ engine, sent }: { engine: DictationEngine; sent: string[] }) {
  const [value, setValue] = useState('Ci-joint')
  const [shut, setShut] = useState(false)
  return (
    <DictationProvider engine={engine}>
      <RequestThread
        id="req"
        title="Justificatif de domicile"
        meta="Demandé le 21/11/2026."
        messages={[]}
        reply={{ value, onChange: setValue }}
        closed={shut ? 'Demande close le 29/11/2026.' : undefined}
        onReply={(text) => {
          sent.push(text)
          setValue('')
        }}
      />
      <button type="button" className="shut" onClick={() => setShut(true)}>
        {'Clore'}
      </button>
      <button type="button" className="open" onClick={() => setShut(false)}>
        {'Rouvrir'}
      </button>
    </DictationProvider>
  )
}

describe('RequestThread’s send while dictating (D0 v90, v91)', () => {
  /** A recognition the test drives, and the screen. */
  function setup(atStop?: (events: Parameters<DictationEngine>[0]) => void) {
    const on: { events?: Parameters<DictationEngine>[0]; stops: number } = { stops: 0 }
    const engine: DictationEngine = (events) => {
      on.events = events
      return () => {
        on.stops += 1
        atStop?.(events)
      }
    }
    const sent: string[] = []
    render(<Replying engine={engine} sent={sent} />)
    const field = () => host.querySelector('.iv-composer textarea') as HTMLTextAreaElement
    const mic = () => host.querySelector('.iv-composer button.iv-dictate') as HTMLButtonElement
    const send = () =>
      host.querySelector('.iv-composer > button.iv-iconbtn--filled') as HTMLButtonElement
    const said = () => host.querySelector('.iv-thread > [role="status"]')?.textContent
    const fieldSaid = () => host.querySelector('.iv-composer [role="status"]')?.textContent
    return { on, sent, field, mic, send, said, fieldSaid }
  }
  const flush = () => act(async () => undefined)

  it('nothing dictated: the text goes at once, never busy', () => {
    const { sent, send } = setup()
    act(() => send().click())
    expect(sent).toEqual(['Ci-joint'])
    expect(send().hasAttribute('aria-busy')).toBe(false)
  })

  it('« Envoyer » while dictating: the dictation stops, the send waits, busy, then goes with the last words', async () => {
    vi.useFakeTimers()
    try {
      const { on, sent, field, mic, send } = setup()
      act(() => mic().click())
      act(() => send().click())
      expect(on.stops).toBe(1)
      expect(sent).toEqual([])
      expect(send().getAttribute('aria-busy')).toBe('true')
      expect(send().getAttribute('aria-disabled')).toBe('true')
      expect(send().getAttribute('aria-label')).toBe('Envoyer')
      // A second press waits too: one message.
      act(() => send().click())
      act(() => on.events?.words('la facture'))
      act(() => on.events?.end())
      await flush()
      expect(sent).toEqual(['Ci-joint la facture'])
      expect(field().value).toBe('')
      expect(send().hasAttribute('aria-busy')).toBe(false)
    } finally {
      vi.useRealTimers()
    }
  })

  it('Ctrl+Enter while dictating: the same wait; past 3 s, the message goes without the late phrase', async () => {
    vi.useFakeTimers()
    try {
      const { on, sent, field, mic, send } = setup()
      act(() => mic().click())
      act(() => {
        field().dispatchEvent(
          new KeyboardEvent('keydown', {
            key: 'Enter',
            ctrlKey: true,
            bubbles: true,
            cancelable: true,
          }),
        )
      })
      expect(on.stops).toBe(1)
      expect(send().getAttribute('aria-busy')).toBe('true')
      act(() => vi.advanceTimersByTime(2_999))
      expect(sent).toEqual([])
      act(() => vi.advanceTimersByTime(1))
      await flush()
      expect(sent).toEqual(['Ci-joint'])
      // The late phrase never reaches the emptied field.
      act(() => on.events?.words('trop tard'))
      expect(field().value).toBe('')
      expect(send().hasAttribute('aria-busy')).toBe(false)
    } finally {
      vi.useRealTimers()
    }
  })

  it('a cut while the send waits: the message goes with what was written, the cut said', async () => {
    const { on, sent, mic, send } = setup()
    act(() => mic().click())
    act(() => on.events?.words('la facture'))
    act(() => send().click())
    act(() => on.events?.failed('cut'))
    await flush()
    expect(sent).toEqual(['Ci-joint la facture'])
    expect(host.querySelector('.iv-dictate__error') !== null).toBe(true)
  })

  it('every way a wait ends: the text answered, the status said, and the next send goes', async () => {
    const done = 'Dictée terminée. Relisez le texte avant d’enregistrer.'
    const cut =
      'La dictée s’est arrêtée : la connexion est coupée. Le texte déjà écrit est gardé. Réessayez, ou tapez la suite.'
    type Events = Parameters<DictationEngine>[0]
    const ways: [
      string,
      ((on: Events) => void) | undefined,
      (on: Events) => void,
      string,
      string,
    ][] = [
      [
        'the last words, then the end',
        undefined,
        (on) => {
          on.words('la facture')
          on.end()
        },
        'Ci-joint la facture',
        done,
      ],
      ['a cut', undefined, (on) => on.failed('cut'), 'Ci-joint', cut],
      ['a cut inside the stop', (on) => on.failed('cut'), () => undefined, 'Ci-joint', cut],
      [
        'the end inside the stop',
        (on) => {
          on.words('fin')
          on.end()
        },
        () => undefined,
        'Ci-joint fin',
        done,
      ],
      ['3 s past', undefined, () => vi.advanceTimersByTime(3_000), 'Ci-joint', done],
    ]
    vi.useFakeTimers()
    try {
      for (const [how, atStop, after, text, status] of ways) {
        const { on, sent, mic, send, fieldSaid } = setup(atStop)
        act(() => mic().click())
        act(() => send().click())
        act(() => on.events && after(on.events))
        await flush()
        expect([how, sent, fieldSaid()]).toEqual([how, [text], status])
        expect([how, send().hasAttribute('aria-busy')]).toEqual([how, false])
        // The composer sends again, at once: nothing waits any more.
        act(() => send().click())
        expect([how, sent]).toEqual([how, [text, '']])
        act(() => root?.unmount())
        root = undefined
        host.remove()
      }
    } finally {
      vi.useRealTimers()
    }
  })

  it('two presses while waiting: one message, then the next send goes', async () => {
    const { on, sent, mic, send } = setup()
    act(() => mic().click())
    act(() => send().click())
    act(() => send().click())
    act(() => on.events?.end())
    await flush()
    expect(sent).toEqual(['Ci-joint'])
    act(() => send().click())
    expect(sent).toEqual(['Ci-joint', ''])
  })

  it('the request closed while the send waits: nothing goes, and it is said; reopened, it sends (D0 v92)', async () => {
    const { on, sent, mic, send, said } = setup()
    act(() => mic().click())
    act(() => send().click())
    act(() => (host.querySelector('button.shut') as HTMLButtonElement).click())
    await flush()
    expect(sent).toEqual([])
    expect(said()).toBe('La demande vient d’être close : votre réponse n’est pas partie.')
    act(() => on.events?.words('trop tard'))
    act(() => (host.querySelector('button.open') as HTMLButtonElement).click())
    act(() => send().click())
    expect(sent).toEqual(['Ci-joint'])
  })

  it('the thread gone while the send waits: nothing goes', async () => {
    const { sent, mic, send } = setup()
    act(() => mic().click())
    act(() => send().click())
    act(() => root?.unmount())
    root = undefined
    await flush()
    expect(sent).toEqual([])
  })

  it('the sheet draws a busy icon button: a wheel in place of the icon (D0 v91)', () => {
    for (const rule of [
      '.iv-iconbtn[aria-busy="true"]>.iv-i{visibility:hidden}',
      '.iv-iconbtn[aria-busy="true"]::after{content:"";position:absolute;inset:0;width:18px;height:18px;',
    ])
      expect([rule, sheet.includes(rule)]).toEqual([rule, true])
  })
})

describe('Keys (D0 v82)', () => {
  it('only the four arrows are icons: a key named as an object’s own word stays a word', () => {
    render(<Keys keys={[{ keys: ['↑', 'constructor', 'toString'], label: 'Changer' }]} />)
    const keys = [...host.querySelectorAll('.iv-keys kbd')]
    expect(keys.map((key) => [key.className, key.textContent])).toEqual([
      ['iv-kbd--icon', expect.stringContaining('Flèche vers le haut')],
      ['', 'constructor'],
      ['', 'toString'],
    ])
  })
})
