import { seedNoticeStandIn } from '../seed/notice-keys'
import { seedPieceStandIn } from '../seed/pieces'
import { withStandIns } from './demo-kid'
import { fundDocumentStandIn } from './fund-document'
import type { Storage } from './storage'

/**
 * The demo's store: the bucket, where every stand-in `core` renders is put the first time it is
 * read or signed (a fund document's model, a stand-in DIC, a seed file's piece, a seeded order's
 * notice). Production and the database tests' kit use it alike, offline: the repository and the
 * bucket hold no file of them.
 */
export const withDemoStandIns = <S extends Storage>(storage: S): S =>
  withStandIns(storage, [fundDocumentStandIn, seedPieceStandIn, seedNoticeStandIn])
