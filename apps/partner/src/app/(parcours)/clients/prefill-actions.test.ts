// PAR-23 (D2 v153): the values the adviser agreed to create the client, then fill its file; a
// write is the reading's proposal accepted only when every value it holds was accepted as read
// (foundations 11.1, rule 3), else it names the fields that were; the mobile left empty if it was.
import { beforeEach, describe, expect, it, vi } from 'vitest'

const core = vi.hoisted(() => ({ createClient: vi.fn(), saveBlock: vi.fn(), holder: vi.fn() }))
vi.mock('../../../lib/core', () => ({ partner: core }))
vi.mock('next/navigation', () => ({
  redirect: (to: string) => {
    throw new Error(`redirect ${to}`)
  },
}))

const { savePrefilled } = await import('./prefill-actions')

const READING = '00000000-0000-4000-8000-000000000001'
const values = {
  civility: 'M.',
  lastName: 'Rouvière',
  firstNames: 'Étienne',
  email: 'demo.mailbox+prefill@example.test',
  birthDate: '1981-07-22',
  profession: 'Dentiste',
}
const save = (asRead: string[]) =>
  savePrefilled({
    readingId: READING,
    values,
    asRead: asRead as never,
    referent: 'u1',
    firm: null,
    household: null,
    locale: 'fr',
  })

beforeEach(() => {
  vi.clearAllMocks()
  core.createClient.mockResolvedValue({ status: 201, body: { holderId: 'h9', fileId: 'f9' } })
  core.saveBlock.mockResolvedValue({ status: 200, body: {} })
})

describe('PAR-23, saving what was agreed to', () => {
  it('names the reading on each write made only of values accepted as read', async () => {
    const all = ['civility', 'lastName', 'firstNames', 'email', 'birthDate']
    await expect(save(all)).rejects.toThrow('redirect /clients/h9/remplir/identite')
    const sent = core.createClient.mock.calls[0]?.[0] as Record<string, unknown>
    expect([sent.entryMode, sent.readingOf, sent.mobilePhone]).toEqual(['upload', READING, ''])
    expect(core.saveBlock.mock.calls.map((c) => [c[1], c[3]])).toEqual([
      ['identity', READING],
      // The profession typed: the adviser's.
      ['wealth_and_source_of_funds', undefined],
    ])
  })

  it('leaves the reading out of a write holding a value corrected or typed', async () => {
    await expect(save(['civility', 'lastName', 'firstNames', 'email'])).rejects.toThrow('redirect')
    const sent = core.createClient.mock.calls[0]?.[0] as Record<string, unknown>
    expect('readingOf' in sent).toBe(false)
    // The identity block holds the birth date typed: the line stays the adviser's, and names the
    // fields accepted as read so that PAR-24 marks them alone; nothing of the situation was read.
    expect(core.saveBlock.mock.calls.map((c) => [c[1], c[3], c[4]])).toEqual([
      ['identity', READING, ['civility', 'lastName', 'firstNames']],
      ['wealth_and_source_of_funds', undefined, undefined],
    ])
  })
})
