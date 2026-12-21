import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: () => undefined }) }))

const { TaxChoice } = await import('./tax-choice')

describe('INV-52’s « Régime fiscal de faveur »', () => {
  // The guide's example answers by the radio's value (J1 and J3: `taxRegime: 'no'`, steps.ts):
  // a radio without one is never chosen, and the page had no gesture (the replay after #1028).
  it('carries each answer as its radio’s value, as the guide’s example names it', () => {
    const html = renderToStaticMarkup(
      <TaxChoice
        value={null}
        save={async () => ({ ok: true })}
        texts={{
          legend: 'Régime',
          intro: '',
          commitments: [],
          yes: 'Oui',
          no: 'Non',
          note: '',
          failed: '',
        }}
        locale="fr"
      />,
    )
    const radios = [...html.matchAll(/<label[^>]*>(?:(?!<\/label>).)*<\/label>/gs)].map((m) => ({
      value: /value="([^"]*)"/.exec(m[0])?.[1],
      label: m[0].replace(/<[^>]+>/g, '').trim(),
    }))
    expect(radios).toEqual([
      { value: 'yes', label: 'Oui' },
      { value: 'no', label: 'Non' },
    ])
  })

  // D1 suite v63 `MontantFiscaliteDiscuter` (#1243): the adviser's wish names the adviser, both
  // answers point to it, and nothing is chosen for her.
  it('shows the adviser’s wish to talk it over, which describes both answers and chooses none', () => {
    const texts = {
      legend: 'Régime',
      intro: '',
      commitments: [],
      yes: 'Oui',
      no: 'Non',
      note: '',
      failed: '',
    }
    const html = renderToStaticMarkup(
      <TaxChoice
        value={null}
        save={async () => ({ ok: true })}
        texts={texts}
        talk={{
          title: 'Julien Abadie souhaite en parler avec vous',
          body: 'Julien Abadie, qui vous conseille…',
        }}
        locale="fr"
      />,
    )
    const id = /<p class="iv-note" id="([^"]+)"/.exec(html)?.[1]
    expect(id).toBeTruthy()
    expect(html).toContain('<b>Julien Abadie souhaite en parler avec vous</b>')
    expect(html.match(new RegExp(`aria-describedby="${id}"`, 'g'))?.length).toBe(2)
    expect(html.includes('checked')).toBe(false)
    const plain = renderToStaticMarkup(
      <TaxChoice value={null} save={async () => ({ ok: true })} texts={texts} locale="fr" />,
    )
    expect(plain.includes('iv-note')).toBe(false)
    expect(plain.includes('aria-describedby')).toBe(false)
  })
})
