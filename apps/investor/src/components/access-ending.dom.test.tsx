import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'

// D1 suite v52 `EquipeEtats` 9 b (v55 #1174): the outside adviser's reminder at the top of the
// home, 30 days before the last day of an access to one subscription.

vi.mock('@1vest/portal/server', () => ({
  locale: async () => 'fr',
  callCore: vi.fn(),
  caller: vi.fn(),
}))
const { texts } = await import('@/lib/text')
const { AccessEnding } = await import('./access-ending')

const x = texts('fr')
// Names are held on one line (no-break spaces): read as plain spaces.
const flat = (s: string) =>
  s
    .replace(/<[^>]+>/g, ' ')
    .replace(/[\s\u00a0]+/g, ' ')
    .trim()
const ending = (admins: string[], entity: string | null = 'SC Montclar Patrimoine') =>
  flat(
    renderToStaticMarkup(
      <AccessEnding
        ending={{ endsAt: '2026-12-31', fund: '1vest Direct Lending VIII', entity, admins }}
        x={x}
      />,
    ),
  )

describe('9 b « Votre accès prend fin le … »', () => {
  it('says the day, what will no longer be seen, and who manages the team, as drawn', () => {
    expect(ending(['Hugues Montclar'])).toBe(
      'Votre accès prend fin le 31/12/2026 Après cette date, vous ne verrez plus la souscription 1vest Direct Lending VIII de SC Montclar Patrimoine. Pour le prolonger, demandez-le à Hugues Montclar, qui gère l’équipe.',
    )
  })

  it('names two or more people who manage the team, or the team when none is named', () => {
    expect(ending(['Hugues Montclar', 'Nadège Fournel'])).toContain(
      'demandez-le à Hugues Montclar ou à Nadège Fournel, qui gèrent l’équipe.',
    )
    expect(ending(['A', 'B', 'C'])).toContain('qui gèrent l’équipe : A, B ou C.')
    expect(ending([])).toContain('demandez-le à une personne de l’équipe.')
    expect(ending(['Hugues Montclar'], null)).toContain(
      'vous ne verrez plus la souscription 1vest Direct Lending VIII.',
    )
  })
})

describe('the home reads the reminder', () => {
  it('only with an access to one subscription, and shows nothing when it fails', async () => {
    const portal = await import('@1vest/portal/server')
    const call = vi.mocked(portal.callCore)
    const { endingAccess } = await import('@/lib/group')
    call.mockReset()
    expect(await endingAccess([{ scope: 'client_group' }, { scope: 'holder' }])).toBeNull()
    expect(call).not.toHaveBeenCalled()
    call.mockResolvedValueOnce(new Response(null, { status: 404 }))
    expect(await endingAccess([{ scope: 'subscription' }])).toBeNull()
    call.mockRejectedValueOnce(new Error('down'))
    expect(await endingAccess([{ scope: 'subscription' }])).toBeNull()
    const body = { endsAt: '2026-12-31', fund: 'F', entity: null, admins: [] }
    call.mockResolvedValueOnce(Response.json(body))
    expect(await endingAccess([{ scope: 'subscription' }])).toEqual(body)
    expect(call).toHaveBeenLastCalledWith('investor/client-groups/ending', undefined)
  })
})
