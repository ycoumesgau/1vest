// @vitest-environment happy-dom
import { act, createElement as h } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { RequestProposal } from '../../../../../../lib/groups'
import { G, montclar, SC } from '../../../../../../lib/groups.fixture'

// BO-34 « Modifier un accès » (D3 v174 `BO-34-modification`, v226 `BO-34-acces-etats` 1 to 4):
// what opens the form, the request read into the fields, what a widening needs, and `core`'s
// refusals under their field. The actions are stood in for; the words are the catalogue's French.
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: unknown }) =>
    h('a', { href, ...rest }, children as never),
}))
const actions = vi.hoisted(() => ({
  prepareRequest: vi.fn(),
  readRequest: vi.fn(),
  saveAccess: vi.fn(),
}))
vi.mock('../actions', () => actions)
vi.mock('@1vest/portal/upload', () => ({
  sendToCore: async (file: File) => ({ key: 'requests/k1', mimeType: file.type, title: file.name }),
}))

const { AccessForm } = await import('./form')
const { startOf } = await import('./start')

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let root: Root | null = null
let host: HTMLElement
beforeEach(() => {
  host = document.createElement('div')
  document.body.append(host)
  for (const f of Object.values(actions)) f.mockReset()
})
afterEach(() => {
  act(() => root?.unmount())
  root = null
  host.remove()
})

async function open(query: Record<string, string>) {
  const team = montclar()
  await act(async () => {
    root = createRoot(host)
    root.render(
      h(AccessForm, { team, start: startOf(query, team), locale: 'fr', today: '2026-12-15' }),
    )
  })
}
const text = () => host.textContent ?? ''
const save = () => host.querySelector('button[type="submit"]') as HTMLButtonElement
const field = (name: string) =>
  host.querySelector(`[name="${name}"]`) as HTMLInputElement | HTMLSelectElement
async function choose(name: string, value: string) {
  const select = field(name) as HTMLSelectElement
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')?.set?.call(select, value)
    select.dispatchEvent(new Event('change', { bubbles: true }))
  })
}
async function type(name: string, value: string) {
  const input = field(name) as HTMLInputElement | HTMLTextAreaElement
  const proto =
    input instanceof HTMLTextAreaElement
      ? HTMLTextAreaElement.prototype
      : HTMLInputElement.prototype
  await act(async () => {
    Object.getOwnPropertyDescriptor(proto, 'value')?.set?.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
}
async function drop() {
  const input = host.querySelector('input[type="file"]') as HTMLInputElement
  const file = new File(['%PDF'], 'demande-groupe-montclar.pdf', { type: 'application/pdf' })
  Object.defineProperty(input, 'files', { value: [file], configurable: true })
  await act(async () => {
    input.dispatchEvent(new Event('change', { bubbles: true }))
  })
  await act(async () => {})
}
async function submit() {
  await act(async () => save().click())
  await act(async () => {})
}
const read = (over: Partial<RequestProposal> = {}): RequestProposal => ({
  action: 'change',
  grantId: 'g-paul',
  invitationId: null,
  name: null,
  email: null,
  jobTitle: null,
  external: null,
  role: 'team_admin',
  scope: { kind: 'client_group', id: G },
  endsOn: null,
  reason: 'Second administrateur pendant l’absence de Hugues Montclar.',
  signer: 'Hugues Montclar',
  signerTitle: 'administrateur de l’équipe',
  signedOn: '2026-11-10',
  page: 1,
  filled: 4,
  missing: [],
  ...over,
})

describe('BO-34 « Modifier un accès »', () => {
  it('opens on the right the row named, says it in « Avant, après », and the team’s admins', async () => {
    await open({ acces: 'g-paul' })
    expect(field('person').value).toBe('g:g-paul')
    expect(field('role').value).toBe('preparer')
    expect(text().includes('Paul Estève, préparateur du groupe, depuis le 20/10/2026')).toBe(true)
    expect(text().includes('prévenus : Hugues Montclar.')).toBe(true)
  })

  it('stops a widening without the written request, and says why (v226 state 2)', async () => {
    await open({ acces: 'g-paul' })
    await choose('role', 'team_admin')
    await type('reason', 'Second administrateur.')
    expect(text().includes('Cette modification élargit un droit.')).toBe(true)
    expect(save().getAttribute('aria-disabled')).toBe('true')
    expect(text().includes('Demande écrite requise.')).toBe(true)
    await submit()
    expect(actions.saveAccess).not.toHaveBeenCalled()
  })

  it('fills the fields from the request read, marks them, and files it with the change', async () => {
    actions.readRequest.mockResolvedValue(read())
    actions.saveAccess.mockResolvedValue(undefined)
    await open({ acces: 'g-nadege' })
    await drop()
    expect(text().includes('Lecture automatique : 4 champs remplis')).toBe(true)
    expect(
      text().includes('La demande est signée par Hugues Montclar, administrateur de l’équipe.'),
    ).toBe(true)
    expect(text().includes('Elle ne donne pas de fin d’accès.')).toBe(true)
    expect(field('person').value).toBe('g:g-paul')
    expect(field('role').value).toBe('team_admin')
    expect(text().includes('Lu dans la demande.')).toBe(true)
    expect(
      text().includes('la demande écrite de l’investisseur est jointe comme justificatif'),
    ).toBe(true)
    expect(save().getAttribute('aria-disabled')).toBe(null)
    await submit()
    expect(actions.saveAccess).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'change',
        grantId: 'g-paul',
        role: 'team_admin',
        scope: `client_group:${G}`,
        request: {
          key: 'requests/k1',
          mimeType: 'application/pdf',
          title: 'demande-groupe-montclar.pdf',
        },
      }),
    )
  })

  it('says a partial reading and what it left to type (v226 state 4)', async () => {
    actions.readRequest.mockResolvedValue(
      read({ role: null, scope: null, filled: 2, missing: ['role', 'scope'] }),
    )
    await open({ acces: 'g-paul' })
    await drop()
    expect(text().includes('Lecture automatique : 2 champs remplis sur 4.')).toBe(true)
    expect(text().includes('Le rôle et le périmètre ne sont pas dans la demande : à saisir.')).toBe(
      true,
    )
  })

  it('narrows without a request, needs the reason, and saves (v226 states 2, 3)', async () => {
    actions.saveAccess.mockResolvedValue(undefined)
    await open({ acces: 'g-paul' })
    await choose('role', 'viewer')
    expect(text().includes('Cette modification réduit un droit')).toBe(true)
    await submit()
    expect(text().includes('Saisissez le motif : il reste dans l’historique avec votre nom.')).toBe(
      true,
    )
    expect(actions.saveAccess).not.toHaveBeenCalled()
    await type('reason', 'Il ne prépare plus les souscriptions du groupe.')
    await submit()
    expect(actions.saveAccess).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'change', role: 'viewer', request: null }),
    )
  })

  it('puts the last administrator’s refusal under the role, with the name (v226 state 3)', async () => {
    actions.saveAccess.mockResolvedValue({ field: 'person', code: 'lastAdmin' })
    await open({ acces: 'g-hugues' })
    await choose('role', 'viewer')
    await type('reason', 'Il part.')
    await submit()
    const role = field('role').closest('.iv-field') as HTMLElement
    expect(
      role.textContent?.includes(
        'Hugues Montclar est le seul administrateur de l’équipe. Nommez d’abord un autre administrateur.',
      ),
    ).toBe(true)
  })

  it('offers « Signataire » only to a person whose powers on the entity are accepted', async () => {
    await open({ acces: 'g-paul' })
    await choose('scope', `holder:${SC}`)
    const options = [...(field('role') as HTMLSelectElement).options]
    expect(options.find((o) => o.value === 'signatory')?.disabled).toBe(true)
    expect(text().includes('Paul Estève n’en a pas')).toBe(true)
  })

  it('revokes an invitation with its reason alone, no request asked (v226 state 1)', async () => {
    actions.saveAccess.mockResolvedValue(undefined)
    await open({ invitation: 'i-ines', action: 'revoke' })
    expect(save().textContent).toBe('Révoquer l’invitation')
    expect(host.querySelector('input[type="file"]')).toBe(null)
    expect(text().includes('Aucun accès, dès l’enregistrement')).toBe(true)
    await type('reason', 'Invitation envoyée par erreur.')
    await submit()
    expect(actions.saveAccess).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'revoke', invitationId: 'i-ines', grantId: null }),
    )
  })

  it('invites again from a past row, prefilled, the request required (v226 state 1)', async () => {
    await open({ action: 'invite', depuis: 'r:g-old' })
    expect(field('name').value).toBe('Lucien Varo')
    expect(field('scope').value).toBe(`holder:${SC}`)
    expect(field('role').value).toBe('preparer')
    expect(text().includes('Ajouter un accès élargit un droit')).toBe(true)
    expect(save().getAttribute('aria-disabled')).toBe('true')
  })
})

describe('startOf', () => {
  it('opens an ended right with its end to type again (« Accorder de nouveau »)', () => {
    const start = startOf({ acces: 'g-thomas' }, montclar())
    expect(start.action).toBe('change')
    expect(start.person).toBe('g:g-thomas')
    expect(start.end).toBe('')
  })
  it('falls back on the first person, and on an invitation for an empty team', () => {
    expect(startOf({}, montclar()).person).toBe('g:g-hugues')
    expect(startOf({}, { ...montclar(), members: [] }).action).toBe('invite')
  })
})
