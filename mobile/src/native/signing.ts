// The phone's secret for Face ID's proof (`2026-12-01-face-id-proof.md`): 32 random bytes kept in
// the keychain behind Face ID (`requireAuthentication`), readable only after a Face ID success on
// this phone. Reading it is the Face ID prompt; the proof is its HMAC over the challenge's message.
import * as Crypto from 'expo-crypto'
import * as SecureStore from 'expo-secure-store'
import { Platform } from 'react-native'
import type { TextKey } from '../generated/texts'
import { base64url, faceIdProof, fromBase64url } from '../hmac'
import { onPlatform, say } from '../texts'

const KEY = 'iv-shell-signing-key'

const guarded = (prompt?: TextKey): SecureStore.SecureStoreOptions => ({
  requireAuthentication: true,
  keychainAccessible: SecureStore.WHEN_PASSCODE_SET_THIS_DEVICE_ONLY,
  ...(prompt ? { authenticationPrompt: say(onPlatform(prompt, Platform.OS)) } : {}),
})

const sha256 = async (data: Uint8Array) =>
  new Uint8Array(await Crypto.digest(Crypto.CryptoDigestAlgorithm.SHA256, new Uint8Array(data)))

/**
 * A new secret, replacing any earlier one: at Face ID's activation and at each new sign-in, since
 * `core` drops the secret with its session. Null when the keychain refuses it.
 */
export async function newSigningKey(): Promise<string | null> {
  try {
    const key = base64url(Crypto.getRandomBytes(32))
    // Deleted first: updating an item kept behind Face ID would ask for Face ID, unexplained, and
    // fail once a new face was enrolled. Deleting asks nothing.
    await SecureStore.deleteItemAsync(KEY, guarded())
    // Android asks for the biometric when the secret is written: the prompt says why (iOS asks
    // nothing here). Cancelled, no secret: the signature offers the code for this session.
    await SecureStore.setItemAsync(KEY, key, guarded('mob.android.key_save'))
    return key
  } catch {
    return null
  }
}

/** Face ID turned off: the secret goes with it. */
export async function dropSigningKey(): Promise<void> {
  try {
    await SecureStore.deleteItemAsync(KEY, guarded())
  } catch {
    // Nothing kept.
  }
}

export type Proof =
  | { ok: true; proof: string }
  | { ok: false; reason: 'cancelled' | 'failed' | 'unavailable' }

/** Face ID, then the proof over `message`. */
export async function prove(message: string, prompt: TextKey): Promise<Proof> {
  let text: string | null
  try {
    text = await SecureStore.getItemAsync(KEY, guarded(prompt))
  } catch (error) {
    const why = error instanceof Error ? error.message : String(error)
    return { ok: false, reason: /cancel/i.test(why) ? 'cancelled' : 'failed' }
  }
  const key = fromBase64url(text ?? '')
  if (key?.length !== 32) return { ok: false, reason: 'unavailable' }
  return { ok: true, proof: await faceIdProof(sha256, key, message) }
}
