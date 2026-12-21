import type { PiecePlace } from '@/components/file/actions'
import { captureLinkState, openCaptureLink } from '@/components/file/capture-actions'
import type { PieceCapture } from '@/components/file/phone-code'
import type { Texts } from './text'

/** MOB-06 for a drop zone of the file: its capture link's actions, bound to its place, and words. */
export function pieceCapture(x: Texts, place: PiecePlace): PieceCapture {
  return {
    open: openCaptureLink.bind(null, place),
    state: captureLinkState,
    texts: {
      title: x.say('inv.capture.desk.title'),
      text: x.say('inv.capture.desk.text'),
      qr: x.say('inv.capture.desk.qr'),
      waiting: x.say('inv.capture.desk.waiting'),
      connected: x.say('inv.capture.desk.connected'),
      expired: x.say('inv.capture.desk.expired'),
      failed: x.say('inv.capture.desk.failed'),
      again: x.say('inv.capture.desk.again'),
      photo: x.say('inv.capture.desk.photo'),
    },
  }
}

/**
 * INV-56: a request's piece from the phone, filed by `core` as a « proof » on its requirement.
 * A capture link is bound to a file: a requirement of an order (no file) gets none.
 */
export function requestCapture(
  x: Texts,
  at: {
    canUpload: boolean
    holderId: string | null | undefined
    requirement: { id: string; investorFileId: string | null } | null | undefined
  },
): PieceCapture | undefined {
  const { canUpload, holderId, requirement } = at
  if (!canUpload || !holderId || !requirement?.investorFileId) return undefined
  return pieceCapture(x, {
    holderId,
    fileId: requirement.investorFileId,
    category: 'proof',
    requirementId: requirement.id,
  })
}
