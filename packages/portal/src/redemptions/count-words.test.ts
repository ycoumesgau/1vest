import { describe, expect, it } from 'vitest'
import { portfolioWords } from './count-words'

/** « Portefeuille »'s words (D1 v276 `NavigationRachatEtats` and `Navigation`, #774). */
const SIGN = 'subscription.awaiting_signature'
const CONFIRM = 'redemption.awaiting_confirmation'

describe('what « Portefeuille »’s count says', () => {
  it('names a redemption request to confirm', () => {
    expect(portfolioWords({ kinds: { [CONFIRM]: 1 } }, 'fr')).toBe(
      ', 1 action à faire : 1 demande de rachat à confirmer',
    )
    expect(portfolioWords({ kinds: { [CONFIRM]: 1 } }, 'en')).toBe(
      ', 1 action to take: 1 redemption request to confirm',
    )
  })

  it('names subscriptions first, then redemptions, plural beyond one', () => {
    expect(portfolioWords({ kinds: { [CONFIRM]: 1, [SIGN]: 1 } }, 'fr')).toBe(
      ', 2 actions à faire : 1 souscription à signer, 1 demande de rachat à confirmer',
    )
    expect(portfolioWords({ kinds: { [CONFIRM]: 2 } }, 'fr')).toBe(
      ', 2 actions à faire : 2 demandes de rachat à confirmer',
    )
    expect(portfolioWords({ kinds: { [SIGN]: 1 } }, 'fr')).toBe(
      ', 1 action à faire : 1 souscription à signer',
    )
  })

  it('names an LP team’s capital calls to pay, and never a vote (D1 v286 `MNav` `payer`)', () => {
    expect(portfolioWords({ kinds: { 'capital_call.to_pay': 1 } }, 'fr')).toBe(
      ', 1 action à faire : 1 appel de fonds à payer',
    )
    expect(portfolioWords({ kinds: { 'capital_call.to_pay': 2 } }, 'en')).toBe(
      ', 2 actions to take: 2 capital calls to pay',
    )
  })

  it('names a direct order to complete, and groups the orders to sign (D1 v282)', () => {
    expect(
      portfolioWords(
        {
          kinds: {
            [CONFIRM]: 1,
            [SIGN]: 1,
            'subscription.awaiting_investor': 1,
            'subscription.to_complete': 1,
          },
        },
        'fr',
      ),
    ).toBe(
      ', 4 actions à faire : 1 souscription à compléter, 2 souscriptions à signer, 1 demande de rachat à confirmer',
    )
    expect(portfolioWords({ kinds: { 'subscription.to_complete': 1 } }, 'fr')).toBe(
      ', 1 action à faire : 1 souscription à compléter',
    )
    expect(portfolioWords({ kinds: { 'subscription.to_complete': 2 } }, 'en')).toBe(
      ', 2 actions to take: 2 subscriptions to complete',
    )
  })

  it('leaves the kit’s words for what it does not name', () => {
    // A kind these words do not name, another level, or nothing at all.
    expect(portfolioWords({ kinds: { [CONFIRM]: 1, 'subscription.draft': 1 } }, 'fr')).toBe(
      undefined,
    )
    expect(portfolioWords({ kinds: { [CONFIRM]: 1 }, block: 1 }, 'fr')).toBe(undefined)
    expect(portfolioWords({ kinds: { [CONFIRM]: 0 } }, 'fr')).toBe(undefined)
    // A kind counted zero times is not a kind it holds.
    expect(
      portfolioWords({ kinds: { [CONFIRM]: 1, 'subscription.awaiting_investor': 0 } }, 'fr'),
    ).toBe(', 1 action à faire : 1 demande de rachat à confirmer')
  })
})
