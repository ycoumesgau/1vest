import { describe, expect, it } from 'vitest'
import { texts } from '../texts.generated.js'
import { stubTools } from '../tools/stub.js'
import { stubAnswer, stubBrain } from './stub.js'

describe('stub brain', () => {
  it('refuses advice before anything else, in French and in English', () => {
    expect(stubAnswer('Est-ce que vous me conseillez ce fonds pour mon portefeuille ?', 'fr')).toBe(
      texts.fr['video_assistant.not_advice'],
    )
    expect(stubAnswer('Should I invest more in my portfolio?', 'en')).toBe(
      texts.en['video_assistant.not_advice'],
    )
  })

  it('reads the holdings from the seed’s fixtures', () => {
    const answer = stubAnswer('Que contient mon portefeuille ?', 'fr')
    expect(
      answer.startsWith('D’après votre portefeuille, vous détenez des parts de 6 fonds.'),
    ).toBe(true)
    expect(answer.includes('VCE 3')).toBe(true)
  })

  it('counts the funds open for subscription, and only those, with its source’s date', () => {
    const open = stubTools.list_funds({ open: true })
    expect(open.length).toBeLessThan(stubTools.list_funds().length)
    expect(stubAnswer('Quels fonds sont ouverts ?', 'fr')).toBe(
      `D’après nos données du 24 novembre 2026, ${open.length} fonds sont ouverts à la souscription.`,
    )
  })

  it('keeps every spoken sentence within 15 words (brand guide 7.2)', () => {
    for (const question of ['Mon portefeuille ?', 'Fonds ouverts ?']) {
      for (const sentence of stubAnswer(question, 'fr').split(/(?<=\.) /)) {
        expect(sentence.split(/\s+/).length).toBeLessThanOrEqual(15)
      }
    }
  })

  it('says it does not know otherwise', async () => {
    const parts: unknown[] = []
    for await (const part of stubBrain.reply({ locale: 'en', text: 'Weather?', history: [] })) {
      parts.push(part)
    }
    expect(parts).toEqual([texts.en['video_assistant.no_information']])
  })
})
