/**
 * What the captions show of Claire's words (D0 v142, D1 (suite) v24 `AssistantPoignee`): the
 * sentence being said, cut into pieces of two lines at most (26 em, about 45 characters a line),
 * the last piece as the voice reaches it; never a block of text. A word longer than a piece is a
 * piece of its own.
 */
export const CAPTION_CHARACTERS = 90

/**
 * The characters of a piece for a frame `frame` px wide: two lines of the captions' box (26 em
 * of 16 px at most, 24 px inside the frame's sides, 24 px of its own border), at 9 px a
 * character, less a sixth for the words that do not fill a line. Each piece then shows whole
 * within v142's two-line clamp, which would cut its end, the words being said, on a phone.
 */
export function captionCharacters(frame: number): number {
  if (!frame) return CAPTION_CHARACTERS
  const line = Math.min(26 * 16, frame - 48) - 24
  return Math.max(24, Math.min(CAPTION_CHARACTERS, Math.floor(((line * 2) / 9) * (5 / 6))))
}

export function captionPiece(text: string, most = CAPTION_CHARACTERS): string {
  // A sentence ends at its mark and a space: « 8.5 % » or « 1,234.50 » is not cut.
  const sentence =
    text
      .split(/(?<=[.!?…](?:\s?[»”"])?)\s+(?![»”"])/u)
      .map((s) => s.trim())
      .filter(Boolean)
      .at(-1) ?? ''
  let piece = ''
  for (const word of sentence.split(/\s+/u)) {
    piece = piece && `${piece} ${word}`.length <= most ? `${piece} ${word}` : word
  }
  return piece
}
