// Android's wording (owner, 2026-12-01, #375, #474): a Face ID text of the investor portal is
// shown only through `onBiometric` (`lib/biometric.ts`, tested), never as a bare key, so a page
// cannot show Face ID on Android or Android's words on the iPhone.
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { FACE_ID_KEYS } from '../lib/biometric'

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) return files(path)
    return /\.tsx?$/.test(name) && !name.includes('.test.') ? [path] : []
  })
}

describe('the investor portal on Android', () => {
  it('shows each Face ID text through onBiometric, never as a bare key', () => {
    const bare: string[] = []
    for (const file of files(join(__dirname, '..'))) {
      if (file.endsWith(join('lib', 'biometric.ts'))) continue
      // Comments aside: a key named in a comment shows nothing.
      const source = readFileSync(file, 'utf8').replace(/\/\/.*$|\/\*[\s\S]*?\*\//gm, '')
      for (const key of FACE_ID_KEYS)
        for (const quoted of [`'${key}'`, `'${key}.android'`]) {
          const all = source.split(quoted).length - 1
          const through =
            source.split(`onBiometric(${quoted}`).length -
            1 +
            source.split(`onEachBiometric(${quoted}`).length -
            1
          if (all !== through) bare.push(`${file}: ${quoted}`)
        }
    }
    expect(bare).toEqual([])
  })

  it('passes the phone’s platform to onBiometric, never a platform written by hand', () => {
    const fixed: string[] = []
    for (const file of files(join(__dirname, '..'))) {
      if (file.endsWith(join('lib', 'biometric.ts'))) continue
      const source = readFileSync(file, 'utf8')
      for (const call of source.matchAll(/onBiometric\(\s*'[^']+'\s*,\s*['"`]/g))
        fixed.push(`${file}: ${call[0]}`)
    }
    expect(fixed).toEqual([])
  })
})
