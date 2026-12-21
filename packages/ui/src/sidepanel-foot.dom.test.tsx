// SidePanel's `foot` (D3 v203 `BO-70-depot-etats` 12, #876): a sentence in the foot, before the
// buttons, never at the end of the body that scrolls; modal and clear alike.
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it } from 'vitest'
import { SidePanel } from './app/feedback'

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

let root: Root | undefined
afterEach(async () => {
  await act(async () => root?.unmount())
  root = undefined
  document.body.innerHTML = ''
})

async function render(clear: boolean, foot?: string) {
  document.body.innerHTML = '<div class="iv-app"><div id="app"></div></div>'
  root = createRoot(document.getElementById('app') as HTMLElement)
  await act(async () => {
    root?.render(
      <SidePanel
        open
        clear={clear}
        onClose={() => {}}
        title="Déposer un document"
        submit={{ label: 'Publier le document', onClick: () => {} }}
        foot={foot}
        locale="fr"
      >
        <p>Le corps</p>
      </SidePanel>,
    )
  })
  return document.querySelector('.iv-sidepanel') as HTMLElement
}

describe('SidePanel foot', () => {
  for (const clear of [false, true]) {
    it(`says its sentence in the foot, before the buttons (${clear ? 'clear' : 'modal'})`, async () => {
      const panel = await render(clear, 'Rien n’est visible avant « Publier ».')
      const foot = panel.querySelector('.iv-sidepanel__foot') as HTMLElement
      const note = foot.firstElementChild as HTMLElement
      expect(note.className).toBe('iv-sidepanel__note')
      expect(note.textContent).toBe('Rien n’est visible avant « Publier ».')
      expect(note.nextElementSibling?.className).toContain('iv-formpanel__actions')
      const body = panel.querySelector('.iv-sidepanel__body') as HTMLElement
      expect((body.textContent ?? '').includes('Rien n’est visible')).toBe(false)
    })
  }

  for (const clear of [false, true]) {
    it(`puts its own buttons in place of « Fermer » (${clear ? 'clear' : 'modal'})`, async () => {
      document.body.innerHTML = '<div class="iv-app"><div id="app"></div></div>'
      root = createRoot(document.getElementById('app') as HTMLElement)
      await act(async () => {
        root?.render(
          <SidePanel
            open
            clear={clear}
            onClose={() => {}}
            title="Aider Étienne Rouvière"
            foot="Corrigez le bloc signalé pour le renvoyer."
            buttons={<button type="button">Renvoyer à Étienne Rouvière</button>}
            locale="fr"
          >
            <p>Le corps</p>
          </SidePanel>,
        )
      })
      const foot = document.querySelector('.iv-sidepanel__foot') as HTMLElement
      expect([...foot.querySelectorAll('button')].map((b) => b.textContent)).toEqual([
        'Renvoyer à Étienne Rouvière',
      ])
    })
  }

  it('has no sentence when none is given', async () => {
    const panel = await render(false)
    expect(panel.querySelector('.iv-sidepanel__note')).toBe(null)
  })
})
