import { database } from '../../../../../../api/context'
import {
  answer,
  documentStorage,
  route,
  storageUnavailable,
  str,
  strings,
} from '../../../../../../api/domain'
import { StorageUnavailable } from '../../../../../../domain/documents/storage'
import type { Answers } from '../../../../../../domain/suitability/appropriateness'
import { appropriatenessOf, takeTest } from '../../../../../../domain/suitability/service'

export const dynamic = 'force-dynamic'

/**
 * The test of a direct order as its screens read it (INV-46, INV-47): the questions to ask this
 * time, the attempts left, the order's latest attempt and the knowledge questions it missed.
 */
export const GET = route(async ({ params, writer }) =>
  answer(await appropriatenessOf(database(), writer(), params.id as string)),
)

const SINGLE = [
  'K1',
  'K2',
  'K3',
  'K4',
  'K5',
  'E2',
  'E3',
  'E4',
  'O1',
  'O2',
  'O3',
  'S1',
  'S2_taxonomy',
  'S2_sfdr',
] as const

/**
 * The investor's answers to the appropriateness test of a direct order (INV-46), as codes; an
 * ELTIF's adds its sustainability question (S1, S2 and its details, #35). An
 * ELTIF's result writes its suitability statement: without a bucket, that test answers 503.
 */
export const POST = route(
  async ({ body, params, writer }) => {
    const answers: Answers = {
      E1: strings(body, 'E1'),
      S2: strings(body, 'S2'),
      S2_pai: strings(body, 'S2_pai'),
    }
    for (const k of SINGLE) answers[k] = str(body, k)
    try {
      const id = params.id as string
      return answer(await takeTest(database(), writer(), id, answers, documentStorage()), 201)
    } catch (e) {
      if (e instanceof StorageUnavailable) return storageUnavailable()
      throw e
    }
  },
  { body: true },
)
