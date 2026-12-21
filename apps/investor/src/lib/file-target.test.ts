import { beforeEach, describe, expect, it, vi } from 'vitest'
import config from '../../next.config'
import type { InvestorFile } from './core'
import { fileTarget } from './file-target'

// `core` stood in for the route handlers: the session's holder, its file, its group.
let holder: string | null = 'h-1'
let read: InvestorFile | null | Error = null
let group: string | null = null
const asked: string[] = []
vi.mock('./core', () => ({
  holderId: async () => holder,
  api: {
    file: async (id: string) => {
      asked.push(id)
      if (read instanceof Error) throw read
      return read
    },
  },
}))
vi.mock('./group', () => ({ groupId: async () => group }))
// An entity's open update (INV-71), as `core` answers it to the session.
let entityUpdate: { mayAct: boolean } | null = null
vi.mock('./entities', () => ({ readEntityUpdate: async () => entityUpdate }))

const whole = (kind: string) => ({ kind, missing: [] }) as unknown as InvestorFile['blocks'][number]
const fileOf = (over: Partial<InvestorFile>): InvestorFile =>
  ({
    id: 'f-1',
    status: 'approved',
    blocks: [],
    requirements: [],
    requests: [],
    ...over,
  }) as InvestorFile
const UPDATE = { openedAt: '2026-12-01' } as unknown as InvestorFile['update']

beforeEach(() => {
  holder = 'h-1'
  read = null
  group = null
  entityUpdate = null
  asked.length = 0
})

// `core`'s file notifications (N1, N2, N3, N4, N11, N12, N14, N16) name `/file` and `/file/update`.
describe('a file notice lands where its action is done (#920)', () => {
  it('opens the update when one is open, else the identity card', () => {
    expect(
      fileTarget('update', {
        file: fileOf({ status: 'update_due', update: UPDATE }),
        group: false,
      }),
    ).toBe('/profil/dossier/mise-a-jour')
    expect(fileTarget('update', { file: fileOf({ update: null }), group: false })).toBe(
      '/profil/dossier#c-identity',
    )
    // An identity document that ended on a file in 1vest's hands: nothing to renew yet.
    expect(fileTarget('update', { file: fileOf({ status: 'in_review' }), group: false })).toBe(
      '/profil/dossier',
    )
    // `/file` too opens an update in progress (N1 of an update to confirm, N16 of a change).
    expect(
      fileTarget('file', { file: fileOf({ status: 'update_due', update: UPDATE }), group: false }),
    ).toBe('/profil/dossier/mise-a-jour')
  })

  it('opens the file, or a draft at its first step not done', () => {
    expect(fileTarget('file', { file: fileOf({}), group: false })).toBe('/profil/dossier')
    expect(fileTarget('file', { file: fileOf({ status: 'in_review' }), group: false })).toBe(
      '/profil/dossier',
    )
    const draft = fileOf({ status: 'draft', blocks: [whole('identity')] })
    expect(fileTarget('file', { file: draft, group: false })).toBe('/dossier/coordonnees')
  })

  it('sends an account with no file to its group, else to its profile', () => {
    expect(fileTarget('file', { file: null, group: true })).toBe('/groupe')
    expect(fileTarget('update', { file: null, group: false })).toBe('/profil')
  })

  it('leaves `/file` to its route: no redirect to the profile first', async () => {
    const rules = (await config.redirects?.()) ?? []
    expect(rules.some((r) => r.source === '/file' || r.source.startsWith('/file/'))).toBe(false)
  })
})

describe('the route handlers read the session before they redirect', () => {
  const open = async (path: 'file' | 'update', named?: string) => {
    const { GET } =
      path === 'file'
        ? await import('../app/(espace)/file/route')
        : await import('../app/(espace)/file/update/route')
    const query = named ? `?holder=${named}` : ''
    const answer = await GET(new Request(`https://investor.test/file${query}`))
    return answer.headers.get('location')
  }

  it('lands a holder on her file and her update, read with her holder', async () => {
    read = fileOf({ status: 'update_due', update: UPDATE })
    expect(await open('update')).toBe('https://investor.test/profil/dossier/mise-a-jour')
    expect(await open('file')).toBe('https://investor.test/profil/dossier/mise-a-jour')
    read = fileOf({})
    expect(await open('file')).toBe('https://investor.test/profil/dossier')
    expect(asked).toEqual(['h-1', 'h-1', 'h-1'])
  })

  it('lands an identity notice with no update open on the identity card', async () => {
    read = fileOf({ update: null })
    expect(await open('update')).toBe('https://investor.test/profil/dossier#c-identity')
  })

  it('lands a session that cannot read a file on its group or its profile', async () => {
    holder = null
    expect(await open('file')).toBe('https://investor.test/profil')
    group = 'g-1'
    expect(await open('update')).toBe('https://investor.test/groupe')
    holder = 'h-1'
    read = null // a reader of the holder: `core` refuses the file
    group = null
    expect(await open('file')).toBe('https://investor.test/profil')
  })

  it('lands on the page, which says so, when `core` fails', async () => {
    read = new Error('core 503')
    expect(await open('update')).toBe('https://investor.test/profil/dossier/mise-a-jour')
    expect(await open('file')).toBe('https://investor.test/profil/dossier')
  })

  it('lands a notice about another entity on that entity, never on the first holder (INV-A3b)', async () => {
    read = fileOf({})
    expect(await open('file', 'h-2')).toBe('https://investor.test/entites/h-2/dossier')
    expect(await open('update', 'h-2')).toBe('https://investor.test/entites/h-2/dossier')
    entityUpdate = { mayAct: true } // N1, N16 (`/file`) and N11, N12 (`/file/update`) alike
    expect(await open('update', 'h-2')).toBe('https://investor.test/entites/h-2/mise-a-jour')
    expect(await open('file', 'h-2')).toBe('https://investor.test/entites/h-2/mise-a-jour')
    entityUpdate = { mayAct: false } // a reader: the file, not an update it cannot fill
    expect(await open('update', 'h-2')).toBe('https://investor.test/entites/h-2/dossier')
    expect(asked).toEqual([]) // the first holder's file is never read
  })

  it('lands a notice about another entity on its file when `core` fails', async () => {
    entityUpdate = null
    const failing = await import('./entities')
    vi.spyOn(failing, 'readEntityUpdate').mockRejectedValueOnce(new Error('core 503'))
    expect(await open('update', 'h-2')).toBe('https://investor.test/entites/h-2/dossier')
  })

  it('keeps its own holder on her file, and ignores a holder that is no id', async () => {
    read = fileOf({})
    expect(await open('file', 'h-1')).toBe('https://investor.test/profil/dossier')
    expect(await open('file', '..%2Fadmin')).toBe('https://investor.test/profil/dossier')
    expect(asked).toEqual(['h-1', 'h-1'])
  })
})
