import type { Locale } from '../texts.js'

/** One turn of the conversation, as the transcript keeps it. */
export type Turn = { role: 'user' | 'assistant'; text: string }

/**
 * Who answers the assistant's turns. The worker only hears and speaks; the answer comes from `core`'s
 * assistant, the chat's, with its tools under the user's rights (the owner's choice of
 * 1 December 2026 on #374). Until that exists, a stub answers from seed fixtures. The switch is
 * this interface: one file, `core.ts`, replaces `stub.ts`.
 */
export interface Brain {
  /**
   * The answer to the user's last words, streamed as it comes, in short spoken sentences. `PAUSE`
   * marks where the answer stops while the brain looks something up: what follows is said as a
   * speech of its own (`Assistant`), so that no voice stream waits, half-said, on a tool. A `Step`
   * says what she is doing before her first word.
   */
  reply(input: {
    locale: Locale
    text: string
    history: readonly Turn[]
    /**
     * Aborted when the user has moved on: the brain stops at once and says nothing more (`core`
     * keeps the answer as far as it went and frees the conversation for the next question).
     */
    signal?: AbortSignal
  }): AsyncIterable<string | typeof PAUSE | Step>
  /**
   * Wakes what answers, as the session opens, while the greeting plays: the first question then
   * meets nothing started cold (the owner's test of 14 December 2026). Never fails.
   */
  warm?(): Promise<void>
}

/**
 * What she is doing, before her first word (a tool starts: « Je consulte votre portefeuille. »):
 * said aside, never part of the answer kept.
 */
export type Step = { step: string }

/** The answer pauses here: words were said, and a tool runs before the next ones (`Brain`). */
export const PAUSE: unique symbol = Symbol('video-assistant.pause')
