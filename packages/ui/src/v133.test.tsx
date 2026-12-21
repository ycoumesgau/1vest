// A client's own subscriptions shown to her firm (D2 v133): a board card read only, without a
// link to a tracking of the firm's, and a bar that says what of it she subscribed alone.
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { BarChart } from './app/content'
import { PipelineBoard } from './business/control'
import { JourneyShell } from './business/journey'

const deal = {
  id: 'd',
  name: 'Albane Ravier',
  fund: 'QFC, part A',
  amount: '20 500 €',
  age: '15/07/2021',
  assignee: null,
}

describe('D2 v133 in the kit', () => {
  it('draws a card with no address as the same card, not a link', () => {
    const html = (href?: string) =>
      renderToStaticMarkup(
        <PipelineBoard
          label="Souscriptions"
          empty="Aucune"
          columns={[{ status: 'Parts émises', deals: [{ ...deal, href }] }]}
        />,
      )
    expect(
      html('/souscriptions/d').includes('<a class="iv-dealcard" href="/souscriptions/d"'),
    ).toBe(true)
    const still = html()
    expect(still.includes('<div class="iv-dealcard">')).toBe(true)
    expect(still.includes('<a ')).toBe(false)
    expect(still.includes('Albane Ravier')).toBe(true)
  })

  it('writes a bar’s line under its label, in the chart and in its table', () => {
    const html = renderToStaticMarkup(
      <BarChart
        id="e"
        title="Encours par fonds"
        bars={[
          {
            label: 'Qorval Founders Club',
            value: 246218,
            display: '246 218 €',
            sub: 'dont 20 928 € souscrits en direct',
          },
          { label: 'Qorval Patrimoine 2020', value: 38903, display: '38 903 €' },
        ]}
        labelHeader="Fonds"
        valueHeader="Encours"
      />,
    )
    expect(html.match(/dont 20 928 € souscrits en direct/g)?.length).toBe(2)
    expect(html.match(/<small class="iv-t-footnote iv-muted">/g)?.length).toBe(2)
  })

  it('links a step to do when it has an address, as PAR-24’s rail moves freely (D2 v119)', () => {
    const html = renderToStaticMarkup(
      <JourneyShell
        railTitle="Dossier"
        railLabel="Étapes du dossier"
        title="Identité"
        steps={[
          { label: 'Identité', state: 'current', href: '/r/identite' },
          { label: 'Coordonnées', state: 'todo', href: '/r/coordonnees' },
          { label: 'Envoi', state: 'todo' },
        ]}
        next={{ label: 'Continuer' }}
      >
        {null}
      </JourneyShell>,
    )
    expect(html.includes('href="/r/coordonnees"')).toBe(true)
    expect(html.includes('href="/r/identite"')).toBe(false)
  })
})
