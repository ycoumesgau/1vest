import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { catalogues } from './generated/texts'
import { ANDROID, dateAndTime, onPlatform, phoneLocale, say } from './texts'

describe('the native texts', () => {
  it('holds every key in French and in English', () => {
    expect(Object.keys(catalogues.en).sort()).toEqual(Object.keys(catalogues.fr).sort())
    for (const value of [...Object.values(catalogues.fr), ...Object.values(catalogues.en)])
      expect(value.trim().length > 0).toBe(true)
  })

  it('fills the placeholders', () => {
    expect(say('mob.offline.at', { date: '25/11/2026', time: '09:57' }, 'fr')).toBe(
      'Le 25/11/2026 à 09:57',
    )
    expect(say('mob.scan.status.page', { n: 1, total: 3 }, 'en')).toBe('Page 1 of 3')
  })

  it('reads the phone’s language, French unless English', () => {
    expect(phoneLocale('en-GB')).toBe('en')
    expect(phoneLocale('fr-FR')).toBe('fr')
    expect(phoneLocale('de-DE')).toBe('fr')
    expect(phoneLocale(undefined)).toBe('fr')
  })

  it('writes the date and time of the last data', () => {
    const at = new Date(2026, 10, 25, 9, 57)
    expect(dateAndTime(at, 'fr')).toEqual({ date: '25/11/2026', time: '09:57' })
  })

  it('never says Face ID on Android, and changes nothing on the iPhone', () => {
    const keys = Object.keys(catalogues.fr) as (keyof typeof catalogues.fr)[]
    const shown = keys.filter(
      // The iPhone's Face ID usage string only, which Android never shows.
      (k) => !k.startsWith('mob.android.') && k !== 'mob.system.faceid_usage',
    )
    for (const k of shown) {
      expect(onPlatform(k, 'ios')).toBe(k)
      for (const at of ['fr', 'en'] as const)
        expect(say(onPlatform(k, 'android'), {}, at).includes('Face ID')).toBe(false)
    }
  })

  it('shows each of those texts through the platform, wherever the shell says it', () => {
    const at = (dir: string) =>
      readdirSync(join(__dirname, dir))
        .filter((f) => /\.tsx?$/.test(f) && !f.includes('.test.'))
        .map((f) => join(__dirname, dir, f))
    const files = [join(__dirname, '../App.tsx'), ...at('screens'), ...at('native')]
    const mapped = Object.keys(ANDROID)
    const bare: string[] = []
    for (const file of files) {
      const source = readFileSync(file, 'utf8')
      for (const call of source.matchAll(/\bsay\(\s*([^)]{0,80})/g)) {
        const argument = call[1] ?? ''
        // Through the platform, and the phone's own: never a platform written by hand. The
        // capture stops at the first `)`, so it ends at `Platform.OS`.
        if (argument.startsWith('onPlatform(')) {
          if (!/,\s*Platform\.OS\s*$/.test(argument)) bare.push(`${file}: say(${argument}`)
          continue
        }
        // A key Android words differently, a lock screen's key, or a prompt passed along.
        if (
          mapped.some((key) => argument.includes(`'${key}'`)) ||
          argument.startsWith('`ui.applock.') ||
          /^prompt\b/.test(argument)
        )
          bare.push(`${file}: say(${argument}`)
      }
    }
    expect(bare).toEqual([])
  })
})
