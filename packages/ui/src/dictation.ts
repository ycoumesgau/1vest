// The recognition behind a TextArea's dictation (D0 v81). No 'use client' here: nothing runs
// until a dictation starts, in the browser. The engine is the screen's: Voxtral, chosen by the
// product owner on 29 November 2026 (issue #95), through a route of the server (built apart).

/**
 * Why a dictation stopped on an error (D0 v84): the microphone refused, no microphone found, the
 * connection cut. The text already written is kept.
 */
export type DictationFailure = 'refused' | 'missing' | 'cut'

/**
 * Where a refused microphone is given back (D0 v116, #734): in the mobile app, the phone's settings.
 * `canAsk`: the system may still ask (Android before « Ne plus demander »), so the sentence says to
 * touch the microphone again and no button shows; otherwise « Ouvrir les réglages » calls
 * `onOpenSettings`. Absent: a browser's sentence. Going from set to absent after a refusal is the
 * microphone allowed again on return: the message goes and the kit says so, nothing starts.
 */
export type MicRefusal = { place: 'app'; canAsk: boolean; onOpenSettings: () => void }

/** What a recognition tells the field: a voice heard, words understood, its own end, an error. */
export type DictationEvents = {
  /**
   * A voice heard, before its words come: the field's ten seconds of silence (D0 v81) start again,
   * so that a person who speaks longer than that is not cut. A recognition may call it often.
   */
  heard: () => void
  /** A phrase understood, final: the field writes it at the caret. */
  words: (text: string) => void
  /** The recognition stopped by itself. */
  end: () => void
  /** The recognition stopped on an error. */
  failed: (why: DictationFailure) => void
}

/**
 * Starts a recognition and returns how to stop it. The field calls the stop once per start, also
 * after the recognition's own end or failure. Stopped by the person (the button, Escape, the
 * focus leaving, the silence, a send), the recognition still gives the words of its last audio,
 * then calls `end`: the field writes them until that end, 3 s at most (D0 v90, v91), and an error
 * meanwhile is said. It may give them, and end or fail, inside the stop itself. Stopped because the
 * field closed (disabled, read-only, gone) or because a new dictation starts, or past the 3 s,
 * whatever it says after is dropped.
 */
export type DictationEngine = (on: DictationEvents) => () => void

// What a dictated phrase never needs a space before (D0 v84).
const closing = /^[.,;:!?)»]/

/**
 * Writes dictated words into a text (D0 v81, v84): at the caret, or at the end without one; a
 * selection is replaced; a space goes before them when the text before has none, and after them
 * when they go in the middle of a text that has none, unless a punctuation follows: two words are
 * never glued. The text already there is never erased. Returns the new text and where the caret
 * goes, just after the words.
 */
export function insertWords(
  text: string,
  words: string,
  caret: { start: number; end: number } | null,
): { text: string; caret: number } {
  const start = caret ? caret.start : text.length
  const end = caret ? caret.end : text.length
  const before = text.slice(0, start)
  const rest = text.slice(end)
  const space = before.length > 0 && !/\s$/.test(before) ? ' ' : ''
  const trail = rest.length > 0 && !/^\s/.test(rest) && !closing.test(rest) ? ' ' : ''
  const written = `${space}${words}`
  return { text: `${before}${written}${trail}${rest}`, caret: start + written.length }
}
