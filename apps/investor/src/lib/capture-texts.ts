import type { MessageKey } from '@1vest/i18n'
import type { CaptureTexts } from '@/components/capture/phone'
import type { Texts } from './text'

/** The pieces a drop zone of the file asks (`PIECES` in the file's actions), each named here. */
export const NAMED = [
  'identity_document',
  'proof_of_address',
  'bank_statement_header',
  'host_attestation',
  'host_identity_document',
  'host_proof_of_address',
] as const
type Named = (typeof NAMED)[number]
export const named = (category: string): category is Named =>
  (NAMED as readonly string[]).includes(category)

/**
 * A card has another side (D1 `MPhoto`). Any other piece is one page per drop zone (the owner,
 * 1 December 2026, #375): the phone offers no other photo, only « Reprendre ».
 */
const CARDS: readonly string[] = ['identity_document', 'host_identity_document']

/** The kind a link asks: a request's « proof » (INV-56) is named by its requirement's kind. */
export function askedKind(link: { category: string; step: string | null } | null): string {
  if (!link) return ''
  return link.category === 'proof' && link.step ? link.step : link.category
}

/** The phone page's words for the document asked: MPhoto names the identity document. */
export function captureTexts(x: Texts, category: string): CaptureTexts {
  const kind = named(category) ? category : 'other'
  return {
    title: x.say(`inv.capture.title.${kind}` as MessageKey),
    shown: x.say(`inv.capture.shown.${kind}` as MessageKey),
    lead: x.say('inv.capture.lead'),
    connected: x.say('inv.capture.connected'),
    note: x.say('inv.capture.note'),
    take: x.say('inv.capture.take'),
    tip: x.say('inv.capture.tip'),
    sent: x.say('inv.capture.sent'),
    page: x.say('inv.capture.page'),
    pageSent: x.say('inv.capture.page.sent'),
    retake: x.say('inv.capture.retake'),
    ...(CARDS.includes(category) ? { another: x.say('inv.capture.other_side') } : {}),
    finish: x.say('inv.capture.finish'),
    finishNote: x.say('inv.capture.finish.note'),
    finishFailed: x.say('inv.capture.finish.failed'),
    done: x.say('inv.capture.done'),
    refused: x.say('inv.capture.refused'),
    expiredTitle: x.say('inv.capture.expired.title'),
    expiredText: x.say('inv.capture.expired.text'),
  }
}
