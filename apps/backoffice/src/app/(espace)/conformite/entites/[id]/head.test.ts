import { t } from '@1vest/i18n'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { InvestorFile } from '../../../../../lib/core'
import { formatsOf } from '../../../../../lib/formats'
import { EntityHead } from './head'

/**
 * BO-42's « Avant la décision » (v174): it counts what BO-41 still counts in « Points à vérifier
 * et décision », so it never says there is nothing to do while « Valider » stays locked (#897).
 */
const w = { ...formatsOf('fr'), me: { user: { id: 'isabelle' } } } as unknown as Parameters<
  typeof EntityHead
>[0]['w']
const file = {
  id: 'f1',
  status: 'in_review',
  screening: [],
  review: null,
  updatedAt: '2026-12-08T09:00:00.000Z',
} as unknown as InvestorFile
const render = (before: { pieces: number; here: number; decision: number }) =>
  renderToStaticMarkup(
    createElement(EntityHead, {
      file,
      name: 'X',
      order: null,
      orderWords: '',
      who: () => '',
      before,
      w,
    }),
  )

describe('BO-42 head, before the decision', () => {
  it('counts the decision tab’s items in the sum', () => {
    const html = render({ pieces: 0, here: 0, decision: 2 })
    expect(html.includes(t('bo.file.todo.none', 'fr'))).toBe(false)
    expect(html.includes('2 dans Points à vérifier et décision')).toBe(true)
  })

  it('says nothing is left once every tab is at zero', () => {
    const html = render({ pieces: 0, here: 0, decision: 0 })
    expect(html.includes(t('bo.file.todo.none', 'fr'))).toBe(true)
  })
})

describe('BO-42 head on a draft whose sections came (D3 v236, #1238)', () => {
  const draftFile = { ...file, status: 'draft' } as unknown as InvestorFile
  const head = (draft: Parameters<typeof EntityHead>[0]['draft']) =>
    renderToStaticMarkup(
      createElement(EntityHead, {
        file: draftFile,
        name: 'X',
        order: null,
        orderWords: '',
        who: () => '',
        before: null,
        draft,
        w,
      }),
    )
  it('says the team prepares it, the gate « En préparation », the screening at its send', () => {
    const html = head({ blocks: 'ownership', here: 2, since: '2026-10-20T09:00:00.000Z' })
    expect(html).toContain('En préparation par l’équipe')
    expect(html).toContain('En préparation')
    expect(html).toContain('Équipe du client, depuis le 20/10/2026')
    expect(html).toContain('À l’envoi du dossier')
    expect(html).toContain(
      '<b>Déjà possible : 2 actions, sur cet onglet (blocs 1 et 2).</b> La décision s’ouvre à l’envoi du dossier.',
    )
    expect(html.includes('Équipe du client</span>')).toBe(false)
    expect(html.includes(t('bo.file.status.draft', 'fr'))).toBe(false)
  })
  it('says the client’s team acts while nothing is sent (state 1), no action when none is open', () => {
    expect(head(null)).toContain(t('bo.file.status.draft', 'fr'))
    const none = head({ blocks: 'none', here: 0, since: '2026-10-22T09:00:00.000Z' })
    expect(none).toContain('En préparation par l’équipe')
    expect(none).toContain('À l’envoi du dossier')
    expect(none).toContain('Équipe du client</span>')
    expect(none).toContain('--iv-icon-group')
    expect(none.includes('Déjà possible')).toBe(false)
    expect(head({ blocks: 'people', here: 0, since: '2026-10-20T09:00:00.000Z' })).not.toContain(
      'Déjà possible',
    )
  })
})
