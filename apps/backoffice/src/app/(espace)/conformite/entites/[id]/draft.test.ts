import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { formatsOf } from '../../../../../lib/formats'
import { draftOf, notSentOf } from '../../../../../lib/ownership'
import { DraftBanner, NotSentBlock, WaitingBlock } from './draft'

/** BO-42 on a draft whose sections came one by one (D3 v236 `BO-42-brouillon-sections-etats`). */
const w = formatsOf('fr') as unknown as Parameters<typeof DraftBanner>[0]['w']
const sent = { at: '2026-10-29T09:00:00.000Z', by: 'Paul Estève' }
const sections = (ownership: typeof sent | null, people: typeof sent | null) => ({
  draftSections: { ownership, people },
})
const banner = (o: ReturnType<typeof sections>) =>
  renderToStaticMarkup(createElement(DraftBanner, { draft: draftOf(o) as 'none', ownership: o, w }))

describe('BO-42 on a draft, its sections sent one by one (#1238)', () => {
  it('reads which section came, null out of draft', () => {
    expect(draftOf({ draftSections: null })).toBe(null)
    expect(draftOf(null)).toBe(null)
    expect(draftOf(sections(null, null))).toBe('none')
    expect(draftOf(sections(sent, null))).toBe('ownership')
    expect(draftOf(sections(null, sent))).toBe('people')
    expect(draftOf(sections(sent, sent))).toBe('both')
  })
  it('hides the blocks of every section not sent, out of a draft none', () => {
    const of = (o: ReturnType<typeof sections>) => notSentOf(draftOf(o))
    expect(of(sections(null, null))).toEqual({ ownership: true, powers: true })
    expect(of(sections(sent, null))).toEqual({ ownership: false, powers: true })
    expect(of(sections(null, sent))).toEqual({ ownership: true, powers: false })
    expect(of(sections(sent, sent))).toEqual({ ownership: false, powers: false })
    expect(notSentOf(null)).toEqual({ ownership: false, powers: false })
  })
  it('says in its banner what is decided already and what waits (states 3, 1, 2 bis, 2)', () => {
    const none = banner(sections(null, null))
    expect(none).toContain('Dossier en préparation par l’équipe.')
    expect(none).toContain('Les blocs 1 et 2 s’ouvrent quand elle envoie « Détention et contrôle »')
    expect(none.includes('--iv-icon-lock')).toBe(true)
    const ownership = banner(sections(sent, null))
    expect(ownership).toContain(
      'Section « Détention et contrôle » envoyée le 29/10/2026 par Paul Estève : les blocs 1 et 2 se décident dès maintenant. Le bloc 4 s’ouvre quand elle envoie « Personnes ».',
    )
    expect([ownership.includes('--iv-icon-lock'), ownership.includes('--iv-icon-info')]).toEqual([
      false,
      true,
    ])
    expect(banner(sections(null, sent))).toContain(
      'Section « Personnes » envoyée le 29/10/2026 par Paul Estève : le bloc 4 se décide dès maintenant.',
    )
    // Who sent it unknown: the date alone, never « par  : ».
    const anonymous = banner(sections({ ...sent, by: null } as unknown as typeof sent, null))
    expect(anonymous).toContain(
      'Section « Détention et contrôle » envoyée le 29/10/2026 : les blocs 1 et 2 se décident',
    )
    expect(anonymous.includes('29/10/2026 par')).toBe(false)
    expect(banner(sections(sent, sent))).toContain(
      'les blocs 1, 2 et 4 se décident dès maintenant. Les blocs 3 et 5, et la décision, à l’envoi du dossier.',
    )
  })
  it('shows a block not sent with « Chez le client », why, and nothing else', () => {
    const html = renderToStaticMarkup(
      createElement(NotSentBlock, { id: 'bo42-s4', title: '4. Pouvoirs', section: 'people', w }),
    )
    expect(html).toContain('4. Pouvoirs')
    expect(html).toContain('Chez le client')
    expect(html).toContain('Pas encore envoyés par l’équipe')
    expect(html).toContain('Les pouvoirs se décident quand elle envoie « Personnes ».')
    expect(html.includes('<button') || html.includes('<form')).toBe(false)
    // At 390 px, one sentence and no icon (v236 `BO-42-brouillon-sections-390`).
    expect(html).toContain(
      '<p class="bo-sub bo-narrow-only bo-flush">Pas encore envoyés par l’équipe. Ils se décident quand elle envoie « Personnes ».</p>',
    )
    expect(html).toContain('<div class="bo-wide-only">')
    const one = renderToStaticMarkup(
      createElement(NotSentBlock, {
        id: 'bo42-s1',
        title: '1. Détention',
        section: 'ownership',
        w,
      }),
    )
    expect(one).toContain(
      'Les liens se décident quand elle envoie « Détention et contrôle ». Avant, rien ne s’affiche : elle peut encore les modifier.',
    )
  })
  it('says block 2 waits for block 1’s section, block 5 for the file, without an empty state', () => {
    const owners = renderToStaticMarkup(
      createElement(WaitingBlock, { id: 'bo42-s2', title: '2. BE', kind: 'owners', w }),
    )
    expect(owners).toContain('Chez le client')
    expect(owners).toContain(
      'Les candidats se calculent sur les liens validés du bloc 1, dès que l’équipe envoie « Détention et contrôle ».',
    )
    expect(owners.includes('iv-empty')).toBe(false)
    const category = renderToStaticMarkup(
      createElement(WaitingBlock, { id: 'bo42-s5', title: '5. Cat', kind: 'category', w }),
    )
    expect(category).toContain('iv-badge--plain">À l’envoi du dossier')
    expect(category).toContain('La catégorie se retient quand l’équipe envoie le dossier.')
  })
})
