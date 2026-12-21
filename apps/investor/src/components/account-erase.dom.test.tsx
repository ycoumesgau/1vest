// INV-103 « Supprimer mon compte » (#1105, D1 suite v39 and v42): the button and its dialog for
// an account of its own, the reason without a button otherwise, the failure kept in the dialog.

import { t } from '@1vest/i18n'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it } from 'vitest'
import { AccountErase, type EraseTexts } from './account-erase'

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const say = (key: Parameters<typeof t>[0]) => t(key, 'fr')
const TEXTS: EraseTexts = {
  title: say('inv.erase.title'),
  lead: say('inv.erase.lead'),
  button: say('inv.erase.button'),
  dialog: say('inv.erase.dialog'),
  erased: say('inv.erase.erased'),
  erasedLines: [say('inv.erase.erased.1'), say('inv.erase.erased.2'), say('inv.erase.erased.3')],
  keptLabel: say('inv.erase.kept.label'),
  kept: say('inv.erase.kept'),
  final: say('inv.erase.final'),
  cancel: say('inv.erase.cancel'),
  confirm: say('inv.erase.confirm'),
  ordersOne: say('inv.erase.orders.one'),
  ordersMany: say('inv.erase.orders.many'),
  orders: [],
  failedTitle: say('inv.erase.failed.title'),
  failed: say('inv.erase.failed'),
}

let root: Root | undefined
afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  document.body.innerHTML = ''
})

const mount = (node: React.ReactNode) => {
  const host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root?.render(node))
  return host
}
const button = (name: string) =>
  [...document.querySelectorAll('button')].find((b) => b.textContent?.trim() === name)

describe('« Supprimer mon compte »', () => {
  it('shows a demo profile its reason and no button: nothing ends in an error', () => {
    const host = mount(
      <AccountErase locale="fr" texts={{ ...TEXTS, reason: say('inv.erase.demo') }} />,
    )
    expect(host.textContent?.includes('il ne se supprime pas')).toBe(true)
    expect(button(TEXTS.button) === undefined).toBe(true)
  })

  it('gives a linked account the demo contact as a mail link', () => {
    const host = mount(
      <AccountErase
        locale="fr"
        texts={{
          ...TEXTS,
          reason: say('inv.erase.linked'),
          contact: 'demo@1vest.app',
          contactEnd: say('inv.erase.linked.end'),
        }}
      />,
    )
    expect(host.querySelector('a')?.getAttribute('href')).toBe('mailto:demo@1vest.app')
    expect(button(TEXTS.button) === undefined).toBe(true)
  })

  it('opens the dialog with the orders in progress, keeps it on a failure, goes on once erased', async () => {
    let calls = 0
    let succeed = false
    const assigned: string[] = []
    const realLocation = window.location
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: { ...realLocation, assign: (to: string) => assigned.push(to) },
    })
    mount(
      <AccountErase
        locale="fr"
        texts={{ ...TEXTS, orders: ['ligne une', 'ligne deux'] }}
        erasable
        erase={async () => {
          calls += 1
          return succeed ? { ok: true, next: '/connexion?supprime=1' } : { ok: false }
        }}
      />,
    )
    act(() => button(TEXTS.button)?.click())
    const dialog = document.querySelector('[role="alertdialog"]')
    expect(dialog?.textContent?.includes(TEXTS.ordersMany)).toBe(true)
    expect(dialog?.querySelectorAll('.inv-erase__orders li').length).toBe(2)
    await act(async () => button(TEXTS.confirm)?.click())
    expect(calls).toBe(1)
    expect(document.body.textContent?.includes(TEXTS.failedTitle)).toBe(true)
    expect(button(TEXTS.confirm) !== undefined).toBe(true)
    succeed = true
    await act(async () => button(TEXTS.confirm)?.click())
    expect(assigned).toEqual(['/connexion?supprime=1'])
    Object.defineProperty(window, 'location', { configurable: true, value: realLocation })
  })

  it('names a single order in progress without a list', () => {
    mount(
      <AccountErase
        locale="fr"
        texts={{ ...TEXTS, orders: ['seule'] }}
        erasable
        erase={async () => ({ ok: false })}
      />,
    )
    act(() => button(TEXTS.button)?.click())
    const dialog = document.querySelector('[role="alertdialog"]')
    expect(dialog?.textContent?.includes(TEXTS.ordersOne)).toBe(true)
    expect(dialog?.querySelector('.inv-erase__orders') === null).toBe(true)
  })
})
