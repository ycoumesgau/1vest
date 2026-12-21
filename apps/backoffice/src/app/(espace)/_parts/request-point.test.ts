import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { formatsOf } from '../../../lib/formats'

vi.mock('../actions', () => ({ fileAction: vi.fn(), subscriptionAction: vi.fn() }))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {} }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => '/conformite/dossiers/f1/demande',
}))
const { RequestComposer } = await import('./request')

/**
 * BO-24 from a BO-42 point (D3 v187, v219, v221): the point's id and, for a report on a person's
 * card, the item it asks ride as hidden fields; « Autre » leaves the subject to choose (#1095).
 */
const w = { ...formatsOf('fr'), me: null } as unknown as Parameters<typeof RequestComposer>[0]['w']
const compose = (point: Parameters<typeof RequestComposer>[0]['point']) =>
  renderToStaticMarkup(
    createElement(RequestComposer, {
      target: 'file',
      id: 'f1',
      back: '/conformite/dossiers/f1/demande?signalement=p1',
      cancel: '/conformite/entites/f1',
      context: 'Corbélie Participations SAS',
      investor: 'Corbélie Participations SAS',
      adviser: null,
      lines: [],
      open: [],
      point,
      w,
    }),
  )

describe('a request from a report on a person’s card (#1095)', () => {
  it('fixes the subject in the person’s name and asks her identity document', () => {
    const html = compose({
      id: 'p1',
      field: 'registryReportId',
      subject: 'Une pièce d’identité plus récente de Hugues Montclar',
      kind: 'people_identity_documents',
      person: true,
    })
    expect(html).toContain('name="registryReportId" value="p1"')
    // BO-42 then says it in a toast (D3 v225 8).
    expect(html).toContain('name="personReport" value="1"')
    expect(html).toContain('name="requirementKind" value="people_identity_documents"')
    expect(html).toContain(
      'name="subject" value="Une pièce d’identité plus récente de Hugues Montclar"',
    )
  })

  it('leaves « Autre »’s subject to choose, still tied to the report', () => {
    const html = compose({ id: 'p1', field: 'registryReportId', subject: null })
    expect(html).toContain('name="registryReportId" value="p1"')
    expect(html.includes('name="requirementKind"')).toBe(false)
    expect(html.includes('name="personReport"')).toBe(false)
    expect(html.includes('name="subject" value=')).toBe(false)
    expect(html).toContain('Objet libre')
  })
})
