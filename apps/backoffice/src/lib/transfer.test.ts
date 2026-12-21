import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { amountCents, proposedAmount, transferBody, transferOfForm, unproposed } from './transfer'

describe('the simulated transfer of BO-80', () => {
  it('reads an amount as it is typed, in cents', () => {
    expect(amountCents('')).toBe(null)
    expect(amountCents('20 400')).toBe(2_040_000)
    expect(amountCents('20 400,50 €')).toBe(2_040_050)
    expect(amountCents('20400.5')).toBe(2_040_050)
    for (const typed of ['0', '-5', '12,345', 'abc', '1e5', '20.400,00'])
      expect([typed, amountCents(typed)]).toEqual([typed, 'invalid'])
  })

  it('sends what was typed as typed, and leaves the match to core', () => {
    expect(transferBody({ payer: 'VASSEUR Camille', cents: 1_500_000 })).toEqual({
      amount: 1_500_000,
      payerName: 'VASSEUR Camille',
    })
    expect(transferBody({ payer: 'SCI Les Tilleuls', cents: null })).toEqual({
      payerName: 'SCI Les Tilleuls',
    })
    expect(transferBody({ payer: '', cents: 2_040_000 })).toEqual({ amount: 2_040_000 })
  })

  it('is the exact transfer when nothing is typed', () => {
    expect(transferBody({ payer: '', cents: null })).toEqual({ scenario: 'exact' })
  })
})

describe('the transfer proposed from an order (D3 v214)', () => {
  it('proposes the remainder as typed, and reads it back', () => {
    for (const locale of ['fr', 'en'] as const)
      for (const cents of [1_000_000, 2_040_050, 99, 123_456_789])
        expect([locale, amountCents(proposedAmount(cents, locale))]).toEqual([locale, cents])
    expect(proposedAmount(1_000_000, 'fr').replace(/\s/g, ' ')).toBe('10 000,00')
    expect(proposedAmount(1_000_000, 'en')).toBe('10000.00')
  })

  it('sends nothing of what was left as proposed: the exact transfer', () => {
    const proposed = { order: 'a', payer: 'Fabien Roussillon', cents: 1_000_000 }
    expect(
      transferBody(unproposed({ payer: 'Fabien Roussillon ', cents: 1_000_000 }, proposed, 'a')),
    ).toEqual({ scenario: 'exact' })
    // Another order chosen: what the dialog shows is sent as typed, never its exact transfer.
    expect(
      transferBody(unproposed({ payer: 'Fabien Roussillon', cents: 1_000_000 }, proposed, 'b')),
    ).toEqual({ amount: 1_000_000, payerName: 'Fabien Roussillon' })
    expect(
      transferBody(unproposed({ payer: 'Fabien Roussillon', cents: 500_000 }, proposed, 'a')),
    ).toEqual({
      amount: 500_000,
    })
    expect(
      transferBody(unproposed({ payer: 'SCI Les Tilleuls', cents: 1_000_000 }, proposed, 'a')),
    ).toEqual({
      payerName: 'SCI Les Tilleuls',
    })
  })

  it('keeps what was typed when nothing was proposed', () => {
    const none = { order: '', payer: '', cents: null }
    expect(unproposed({ payer: 'X', cents: 5 }, none, 'a')).toEqual({ payer: 'X', cents: 5 })
    expect(unproposed({ payer: '', cents: null }, none, '')).toEqual({ payer: '', cents: null })
  })
})

describe('the dialog’s form, as « Simuler un virement reçu » sends it (BO-80)', () => {
  const form = (fields: Record<string, string>) => (name: string) => fields[name] ?? ''
  const opened = {
    proposedFor: 'a',
    proposedPayer: 'Fabien Roussillon',
    proposedCents: '1000000',
    amount: '10 000,00',
    payerName: 'Fabien Roussillon',
  }
  it('sends the exact transfer for the order opened, left as proposed', () => {
    expect(transferOfForm(form({ ...opened, subscription: 'a' }))).toEqual({
      body: { scenario: 'exact' },
      cents: 1_000_000,
    })
  })

  it('sends what is shown, as typed, for another order chosen', () => {
    expect(transferOfForm(form({ ...opened, subscription: 'b' }))).toEqual({
      body: { amount: 1_000_000, payerName: 'Fabien Roussillon' },
      cents: 1_000_000,
    })
  })

  it('sends as typed from the head (nothing proposed), and refuses an unreadable amount', () => {
    expect(transferOfForm(form({ subscription: 'a', amount: '', payerName: '' }))).toEqual({
      body: { scenario: 'exact' },
      cents: null,
    })
    expect(transferOfForm(form({ subscription: 'a', amount: 'abc' }))).toBe('invalid')
  })

  it('reads the names the page’s dialog writes', () => {
    const page = readFileSync(
      join(import.meta.dirname, '../app/(espace)/operations/page.tsx'),
      'utf8',
    )
    for (const name of [
      'proposedFor',
      'proposedPayer',
      'proposedCents',
      'payerName',
      'amount',
      'subscription',
    ])
      expect([name, page.includes(`name="${name}"`)]).toEqual([name, true])
    expect(page.includes('<input type="hidden" name="proposedFor" value={fromOrder.s.id} />')).toBe(
      true,
    )
    expect(
      page.includes('<input type="hidden" name="proposedPayer" value={fromOrder.name} />'),
    ).toBe(true)
    expect(page.includes("value={proposedCents ?? ''}")).toBe(true)
    // And the action sends this function's body, nothing else.
    const actions = readFileSync(join(import.meta.dirname, '../app/(espace)/actions.ts'), 'utf8')
    expect(actions.includes('const transfer = transferOfForm((name) => text(form, name))')).toBe(
      true,
    )
    expect(actions.includes('    transfer.body,\n')).toBe(true)
  })
})
