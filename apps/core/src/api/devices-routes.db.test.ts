import { and, eq, isNotNull, isNull } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { Rights } from '../domain/access/authorize'
import { APP_MARKER } from '../domain/account/sessions'
import { unseal } from '../domain/auth/secrets'
import * as t from '../domain/db/schema'
import { invalid } from '../domain/outcome'
import { consumeChallenge, faceIdProof } from '../domain/signing/face-id'
import { checkConfirmation } from '../domain/signing/service'
import { type Json, openRoutes, type RouteKit } from './route-kit'

/**
 * MOB-02, INV-103 (#391): the shell's device, registered by the investor portal's server with the
 * caller's session. Only a session opened in the app registers one, from the app; a user reads,
 * changes and revokes only their own; a device ends with its session, and a push token belongs to
 * one device; a revoked device confirms nothing with Face ID.
 */
const APP = `Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) ${APP_MARKER}/0.1.0`
const BROWSER = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 15_0) Safari/605.1.15'
const TOKEN = 'ExponentPushToken[abcdefghijklmnopqrstuv]'
/** The route kit's `AUTH_SECRET`. */
const SECRET = 's'.repeat(40)
/** The phone's secret as the shell sends it (base64), and as `core` keeps it (base64url). */
const KEY = Buffer.alloc(32, 0xfb).toString('base64')
const KEY_URL = Buffer.alloc(32, 0xfb).toString('base64url')
const refusal = (outcome: { ok: boolean }) => JSON.stringify(outcome)
const register = (token: string, body: Record<string, unknown>, headers?: Record<string, string>) =>
  kit.call('POST', '[audience]/me/devices', investor(), { token, body, headers })
const deviceOf = async (id: string) =>
  (await kit.db.select().from(t.device).where(eq(t.device.id, id)))[0]
/** The device's timeline rows of one action, each staff-only. */
const rowsOf = async (action: string, deviceId: string) =>
  (
    await kit.db
      .select({ after: t.timelineEvent.after, visible: t.timelineEvent.visibleToClient })
      .from(t.timelineEvent)
      .where(eq(t.timelineEvent.action, action))
  ).filter((e) => (e.after as { deviceId?: string } | null)?.deviceId === deviceId)

let kit: RouteKit
let app: string
let otherApp: string
let browser: string

const investor = (params: Record<string, string> = {}) => ({ audience: 'investor', ...params })

const me = async (token: string) =>
  (await kit.call('GET', '[audience]/me', investor(), { token })).body as Json

beforeAll(async () => {
  kit = await openRoutes()
  app = await kit.signIn('client1', 'investor', APP)
  browser = await kit.signIn('client1', 'investor', BROWSER)
  otherApp = await kit.signIn('lp2-signataire1', 'investor', APP)
}, 120_000)

afterAll(async () => {
  await kit.close()
})

describe('the app’s device', () => {
  it('is registered by a session opened in the app, and becomes that session’s', async () => {
    const before = await me(app)
    expect(before.deviceId).toBe(null)
    expect(before.deviceBiometrics).toBe(null)
    const made = await kit.call('POST', '[audience]/me/devices', investor(), {
      token: app,
      body: { platform: 'ios', label: 'iPhone 15', pushToken: TOKEN, biometrics: true },
    })
    expect(made.status).toBe(201)
    const id = made.body.id as string
    // The session keeps the app's days now (#441): the portal keeps its cookie until then.
    const ends = Date.parse(made.body.sessionExpiresAt as string)
    const days = (ends - Date.now()) / (24 * 3600 * 1000)
    expect(days > 29 && days <= 30).toBe(true)
    const after = await me(app)
    expect(after.deviceId).toBe(id)
    expect([after.deviceBiometrics, after.deviceSigning]).toEqual([true, false])
    // The browser session of the same user has no device.
    expect((await me(browser)).deviceId).toBe(null)
    // Registering again from the same session answers the same device.
    const again = await kit.call('POST', '[audience]/me/devices', investor(), {
      token: app,
      body: { platform: 'ios', label: null, pushToken: null, biometrics: false },
    })
    expect(again.status).toBe(200)
    expect(again.body.id).toBe(id)
    // The end counts from the session's opening, not from the registration (#441).
    await kit.db
      .update(t.session)
      .set({ createdAt: new Date(Date.now() - 10 * 24 * 3600 * 1000) })
      .where(eq(t.session.deviceId, id))
    const later = await kit.call('POST', '[audience]/me/devices', investor(), {
      token: app,
      body: { platform: 'ios', label: null, pushToken: null, biometrics: false },
    })
    const left = (Date.parse(later.body.sessionExpiresAt as string) - Date.now()) / 86_400_000
    expect(left > 19 && left <= 20).toBe(true)
    const [row] = await kit.db.select().from(t.device).where(eq(t.device.id, id))
    expect(row?.pushToken).toBe(null)
    expect(row?.biometricsEnabled).toBe(false)
    expect((await rowsOf('device.registered', id)).map((r) => r.visible)).toEqual(['no'])
    // The other audiences read no device field.
    const adviser = await kit.signIn('cgp-conseillere', 'partner', APP)
    const partnerMe = (
      await kit.call('GET', '[audience]/me', { audience: 'partner' }, { token: adviser })
    ).body
    expect('deviceId' in partnerMe).toBe(false)
  })

  it('is seen when its session is', async () => {
    const id = (await me(app)).deviceId as string
    const [session] = await kit.db
      .select({ id: t.session.id })
      .from(t.session)
      .where(eq(t.session.deviceId, id))
    const hourAgo = new Date(Date.now() - 3_600_000)
    await kit.db
      .update(t.session)
      .set({ lastSeenAt: new Date(Date.now() - 600_000) })
      .where(eq(t.session.id, session?.id as string))
    await kit.db.update(t.device).set({ lastSeenAt: hourAgo }).where(eq(t.device.id, id))
    await me(app)
    const [row] = await kit.db.select().from(t.device).where(eq(t.device.id, id))
    expect((row?.lastSeenAt?.getTime() ?? 0) > hourAgo.getTime() + 60_000).toBe(true)
  })

  it('is refused to a browser session, and to a body the contract does not hold', async () => {
    const body = { platform: 'ios', label: null, pushToken: null, biometrics: true }
    expect((await register(browser, body)).status).toBe(403)
    // A session opened in the app, called from elsewhere, and the other way round.
    expect((await register(otherApp, body, { 'user-agent': BROWSER })).status).toBe(403)
    expect((await register(browser, body, { 'user-agent': APP })).status).toBe(403)
    // The marker is the shell's only with its version.
    const bare = await kit.signIn('client1', 'investor', `${BROWSER} ${APP_MARKER}`)
    expect((await register(bare, body)).status).toBe(403)
    for (const agent of [`${BROWSER} ${APP_MARKER}/x`, `${BROWSER} ${APP_MARKER}/1`]) {
      expect((await register(otherApp, body, { 'user-agent': agent })).status, agent).toBe(403)
    }
    const blank = await register(otherApp, { ...body, label: '   ' })
    expect(blank.body.fields).toEqual({ label: 'invalid' })
    // The iPhone and Android (#464); any other platform is refused.
    const phone = await kit.signIn('lp3-contact', 'investor', APP)
    const android = await register(phone, { ...body, platform: 'android', label: 'Pixel 8' })
    expect(android.status).toBe(201)
    const [row] = await kit.db
      .select()
      .from(t.device)
      .where(eq(t.device.id, android.body.id as string))
    expect(row?.platform).toBe('android')
    const other = await register(otherApp, { ...body, platform: 'harmony' })
    expect(
      other.status === 400 && (other.body.fields as { platform?: string })?.platform === 'invalid',
    ).toBe(true)
    const bad = await kit.call('POST', '[audience]/me/devices', investor(), {
      token: otherApp,
      body: { platform: 'windows', label: 'x'.repeat(61), pushToken: 'abc', biometrics: 'yes' },
    })
    expect(bad.status).toBe(400)
    expect(bad.body.fields).toEqual({
      platform: 'invalid',
      label: 'invalid',
      pushToken: 'invalid',
      biometrics: 'invalid',
    })
  })

  it('is read, changed and revoked by its user only', async () => {
    const theirs = await kit.call('POST', '[audience]/me/devices', investor(), {
      token: otherApp,
      body: { platform: 'ios', label: 'iPhone 14', pushToken: TOKEN, biometrics: true },
    })
    expect(theirs.status).toBe(201)
    const id = theirs.body.id as string
    // Another user (client 1, from either of their sessions) reaches nothing of it.
    for (const token of [app, browser]) {
      const patched = await kit.call('PATCH', '[audience]/me/devices/[id]', investor({ id }), {
        token,
        body: { biometrics: false },
      })
      expect(patched.status).toBe(404)
      const deleted = await kit.call('DELETE', '[audience]/me/devices/[id]', investor({ id }), {
        token,
      })
      expect(deleted.status).toBe(404)
    }
    const [kept] = await kit.db.select().from(t.device).where(eq(t.device.id, id))
    expect(kept?.biometricsEnabled).toBe(true)
    expect(kept?.revokedAt).toBe(null)
    // Its own user changes it, and its platform stays.
    const own = await kit.call('PATCH', '[audience]/me/devices/[id]', investor({ id }), {
      token: otherApp,
      body: { pushToken: null, platform: 'android' },
    })
    expect(own.status).toBe(400)
    expect(own.body.fields).toEqual({ platform: 'read_only' })
    const empty = await kit.call('PATCH', '[audience]/me/devices/[id]', investor({ id }), {
      token: otherApp,
      body: {},
    })
    expect(empty.status).toBe(400)
    expect(empty.body.fields).toEqual({ body: 'nothing_to_change' })
    const changed = await kit.call('PATCH', '[audience]/me/devices/[id]', investor({ id }), {
      token: otherApp,
      body: { pushToken: null, label: 'x'.repeat(60) },
    })
    expect(changed.status).toBe(200)
    expect((await deviceOf(id))?.label).toBe('x'.repeat(60))
    const updated = await rowsOf('device.updated', id)
    expect(updated.length).toBe(1)
    expect(updated[0]?.visible).toBe('no')
  })

  it('confirms with Face ID proved by the phone’s secret, from its own session only (#393)', async () => {
    // Client 1's phone, registered in the first case with Face ID off.
    const id = (await me(app)).deviceId as string
    const [row] = await kit.db
      .select({ userId: t.session.userId, session: t.session.id })
      .from(t.session)
      .where(eq(t.session.deviceId, id))
    const writer = (sessionId: string) => ({
      rights: { userId: row?.userId, audience: 'investor', sessionId } as Rights,
      source: 'in_app' as const,
      now: new Date(),
    })
    const w = writer(row?.session as string)
    const listed = await kit.call('GET', '[audience]/subscriptions', investor(), { token: app })
    const subject = (listed.body.items as { id: string }[])[0]?.id as string
    expect(typeof subject).toBe('string')
    const challenge = (body: Record<string, unknown>, token = app, device = id) =>
      kit.call('POST', '[audience]/me/devices/[id]/challenges', investor({ id: device }), {
        token,
        body,
      })
    const patch = (body: Record<string, unknown>) =>
      kit.call('PATCH', '[audience]/me/devices/[id]', investor({ id }), { token: app, body })
    const ask = { purpose: 'sign', subscriptionId: subject }
    // Face ID on without its secret: no challenge, and the device alone confirms nothing.
    expect((await patch({ biometrics: true })).status).toBe(200)
    const off = await challenge(ask)
    expect([off.status, off.body.fields]).toEqual([400, { deviceId: 'face_id_off' }])
    const bare = { method: 'face_id' as const, deviceId: id }
    expect(refusal(await checkConfirmation(kit.db, w, subject, 'sign', bare, SECRET))).toEqual(
      refusal(invalid({ deviceId: 'face_id_off' })),
    )
    // The secret comes with Face ID on, 32 bytes.
    for (const [body, field] of [
      [{ signingKey: KEY }, 'needs_biometrics'],
      [{ biometrics: false, signingKey: KEY }, 'needs_biometrics'],
      [{ biometrics: true, signingKey: 'abc' }, 'invalid'],
      [{ biometrics: true, signingKey: Buffer.alloc(31).toString('base64') }, 'invalid'],
    ] as const) {
      const wrong = await patch(body)
      expect([wrong.status, wrong.body.fields]).toEqual([400, { signingKey: field }])
    }
    expect((await me(app)).deviceSigning).toBe(false)
    // From the phone's own app session only: never a browser session of the account.
    const fromBrowser = await kit.call('PATCH', '[audience]/me/devices/[id]', investor({ id }), {
      token: browser,
      body: { biometrics: true, signingKey: KEY },
    })
    expect([fromBrowser.status, fromBrowser.body.fields]).toEqual([
      400,
      { signingKey: 'not_this_device' },
    ])
    expect((await patch({ biometrics: true, signingKey: KEY })).status).toBe(200)
    expect((await me(app)).deviceSigning).toBe(true)
    const [stored] = await kit.db.select().from(t.device).where(eq(t.device.id, id))
    // Sealed, never in clear, nor on the timeline.
    expect(stored?.signingKey?.includes(KEY_URL)).toBe(false)
    expect(unseal(SECRET, stored?.signingKey as string).k).toBe(KEY_URL)
    const updated = await rowsOf('device.updated', id)
    expect(JSON.stringify(updated).includes(KEY_URL)).toBe(false)

    // A challenge for the act, answered once with its proof.
    const asked = await challenge(ask)
    expect(asked.status).toBe(201)
    const message = asked.body.message as string
    const nonce = asked.body.challenge as string
    expect(message).toBe(`1vest:face-id:v1:sign:${subject}:${nonce}`)
    const left = new Date(asked.body.expiresAt as string).getTime() - Date.now()
    expect(left > 110_000 && left <= 120_000).toBe(true)
    const kept = await kit.db.select().from(t.signingChallenge)
    expect(JSON.stringify(kept).includes(nonce)).toBe(false)
    const how = { ...bare, challenge: nonce, proof: faceIdProof(KEY_URL, message) }
    // A wrong proof (another phone's secret) spends the challenge.
    const otherKey = Buffer.alloc(32, 9).toString('base64url')
    const wrongProof = { ...how, proof: faceIdProof(otherKey, message) }
    expect(
      refusal(await checkConfirmation(kit.db, w, subject, 'sign', wrongProof, SECRET)),
    ).toEqual(refusal(invalid({ proof: 'invalid' })))
    expect(refusal(await checkConfirmation(kit.db, w, subject, 'sign', how, SECRET))).toEqual(
      refusal(invalid({ challenge: 'invalid' })),
    )
    const fresh = async () => {
      const again = (await challenge(ask)).body as Record<string, string>
      const text = again.message as string
      return { ...bare, challenge: again.challenge, proof: faceIdProof(KEY_URL, text) }
    }
    // Another act, another order: refused, even with a proof over that act or order, since the
    // challenge was asked for this one.
    const ok = async (subjectId: string, purpose: 'sign' | 'mandate', answer: object, at = w) =>
      (await checkConfirmation(kit.db, at, subjectId, purpose, answer, SECRET)).ok
    const other = '00000000-0000-4000-8000-000000000000'
    const over = async (from: string, to: string) => {
      const again = (await challenge(ask)).body as Record<string, string>
      const text = (again.message as string).replace(from, to)
      return { ...bare, challenge: again.challenge, proof: faceIdProof(KEY_URL, text) }
    }
    expect(await ok(subject, 'mandate', await fresh())).toBe(false)
    expect(await ok(subject, 'mandate', await over(':sign:', ':mandate:'))).toBe(false)
    expect(await ok(other, 'sign', await fresh())).toBe(false)
    expect(await ok(other, 'sign', await over(subject, other))).toBe(false)
    // A newer challenge spends the earlier; past two minutes, none answers.
    const first = await fresh()
    const second = await fresh()
    expect(await ok(subject, 'sign', first)).toBe(false)
    expect(await ok(subject, 'sign', second, { ...w, now: new Date(Date.now() + 121_000) })).toBe(
      false,
    )
    // Right: answered with the challenge to use up inside the write, once only.
    const good = await fresh()
    const checked = await checkConfirmation(kit.db, w, subject, 'sign', good, SECRET)
    const challengeId = checked.ok ? checked.value.challengeId : null
    expect(typeof challengeId).toBe('string')
    await kit.db.transaction((tx) => consumeChallenge(tx, challengeId, new Date()))
    expect(await ok(subject, 'sign', good)).toBe(false)
    await expect(
      kit.db.transaction((tx) => consumeChallenge(tx, challengeId, new Date())),
    ).rejects.toThrow()
    // The same account in a browser names the device in vain.
    const [elsewhere] = await kit.db
      .select({ id: t.session.id })
      .from(t.session)
      .where(and(eq(t.session.userId, row?.userId as string), eq(t.session.userAgent, BROWSER)))
    expect(await ok(subject, 'sign', await fresh(), writer(elsewhere?.id as string))).toBe(false)
    expect((await challenge(ask, browser)).status).toBe(404)
    // Another user's device, an order the caller does not read (another holder's, or none): 404;
    // wrong fields: 400.
    expect((await challenge(ask, otherApp)).status).toBe(404)
    const mine = new Set((listed.body.items as { id: string }[]).map((o) => o.id))
    const orders = await kit.db.select({ id: t.subscription.id }).from(t.subscription)
    const theirs = orders.find((o) => !mine.has(o.id))?.id as string
    expect((await challenge({ purpose: 'sign', subscriptionId: theirs })).status).toBe(404)
    expect((await challenge({ purpose: 'sign', subscriptionId: other })).status).toBe(404)
    for (const body of [
      { purpose: 'pay', subscriptionId: subject },
      { purpose: 'file', subscriptionId: subject },
      { purpose: 'sign' },
    ]) {
      expect((await challenge(body)).status).toBe(400)
    }
    // A redemption's challenge goes to the redemptions' service, which asks for its holder
    // (#439; the act itself is held by `redemptions.db.test.ts`).
    const redemption = await challenge({ purpose: 'redemption', subscriptionId: subject })
    expect([redemption.status, redemption.body.fields]).toEqual([400, { holderId: 'invalid' }])
    // Through the routes, the proof stands for the code: a request her firm prepared, confirmed.
    const [holder] = await kit.db
      .select({ id: t.holder.id, firmId: t.holder.adviserFirmId })
      .from(t.accessGrant)
      .innerJoin(t.holder, eq(t.holder.id, t.accessGrant.holderId))
      .where(
        and(
          eq(t.accessGrant.userId, row?.userId as string),
          eq(t.accessGrant.role, 'signatory'),
          isNull(t.accessGrant.revokedAt),
          isNotNull(t.holder.adviserFirmId),
        ),
      )
      .limit(1)
    const [position] = await kit.db
      .select({ shareClassId: t.position.shareClassId })
      .from(t.position)
      .where(eq(t.position.holderId, holder?.id as string))
      .limit(1)
    const [prepared] = await kit.db
      .insert(t.redemptionRequest)
      .values({
        holderId: holder?.id as string,
        shareClassId: position?.shareClassId as string,
        kind: 'units',
        unitsScaled: 1_000,
        status: 'awaiting_confirmation',
        adviserFirmId: holder?.firmId as string,
        requestedBy: row?.userId as string,
        requestedAt: new Date(),
        reference: 'RACH-2026-90300',
      })
      .returning({ id: t.redemptionRequest.id })
    const requestId = prepared?.id as string
    try {
      const forIt = await challenge({ purpose: 'redemption', holderId: holder?.id, requestId })
      expect(forIt.status).toBe(201)
      const proved = {
        ...bare,
        challenge: forIt.body.challenge,
        proof: faceIdProof(KEY_URL, forIt.body.message as string),
      }
      const confirmed = await kit.call(
        'POST',
        '[audience]/redemption-requests/[id]/confirm',
        investor({ id: requestId }),
        { token: app, body: proved },
      )
      expect([confirmed.status, confirmed.body.status]).toEqual([200, 'requested'])
      // « …, avec Face ID. » (D1 v256 #641): her page reads how, and on which kind of phone.
      const read = await kit.call(
        'GET',
        '[audience]/redemption-requests/[id]',
        investor({ id: requestId }),
        { token: app },
      )
      expect(read.body.confirmedWith).toEqual({ method: 'face_id', platform: 'ios' })
      // Her own request reads the proof too: one spent, or none asked, is the challenge refused.
      const own = await kit.call(
        'POST',
        '[audience]/holders/[id]/redemption-requests',
        investor({ id: holder?.id as string }),
        {
          token: app,
          body: {
            shareClassId: position?.shareClassId,
            kind: 'units',
            unitsScaled: 1_000,
            ...proved,
          },
        },
      )
      expect([own.status, own.body.fields]).toEqual([400, { challenge: 'invalid' }])
    } finally {
      await kit.db
        .update(t.redemptionRequest)
        .set({ status: 'cancelled', cancelledAt: new Date(), cancelledBy: row?.userId as string })
        .where(eq(t.redemptionRequest.id, requestId))
    }
    // Face ID off drops the secret.
    expect((await patch({ biometrics: false })).status).toBe(200)
    const [dropped] = await kit.db.select().from(t.device).where(eq(t.device.id, id))
    expect(dropped?.signingKey).toBe(null)
  })

  it('confirms nothing once revoked', async () => {
    const id = (await me(otherApp)).deviceId as string
    const [row] = await kit.db
      .select({ userId: t.session.userId, session: t.session.id })
      .from(t.session)
      .where(eq(t.session.deviceId, id))
    const w = {
      rights: { userId: row?.userId, audience: 'investor', sessionId: row?.session } as Rights,
      source: 'in_app' as const,
      now: new Date(),
    }
    const subject = '00000000-0000-4000-8000-000000000000'
    const keyed = await kit.call('PATCH', '[audience]/me/devices/[id]', investor({ id }), {
      token: otherApp,
      body: { biometrics: true, signingKey: KEY },
    })
    expect(keyed.status).toBe(200)
    const revoked = await kit.call('DELETE', '[audience]/me/devices/[id]', investor({ id }), {
      token: otherApp,
    })
    expect(revoked.status).toBe(204)
    const [gone] = await kit.db.select().from(t.device).where(eq(t.device.id, id))
    expect([gone?.pushToken, gone?.signingKey]).toEqual([null, null])
    const rows = await rowsOf('device.revoked', id)
    expect(rows.map((r) => r.visible)).toEqual(['no'])
    // Revocation alone refuses it, whatever its Face ID flag reads.
    await kit.db.update(t.device).set({ biometricsEnabled: true }).where(eq(t.device.id, id))
    const how = { method: 'face_id' as const, deviceId: id, challenge: 'x', proof: 'y' }
    expect((await checkConfirmation(kit.db, w, subject, 'sign', how, SECRET)).ok).toBe(false)
    await kit.db.update(t.device).set({ biometricsEnabled: false }).where(eq(t.device.id, id))
    // Its session ends with it at once, within the web's minutes too (#441): it changes nothing
    // more and registers no device anew.
    const after = await kit.call('GET', '[audience]/me', investor(), { token: otherApp })
    expect(after.status).toBe(401)
    const patched = await kit.call('PATCH', '[audience]/me/devices/[id]', investor({ id }), {
      token: otherApp,
      body: { biometrics: true },
    })
    expect(patched.status).toBe(401)
    const again = await register(otherApp, {
      platform: 'ios',
      label: null,
      pushToken: null,
      biometrics: true,
    })
    expect(again.status).toBe(401)
  })

  it('ends with its session, whether the shell signs out or INV-103 ends it', async () => {
    // Two registrations of one phone, told apart by their token: the token's rule is not the one
    // under test here.
    const body = (n: number) => ({
      platform: 'ios',
      label: null,
      pushToken: `ExponentPushToken[sessionend${n}0123456789]`,
      biometrics: true,
      signingKey: KEY,
    })
    const own = await kit.signIn('client1', 'investor', APP)
    const a = (await register(own, body(1))).body.id as string
    // Registered with its secret (#393), sealed.
    expect(unseal(SECRET, (await deviceOf(a))?.signingKey as string).k).toBe(KEY_URL)
    const out = await kit.call('DELETE', 'auth/[audience]/session', investor(), { token: own })
    expect(out.status).toBe(204)
    // « Déconnecter » on INV-103 (a demo profile ends its own session only); « Déconnecter les
    // autres » and an e-mail change end sessions through the same `close`.
    const listed = await kit.signIn('client1', 'investor', APP)
    const b = (await register(listed, body(2))).body.id as string
    const [row] = await kit.db
      .select({ id: t.session.id })
      .from(t.session)
      .where(eq(t.session.deviceId, b))
    const ended = await kit.call(
      'DELETE',
      '[audience]/me/sessions/[id]',
      investor({ id: row?.id as string }),
      { token: listed },
    )
    expect(ended.status).toBe(204)
    for (const id of [a, b]) {
      const device = await deviceOf(id)
      expect([
        device?.revokedAt !== null,
        device?.biometricsEnabled,
        device?.pushToken,
        device?.signingKey,
      ]).toEqual([true, false, null, null])
      const rows = await rowsOf('device.revoked', id)
      expect(rows.map((r) => [r.visible, (r.after as { by?: string }).by])).toEqual([
        ['no', 'session_closed'],
      ])
    }
    // A device revoked first ends its session with it (#441), once: nothing more to close.
    const third = await kit.signIn('lp2-signataire1', 'investor', APP)
    const c = (await register(third, body(3))).body.id as string
    await kit.call('DELETE', '[audience]/me/devices/[id]', investor({ id: c }), { token: third })
    const [session] = await kit.db
      .select({ id: t.session.id })
      .from(t.session)
      .where(eq(t.session.deviceId, c))
    const closed = await kit.call(
      'DELETE',
      '[audience]/me/sessions/[id]',
      investor({ id: session?.id as string }),
      { token: third },
    )
    expect(closed.status).toBe(401)
    expect((await rowsOf('device.revoked', c)).length).toBe(1)
  })

  it('holds a push token alone: the phone’s earlier registrations lose it', async () => {
    const token = 'ExponentPushToken[samephone0123456789]'
    const body = {
      platform: 'ios',
      label: null,
      pushToken: token,
      biometrics: true,
      signingKey: KEY,
    }
    const first = await kit.signIn('lp2-signataire1', 'investor', APP)
    const a = (await register(first, body)).body.id as string
    // The same phone, signed in again after its session went idle: one device of the account.
    const second = await kit.signIn('lp2-signataire1', 'investor', APP)
    const b = (await register(second, body)).body.id as string
    expect((await deviceOf(a))?.revokedAt).not.toBe(null)
    expect((await deviceOf(a))?.pushToken).toBe(null)
    expect((await deviceOf(a))?.signingKey).toBe(null)
    expect(
      (await rowsOf('device.revoked', a)).map((r) => [r.visible, (r.after as { by?: string }).by]),
    ).toEqual([['no', 'same_phone']])
    // Another account signed in on that phone: the first keeps its device, without the token.
    const c = (await me(app)).deviceId as string
    const moved = await kit.call('PATCH', '[audience]/me/devices/[id]', investor({ id: c }), {
      token: app,
      body: { pushToken: token },
    })
    expect(moved.status).toBe(200)
    const kept = await deviceOf(b)
    expect([kept?.revokedAt, kept?.pushToken, kept?.biometricsEnabled]).toEqual([null, null, true])
    const lost = (await rowsOf('device.updated', b)).filter(
      (r) => (r.after as { by?: string }).by === 'same_phone',
    )
    expect(lost.map((r) => r.visible)).toEqual(['no'])
    expect((await deviceOf(c))?.pushToken).toBe(token)
  })

  it('belongs to the investor audience only', async () => {
    const adviser = await kit.signIn('cgp-conseillere', 'partner', APP)
    const refused = await kit.call(
      'POST',
      '[audience]/me/devices',
      { audience: 'partner' },
      { token: adviser, body: { platform: 'ios', label: null, pushToken: null, biometrics: true } },
    )
    expect(refused.status).toBe(404)
    // Even a device row of the adviser's own is out of the partner's reach.
    const [session] = await kit.db
      .select({ userId: t.session.userId })
      .from(t.session)
      .where(eq(t.session.audience, 'partner'))
    const [made] = await kit.db
      .insert(t.device)
      .values({ userId: session?.userId as string, platform: 'ios', biometricsEnabled: true })
      .returning({ id: t.device.id })
    const id = made?.id as string
    for (const method of ['PATCH', 'DELETE']) {
      const call = await kit.call(
        method,
        '[audience]/me/devices/[id]',
        { audience: 'partner', id },
        {
          token: adviser,
          body: method === 'PATCH' ? { biometrics: false } : undefined,
        },
      )
      expect(call.status, method).toBe(404)
    }
    const kept = await deviceOf(id)
    expect([kept?.revokedAt, kept?.biometricsEnabled]).toEqual([null, true])
  })
})

describe('the lowest app version accepted', () => {
  it('answers a portal’s server only, from the house parameter', async () => {
    const { GET } = await import('../app/v1/app-version/route')
    const key = 'k'.repeat(40)
    process.env.PORTAL_KEY = key
    try {
      const anonymous = await GET(new Request('http://core.test/v1/app-version'))
      expect(anonymous.status).toBe(404)
      const portal = await GET(
        new Request('http://core.test/v1/app-version', { headers: { 'x-portal-key': key } }),
      )
      expect(portal.status).toBe(200)
      expect(await portal.json()).toEqual({ minimumVersion: '0.1.0' })
    } finally {
      delete process.env.PORTAL_KEY
    }
  })
})
