import type { FileOf } from '../domain/institutional/entity-file'
import type { Call } from './domain'

/**
 * Whose entity file a route reaches: an order's (`/v1/{audience}/subscriptions/{id}/entity-file…`)
 * or an entity's own, outside any order (`/v1/{audience}/holders/{id}/entity-file…`, INV-71,
 * #1176). One handler serves both addresses; the holder's re-exports the order's.
 */
export const fileOf = ({ params, path }: Pick<Call, 'params' | 'path'>): FileOf =>
  path.split('/')[3] === 'holders' ? { holder: params.id as string } : (params.id as string)
