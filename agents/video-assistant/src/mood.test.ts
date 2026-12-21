import { describe, expect, it } from 'vitest'
import { FAMILIES, MOOD_MODEL, MOOD_MS, type MoodClient, mistralMood } from './mood.js'
import { texts } from './texts.generated.js'

const client = (answer: (signal: AbortSignal) => Promise<unknown>) => {
  const asked: { model: string; text: string }[] = []
  const fake: MoodClient = {
    chat: {
      complete: async (request, { signal, retries }) => {
        // No retry: a late family is worth nothing, the wait line goes on without it.
        expect(retries).toEqual({ strategy: 'none' })
        asked.push({ model: request.model, text: request.messages.at(-1)?.content ?? '' })
        return {
          choices: [{ message: { content: JSON.stringify(await answer(signal)) } }],
        }
      },
    },
  }
  return { fake, asked }
}

describe('the family of the user’s words', () => {
  it('asks Mistral Small with the words, and takes a family it knows', async () => {
    const { fake, asked } = client(async () => ({ family: 'figures' }))
    expect(
      await mistralMood(fake)('Combien vaut mon portefeuille ?', new AbortController().signal),
    ).toBe('figures')
    expect(asked).toEqual([{ model: MOOD_MODEL, text: 'Combien vaut mon portefeuille ?' }])
    expect(MOOD_MODEL).toBe('mistral-small-2603')
    // Past this, the wait line (due at 3 s) is chosen without it.
    expect(MOOD_MS).toBe(2_500)
  })

  it('says `other` for an unknown family, a failure, a late answer, or no words', async () => {
    const signal = new AbortController().signal
    expect(await mistralMood(client(async () => ({ family: 'joy' })).fake)('Bien', signal)).toBe(
      'other',
    )
    const failing: MoodClient = {
      chat: {
        complete: async () => {
          throw new Error('503')
        },
      },
    }
    expect(await mistralMood(failing)('Bien', signal)).toBe('other')
    const slow = client(
      (s) =>
        new Promise((resolve, reject) => {
          const timer = setTimeout(() => resolve({ family: 'thanks' }), 1_000)
          s.addEventListener('abort', () => {
            clearTimeout(timer)
            reject(s.reason)
          })
        }),
    )
    expect(await mistralMood(slow.fake, 20)('Merci', signal)).toBe('other')
    const { fake, asked } = client(async () => ({ family: 'thanks' }))
    expect(await mistralMood(fake)('  ', signal)).toBe('other')
    expect(asked).toEqual([])
  })

  it('has written lines in both languages for every family', () => {
    for (const family of FAMILIES) {
      const keys = Object.keys(texts.fr).filter((key) =>
        key.startsWith(`video_assistant.wait.${family}.`),
      )
      expect(keys.length).toBeGreaterThan(1)
      for (const key of keys) expect(key in texts.en).toBe(true)
    }
  })
})
