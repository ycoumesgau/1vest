// Core sends a holder's type as its enum, `person` or `legal_entity` (`holder_type`): a portal
// that compared it with `organisation` never saw a company (#1245, PAR-21, PAR-25, PAR-26). An
// ownership graph's node is the only `organisation` the partner reads (its `kind`).
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const SRC = join(__dirname, '..')
const sources = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory()
      ? sources(join(dir, e.name))
      : /\.tsx?$/.test(e.name)
        ? [join(dir, e.name)]
        : [],
  )

/** A holder's type read from core, compared with or set to `organisation`. */
export const WRONG = /\b(type|holderType)\??\s*(===|!==|:)\s*'organisation'/

describe('a holder’s type, as core sends it', () => {
  it('is never compared with, nor faked as, « organisation »', () => {
    const found = sources(SRC)
      .filter((file) => !file.endsWith('holder-type.test.ts'))
      .flatMap((file) =>
        readFileSync(file, 'utf8')
          .split('\n')
          .map((line, i) => [file.slice(SRC.length + 1), i + 1, line] as const)
          .filter(([, , line]) => WRONG.test(line)),
      )
    expect(found.map(([file, line]) => `${file}:${line}`)).toEqual([])
  })

  it('catches the comparison and the fixture', () => {
    expect(
      [
        "holder.type === 'organisation'",
        "holderType: 'organisation',",
        "kind === 'organisation'",
      ].map((l) => WRONG.test(l)),
    ).toEqual([true, true, false])
  })
})
