// INV-03's landing and its code page as the server builds them, `core` and Next stood in for: which
// state each answer of `core` shows (D1 v180, v182, v196 and v197).

import { beforeEach, describe, expect, it, vi } from 'vitest'

type Read = { status: number; body?: unknown } | 'throws'
let read: Read = { status: 404 }
let cookie: string | undefined
vi.mock('@1vest/portal/server', () => ({
  INVITATION_COOKIE: 'iv_invitation',
  PATHS: { signIn: '/connexion', invitation: '/invitation' },
  PublicFrame: () => null,
  CodePage: () => null,
  core: {
    invitation: async () => {
      if (read === 'throws') throw new TypeError('fetch failed')
      return { body: {}, ...read }
    },
  },
}))
vi.mock('next/headers', () => ({
  cookies: async () => ({ get: () => (cookie ? { value: cookie } : undefined) }),
}))
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND')
  },
}))
vi.mock('@/lib/text', () => ({
  sayer: async () => ({
    say: (key: string, values?: Record<string, string>) =>
      values ? `${key} ${Object.values(values).join(' ')}` : key,
    l: 'fr',
  }),
}))

const { default: Landing } = await import('./page')
const { default: Code } = await import('./code/page')
const { SignatureLanding, SignatureSpent } = await import('./signature')

/** Every string a server component's tree holds, in its children and its props. */
const texts = (node: unknown): string[] => {
  if (typeof node === 'string') return [node]
  if (Array.isArray(node)) return node.flatMap(texts)
  if (node && typeof node === 'object' && 'props' in node)
    return Object.values((node as { props: Record<string, unknown> }).props).flatMap(texts)
  return []
}
const token = 't'.repeat(43)
const open = {
  kind: 'client_by_adviser',
  state: 'open',
  email: 'e•••@exemple-demo.fr',
  name: 'Étienne Rouvière',
  message: null,
  invitedBy: 'Julien Abadie',
  byHouse: false,
  expiresAt: '2026-12-14T09:00:00.000Z',
  civility: 'M.',
  firm: { name: 'Hélianthe Patrimoine', city: 'Lyon' },
}
const house = { ...open, byHouse: true, invitedBy: null }
const landing = async (query: Record<string, string>) =>
  (await Landing({ searchParams: Promise.resolve(query) })) as unknown as {
    props: Record<string, unknown>
  }
const shown = async (query: Record<string, string>) => texts(await landing(query))

beforeEach(() => {
  read = { status: 404 }
  cookie = undefined
})

describe('INV-03, what the landing shows for core’s answer', () => {
  it('the adviser’s invitation, and the language brings it back with its token', async () => {
    read = { status: 200, body: open }
    const page = await landing({ token })
    expect(texts(page).includes('inv.invite.title')).toBe(true)
    expect(texts(page).includes('inv.invite.notyou Julien Abadie')).toBe(true)
    expect(page.props.back).toBe(`/invitation?token=${token}`)
  })

  it('the invitation of 1vest’s team, with the firm on the side card (v197)', async () => {
    read = { status: 200, body: house }
    const all = await shown({ token })
    expect(all.includes('inv.invite.house.title')).toBe(true)
    expect(all.includes('inv.invite.house.card')).toBe(true)
    expect(all.includes('inv.invite.house.notyou')).toBe(true)
    expect(all.includes('inv.invite.title')).toBe(false)
    read = { status: 200, body: { ...house, state: 'expired' } }
    expect(
      (await shown({ token })).includes('inv.invite.ended.expired.house Hélianthe Patrimoine'),
    ).toBe(true)
  })

  it('the team’s invitation withdrawn or closed sends to the firm, or to a sign-up with none (v198)', async () => {
    read = { status: 200, body: { ...house, state: 'revoked' } }
    expect(
      (await shown({ token })).includes('inv.invite.ended.revoked.house Hélianthe Patrimoine'),
    ).toBe(true)
    read = { status: 200, body: { ...house, state: 'closed', firm: null } }
    const alone = await shown({ token })
    expect(alone.includes('inv.invite.ended.closed.house.nofirm')).toBe(true)
    expect(alone.includes('inv.signup.submit')).toBe(true)
    read = { status: 200, body: { ...house, firm: null } }
    const open = await shown({ token })
    expect(open.includes('inv.invite.house.from.nofirm')).toBe(true)
    expect(open.includes('inv.invite.house.needs.time.nofirm')).toBe(true)
    expect(open.includes('inv.invite.house.card')).toBe(false)
  })

  it('« Ouvrez à nouveau » when the portal lost it or core did not read it, never « aucune »', async () => {
    expect((await shown({ reprendre: '1' })).includes('inv.invite.stale.title')).toBe(true)
    read = 'throws'
    expect((await shown({ token })).includes('inv.invite.stale.title')).toBe(true)
    read = { status: 503 }
    expect((await shown({ token })).includes('inv.invite.stale.title')).toBe(true)
    read = { status: 404 }
    expect((await shown({ token })).includes('inv.invite.unknown.title')).toBe(true)
  })

  it('leaves an LP’s or a colleague’s link as before this lot', async () => {
    read = { status: 200, body: { ...open, kind: 'colleague_by_team_admin' } }
    await expect(landing({ token })).rejects.toThrow('NEXT_NOT_FOUND')
  })
})

describe('INV-03, the code page', () => {
  const email = async () =>
    (
      (await Code({ searchParams: Promise.resolve({}) })) as unknown as {
        props: { email: unknown }
      }
    ).props.email
  it('shows the masked address of an open invitation only, and none when core does not answer', async () => {
    cookie = token
    read = { status: 200, body: open }
    expect(await email()).toBe('e•••@exemple-demo.fr')
    read = { status: 200, body: { ...open, state: 'taken' } }
    expect(await email()).toBe(null)
    read = 'throws'
    expect(await email()).toBe(null)
    cookie = '..'
    read = { status: 200, body: open }
    expect(await email()).toBe(null)
  })
})

describe('INV-03 for the legal representative invited with the tax form (#1152, D1 (suite) v51 4)', () => {
  const x = {
    say: (key: string, values?: Record<string, string>) =>
      values ? `${key} ${Object.values(values).join(' ')}` : key,
    l: 'fr',
    day: () => '14 déc. 2026',
  } as unknown as Parameters<typeof SignatureLanding>[0]['x']
  const signer = {
    ...open,
    kind: 'colleague_by_team_admin',
    name: 'Aurélie Fontanel',
    invitedBy: 'Hugues Montclar',
    firm: null,
    signature: { entity: 'Caisse de retraite Ardoise', signed: false },
  }
  type Element = { type: unknown; props: Record<string, unknown> }
  const child = async (query: Record<string, string>) =>
    (await landing(query)).props.children as Element

  it('4 a. open: who asks, for which entity, three steps and « Recevoir mon code » with the token', async () => {
    read = { status: 200, body: signer }
    const element = await child({ token })
    expect(element.type).toBe(SignatureLanding)
    const all = texts(
      SignatureLanding({ ...(element.props as Parameters<typeof SignatureLanding>[0]), x }),
    )
    expect(all.includes('inv.sig.lead Hugues Montclar Caisse de retraite Ardoise')).toBe(true)
    expect(all.includes('inv.sig.go')).toBe(true)
    expect(all.includes(token)).toBe(true)
    expect(all.includes('inv.sig.go.note e•••@exemple-demo.fr 14 déc. 2026')).toBe(true)
    // Not the adviser's invitation: no name to correct, no other address.
    expect(all.some((t) => t.startsWith('inv.invite.'))).toBe(false)
  })

  it('4 c, 4 c’, 4 d. taken before or after the signature, or ended, never naming the entity', async () => {
    const state = async (body: unknown) => {
      read = { status: 200, body }
      const element = await child({ token })
      expect(element.type).toBe(SignatureSpent)
      return element.props.state
    }
    expect(await state({ ...signer, state: 'taken' })).toBe('taken')
    expect(
      await state({
        ...signer,
        state: 'taken',
        signature: { entity: null, signed: true },
      }),
    ).toBe('signed')
    expect(
      await state({ ...signer, state: 'expired', signature: { entity: null, signed: null } }),
    ).toBe('ended')
    expect(
      await state({ ...signer, state: 'revoked', signature: { entity: null, signed: null } }),
    ).toBe('ended')
    const spent = texts(SignatureSpent({ x, state: 'signed' }))
    expect(spent.includes('inv.sig.signed.title')).toBe(true)
    expect(spent.some((t) => t.includes('Ardoise'))).toBe(false)
  })

  it('4 b. the code page says the code opens the form', async () => {
    cookie = token
    read = { status: 200, body: signer }
    const page = (await Code({ searchParams: Promise.resolve({}) })) as unknown as {
      props: { lead?: string; email: unknown }
    }
    expect(page.props.lead).toBe('inv.sig.code.lead')
    expect(page.props.email).toBe('e•••@exemple-demo.fr')
    read = { status: 200, body: open }
    const other = (await Code({ searchParams: Promise.resolve({}) })) as unknown as {
      props: { lead?: string }
    }
    expect(other.props.lead).toBe(undefined)
  })
})
