// A region that scrolls takes the focus, so the keyboard can scroll it (WCAG 2.1.1, axe's
// scrollable-region-focusable): the site's table and the document of a review, which scroll at
// 390 px (issue #52), and the timeline chart when its periods are wider than its box. That they
// scroll, and that axe passes, is measured in a browser.
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { ChartTimeline } from './business/charts'
import { IdCardSpecimen, ReviewLayout } from './business/control'
import { Table } from './site/site'

describe('regions that scroll take the focus', () => {
  it('the table is a tab stop, named by its caption', () => {
    const html = renderToStaticMarkup(
      <Table caption="Calendrier financier" headers={['Date', 'Événement']} rows={[]} />,
    )
    expect(
      html.startsWith(
        '<table class="iv-table" tabindex="0"><caption class="iv-sr">Calendrier financier</caption>',
      ),
    ).toBe(true)
  })

  it("a review's document is a tab stop, a region named by its file, in both languages", () => {
    const layout = (locale: 'fr' | 'en') =>
      renderToStaticMarkup(
        <ReviewLayout
          items={[]}
          current=""
          onSelect={() => undefined}
          fileName="piece-identite.pdf"
          document={<span>{'Page'}</span>}
          fields={null}
          itemsLabel="Pièces"
          fieldsTitle="Champs lus"
          locale={locale}
        />,
      )
    expect(layout('fr')).toContain(
      '<div class="iv-review__page" role="region" aria-label="Pièce affichée : piece-identite.pdf" tabindex="0"><span>Page</span></div>',
    )
    expect(layout('en')).toContain('aria-label="Piece shown: piece-identite.pdf"')
  })

  it('the timeline chart is a tab stop named by its caption only when it scrolls', () => {
    const chart = (count: number) =>
      renderToStaticMarkup(
        <ChartTimeline
          id="flux"
          title="Appels et distributions"
          periods={Array.from({ length: count }, (_, i) => ({
            label: String(2014 + i),
            call: 10,
            dist: 0,
          }))}
          asOf="31/12/2025"
          format={String}
          headers={['Année', 'Appels', 'Distributions']}
        />,
      )
    const stop = '<div class="iv-flow__scroll" role="region" aria-labelledby="flux" tabindex="0">'
    // Twelve periods are wider than the 580 px box: the chart scrolls.
    expect(chart(12).includes(stop)).toBe(true)
    // Two periods fit: nothing scrolls, so no tab stop.
    expect(chart(2).includes('<div class="iv-flow__scroll">')).toBe(true)
    expect(chart(2).includes('tabindex')).toBe(false)
  })
})

describe('the watermark of the specimen card (#52, D0 v31)', () => {
  it('is drawn by the sheet from data-mark: the element holds no text', () => {
    const card = renderToStaticMarkup(<IdCardSpecimen fields={[]} mrz="ID" />)
    expect(
      card.includes(
        '<span class="iv-idcard__spec" data-mark="Spécimen" aria-hidden="true"></span>',
      ),
    ).toBe(true)
    // « Spécimen » stays written in the card's head and its name.
    expect(card.includes('<span class="iv-idcard__head">Carte d’identité · Spécimen</span>')).toBe(
      true,
    )
  })
})
