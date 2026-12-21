import { writeFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { dataDir, loadFundDocumentFiles, seedDocumentKey } from '../seed/funds'
import { withDemoStandIns } from './demo-store'
import { fundDocumentInputs, fundDocumentPages, fundDocumentPdf } from './fund-document'
import { memoryStorage } from './storage'

const inputs = fundDocumentInputs()

/** `FUND_DOCUMENTS_WRITE=1` writes the pin from what this code renders, then checks it as usual. */
if (process.env.FUND_DOCUMENTS_WRITE === '1') {
  const documents: Record<string, { sha256: string; sizeBytes: number; pageCount: number }> = {}
  for (const input of inputs) {
    const pdf = await fundDocumentPdf(input)
    documents[input.document.file] = {
      sha256: pdf.sha256,
      sizeBytes: pdf.sizeBytes,
      pageCount: pdf.pageCount,
    }
  }
  writeFileSync(
    path.join(dataDir, 'fund-documents.json'),
    `${JSON.stringify({ documents }, null, 2)}\n`,
  )
}
const files = loadFundDocumentFiles().documents
const report = inputs.find((i) => i.holdings && i.sectors)
const first = inputs[0]

describe('the models of the funds’ documents', () => {
  it('renders, for every document, the bytes the seed pinned, on the pages the seed gives', async () => {
    for (const input of inputs) {
      const pdf = await fundDocumentPdf(input)
      expect(files[input.document.file], input.document.file).toEqual({
        sha256: pdf.sha256,
        sizeBytes: pdf.sizeBytes,
        pageCount: input.document.pageCount,
      })
    }
    expect(Object.keys(files).sort()).toEqual(inputs.map((i) => i.document.file).sort())
  }, 120_000)

  it('says on its first page that it is a model, and names no figure but what the platform cites', () => {
    if (!first) throw new Error('no document')
    const doc = fundDocumentPages(first)
    const words = JSON.stringify(doc.blocks)
    expect(doc.watermark).toBe('MODÈLE')
    expect(words.includes('Ce document est un modèle')).toBe(true)
    expect(words.includes('Exemple de démonstration')).toBe(true)
    expect(/\d+([,.]\d+)?\s?%|€/.test(words)).toBe(false)
  })

  it('prints, on the page the platform cites, the lines and the sectors cited there', () => {
    if (!report?.holdings || !report.sectors) throw new Error('no report with a table')
    const words = JSON.stringify(fundDocumentPages(report).blocks)
    for (const line of report.holdings.holdings) expect(words.includes(line.name)).toBe(true)
    for (const s of report.sectors.items) expect(words.includes(s.fr)).toBe(true)
  })

  it('is rendered into the bucket at its first read, under the key its digest names only', async () => {
    if (!first) throw new Error('no document')
    const file = first.document.file
    const pin = files[file]
    if (!pin) throw new Error('no pin')
    const memory = memoryStorage()
    const store = withDemoStandIns(memory)
    const key = seedDocumentKey(file, pin.sha256)
    expect((await store.read(key))?.length).toBe(pin.sizeBytes)
    expect(memory.objects.has(key)).toBe(true)
    expect(await store.read(seedDocumentKey(file, '0'.repeat(64)))).toBe(null)
    expect(await store.read(seedDocumentKey('no-fund/no-file.pdf', pin.sha256))).toBe(null)
    expect(memory.objects.size).toBe(1)
  })
})
