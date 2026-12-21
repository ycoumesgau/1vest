// « Envoyer à … pour confirmation » from PAR-26's « Aider le client » (D2 v173 `PAR-26-suite`
// states 1 and 3): where the list comes back, and what is sent to `core`.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { returnTo } from '../../../../lib/client-file'

const fileAction = vi.hoisted(() => vi.fn())
const remindFile = vi.hoisted(() => vi.fn())
const updateContact = vi.hoisted(() => vi.fn())
const aidDraft = vi.hoisted(() => vi.fn())
const redirect = vi.hoisted(() =>
  vi.fn((to: string) => {
    throw new Error(`redirect:${to}`)
  }),
)
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('next/navigation', () => ({ redirect }))
vi.mock('../../../../lib/core', () => ({
  partner: { fileAction, remindFile, updateContact, aidDraft },
}))

const { remindClient, saveContact, sendForConfirmation } = await import('./actions')

const HOLDER = '00000000-0000-4000-8000-000000000006'
const FILE = '00000000-0000-4000-8000-0000000000f6'
const form = (fields: Record<string, string>) => {
  const f = new FormData()
  for (const [k, v] of Object.entries(fields)) f.set(k, v)
  return f
}
const sent = async (fields: Record<string, string>) =>
  sendForConfirmation(form(fields)).then(
    () => null,
    (e: Error) => e.message.replace('redirect:', ''),
  )

beforeEach(() => {
  fileAction.mockReset()
  redirect.mockClear()
})

describe('sending the file for confirmation from the drawer', () => {
  it('sends a company’s new extract with it, saved on its block only now (20 b)', async () => {
    const DOC = '00000000-0000-4000-8000-00000000c002'
    const extract = { documentId: DOC, on: '2026-12-01', source: 'email' }
    aidDraft.mockResolvedValue({
      status: 200,
      body: {
        savedBy: { me: true },
        data: {
          company: {
            state: {
              piece: { documentId: DOC, name: 'kbis.pdf', read: true },
              source: 'email',
              receivedOn: '02/12/2026',
              fields: {},
              read: {},
            },
            extract,
            readingOf: DOC,
          },
        },
      },
    })
    fileAction.mockResolvedValue({ status: 200, body: {} })
    await sent({ holderId: HOLDER, fileId: FILE, company: '1', back: '/clients/mises-a-jour' })
    expect(aidDraft).toHaveBeenCalledWith(FILE, 'identity')
    expect(fileAction).toHaveBeenCalledWith(FILE, 'send_to_holder', {
      locale: 'fr',
      block: { kind: 'identity', data: { registryExtract: extract }, readingOf: DOC },
    })
    aidDraft.mockResolvedValue({ status: 404, body: {} })
    await sent({ holderId: HOLDER, fileId: FILE, company: '1', back: '/clients/mises-a-jour' })
    expect(fileAction).toHaveBeenLastCalledWith(FILE, 'send_to_holder', { locale: 'fr' })
  })

  it('never sends a company without its draft when the draft cannot be read', async () => {
    fileAction.mockResolvedValue({ status: 200, body: {} })
    aidDraft.mockResolvedValueOnce({ status: 500, body: {} })
    const to = await sent({
      holderId: HOLDER,
      fileId: FILE,
      company: '1',
      back: '/clients/mises-a-jour',
    })
    aidDraft.mockRejectedValueOnce(new Error('network'))
    await sent({ holderId: HOLDER, fileId: FILE, company: '1', back: '/clients/mises-a-jour' })
    expect(fileAction).not.toHaveBeenCalled()
    expect(to).toContain('failed')
  })

  it('sends it and comes back to the list, its filter kept, the line just sent named', async () => {
    fileAction.mockResolvedValue({ status: 200, body: {} })
    expect(
      await sent({
        holderId: HOLDER,
        fileId: FILE,
        back: '/clients/mises-a-jour?echeance=toutes',
        locale: 'en',
      }),
    ).toBe(`/clients/mises-a-jour?echeance=toutes&envoye=${HOLDER}`)
    expect(fileAction).toHaveBeenCalledWith(FILE, 'send_to_holder', { locale: 'en' })
  })

  it('keeps the drawer open and says so when `core` refuses, anew at each refusal', async () => {
    fileAction.mockResolvedValue({ status: 409, body: { error: 'wrong_status' } })
    const now = vi.spyOn(Date, 'now').mockReturnValue(1000)
    const first = await sent({ holderId: HOLDER, fileId: FILE, back: '/clients/mises-a-jour' })
    now.mockReturnValue(2000)
    const second = await sent({
      holderId: HOLDER,
      fileId: FILE,
      back: `/clients/mises-a-jour?aider=${HOLDER}&echec=closed.rs`,
    })
    now.mockRestore()
    // Why leads the value, for the drawer to say it (#897): a 409, the file no longer open.
    expect(first).toBe(`/clients/mises-a-jour?aider=${HOLDER}&echec=closed.rs`)
    // The drawer is keyed on it: the same value would leave its button busy.
    expect(second).toBe(`/clients/mises-a-jour?aider=${HOLDER}&echec=closed.1jk`)
    // A file the adviser may no longer act on (403) or read (404): closed too.
    for (const status of [403, 404]) {
      fileAction.mockResolvedValue({ status, body: {} })
      expect(await sent({ holderId: HOLDER, fileId: FILE, back: '/clients/mises-a-jour' })).toMatch(
        /&echec=closed\.[0-9a-z]+$/,
      )
    }
    fileAction.mockResolvedValue({ status: 429, body: {} })
    expect(await sent({ holderId: HOLDER, fileId: FILE, back: '/clients/mises-a-jour' })).toMatch(
      /&echec=limit\.[0-9a-z]+$/,
    )
    fileAction.mockResolvedValue({ status: 500, body: {} })
    expect(await sent({ holderId: HOLDER, fileId: FILE, back: '/clients/mises-a-jour' })).toMatch(
      /&echec=failed\.[0-9a-z]+$/,
    )
  })

  it('never leaves the list for another page, and sends nothing for a line it cannot read', async () => {
    fileAction.mockResolvedValue({ status: 200, body: {} })
    expect(await sent({ holderId: HOLDER, fileId: FILE, back: 'https://evil.test/x' })).toBe(
      `/clients/mises-a-jour?envoye=${HOLDER}`,
    )
    expect(await sent({ holderId: 'x', fileId: FILE, back: '/clients/mises-a-jour' })).toMatch(
      /^\/clients\/mises-a-jour\?aider=x&echec=failed\.[0-9a-z]+$/,
    )
    expect(fileAction).toHaveBeenCalledTimes(1)
  })
})

// #897: a 403, 404, 409 or 429 of `core` says its own text, never « Réessayez ».
describe('a refusal of core on the list', () => {
  it('names its class for « Relancer »', async () => {
    for (const [status, error] of [
      [403, 'forbidden'],
      [404, 'gone'],
      [409, 'changed'],
      [429, 'limit'],
      [500, 'failed'],
    ] as const) {
      remindFile.mockResolvedValueOnce({ status, body: {} })
      expect(await remindClient(HOLDER)).toEqual({ ok: false, error })
    }
  })

  it('names its class for a contact, a 409 keeping its own words', async () => {
    for (const [status, code] of [
      [403, 'forbidden'],
      [404, 'gone'],
      [409, 'changed'],
      [429, 'limit'],
      [500, 'failed'],
    ] as const) {
      updateContact.mockResolvedValueOnce({ status, body: {} })
      expect(await saveContact(HOLDER, { email: 'a@b.fr' })).toEqual({
        ok: false,
        error: { field: 'form', code },
      })
    }
  })
})

describe('the way back from PAR-24 to the drawer', () => {
  it('is the list of updates only', () => {
    expect(returnTo(`/clients/mises-a-jour?aider=${HOLDER}`)).toBe(
      `/clients/mises-a-jour?aider=${HOLDER}`,
    )
    for (const away of [
      '/clients',
      '//evil.test/clients/mises-a-jour',
      'https://evil.test/clients/mises-a-jour',
      '/clients/mises-a-jour//evil.test',
      '/clients/mises-a-jour-autre',
      undefined,
    ]) {
      expect(returnTo(away)).toBe(null)
    }
  })
})
