import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { formatsOf } from '../../../../../lib/formats'
import type { HistoryLine } from '../../../../../lib/groups'
import { ContactPreview, contactOrigin, lineText } from './tabs'

// BO-32 « Historique » (D3 v174 `BO-32-historique`): each line of `core` in words, 1vest's
// changes and removals of a right included (`team.changed_by_house`), never a raw action.
const w = { ...formatsOf('fr'), me: null }
const line = (extra: Partial<HistoryLine>): HistoryLine => ({
  id: 'l1',
  action: 'team.changed_by_house',
  at: '2026-12-10T09:00:00.000Z',
  actorName: 'Inès Valcourt',
  actorSide: 'staff',
  service: null,
  source: 'backoffice',
  reason: 'Demande du directeur financier',
  family: 'access',
  person: 'Quentin Malaret',
  role: 'preparer',
  scope: { kind: 'client_group', name: 'Groupe Orsenne' },
  subscription: null,
  before: null,
  onRequest: false,
  ...extra,
})

describe('lineText', () => {
  it('says a change by 1vest with the right it was', () => {
    const t = lineText(
      line({ before: { role: 'viewer', scope: 'Groupe Orsenne' }, onRequest: true }),
      w,
    )
    expect(t.event).toBe('Accès modifié par 1vest : Quentin Malaret, lecteur devient préparateur')
    expect(t.detail).toContain('Préparateur de Groupe Orsenne')
    expect(t.detail).toContain('Sur demande écrite')
  })
  it('says a removal by 1vest, never the raw action', () => {
    expect(lineText(line({}), w).event).toBe('Accès révoqué par 1vest : Quentin Malaret')
  })
  it('names the entity and the fund of the entities and subscriptions lines', () => {
    expect(
      lineText(
        line({
          action: 'file.approved',
          family: 'entities',
          person: null,
          role: null,
          scope: { kind: 'holder', name: 'SC Orsenne Patrimoine' },
        }),
        w,
      ).event,
    ).toBe('Dossier validé : SC Orsenne Patrimoine')
    expect(
      lineText(
        line({
          action: 'subscription.units_issued',
          family: 'subscriptions',
          role: null,
          scope: null,
          subscription: { id: 's', reference: 'R-1', fund: 'VCE 3', amount: 100_000_00 },
        }),
        w,
      ).event,
    ).toBe('Parts émises : VCE 3')
  })
})

// « Contact 1vest » (D3 v226 `BO-32-groupe-etats` 3, v240 `BO-32-contact-etats` 1, 3): where the contact's values come from.
describe('contactOrigin', () => {
  const contact = {
    name: 'Grégoire Aubertin-Lesueur',
    position: null,
    email: 'g.aubertin-lesueur@exemple.fr',
    phone: null,
    at: '2026-11-12T09:00:00.000Z',
    by: null,
    syncedAt: null,
  }
  it('says the account and its day, the author of a correction, or the salesperson', () => {
    expect(contactOrigin({ ...contact, source: 'salesforce' }, w)).toBe(
      'Repris de Salesforce le 12/11/2026',
    )
    // A group with no account: the correction alone, its author shortened as the journal does.
    expect(contactOrigin({ ...contact, source: 'corrected', by: 'Inès Valcourt' }, w)).toBe(
      'Corrigé le 12/11/2026 par Inès V.',
    )
    // Over an account: the day of the values taken, then the correction.
    expect(
      contactOrigin(
        {
          ...contact,
          source: 'corrected',
          by: 'Inès Valcourt',
          syncedAt: '2026-10-19T08:30:00.000Z',
        },
        w,
      ),
    ).toBe('Repris de Salesforce le 19/10/2026, corrigé le 12/11/2026 par Inès V.')
    expect(
      contactOrigin({ ...contact, source: 'corrected', syncedAt: '2026-10-19T08:30:00.000Z' }, w),
    ).toBe('Repris de Salesforce le 19/10/2026, corrigé le 12/11/2026.')
    expect(contactOrigin({ ...contact, source: 'house', at: null }, w)).toBe(
      'Le contact est le commercial qui suit le groupe.',
    )
    expect(contactOrigin({ ...contact, source: 'salesforce', at: null }, w)).toBe(
      'Le contact est celui du compte Salesforce.',
    )
  })
})

// « Ce que voit l'équipe du groupe » (D3 v240 `BO-32-contact-etats` 5): the saved values as the
// client's card shows them.
describe('ContactPreview', () => {
  const contact = {
    name: 'Grégoire Aubertin-Lesueur',
    position: 'Relations investisseurs institutionnels',
    email: 'g.aubertin-lesueur@exemple.fr',
    phone: '01 00 00 00 17',
    source: 'corrected' as const,
    at: '2026-11-13T09:00:00.000Z',
    by: 'Sarah Bellanger',
    syncedAt: '2026-10-19T08:30:00.000Z',
  }
  const text = (html: string) => html.replace(/<[^>]+>/g, '')
  it('shows the card, its position or the card’s own, and a phone line only with a phone', () => {
    const full = renderToStaticMarkup(h(ContactPreview, { contact, w }))
    expect(text(full)).toContain('Relations investisseurs institutionnels')
    expect(full).toContain('href="tel:+33100000017"')
    expect(text(full)).toContain('Aperçu des valeurs enregistrées.')
    const bare = renderToStaticMarkup(
      h(ContactPreview, { contact: { ...contact, position: null, phone: null }, w }),
    )
    expect(text(bare)).toContain('Relations investisseurs')
    expect(bare.includes('tel:')).toBe(false)
  })
  it('says the client sees no card without a contact', () => {
    const none = renderToStaticMarkup(h(ContactPreview, { contact: null, w }))
    expect(text(none)).toContain('n’est pas montrée au client')
    expect(none.includes('iv-contact')).toBe(false)
  })
})
