// INV-105 « Aide et contact » as a page (happy-dom), on D1 v281 (#803 point 9): an account born
// of the sign-up keeps its request in the platform, so the page never says it reaches 1vest
// (the trial lead, no « lui est transmise », no demonstration caption); any other account, and
// an answer core could not give, keep the forwarded texts.

import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { texts } from '@/lib/text'

vi.mock('react', async (load) => ({ ...(await load<object>()), cache: (f: unknown) => f }))
const read = vi.hoisted(() => ({
  channel: null as null | { forwarded: boolean },
  options: [] as { id: string; name: string; group?: boolean }[],
  contact: null as null | { name: string; email: string; phone: string | null },
}))
vi.mock('@/lib/core', () => ({
  holderId: async () => 'h-1',
  api: {
    contactChannel: async () => read.channel,
    holder: async () => null,
  },
}))
vi.mock('./on-behalf', () => ({
  onBehalfOf: async () => ({ options: read.options, contact: read.contact }),
}))
vi.mock('./actions', () => ({ prepareAttachment: vi.fn(), sendRequest: vi.fn() }))
vi.mock('@/lib/text', async (load) => {
  const real = await load<typeof import('@/lib/text')>()
  return { ...real, sayer: async () => real.texts('fr') }
})
vi.mock('@/components/calendar-contact', () => ({ CalendarContact: () => null }))
vi.mock('./lexicon-button', () => ({ LexiconButton: () => null }))

const { default: HelpPage } = await import('./page')

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

let root: Root | undefined
afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  document.body.innerHTML = ''
  read.channel = null
  read.options = []
  read.contact = null
})

const x = texts('fr')

async function page(query: Record<string, string> = {}): Promise<string> {
  const tree = (await HelpPage({ searchParams: Promise.resolve(query) })) as ReactNode
  const host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root?.render(tree))
  return host.textContent ?? ''
}

const team = () => {
  read.options = [{ id: 'g-1', name: 'Groupe Montclar', group: true }]
  read.contact = { name: 'Inès Varenne', email: 'ines.varenne@example.test', phone: null }
}

describe('INV-105 page, who the request reaches (D1 v281, #803 point 9)', () => {
  it('an account born of the sign-up: the trial lead, no demonstration caption', async () => {
    read.channel = { forwarded: false }
    const text = await page()
    expect(text.includes(x.say('inv.help.write.lead.trial'))).toBe(true)
    expect(text.includes(x.say('inv.help.write.lead'))).toBe(false)
    expect(text.includes(x.say('inv.help.demo'))).toBe(false)
  })

  it('an account the platform made: the lead that reaches 1vest, and the caption', async () => {
    read.channel = { forwarded: true }
    const text = await page()
    expect(text.includes(x.say('inv.help.write.lead'))).toBe(true)
    expect(text.includes(x.say('inv.help.write.lead.trial'))).toBe(false)
    expect(text.includes(x.say('inv.help.demo'))).toBe(true)
  })

  it('no answer from core: the common case, the forwarded texts', async () => {
    read.channel = null
    const text = await page()
    expect(text.includes(x.say('inv.help.write.lead'))).toBe(true)
    expect(text.includes(x.say('inv.help.demo'))).toBe(true)
  })

  it('a team: « lui est transmise » beside its contact only when the request reaches 1vest', async () => {
    team()
    read.channel = { forwarded: true }
    expect((await page()).includes(x.say('inv.help.contact.forwarded'))).toBe(true)
    act(() => root?.unmount())
    document.body.innerHTML = ''
    team()
    read.channel = { forwarded: false }
    expect((await page()).includes(x.say('inv.help.contact.forwarded'))).toBe(false)
  })
})

describe('INV-105 page, the subject chosen on arrival (D1 suite v11 `DossierEnRevue`, #938)', () => {
  const checked = () =>
    [...document.querySelectorAll<HTMLInputElement>('input[name="sujet"]')]
      .filter((i) => i.checked)
      .map((i) => i.closest('label')?.textContent ?? '')

  it('« Écrire à 1vest » from INV-101: « Mon dossier » is chosen', async () => {
    await page({ sujet: 'investor_file' })
    expect(checked()).toEqual([x.say('inv.help.subject.investor_file')])
  })

  it('a subject the form does not list, or none: nothing is chosen', async () => {
    await page({ sujet: 'team_rights' })
    expect(checked()).toEqual([])
    act(() => root?.unmount())
    document.body.innerHTML = ''
    await page()
    expect(checked()).toEqual([])
  })

  it('takes only a subject of the form, so none is sent that she did not see', async () => {
    const { subjectOf } = await import('./texts')
    expect(subjectOf('investor_file', false)).toBe('investor_file')
    expect(subjectOf('team_rights', false)).toBe(undefined)
    expect(subjectOf('team_rights', true)).toBe('team_rights')
    expect(subjectOf('investor_file', true)).toBe('entity_file')
    expect(subjectOf('entity_file', false)).toBe(undefined)
    expect(subjectOf(['investor_file'], false)).toBe(undefined)
  })

  it('a team: its file is an entity’s, chosen in its own subjects (D1 suite v12)', async () => {
    team()
    await page({ sujet: 'investor_file' })
    expect(checked()).toEqual([x.say('inv.help.subject.entity_file')])
  })
})
