// D0 v58 to v60: the parts the kit owed (#108). The tab's point first.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { AppTabs, AppTabsNav, type TabDot } from './app/tabs'
import { BoardTools, PipelineBoard } from './business/control'
import { UploadList } from './business/journey'

const sheet = readFileSync(join(__dirname, '../design-system/components/bundle.css'), 'utf8')

describe('a tab’s point (D0 v58)', () => {
  const view = (dot?: TabDot, locale?: 'en') =>
    renderToStaticMarkup(
      <AppTabs
        label="Client"
        value="a"
        onChange={() => undefined}
        locale={locale}
        tabs={[
          { id: 'a', label: 'Dossier', dot, panel: null },
          { id: 'b', label: 'Historique', panel: null },
        ]}
      />,
    )

  it('follows the name, read aloud: in progress, to look at, overdue', () => {
    expect(
      view('info').includes(
        'Dossier<span class="iv-apptab__dot"><span class="iv-sr">, en cours</span></span></button>',
      ),
    ).toBe(true)
    expect(
      view('warning').includes(
        '<span class="iv-apptab__dot iv-apptab__dot--warning"><span class="iv-sr">, à regarder</span></span>',
      ),
    ).toBe(true)
    expect(
      view('error').includes(
        '<span class="iv-apptab__dot iv-apptab__dot--error"><span class="iv-sr">, en retard</span></span>',
      ),
    ).toBe(true)
    expect(view('error', 'en').includes('<span class="iv-sr">, overdue</span>')).toBe(true)
    // Nothing when all is up to date: the green never shows.
    expect(view().includes('iv-apptab__dot')).toBe(false)
  })

  it('a page tab carries it too', () => {
    const html = renderToStaticMarkup(
      <AppTabsNav
        label="Client"
        tabs={[
          { href: '#dossier', label: 'Dossier', current: true },
          { href: '#paiements', label: 'Paiements', dot: 'warning' },
        ]}
      />,
    )
    expect(
      html.includes(
        'Paiements<span class="iv-apptab__dot iv-apptab__dot--warning"><span class="iv-sr">, à regarder</span></span></a>',
      ),
    ).toBe(true)
    expect(html.match(/class="iv-apptab__dot/g)?.length).toBe(1)
  })

  it('never beside a count: the types refuse both', () => {
    const both = () => (
      <AppTabsNav
        label="Client"
        // @ts-expect-error a tab counts what waits, or carries a point, never both (D0 v58)
        tabs={[{ href: '#a', label: 'Dossier', count: 2, dot: 'info' }]}
      />
    )
    expect(typeof both).toBe('function')
  })

  it('the copied sheet draws it 8 px round, blue, orange or red', () => {
    expect(
      sheet.includes(
        '.iv-apptab__dot{position:relative;flex:none;display:inline-block;width:8px;height:8px;border-radius:50%;background:var(--status-info)}',
      ),
    ).toBe(true)
    expect(sheet.includes('.iv-apptab__dot--warning{background:var(--status-warning)}')).toBe(true)
    expect(sheet.includes('.iv-apptab__dot--error{background:var(--status-error)}')).toBe(true)
  })
})

describe('UploadList (D0 v58)', () => {
  const files = [
    { key: '1', name: 'Rapport-annuel-2025-VCE3.pdf', state: 'done' as const },
    { key: '2', name: 'Valeurs-liquidatives.xlsx', state: 'sending' as const, progress: 63.6 },
    { key: '3', name: 'Rapport-de-gestion.pdf', state: 'waiting' as const },
  ]
  const html = (locale?: 'en') => renderToStaticMarkup(<UploadList files={files} locale={locale} />)

  it('a list named by what is sent, each file in its state, as D0 draws it', () => {
    expect(
      html() ===
        '<ul class="iv-uploads" aria-label="Fichiers déposés, 1 sur 3 envoyés">' +
          '<li class="iv-upload iv-upload--done"><span class="iv-i" style="--i:var(--iv-icon-document)" aria-hidden="true"></span>' +
          '<span class="iv-upload__name" title="Rapport-annuel-2025-VCE3.pdf">Rapport-annuel-2025-VCE3.pdf</span>' +
          '<span class="iv-upload__state"><span class="iv-i" style="--i:var(--iv-icon-check-circle)" aria-hidden="true"></span>Envoyé</span></li>' +
          '<li class="iv-upload"><span class="iv-i" style="--i:var(--iv-icon-document)" aria-hidden="true"></span>' +
          '<span class="iv-upload__name" title="Valeurs-liquidatives.xlsx">Valeurs-liquidatives.xlsx</span>' +
          '<span class="iv-upload__state">En cours, 64 %</span>' +
          '<span class="iv-upload__bar" role="progressbar" aria-label="Envoi de Valeurs-liquidatives.xlsx" aria-valuenow="64" aria-valuemin="0" aria-valuemax="100"><span style="width:64%"></span></span></li>' +
          '<li class="iv-upload iv-upload--waiting"><span class="iv-i" style="--i:var(--iv-icon-document)" aria-hidden="true"></span>' +
          '<span class="iv-upload__name" title="Rapport-de-gestion.pdf">Rapport-de-gestion.pdf</span>' +
          '<span class="iv-upload__state">En attente</span></li></ul>',
    ).toBe(true)
  })

  it('in English, and nothing without a file', () => {
    expect(html('en').includes('aria-label="Files dropped, 1 of 3 sent"')).toBe(true)
    expect(html('en').includes('In progress, 64%')).toBe(true)
    expect(renderToStaticMarkup(<UploadList files={[]} />)).toBe('')
  })
})

describe('PipelineBoard: every card, and « Moi / Tous » (D0 v58)', () => {
  const deal = (id: string) => ({
    id,
    name: 'Fondation Arvel',
    fund: 'Climate Transition Fund',
    amount: '4 000 000 €',
    href: `#${id}`,
    age: '2 j',
    assignee: 'KH',
  })
  const board = (locale?: 'en', tools?: boolean) =>
    renderToStaticMarkup(
      <PipelineBoard
        label="Souscriptions par statut"
        empty="Aucune"
        locale={locale}
        tools={
          tools ? (
            <BoardTools
              label="Souscriptions affichées"
              scope="mine"
              onScope={() => undefined}
              sort="age"
              onSort={() => undefined}
              locale={locale}
            />
          ) : undefined
        }
        columns={[
          { status: 'Dossier en cours', deals: ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map(deal) },
          { status: 'À accepter', deals: [deal('h')] },
          { status: 'Refusé', deals: [] },
        ]}
      />,
    )

  it('each column lists all its cards in a named list that scrolls alone, focusable', () => {
    const html = board()
    expect(html.match(/class="iv-dealcard"/g)?.length).toBe(8)
    expect(
      html.includes(
        '<ul class="iv-board__list" tabindex="0" aria-label="Dossier en cours, 7 souscriptions">',
      ),
    ).toBe(true)
    expect(html.includes('aria-label="À accepter, 1 souscription"')).toBe(true)
    expect(html.includes('aria-label="Refusé, 0 souscriptions"')).toBe(true)
    expect(board('en').includes('aria-label="Dossier en cours, 7 subscriptions"')).toBe(true)
    // The column is named by its head.
    expect(
      /<section class="iv-board__col" aria-labelledby="([^"]+)"><h3 class="iv-board__head" id="\1">/.test(
        html,
      ),
    ).toBe(true)
    // The sheet draws the list (D0 v58): the kit's first stand-in, a list without a box, is gone.
    const kit = readFileSync(join(__dirname, '../styles/kit.css'), 'utf8')
    expect(kit.includes('.iv-board__list {')).toBe(false)
    expect(
      sheet.includes(
        '.iv-board__list{display:flex;flex-direction:column;gap:8px;margin:-6px;padding:6px;scroll-padding-block:8px;list-style:none;max-height:var(--board-list-max,560px);overflow-y:auto',
      ),
    ).toBe(true)
  })

  it('the tools over the board: « Moi » chosen, then « Trier par » the age in the status', () => {
    const html = board(undefined, true)
    expect(html.startsWith('<div class="iv-board__tools"><div class="iv-segmented"')).toBe(true)
    expect(html.indexOf('iv-board__tools') < html.indexOf('class="iv-board"')).toBe(true)
    expect(
      /<button type="button" role="radio" aria-checked="true"[^>]*>Moi<\/button>/.test(html),
    ).toBe(true)
    // « Moi » first, then « Tous », as D0 draws them.
    expect(html.indexOf('>Moi</button>') < html.indexOf('>Tous</button>')).toBe(true)
    expect(html.includes('>Tous</button>')).toBe(true)
    // Select names itself by a span (D0 v98): a label is for a form control.
    expect(html.includes('Trier par</span>')).toBe(true)
    expect(
      /<option value="age" selected="">Âge dans le statut<\/option><option value="amount">Montant<\/option><option value="name">Nom<\/option>/.test(
        html,
      ),
    ).toBe(true)
    expect(board('en', true).includes('>Me</button>')).toBe(true)
    // Without the tools, the board alone.
    expect(board().startsWith('<div class="iv-board"')).toBe(true)
  })
})

describe('RowPanel’s place (kit.css, D0 v58)', () => {
  it('fixed on the window’s right edge, under the sticky bar and the modals, 560 or 720 px', () => {
    const kit = readFileSync(join(__dirname, '../styles/kit.css'), 'utf8')
    expect(
      kit.includes(
        '.iv-rowpanel {\n  position: fixed;\n  inset-block: var(--iv-sticky-top, 0px) 0;\n  inset-inline-end: 0;\n  z-index: 4;\n  display: flex;\n  width: min(560px, 100%);\n}',
      ),
    ).toBe(true)
    expect(kit.includes('.iv-rowpanel--wide {\n  width: min(720px, 100%);\n}')).toBe(true)
    expect(sheet.includes('.iv-sidepanel--wide{max-width:720px}')).toBe(true)
  })
})

describe('the piece full screen in the copied sheet (D0 v62)', () => {
  it('a stage that centres the piece, zoomed by --piece-zoom, the keys in the foot', () => {
    expect(
      sheet.includes(
        '.iv-docviewer__stage--piece{display:grid;place-items:center;padding:24px;background:var(--surface-alt)}',
      ),
    ).toBe(true)
    expect(sheet.includes('.iv-docviewer__piece{zoom:var(--piece-zoom,1)}')).toBe(true)
    expect(sheet.includes('.iv-docviewer__foot>.iv-keys{flex:1 1 auto}')).toBe(true)
  })
})
