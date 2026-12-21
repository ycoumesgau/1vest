import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { describe, expect, it } from 'vitest'
import { root } from './helpers'

/**
 * Domain API ADR, "Answers": a write answers with the object as the session reads it. The
 * services of a subscription, an investor file, a requirement and a document return the row
 * they changed, which holds fields a read hides from an audience (auth ADR): a route never
 * answers with that row as it is, it passes it through `shown` with the redaction of the read.
 * The behaviour is held by `apps/core/src/api/answers.db.test.ts` on the routes it calls; this
 * test holds the others and those written after it, in the one form it reads: a writer
 * awaited inside `answer(`. A row answered through a variable is held by review.
 */
const routes = join(root, 'apps/core/src/app/v1')
const sources = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const full = join(dir, name)
    if (statSync(full).isDirectory()) return sources(full)
    return name === 'route.ts' ? [full] : []
  })

/** The modules whose writers return a row with fields a read hides. */
const ROW_WRITERS =
  /import\s*\{([^}]*)\}\s*from\s*['"][./]*domain\/(?:subscriptions\/service|files\/service|files\/reviews|files\/requirements|documents\/service)['"]/
/**
 * Not the row of a subscription, a file, a requirement or a document: a read that redacts its
 * own lines, a delete or a publication that answers an id, the counts of the daily run, a screening hit, which
 * only compliance decides and reads, the address of an upload or a download, and the default
 * due date of a request.
 */
const NOT_A_ROW = [
  'listOrderRequirements',
  'deleteDraft',
  'runFileSchedule',
  'decideHit',
  'prepareUpload',
  'downloadUrl',
  'deleteDocument',
  'publishReceived',
  'requestDueDefault',
]

/** The writers of a route's text that are answered as they are. */
const answeredRaw = (text: string): string[] => {
  const names = [...text.matchAll(new RegExp(ROW_WRITERS, 'g'))]
    .flatMap((m) => (m[1] ?? '').split(','))
    .map((n) => n.trim())
    .filter((n) => n && !n.startsWith('type ') && !NOT_A_ROW.includes(n))
  return names.filter((name) => new RegExp(`\\banswer\\(\\s*await\\s+${name}\\(`).test(text))
}

describe('a write answers with the object as the session reads it', () => {
  it('finds the routes that write a subscription, a file, a requirement or a document', () => {
    const writing = sources(routes).filter((f) => ROW_WRITERS.test(readFileSync(f, 'utf8')))
    expect(writing.length).toBeGreaterThan(5)
  })

  it('never answers with the row a service returned', () => {
    const raw = sources(routes).flatMap((f) =>
      answeredRaw(readFileSync(f, 'utf8')).map((name) => `${relative(root, f)}: ${name}`),
    )
    expect(raw).toEqual([])
  })

  it('catches a route that answers with the row', () => {
    const raw = [
      "import { answer, route } from '../../../../../../api/domain'",
      "import { openKid } from '../../../../../../domain/subscriptions/service'",
      'export const POST = route(async ({ params, writer }) =>',
      "  answer(await openKid(database(), writer(), params.id as string, '')),",
      ')',
    ].join('\n')
    expect(answeredRaw(raw)).toEqual(['openKid'])
    const redacted = raw.replace('answer(await openKid(', 'answer(shown(await openKid(')
    expect(answeredRaw(redacted)).toEqual([])
    const read = raw.replaceAll('openKid', 'listOrderRequirements')
    expect(answeredRaw(read)).toEqual([])
  })
})
