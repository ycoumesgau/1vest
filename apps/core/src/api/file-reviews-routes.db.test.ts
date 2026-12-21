import { and, desc, eq, isNull } from 'drizzle-orm'
import { afterAll, beforeAll, expect, it, vi } from 'vitest'
import * as t from '../domain/db/schema'
import { seedId } from '../domain/seed/ids'
import { openRoutes, type RouteKit } from './route-kit'

/**
 * BO-45 through the routes (S-E; ADR file-reviews): the page's read for the roles that read
 * files, the vigilance level for compliance alone, and the campaign, compliance's, with its body.
 */
let kit: RouteKit
let compliance: string
let middle: string

beforeAll(async () => {
  kit = await openRoutes()
  compliance = await kit.signIn('bo-compliance', 'backoffice')
  middle = await kit.signIn('bo-middle', 'backoffice')
}, 240_000)
afterAll(async () => kit?.close())

const fileOf = async (key: string) => {
  const [file] = await kit.db
    .select({ id: t.investorFile.id, status: t.investorFile.status })
    .from(t.investorFile)
    .where(
      and(eq(t.investorFile.holderId, seedId('holder', key)), eq(t.investorFile.isCurrent, 'yes')),
    )
  return file as NonNullable<typeof file>
}
const read = (token: string) =>
  kit.call('GET', '[audience]/file-reviews', { audience: 'backoffice' }, { token })
const campaign = (token: string, body: unknown) =>
  kit.call('POST', '[audience]/file-reviews/campaign', { audience: 'backoffice' }, { token, body })

it('reads the files, the vigilance level for compliance only', async () => {
  const levels = async (token: string) => {
    const page = await read(token)
    expect(page.status).toBe(200)
    return (page.body.files as { vigilanceLevel: string | null }[]).filter(
      (f) => f.vigilanceLevel !== null,
    ).length
  }
  expect(await levels(compliance)).toBeGreaterThan(0)
  expect(await levels(middle)).toBe(0)
})

it('launches a campaign from its body, for compliance alone', async () => {
  const file = await fileOf('client-1')
  expect(file.status).toBe('approved')
  expect((await campaign(middle, { fileIds: [file.id] })).status).toBe(403)
  expect((await campaign(compliance, { fileIds: [] })).status).toBe(400)
  const launched = await campaign(compliance, { fileIds: [file.id] })
  expect(launched.status).toBe(200)
  expect(launched.body).toMatchObject({ opened: [file.id], reminded: [], skipped: [] })
  expect((await fileOf('client-1')).status).toBe('update_due')
})

it('invites a client never invited with the adviser’s message and language (PAR-26, D2 v175)', async () => {
  const adviser = await kit.signIn('cgp-conseillere', 'partner')
  const holderId = seedId('holder', 'client-ravier')
  const file = await fileOf('client-ravier')
  const revoked = new Date()
  await kit.db
    .update(t.investorFile)
    .set({ status: 'update_due' })
    .where(eq(t.investorFile.id, file.id))
  try {
    const invite = (token: string, audience: string, body: unknown) =>
      kit.call(
        'POST',
        '[audience]/holders/[id]/invitation',
        { audience, id: holderId },
        {
          token,
          body,
        },
      )
    // The middle office holds `file.fill`, but the adviser alone invites from PAR-26.
    expect((await invite(middle, 'backoffice', {})).status).toBe(404)
    expect((await invite(adviser, 'partner', { message: 'x'.repeat(5000) })).body).toMatchObject({
      fields: { message: 'invalid' },
    })
    expect((await invite(adviser, 'partner', { locale: 'de' })).body).toMatchObject({
      fields: { locale: 'fr|en' },
    })
    // An address no invitation may go to is refused before « Invitation envoyée »: here, no
    // demo mailbox is configured.
    expect((await invite(adviser, 'partner', {})).body).toMatchObject({
      fields: { email: 'outside_demo_mailbox' },
    })
    vi.stubEnv('DEMO_MAILBOX', 'demo.mailbox@example.test')
    const sent = await invite(adviser, 'partner', {
      message: 'Bonjour Madame Ravier, une information de votre dossier est à mettre à jour.',
      locale: 'en',
    })
    expect(sent.status).toBe(200)
    const [invitation] = await kit.db
      .select()
      .from(t.invitation)
      .where(eq(t.invitation.id, sent.body.invitationId as string))
    expect(invitation?.payload).toMatchObject({
      locale: 'en',
      message: 'Bonjour Madame Ravier, une information de votre dossier est à mettre à jour.',
    })
    // E2, once, to the address of her file.
    const mails = await kit.db
      .select({ to: t.outboxMessage.recipientAddress, template: t.outboxMessage.template })
      .from(t.outboxMessage)
      .where(eq(t.outboxMessage.recipientAddress, invitation?.email ?? ''))
      .orderBy(desc(t.outboxMessage.createdAt))
    expect(mails.filter((m) => m.template.startsWith('invitation.')).length).toBe(1)
    expect((await invite(adviser, 'partner', {})).body).toMatchObject({
      error: 'wrong_status',
      status: 'invited',
    })
  } finally {
    vi.stubEnv('DEMO_MAILBOX', '')
    await kit.db
      .update(t.invitation)
      .set({ revokedAt: revoked })
      .where(and(eq(t.invitation.holderId, holderId), isNull(t.invitation.revokedAt)))
    await kit.db
      .update(t.investorFile)
      .set({ status: file.status })
      .where(eq(t.investorFile.id, file.id))
  }
})

it('saves the e-mail and the phone of a client with no account from its body (PAR-26, D2 v177)', async () => {
  const adviser = await kit.signIn('cgp-conseillere', 'partner')
  const holderId = seedId('holder', 'client-ravier')
  const [holder] = await kit.db
    .select({ personId: t.holder.personId })
    .from(t.holder)
    .where(eq(t.holder.id, holderId))
  const personId = holder?.personId ?? ''
  const [before] = await kit.db
    .select({ email: t.person.email, phone: t.person.phone })
    .from(t.person)
    .where(eq(t.person.id, personId))
  const save = (token: string, audience: string, body: unknown) =>
    kit.call('PUT', '[audience]/holders/[id]/contact', { audience, id: holderId }, { token, body })
  vi.stubEnv('DEMO_MAILBOX', 'demo.mailbox@example.test')
  try {
    // PAR-21's « Contact » block reads the same facts: never invited, the adviser's to edit.
    const contact = (token: string, audience: string, id = holderId) =>
      kit.call('GET', '[audience]/holders/[id]/contact', { audience, id }, { token })
    expect((await contact(middle, 'backoffice')).status).toBe(404)
    // Another firm's adviser reads nothing of this firm's client (tenant isolation).
    const lormel = await kit.signIn('cgp-lormel', 'partner')
    expect((await contact(lormel, 'partner')).status).toBe(404)
    expect((await contact(adviser, 'partner')).body).toMatchObject({
      person: { name: 'Albane Ravier' },
      for: null,
      space: 'not_invited',
      invitedAt: null,
      account: false,
      editable: true,
    })
    // A client who signs in: read only, « Actif, dernière connexion le … » (D2 v178 15 b).
    const signedIn = Date.now()
    await kit.signIn('client1', 'investor')
    const active = await contact(adviser, 'partner', seedId('holder', 'client-1'))
    expect(active.body).toMatchObject({
      space: 'active',
      account: true,
      editable: false,
      resendAt: null,
    })
    expect(new Date(active.body.lastSignInAt as string).getTime() >= signedIn - 1000).toBe(true)
    expect((await save(middle, 'backoffice', { phone: '+33600000049' })).status).toBe(404)
    expect((await save(adviser, 'partner', { email: 'albane' })).body).toMatchObject({
      fields: { email: 'format' },
    })
    const saved = await save(adviser, 'partner', {
      email: 'demo.mailbox+ravier-route@example.test',
      phone: '+33 6 00 00 00 49',
    })
    expect(saved.status).toBe(200)
    expect(saved.body).toMatchObject({
      email: 'demo.mailbox+ravier-route@example.test',
      phone: '+33600000049',
    })
    const [after] = await kit.db
      .select({ email: t.person.email, phone: t.person.phone })
      .from(t.person)
      .where(eq(t.person.id, personId))
    expect(after).toEqual({
      email: 'demo.mailbox+ravier-route@example.test',
      phone: '+33600000049',
    })
    expect((await contact(adviser, 'partner')).body).toMatchObject({
      person: { email: 'demo.mailbox+ravier-route@example.test', phone: '+33600000049' },
    })
  } finally {
    vi.stubEnv('DEMO_MAILBOX', '')
    await kit.db
      .update(t.person)
      .set({ email: before?.email ?? null, phone: before?.phone ?? null })
      .where(eq(t.person.id, personId))
  }
})

it('sends a client’s invitation again from PAR-21 for the firm that fills the file only, never to a client who signs in (D2 v178 15 a)', async () => {
  const adviser = await kit.signIn('cgp-conseillere', 'partner')
  const lormel = await kit.signIn('cgp-lormel', 'partner')
  const resend = (token: string, audience: string, key: string) =>
    kit.call(
      'POST',
      '[audience]/holders/[id]/invitation/resend',
      { audience, id: seedId('holder', key) },
      { token },
    )
  // The middle office holds `file.fill`, yet never sends an adviser's E2; another firm, nothing.
  expect((await resend(middle, 'backoffice', 'client-ravier')).status).toBe(404)
  expect((await resend(lormel, 'partner', 'client-ravier')).status).toBe(404)
  // Never invited, or its invitation taken back: nothing to send again.
  const none = await resend(adviser, 'partner', 'client-ravier')
  expect(none.status).toBe(409)
  expect(none.body).toMatchObject({ error: 'wrong_status', status: 'not_invited' })
  // An invitation left open for a client who signs in already: refused, as « Inviter » is.
  const [by] = await kit.db
    .select({ id: t.appUser.id })
    .from(t.appUser)
    .where(eq(t.appUser.audience, 'partner'))
    .limit(1)
  const [left] = await kit.db
    .insert(t.invitation)
    .values({
      kind: 'client_by_adviser',
      email: 'demo.mailbox+client1-left@example.test',
      tokenHash: `left-open-${Date.now()}`,
      invitedBy: by?.id as string,
      holderId: seedId('holder', 'client-1'),
      expiresAt: new Date(Date.now() + 7 * 86_400_000),
    })
    .returning({ id: t.invitation.id })
  try {
    const signedIn = await resend(adviser, 'partner', 'client-1')
    expect(signedIn.status).toBe(409)
    expect(signedIn.body).toMatchObject({ error: 'wrong_status', status: 'has_account' })
  } finally {
    await kit.db
      .update(t.invitation)
      .set({ revokedAt: new Date() })
      .where(eq(t.invitation.id, left?.id as string))
  }
})
