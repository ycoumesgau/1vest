// MOB-01, the lock (investor PRD 11.1): Face ID at launch and after five minutes in the background
// (a parameter); after three failures, the e-mail code. A pure machine, tested apart from the
// phone: the screen feeds it the events and draws its phase.

export const LOCK = {
  /** In the background this long or more, the space locks again. */
  afterMs: 5 * 60_000,
  /** Failures of Face ID before the e-mail code. */
  maxFailures: 3,
} as const

export type LockPhase = 'open' | 'locked' | 'failures'

export type LockState = {
  phase: LockPhase
  failures: number
  /** When the app went to the background; null in the foreground. */
  backgroundAt: number | null
}

/**
 * Whether the space must be locked: Face ID chosen, and a signed-in space behind it. `lockedOut`
 * is kept on the phone once three failures were reached, until the portal's sign-in page shows:
 * a relaunch does not give three more tries.
 */
export type Guard = {
  faceId: boolean
  signedIn: boolean
  lockedOut?: boolean
  /** Failures kept on the phone from before a relaunch. */
  failures?: number
}

export type LockEvent =
  | { type: 'start'; guard: Guard }
  | { type: 'background'; at: number }
  | { type: 'foreground'; at: number; guard: Guard }
  | { type: 'unlocked' }
  /** A Face ID refused; `lockout` when the system itself stopped trying. */
  | { type: 'failed'; lockout?: boolean }
  /**
   * Nothing to lock any more: the portal's sign-in page has shown (after a sign-out), or Face ID
   * was turned off after a Face ID. Never on a message of the page alone.
   */
  | { type: 'released' }

export const initial: LockState = { phase: 'open', failures: 0, backgroundAt: null }

const guarded = (guard: Guard) => guard.faceId && guard.signedIn

export function lock(state: LockState, event: LockEvent, limits = LOCK): LockState {
  switch (event.type) {
    case 'start':
      if (event.guard.lockedOut)
        return { phase: 'failures', failures: limits.maxFailures, backgroundAt: null }
      if (!guarded(event.guard)) return { ...initial }
      {
        const failures = Math.min(Math.max(event.guard.failures ?? 0, 0), limits.maxFailures)
        return {
          phase: failures >= limits.maxFailures ? 'failures' : 'locked',
          failures,
          backgroundAt: null,
        }
      }
    case 'background':
      return { ...state, backgroundAt: state.backgroundAt ?? event.at }
    case 'foreground': {
      const away = state.backgroundAt === null ? 0 : event.at - state.backgroundAt
      const relock = state.phase === 'open' && guarded(event.guard) && away >= limits.afterMs
      return relock
        ? { phase: 'locked', failures: 0, backgroundAt: null }
        : { ...state, backgroundAt: null }
    }
    case 'unlocked':
      // Only the lock opens on a Face ID: once on the e-mail code, a late success changes nothing.
      return state.phase === 'locked' ? { ...initial } : state
    case 'failed': {
      if (state.phase !== 'locked') return state
      const failures = event.lockout ? limits.maxFailures : state.failures + 1
      return { ...state, failures, phase: failures >= limits.maxFailures ? 'failures' : 'locked' }
    }
    case 'released':
      return { ...initial }
  }
}
