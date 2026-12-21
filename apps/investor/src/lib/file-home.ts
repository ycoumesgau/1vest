import type { Block, InvestorFile } from './core'
import { DOSSIER_STEPS, type StepSlug } from './journey'

/** The blocks that close each step of the file on its own (D1 v201 `Rail`, flow « dossier »). */
const STEP_BLOCKS: Partial<Record<StepSlug, string[]>> = {
  identite: ['identity'],
  coordonnees: ['contact'],
  situation: ['wealth_and_source_of_funds'],
  'residence-fiscale': ['tax_residence', 'pep_status'],
  banque: ['bank_details'],
}

/** What `core`'s read of the file adds to a block: the fields it still lacks. */
type Read = Omit<InvestorFile, 'blocks'> & { blocks: (Block & { missing?: string[] })[] }

export type FileHome =
  | { state: 'todo'; at: StepSlug; done: number; total: number }
  | { state: 'sent' }
  | null

/**
 * The home of a holder whose file is not yet approved (D1 v206 `AccueilDossierAFinir`,
 * `AccueilDossierEnvoye`). A draft is « à compléter »: a step is done once its blocks are written
 * whole (none lacks a field), « Avant de commencer » once any block is, the summary never while
 * the file is a draft; the holder picks up at the first step not done (`core` keeps no step).
 * Sent (`submitted`, `in_review`), the file waits on 1vest. Any other status keeps the home as
 * it is: a file approved, or one whose request or update the home already shows (an update sent
 * is `submitted` too, but its home is D1 v228 `AccueilRevue`).
 */
export function fileHome(file: Read | null): FileHome {
  if (!file) return null
  // An update of an approved file (S-E) is not a first file: the home keeps its own shape.
  if (file.update) return null
  if (file.status === 'submitted' || file.status === 'in_review') return { state: 'sent' }
  if (file.status !== 'draft') return null
  const whole = (kind: string) =>
    file.blocks.some((b) => b.kind === kind && (b.missing?.length ?? 0) === 0)
  const done = DOSSIER_STEPS.map((step) => {
    if (step === 'avant-de-commencer') return file.blocks.length > 0
    const kinds = STEP_BLOCKS[step]
    return kinds ? kinds.every(whole) : false
  })
  const at = DOSSIER_STEPS[done.indexOf(false)] ?? 'recapitulatif'
  return {
    state: 'todo',
    at,
    done: done.filter(Boolean).length,
    total: DOSSIER_STEPS.length,
  }
}

/**
 * The words under « Votre dossier est en cours de vérification » (D1 v206 `AccueilDossierEnvoye`):
 * never « rien à faire » above what she is expected to do, a subscription to complete (#709).
 */
export function sentBodyKey(
  expected: number,
  adviser: boolean,
  g: 'f' | 'm',
):
  | 'inv.home.file.sent.waiting'
  | `inv.home.file.sent.adviser.${'f' | 'm'}`
  | `inv.home.file.sent.body.${'f' | 'm'}` {
  if (expected > 0) return 'inv.home.file.sent.waiting'
  return adviser ? `inv.home.file.sent.adviser.${g}` : `inv.home.file.sent.body.${g}`
}
