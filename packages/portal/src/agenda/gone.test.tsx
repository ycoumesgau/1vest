// The page of a QR code's address that leads nowhere (D1 v246 `MAgendaCodeIntrouvable`, #540
// state 4): one page for every case, in the visitor's language, naming where her portal's button is.

import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { AgendaCodeGone } from './gone'

const locale = vi.fn(async (_audience: string) => 'fr')
vi.mock('../session', () => ({ locale: (audience: string) => locale(audience) }))

const page = async (audience: 'investor' | 'partner') =>
  renderToStaticMarkup(await AgendaCodeGone({ audience }))

describe('the page of a QR code’s address that leads nowhere', () => {
  it('names where each portal’s button is, in the visitor’s language', async () => {
    const [investor, partner] = [await page('investor'), await page('partner')]
    expect(investor.includes('Ce lien n’est plus valable')).toBe(true)
    expect([investor.includes('Calendrier, «'), partner.includes('Agenda, «')]).toEqual([
      true,
      true,
    ])
    expect(locale.mock.calls.map(([a]) => a)).toEqual(['investor', 'partner'])
    locale.mockResolvedValueOnce('en')
    expect((await page('investor')).includes('This link is no longer valid')).toBe(true)
  })

  it('is the page’s main region, its title a third-level heading as the frame draws it', async () => {
    const html = await page('investor')
    expect(html.startsWith('<main id="contenu" class="iv-agenda__gone">')).toBe(true)
    expect(html.includes('<h3')).toBe(true)
  })
})
