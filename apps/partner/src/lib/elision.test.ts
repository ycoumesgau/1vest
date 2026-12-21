// The client's name after « de » in the adviser's journeys (#577): « Dossier d’Étienne
// Rouvière », never « Dossier de Étienne ».
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { type MessageKey, ofFirmKey, t } from '@1vest/i18n'
import { ofName } from '@1vest/ui'
import { describe, expect, it } from 'vitest'
import { say } from './format'

const KEYS: MessageKey[] = [
  'partner.file.rail',
  'partner.file.behalf.title',
  'partner.journey.title',
  'partner.journey.file.draft',
  'partner.fill.rail',
  'partner.change.locked',
]

describe('a name after « de »', () => {
  it('elides before a vowel and keeps « de » before a consonant, in every key that names her', () => {
    for (const key of KEYS) {
      const of = (name: string) => say(key, 'fr', { name, of: ofName(name, 'fr') })
      expect([key, of('Étienne Rouvière').includes('d’Étienne Rouvière')]).toEqual([key, true])
      expect([key, of('Étienne Rouvière').includes('de Étienne')]).toEqual([key, false])
      expect([key, of('Lise Marvand').includes('de Lise Marvand')]).toEqual([key, true])
      expect([key, of('Lise Marvand').includes('{{')]).toEqual([key, false])
      expect([
        key,
        say(key, 'en', { name: 'Lise', of: ofName('Lise', 'en') }).includes('{{'),
      ]).toEqual([key, false])
      expect([
        key,
        say(key, 'en', { name: 'Lise', of: ofName('Lise', 'en') }).includes('Lise'),
      ]).toEqual([key, true])
    }
  })

  it('says the firm of the invitation « d’Hélianthe Patrimoine » (E2, INV-03)', () => {
    const lead = (firm: string) =>
      say('inv.invite.lead', 'fr', {
        adviser: 'Julien Abadie',
        ofFirm: say(ofFirmKey(firm), 'fr', { firm }),
      })
    expect(lead('Hélianthe Patrimoine')).toContain('Julien Abadie, d’Hélianthe Patrimoine, vous')
    expect(lead('Cabinet Lormel Conseil')).toContain(', du Cabinet Lormel Conseil, vous')
  })
})

/** Every source file of an app, by its path. */
function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const path = join(dir, entry)
    if (statSync(path).isDirectory()) return entry === 'node_modules' ? [] : sources(path)
    return /\.tsx?$/.test(entry) && !/\.test\.tsx?$/.test(entry) ? [path] : []
  })
}

/** The object literal passed after `'key'` in a call, braces balanced. */
function valuesAfter(text: string, at: number) {
  const open = text.indexOf('{', at)
  let depth = 0
  for (let i = open; i < text.length; i += 1) {
    if (text[i] === '{') depth += 1
    if (text[i] === '}') depth -= 1
    if (depth === 0) return text.slice(open, i + 1)
  }
  return ''
}

describe('the pages that say these keys', () => {
  it('pass every value their French and English texts name, so no « {{of}} » is shown', () => {
    const root = join(__dirname, '..', '..', '..')
    const files = [
      ...sources(join(root, 'partner', 'src')),
      ...sources(join(root, 'investor', 'src')),
    ]
    const missing: string[] = []
    let calls = 0
    for (const key of [...KEYS, 'inv.invite.lead' as MessageKey]) {
      const needed = new Set(
        [t(key, 'fr'), t(key, 'en')].flatMap((text) =>
          [...String(text).matchAll(/{{(\w+)}}/g)].map((m) => m[1] as string),
        ),
      )
      for (const file of files) {
        const text = readFileSync(file, 'utf8')
        for (const found of text.matchAll(
          new RegExp(`say\\(\\s*'${key.replace(/\./g, '\\.')}'`, 'g'),
        )) {
          calls += 1
          const values = valuesAfter(text, (found.index ?? 0) + found[0].length)
          for (const name of needed) {
            if (!new RegExp(`\\b${name}\\b`).test(values)) missing.push(`${file}: ${key} ${name}`)
          }
        }
      }
    }
    expect(calls > 10).toBe(true)
    expect(missing).toEqual([])
  })
})
