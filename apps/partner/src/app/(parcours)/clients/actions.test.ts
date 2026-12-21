// PAR-22 (D2 v118): what the creation of a client sends to `core` and what it shows back, the
// client created (typed or invited), the client of the firm with the same e-mail (state 3), the
// person known to 1vest elsewhere (state 4) and the fields refused.
import { beforeEach, describe, expect, it, vi } from 'vitest'

const core = vi.hoisted(() => ({ createClient: vi.fn(), holder: vi.fn() }))
vi.mock('../../../lib/core', () => ({ partner: core }))
vi.mock('next/navigation', () => ({
  redirect: (to: string) => {
    throw new Error(`redirect ${to}`)
  },
}))

const { createClient } = await import('./actions')

function form(values: Record<string, string>) {
  const f = new FormData()
  const all = {
    mode: 'type',
    civility: 'M.',
    lastName: ' Rouvière ',
    firstNames: 'Étienne',
    email: 'demo+rouviere@exemple.fr',
    mobilePhone: '+33 6 00-00.00 00',
    referent: 'u-julien',
    firm: 'f1',
    locale: 'fr',
    message: 'Bonjour',
    ...values,
  }
  for (const [k, v] of Object.entries(all)) f.set(k, v)
  return f
}

beforeEach(() => {
  vi.clearAllMocks()
  core.createClient.mockResolvedValue({ status: 201, body: { holderId: 'h9', invitationId: null } })
})

describe('PAR-22, creating a client', () => {
  it('sends the typed client, the phone compacted, without a message, then opens the file', async () => {
    await expect(createClient(null, form({}))).rejects.toThrow(
      'redirect /clients/h9/remplir/identite',
    )
    expect(core.createClient).toHaveBeenCalledWith({
      entryMode: 'type',
      civility: 'M.',
      firstNames: 'Étienne',
      lastName: 'Rouvière',
      email: 'demo+rouviere@exemple.fr',
      mobilePhone: '+33600000000',
      referentAdviserId: 'u-julien',
      adviserFirmId: 'f1',
      locale: 'fr',
    })
  })

  it('refuses a number that is no mobile of its country, before core', async () => {
    for (const mobilePhone of ['+33 1 23 45 67 89', '+33 6 12 34', '']) {
      await expect(createClient(null, form({ mobilePhone }))).resolves.toEqual({
        fields: { mobilePhone: 'international_format' },
      })
    }
    expect(core.createClient).not.toHaveBeenCalled()
  })

  it('sends a French mobile written with no code as +33', async () => {
    await expect(createClient(null, form({ mobilePhone: '06 12 34 56 78' }))).rejects.toThrow(
      'redirect',
    )
    expect(core.createClient).toHaveBeenCalledWith(
      expect.objectContaining({ mobilePhone: '+33612345678' }),
    )
  })

  it('sends the invitation with its message', async () => {
    await expect(createClient(null, form({ mode: 'invite', locale: 'en' }))).rejects.toThrow(
      'redirect /clients/h9',
    )
    const sent = core.createClient.mock.calls[0]?.[0]
    expect(sent.entryMode).toBe('invite')
    expect(sent.message).toBe('Bonjour')
    expect(sent.locale).toBe('en')
  })

  it('goes back to the new subscription, typed or invited, the client and the part chosen (D2 v211)', async () => {
    const id = '0b6f0c55-8d1c-4c43-9c1f-6d2a8a9f1e10'
    const part = '5a1e3b7c-2d4f-4e6a-8b9c-0d1e2f3a4b5c'
    core.createClient.mockResolvedValue({ status: 201, body: { holderId: id, invitationId: null } })
    await expect(createClient(null, form({ back: '1', part }))).rejects.toThrow(
      `redirect /souscriptions/nouvelle?client=${id}&part=${part}&ajout=1`,
    )
    await expect(createClient(null, form({ back: '1', mode: 'invite' }))).rejects.toThrow(
      `redirect /souscriptions/nouvelle?client=${id}&ajout=1`,
    )
    // The part is not sent to `core`: only the way back carries it.
    expect('part' in (core.createClient.mock.calls[0]?.[0] ?? {})).toBe(false)
  })

  it('shows the client of the firm with the same e-mail instead of a second one', async () => {
    core.createClient.mockResolvedValue({
      status: 400,
      body: { error: 'invalid', fields: { email: 'client_exists', holderId: 'h1' } },
    })
    core.holder.mockResolvedValue({
      id: 'h1',
      person: { firstNames: 'Étienne', lastName: 'Rouvière' },
      organisation: null,
      referent: { id: 'u-nadia', name: 'Nadia Ferrand' },
      file: { id: 'f', status: 'draft' },
    })
    expect(await createClient(null, form({}))).toEqual({
      duplicate: {
        id: 'h1',
        name: 'Étienne Rouvière',
        referent: 'Nadia Ferrand',
        fileStatus: 'draft',
      },
    })
  })

  it('names nobody when 1vest knows the person elsewhere', async () => {
    core.createClient.mockResolvedValue({
      status: 400,
      body: { error: 'invalid', fields: { client: 'cannot_create_here' } },
    })
    const shown = await createClient(null, form({}))
    expect(shown).toEqual({ elsewhere: true })
    expect(core.holder).not.toHaveBeenCalled()
  })

  it('gives back the fields refused, and a failure otherwise', async () => {
    core.createClient.mockResolvedValue({
      status: 400,
      body: { error: 'invalid', fields: { email: 'outside_demo_mailbox' } },
    })
    expect(await createClient(null, form({}))).toEqual({
      fields: { email: 'outside_demo_mailbox' },
    })
    core.createClient.mockResolvedValue({ status: 500, body: {} })
    expect(await createClient(null, form({}))).toEqual({ error: 'failed' })
  })

  it('says a failure when core refuses a field the form does not hold', async () => {
    core.createClient.mockResolvedValue({
      status: 400,
      body: { error: 'invalid', fields: { adviserFirmId: 'required' } },
    })
    expect(await createClient(null, form({}))).toEqual({
      fields: { adviserFirmId: 'required' },
      error: 'failed',
    })
  })
})
