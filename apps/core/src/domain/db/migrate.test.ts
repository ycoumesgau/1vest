import { describe, expect, it } from 'vitest'
import { historyProblems, migrationMode } from './migrate'

describe('migrationMode', () => {
  it('runs in the production build, and by hand with --local', () => {
    expect(migrationMode({ VERCEL_ENV: 'production' }, [])).toBe('run')
    expect(migrationMode({}, ['node', 'migrate.ts', '--local'])).toBe('run')
  })

  it('skips every other build: CI, a preview, a development build', () => {
    expect(migrationMode({}, [])).toBe('skip')
    expect(migrationMode({ CI: 'true' }, [])).toBe('skip')
    expect(migrationMode({ VERCEL_ENV: 'preview' }, [])).toBe('skip')
    expect(migrationMode({ VERCEL_ENV: 'development' }, [])).toBe('skip')
  })
})

describe('historyProblems', () => {
  const committed = [
    { hash: 'a', folderMillis: 1 },
    { hash: 'b', folderMillis: 2 },
    { hash: 'c', folderMillis: 3 },
  ]

  it('accepts a history that is a prefix of the journal', () => {
    expect(historyProblems(committed, [])).toEqual([])
    expect(historyProblems(committed, [{ hash: 'a', created_at: 1 }])).toEqual([])
    expect(
      historyProblems(
        committed,
        committed.map((file) => ({ hash: file.hash, created_at: String(file.folderMillis) })),
      ),
    ).toEqual([])
  })

  it('refuses an applied migration whose file changed since', () => {
    const applied = [
      { hash: 'a', created_at: 1 },
      { hash: 'edited', created_at: 2 },
    ]
    expect(historyProblems(committed, applied)).toEqual([
      'migration 1 was edited after it was applied',
    ])
  })

  it('refuses an applied migration recorded under another journal time', () => {
    const applied = [
      { hash: 'a', created_at: '1' },
      { hash: 'b', created_at: '7' },
    ]
    expect(historyProblems(committed, applied)).toEqual([
      'migration 1 was applied from another journal entry',
    ])
  })

  it('refuses a journal whose times do not strictly increase', () => {
    const late = [committed[0], { hash: 'x', folderMillis: 5 }, { hash: 'y', folderMillis: 4 }]
    expect(historyProblems(late as typeof committed, [])).toEqual([
      'migration 2 is not later than migration 1 in the journal',
    ])
    const same = [committed[0], { hash: 'x', folderMillis: 1 }]
    expect(historyProblems(same as typeof committed, []).length).toBe(1)
  })

  it('refuses a database that holds more migrations than the journal', () => {
    const applied = [...committed, { hash: 'd', folderMillis: 4 }].map((file) => ({
      hash: file.hash,
      created_at: file.folderMillis,
    }))
    expect(historyProblems(committed, applied)).toEqual(['4 migrations applied, only 3 committed'])
  })
})
