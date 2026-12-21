import type { Config } from '../config.js'
import type { Brain } from './brain.js'
import {
  type CoreTicket,
  type CoreTiming,
  coreBrain,
  type TurnKept,
  type WarmTiming,
} from './core.js'
import { stubBrain } from './stub.js'

/** The rooms where the stub may answer: rooms opened by hand for a test, never by `core`. */
export const TEST_ROOM_PREFIX = 'video-test-'

/**
 * The brain of a session. In a room `core` opened, `core`'s assistant answers (#395), with the
 * ticket its dispatch carried; without a ticket the session cannot start. The stub speaks for
 * client 1 of the seed, so it answers only in a test room, whatever the setting: in a room `core`
 * opened for a signed-in user it would tell them another holder's holdings as theirs.
 */
export function chooseBrain(
  config: Pick<Config, 'VIDEO_BRAIN' | 'CORE_URL' | 'VIDEO_WORKER_SECRET'>,
  room: string,
  ticket: CoreTicket | null = null,
  onKept?: (kept: TurnKept) => void,
  onTiming?: (timing: CoreTiming | WarmTiming) => void,
): Brain {
  if (room.startsWith(TEST_ROOM_PREFIX)) return stubBrain
  if (config.VIDEO_BRAIN !== 'core') {
    throw new Error(`The stub brain answers only in a test room (${TEST_ROOM_PREFIX}…).`)
  }
  if (!ticket) throw new Error('A room opened by core carries its ticket in the dispatch metadata.')
  if (!config.CORE_URL || !config.VIDEO_WORKER_SECRET) {
    throw new Error('Invalid or missing settings: CORE_URL, VIDEO_WORKER_SECRET')
  }
  return coreBrain({
    coreUrl: config.CORE_URL,
    workerSecret: config.VIDEO_WORKER_SECRET,
    ticket,
    ...(onKept ? { onKept } : {}),
    ...(onTiming ? { onTiming } : {}),
  })
}
