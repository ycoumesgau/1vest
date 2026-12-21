/**
 * What kind of words the user just said, to choose her wait line (the owner, 8 December 2026:
 * keep the lines, vary them, and fit them to what was said, with a small model on Mistral's EU
 * host rather than a new provider). A closed set of families, never free text: the line said is
 * always one of the written ones (`video_assistant.wait.<family>.<n>`).
 */

export const FAMILIES = ['figures', 'explain', 'file', 'upset', 'thanks', 'other'] as const
export type Family = (typeof FAMILIES)[number]

/** Which family, from the user's words; `other` when unsure, late or failed. */
export type Mood = (text: string, signal: AbortSignal) => Promise<Family>

/** Mistral Small 4, pinned: 11 of 12 test sentences right, 0.75 s median (8 December 2026). */
export const MOOD_MODEL = 'mistral-small-2603'

/** Past this, the wait line is chosen without it: the line is due 3 s after the turn. */
export const MOOD_MS = 2500

const INSTRUCTIONS = `You classify the last thing an investor said to her assistant, to choose a short line to say while the answer is prepared. Answer in JSON {"family": X}, X one of:
figures (a question about figures: a value, a performance, positions, an amount, fees),
explain (a request to explain: why, what is, what does it mean),
file (a file, a document, a subscription, a step under way, where something stands),
upset (a reminder, annoyance, a correction, a complaint, an answer that did not satisfy),
thanks (thanks or agreement),
other (none of these).`

/** The part of Mistral's client the mood needs. */
export type MoodClient = {
  chat: {
    complete(
      request: {
        model: string
        temperature: number
        maxTokens: number
        responseFormat: { type: 'json_object' }
        messages: { role: 'system' | 'user'; content: string }[]
      },
      options: { signal: AbortSignal; retries: { strategy: 'none' } },
    ): Promise<{ choices?: { message?: { content?: unknown } }[] }>
  }
}

export const isFamily = (value: unknown): value is Family => FAMILIES.includes(value as Family)

/** The family Mistral reads in the words, `other` on any doubt; never throws. */
export function mistralMood(client: MoodClient, timeoutMs = MOOD_MS): Mood {
  return async (text, signal) => {
    if (!text.trim()) return 'other'
    try {
      const answer = await client.chat.complete(
        {
          model: MOOD_MODEL,
          temperature: 0,
          maxTokens: 20,
          responseFormat: { type: 'json_object' },
          messages: [
            { role: 'system', content: INSTRUCTIONS },
            { role: 'user', content: text },
          ],
        },
        {
          signal: AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]),
          retries: { strategy: 'none' },
        },
      )
      const content = answer.choices?.[0]?.message?.content
      const family: unknown = typeof content === 'string' ? JSON.parse(content).family : undefined
      return isFamily(family) ? family : 'other'
    } catch {
      return 'other'
    }
  }
}
