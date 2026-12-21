import type { Words } from '../../../lib/say'
import type { PieceTexts } from './piece-preview'

/** The preview's texts, from the server's words (BO-41, BO-21). */
export const pieceTexts = ({ say }: Words): PieceTexts => ({
  preview: say('bo.piece.preview'),
  previewText: say('bo.piece.preview.text'),
})
