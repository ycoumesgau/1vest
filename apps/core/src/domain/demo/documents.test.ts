import { describe, expect, it, vi } from 'vitest'
import { renderPdf } from '../documents/pdf'
import {
  CHECKPOINT_DOCUMENT_KEYS,
  type CheckpointDocumentKey,
  checkpointPaper,
  checkpointPdf,
  J7_DOCUMENT_KEYS,
} from './documents'

/**
 * The papers of BO-94's checkpoints (issue #28): invented, marked, the same bytes at every
 * restore, and agreeing with what the checkpoints' rows say they hold.
 */
vi.mock('../documents/pdf', async (original) => {
  const pdf = await original<typeof import('../documents/pdf')>()
  return { ...pdf, renderPdf: vi.fn(pdf.renderPdf) }
})

const ISSUED = new Date('2026-11-17T09:00:00Z')
const PAPERS = [...CHECKPOINT_DOCUMENT_KEYS, ...J7_DOCUMENT_KEYS]
const words = (key: CheckpointDocumentKey) => JSON.stringify(checkpointPaper(key, ISSUED).blocks)

describe('a checkpoint’s paper', () => {
  it('opens with « Exemple de démonstration », bears no house logo, and renders the same bytes twice', async () => {
    for (const key of PAPERS) {
      const paper = checkpointPaper(key, ISSUED)
      // Rendered again a day later: nothing of the clock enters the file.
      const a = await renderPdf(paper)
      vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 86_400_000 })
      const b = await renderPdf(checkpointPaper(key, ISSUED)).finally(() => vi.useRealTimers())
      expect([
        key,
        paper.blocks[0],
        paper.logo,
        Buffer.from(a.bytes).equals(Buffer.from(b.bytes)),
        a.pages >= 1,
      ]).toEqual([key, { kind: 'tag', text: 'Exemple de démonstration' }, false, true, true])
    }
  })

  it('gives, in the SC’s statutes, Bastien Montclar’s 40 % on page 4, where the reading points', async () => {
    const key = 'demo/checkpoints/montclar-statuts-sc.pdf'
    const paper = checkpointPaper(key, ISSUED)
    const pdf = await checkpointPdf(key, ISSUED)
    const at = paper.blocks.findIndex(
      (b) => b.kind === 'table' && JSON.stringify(b).includes('Bastien MONTCLAR'),
    )
    expect([at > 0, pdf.placement[at], pdf.pageCount]).toEqual([true, 4, 5])
  })

  it('agrees with the rows: the SAS’s two signatories, its officers and owners', () => {
    const checks = [
      words('demo/checkpoints/montclar-statuts-sas.pdf').includes(
        'Article 14 – Engagement de la société',
      ) &&
        words('demo/checkpoints/montclar-statuts-sas.pdf').includes('signature conjointe de deux'),
      /"Président".*"M\. Hugues MONTCLAR".*"Directeur général".*"Mme Aurélie MONTCLAR"/.test(
        words('demo/checkpoints/montclar-kbis.pdf'),
      ),
      words('demo/checkpoints/montclar-pv-nomination.pdf').includes(
        'Mme Aurélie MONTCLAR directrice générale',
      ),
      /SC Montclar Patrimoine.*80 %.*Hugues MONTCLAR.*20 %/.test(
        words('demo/checkpoints/montclar-table-de-capitalisation.pdf'),
      ),
      words('demo/checkpoints/client-1-suitability-report.pdf').includes('Camille VASSEUR'),
    ]
    expect(checks).toEqual([true, true, true, true, true])
  })

  it('is dated from the day its row was filed, not a fixed day', () => {
    const later = new Date(ISSUED.getTime() + 30 * 86_400_000)
    const dated = [
      words('demo/checkpoints/client-1-suitability-report.pdf').includes('17 novembre 2026'),
      words('demo/checkpoints/montclar-kbis.pdf').includes('À jour au 15 novembre 2026'),
      words('demo/checkpoints/montclar-pv-nomination.pdf').includes('Du 18 octobre 2026'),
      words('demo/checkpoints/montclar-statuts-sas.pdf').includes('Mis à jour le 18 octobre 2026'),
      JSON.stringify(checkpointPaper('demo/checkpoints/montclar-kbis.pdf', later).blocks).includes(
        'À jour au 15 décembre 2026',
      ),
    ]
    expect(dated).toEqual([true, true, true, true, true])
  })

  it('renders the same bytes all day, and renders again after a failed render', async () => {
    const key = 'demo/checkpoints/montclar-kbis.pdf'
    const morning = new Date('2026-10-02T06:30:00Z')
    const evening = new Date('2026-10-02T20:45:00Z')
    vi.mocked(renderPdf).mockRejectedValueOnce(new Error('render failed'))
    const failed = await checkpointPdf(key, morning).then(
      () => 'rendered',
      (e: Error) => e.message,
    )
    const [a, b] = [await checkpointPdf(key, morning), await checkpointPdf(key, evening)]
    expect([failed, a.sha256 === b.sha256]).toEqual(['render failed', true])
  })

  it('names no registration number but a visibly fictitious one', () => {
    for (const key of PAPERS) {
      const numbers = words(key).match(/\b\d{3} \d{3} \d{3}\b/g) ?? []
      expect([key, numbers.every((n) => n.startsWith('999 '))]).toEqual([key, true])
    }
  })
})
