import { describe, expect, it } from 'vitest'
import { preloadedLines, usedIn } from './preload'

const portfolio = {
  holders: [
    {
      holder: 'Claire Vasseur',
      positions: [
        { fund: '1vest Capital Europe 3', code: 'VCE 3', valueEur: 125_437.62, units: 12 },
      ],
      totalEur: 125_437.62,
    },
  ],
  source: 'Valeur de la part au 30/06/2026',
}

describe('the reads made beforehand', () => {
  it('joins an answer that names one of its funds or codes, whatever the case', () => {
    expect(usedIn('Vous détenez des parts d’vce 3.', portfolio)).toBe(true)
    expect(usedIn('1vest Capital Europe 3 progresse.', portfolio)).toBe(true)
  })

  it('joins an answer that writes one of its amounts to the unit, cut or rounded', () => {
    expect(usedIn('Votre portefeuille vaut 125 437 €.', portfolio)).toBe(true)
    expect(usedIn('Votre portefeuille vaut 125 438 €.', portfolio)).toBe(true)
    expect(usedIn('Votre portefeuille vaut 125.437 €.', portfolio)).toBe(true)
    expect(usedIn('Votre portefeuille vaut 125 437 €.', portfolio)).toBe(true)
    // In English, a comma separates the thousands.
    expect(usedIn('Your portfolio is worth €125,437.62.', portfolio)).toBe(true)
    expect(usedIn('Your portfolio is worth €125,438.', portfolio)).toBe(true)
  })

  it('does not join an answer that names none of it', () => {
    expect(usedIn('Le DPI rapporte ce que le fonds a rendu à ce qui a été versé.', portfolio)).toBe(
      false,
    )
    // A small number (12 parts) is no mark: any answer may write one.
    expect(usedIn('Vous avez 12 questions.', portfolio)).toBe(false)
    // The holder's name is not a mark: the greeting says it.
    expect(usedIn('Bonjour Claire Vasseur.', portfolio)).toBe(false)
    // An amount only as part of a longer number.
    expect(usedIn('Référence 91254370.', portfolio)).toBe(false)
    expect(usedIn('Code 125,4371.', portfolio)).toBe(false)
  })

  it('gives the model each result as JSON, after a line saying not to read it again', () => {
    expect(preloadedLines([])).toBe('')
    const lines = preloadedLines([
      { name: 'get_portfolio', toolCallId: 'preload-get_portfolio', output: portfolio },
    ]).split('\n')
    expect(lines[0]).toBe('')
    expect(lines[1]?.includes('do not call these tools again with no input')).toBe(true)
    expect(lines[2]).toBe(`get_portfolio: ${JSON.stringify(portfolio)}`)
  })
})
