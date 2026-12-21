// INV-61's lines of the kit (#721 point 28.12, D1 v269 `DossierEntite`, D1 (suite) v20): a
// RequirementItem's second line, its state named by the screen, the waiver asked, and the
// FileHead's sentence after the count. Without them, the output is the earlier one.
import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it } from 'vitest'
import { FileHead, FoldCard, FoldCards, RequirementItem, Requirements } from './index'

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
  document.body.innerHTML = '<div class="iv-app"></div>'
  root = createRoot(document.body.firstElementChild as HTMLElement)
  act(() => root?.render(node))
}
const metas = () => [...document.querySelectorAll<HTMLElement>('.iv-req__meta')]

describe('RequirementItem, INV-61', () => {
  it('draws why the piece is asked as a second meta line, only when given', () => {
    mount(
      <Requirements>
        <RequirementItem
          title="Organigramme de détention"
          meta="Déposé le 24/11/2026"
          state="received"
          detail="Pour établir qui détient l’entité."
          locale="fr"
        />
      </Requirements>,
    )
    expect(metas().map((m) => m.textContent)).toEqual([
      'ReçuDéposé le 24/11/2026',
      'Pour établir qui détient l’entité.',
    ])
  })

  it('renders as before without the new props (the two existing callers)', () => {
    const line = (detail?: string) =>
      renderToStaticMarkup(
        <RequirementItem
          title="Statuts à jour"
          meta="Demandé à vous"
          state="todo"
          detail={detail}
          locale="fr"
        />,
      )
    expect(line().match(/iv-req__meta/g)?.length).toBe(1)
    expect(line()).not.toContain('undefined')
  })

  it('names a waiver asked, and lets a screen name the state its own way', () => {
    mount(
      <Requirements>
        <RequirementItem title="Clause" meta="le 08/12/2026" state="waiver_requested" locale="fr" />
        <RequirementItem
          title="Comptes"
          meta="Dispense accordée par 1vest"
          state="waived"
          stateLabel="Non applicable"
          locale="fr"
        />
      </Requirements>,
    )
    // A neutral Badge has no tone modifier.
    const badges = [...document.querySelectorAll('.iv-badge')]
    expect(badges.map((b) => [b.textContent, b.className])).toEqual([
      ['Dispense demandée', 'iv-badge iv-badge--plain'],
      ['Non applicable', 'iv-badge'],
    ])
  })

  it('names the assignee its own way beside the Avatar, and draws a list of detail lines', () => {
    mount(
      <Requirements>
        <RequirementItem
          title="Clause"
          meta="le 08/12/2026"
          state="waiver_requested"
          assignee={{ name: 'Paul Estève', label: 'Vous' }}
          detail={['Votre motif : « Aucune part démembrée. »', 'La conformité de 1vest décide.']}
          locale="fr"
        />
      </Requirements>,
    )
    expect(document.querySelector('.iv-avatar')?.textContent).toBe('PE')
    expect(document.querySelector('.iv-req__who')?.textContent).toBe('PEVous')
    expect(
      metas()
        .slice(1)
        .map((m) => m.textContent),
    ).toEqual(['Votre motif : « Aucune part démembrée. »', 'La conformité de 1vest décide.'])
  })
})

describe('FoldCard, INV-61', () => {
  it('draws a section that asks nothing as a line that does not unfold', () => {
    mount(
      <FoldCards label="Sections du dossier">
        <FoldCard
          title="Auto-certification fiscale"
          meta="Aucune pièce demandée pour cette entité"
          lead={{ icon: 'flag' }}
          state="none"
          locale="fr"
        />
      </FoldCards>,
    )
    expect(document.querySelector('.iv-foldcard__statetext')?.textContent).toBe('Rien à fournir')
    expect(document.querySelector('.iv-foldcard__chev')).toBe(null)
    expect(document.querySelector('.iv-foldcard__body')).toBe(null)
    expect(document.querySelector('.iv-foldcard__state .iv-i')).toBe(null)
  })
})

describe('FileHead, INV-61', () => {
  it('says the entity’s kind after the count', () => {
    mount(
      <FileHead
        title="Les pièces du dossier"
        done={9}
        total={13}
        remains={[]}
        note="Holding patrimoniale ou familiale."
        locale="fr"
      />,
    )
    expect(document.querySelector('.iv-filehead__progress > span')?.textContent).toBe(
      '9 pièces sur 13 sont fournies. Holding patrimoniale ou familiale.',
    )
  })
})
