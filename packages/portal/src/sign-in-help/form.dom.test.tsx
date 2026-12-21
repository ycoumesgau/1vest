// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { SignInHelpForm, type SignInHelpTexts } from './form'

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

// « Écrire à 1vest » of « Aide à la connexion » (D0 v163, #1242).
const texts: SignInHelpTexts = {
  email: 'Votre adresse e-mail',
  message: 'Votre message',
  send: 'Envoyer le message',
  sent: 'Message envoyé.',
  errorEmail: 'Adresse invalide',
  errorMessage: 'Message vide',
  errorLong: 'Message trop long',
  cappedTitle: 'Limite du jour atteinte.',
  cappedBody: 'Trois messages par jour.',
  downTitle: 'Pas parti.',
  downBody: 'Réessayez.',
}
let sent: unknown[] = []
const answering = (body: unknown) =>
  vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
    sent.push(JSON.parse(String(init.body)))
    return new Response(JSON.stringify(body), { status: 200 })
  })
let root: Root | undefined
afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  document.body.innerHTML = ''
  vi.unstubAllGlobals()
  sent = []
})
const render = (node: React.ReactNode) => {
  const host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root?.render(node))
}
const field = (name: string) => {
  const label = [...document.querySelectorAll('label')].find((l) => l.textContent?.includes(name))
  return document.getElementById(label?.htmlFor ?? '') as HTMLInputElement
}
const type = (el: HTMLInputElement | HTMLTextAreaElement, text: string) =>
  act(() => {
    const proto = Object.getPrototypeOf(el)
    Object.getOwnPropertyDescriptor(proto, 'value')?.set?.call(el, text)
    el.dispatchEvent(new Event('input', { bubbles: true }))
  })
const button = () =>
  [...document.querySelectorAll('button')].find((b) => b.textContent === texts.send) ?? null
const shown = (text: string) => document.body.textContent?.includes(text) === true
const send = async () => {
  await act(async () => {
    button()?.click()
  })
  await act(async () => {})
}

describe('« Écrire à 1vest »', () => {
  it('prefills the address the sign-in gave, and says each empty field before any call', async () => {
    answering({ result: 'sent' })
    render(<SignInHelpForm email="c@exemple.fr" texts={texts} locale="fr" />)
    expect(field(texts.email).value).toBe('c@exemple.fr')
    type(field(texts.email), 'pas une adresse')
    await send()
    expect(shown(texts.errorEmail)).toBe(true)
    expect(shown(texts.errorMessage)).toBe(true)
    expect(document.activeElement === field(texts.email)).toBe(true)
    expect(sent).toHaveLength(0)
  })

  it('sends both fields, then « Message envoyé. » takes the form’s place and the focus', async () => {
    answering({ result: 'sent' })
    render(<SignInHelpForm texts={texts} locale="fr" />)
    type(field(texts.email), ' a@b.test ')
    type(field(texts.message), 'Je ne reçois rien.')
    await send()
    expect(sent).toEqual([{ email: 'a@b.test', message: 'Je ne reçois rien.' }])
    expect(button()).toBeNull()
    const done = document.querySelector('.iv-signhelp__done')
    expect(shown(texts.sent)).toBe(true)
    expect(document.activeElement === done).toBe(true)
  })

  it('says the day’s cap, and its button then sends nothing more', async () => {
    answering({ result: 'capped' })
    render(<SignInHelpForm email="a@b.test" texts={texts} locale="fr" />)
    type(field(texts.message), 'Bonjour')
    await send()
    expect(shown(texts.cappedTitle)).toBe(true)
    await send()
    expect(sent).toHaveLength(1)
  })

  it('shows core’s refused field, and keeps the text when the message did not leave', async () => {
    answering({ result: 'fields', fields: { message: 'too_long' } })
    render(<SignInHelpForm email="a@b.test" texts={texts} locale="fr" />)
    type(field(texts.message), 'Bonjour')
    await send()
    expect(shown(texts.errorLong)).toBe(true)
    answering({ result: 'down' })
    await send()
    expect(shown(texts.downTitle)).toBe(true)
    expect(field(texts.message).value).toBe('Bonjour')
  })
})
