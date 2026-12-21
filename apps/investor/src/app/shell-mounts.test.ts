// Where the investor app mounts the mobile bridge (#375): every signed-in route group says so
// to the shell (its Face ID lock engages only then) and relays the phone, and the submissions ask
// for notifications.

import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')

describe('the bridge’s mounting points', () => {
  it.each([
    './(espace)/layout.tsx',
    './(parcours)/layout.tsx',
    './(fin)/layout.tsx',
    './(accueil)/bienvenue/page.tsx',
  ])('%s renders ShellSignedIn, relaying the phone to core (#391)', (path) => {
    expect(read(path).includes('<ShellSignedIn onDevice={relayDevice} />')).toBe(true)
  })

  it.each([
    './(fin)/souscrire/[id]/confirmation/page.tsx',
    './(parcours)/souscrire/[id]/dossier-envoye/page.tsx',
  ])('%s renders ShellAskPush', (path) => {
    expect(read(path).includes('<ShellAskPush />')).toBe(true)
  })

  it('asks on the home only for a file just sent (INV-48)', () => {
    expect(
      read('./(espace)/page.tsx').includes(
        "{home?.state === 'sent' && dossier === 'envoye' && <ShellAskPush />}",
      ),
    ).toBe(true)
  })
})
