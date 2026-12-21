import type { MessageKey } from '@1vest/i18n'
import type { SectionPiece } from '@/app/(tunnel)/engagement/[id]/dossier/section-pieces'
import { type EntityFile, type EntityFileItem, itemView } from './entity-file'
import { requestCapture } from './piece-capture'
import type { Texts } from './text'

/** The kinds whose drop zone the frame titles, or titled as it does (D1 (suite) v29 point 1). */
const DROPS = [
  'articles_of_association',
  'annual_accounts',
  'registration_extract',
  'proof_of_listing',
  'proof_of_authorisation',
  'ownership_chart',
  'share_register',
]
/** Read once filed, their links proposed in the graph; their zone drawn open (D1 (suite) v30). */
const OWNERSHIP_READ = ['ownership_chart', 'share_register']
/** « Signés et datés. … »: what the frame says of the articles (v29 state 1 b). */
const SIGNED = ['articles_of_association']
/**
 * The annual accounts are not photographed (several dozen pages, v29 state 1 e): no phone. A
 * capture link is bound to a file: an item of the order gets none (`requestCapture`).
 */
const MANY_PAGES = ['annual_accounts', 'share_register']
/** « Remplacer » until 1vest accepts the piece, one in review included (v29 point 1). */
const REPLACEABLE: readonly string[] = ['refused', 'received', 'in_review']

/**
 * A section's lines as its page draws them (D1 (suite) v29 point 1): « Fournir » on a piece to
 * provide, « Remplacer » on one refused, received or in review (until accepted), to whoever may; the
 * drop zone's title and hint; the phone for a piece of a page or two.
 */
export function sectionPieces(
  items: EntityFileItem[],
  file: Pick<EntityFile, 'canFill' | 'holderId' | 'fileId'>,
  x: Texts,
): SectionPiece[] {
  return items.map((item) => {
    const gesture =
      file.canFill && item.status === 'requested' && item.can.provide
        ? ('provide' as const)
        : file.canFill && REPLACEABLE.includes(item.status) && item.can.replace
          ? ('replace' as const)
          : null
    const drop = DROPS.includes(item.kind) ? item.kind : 'other'
    const capture =
      gesture && item.on === 'file' && !MANY_PAGES.includes(item.kind)
        ? requestCapture(x, {
            canUpload: true,
            holderId: file.holderId,
            requirement: { id: item.id, investorFileId: file.fileId },
          })
        : undefined
    return {
      ...itemView(item, file, x),
      // « Organigramme de détention », « Table de capitalisation » (D1 (suite) v30 2).
      ...(OWNERSHIP_READ.includes(item.kind) && !item.askedFor
        ? { title: x.say(`inv.es.title.${item.kind}` as MessageKey) }
        : {}),
      gesture,
      drop: x.say(`inv.es.drop.${drop}` as MessageKey),
      hint: OWNERSHIP_READ.includes(item.kind)
        ? x.say(`inv.es.hint.${item.kind}` as MessageKey)
        : x.say(SIGNED.includes(item.kind) ? 'inv.es.hint.signed' : 'inv.es.hint'),
      ...(capture ? { capture } : {}),
      // Read once filed, its thresholds proposed (frame 1f).
      ...(item.kind === 'annual_accounts' && item.on === 'file' ? { reads: true } : {}),
      ...(OWNERSHIP_READ.includes(item.kind) && item.on === 'file'
        ? { readsOwnership: true, openZone: true }
        : {}),
    }
  })
}

/** The words of the lines' gestures and refusals. */
export function sectionPiecesTexts(x: Texts) {
  return {
    provide: x.say('inv.es.provide'),
    replace: x.say('inv.es.replace'),
    over: x.say('inv.es.drop.over'),
    phone: x.say('inv.es.phone'),
    camera: x.say('inv.es.camera'),
    mb: x.say('inv.es.size.mb'),
    chooseAnother: x.say('ui.file.choose_another'),
    refused: {
      type: x.say('inv.es.refused.type'),
      size: x.say('inv.es.refused.size'),
      cut: x.say('inv.es.refused.cut'),
      cap: x.say('inv.es.refused.cap'),
    },
  }
}
