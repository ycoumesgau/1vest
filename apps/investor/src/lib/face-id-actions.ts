'use server'

import type { DeviceMessage } from '@1vest/portal/native/mount'
import {
  type ChallengeAnswer,
  challengeFor,
  type FaceIdSubject,
  registerDevice,
} from '@1vest/portal/native/server'

/** The shell's word on the phone, relayed by a signed-in page (`ShellSignedIn`). */
export async function relayDevice(device: DeviceMessage): Promise<{ ok: boolean }> {
  return registerDevice(device)
}

/**
 * A challenge for one act, asked by the page before Face ID: its text, `core`'s refusal status, or
 * null when none is given.
 */
export async function askChallenge(subject: FaceIdSubject): Promise<ChallengeAnswer> {
  return challengeFor(subject)
}
