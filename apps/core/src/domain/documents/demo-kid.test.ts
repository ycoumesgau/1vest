import { readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { dataDir, loadDemoKids } from '../seed/funds'
import { DEMO_KIDS, demoKidDocument, demoKidKey, demoKidPdf, withStandIns } from './demo-kid'
import { memoryStorage } from './storage'

/** `DEMO_KIDS_WRITE=1` writes the pin from what this code renders, then checks it as usual. */
if (process.env.DEMO_KIDS_WRITE === '1') {
  const file = path.join(dataDir, 'demo-kids.json')
  const before = JSON.parse(readFileSync(file, 'utf8')) as { source: string }
  const documents: Record<string, { sha256: string; sizeBytes: number; pageCount: number }> = {}
  for (const d of DEMO_KIDS) {
    const pdf = await demoKidPdf(d)
    documents[d.isin] = { sha256: pdf.sha256, sizeBytes: pdf.sizeBytes, pageCount: pdf.pageCount }
  }
  writeFileSync(file, `${JSON.stringify({ source: before.source, documents }, null, 2)}\n`)
}
const files = loadDemoKids().documents
const k = DEMO_KIDS[0]
const sha = files[k.isin]?.sha256 ?? ''
const key = demoKidKey(k.fund, k.isin, sha)

describe('the stand-in for an unpublished DIC (owner, 7 December 2026)', () => {
  it('renders, for every class, the bytes the seed hashed', async () => {
    for (const d of DEMO_KIDS) {
      const pdf = await demoKidPdf(d)
      expect(files[d.isin], d.isin).toEqual({
        sha256: pdf.sha256,
        sizeBytes: pdf.sizeBytes,
        pageCount: pdf.pageCount,
      })
    }
    expect(Object.keys(files).sort()).toEqual(DEMO_KIDS.map((d) => d.isin).sort())
  })

  it('keeps its page tree in the clear, where the portal counts the pages (`pagesOf`)', async () => {
    const text = Buffer.from((await demoKidPdf(k)).bytes).toString('latin1')
    // The investor portal's own reading (apps/investor/src/lib/pdf.ts): without it, its viewer
    // says « Le document ne s'affiche pas ».
    const counts = [...text.matchAll(/\/Type\s*\/Pages\b[^>]*?\/Count\s+(\d+)/g)].map((m) => m[1])
    expect(counts).toEqual(['1'])
  })

  it('says on its page that it is not the DIC, and holds no figure of the fund', () => {
    const doc = demoKidDocument(k)
    const words = JSON.stringify(doc.blocks)
    expect(doc.header.first).toContain('DIC non publié')
    expect(words.includes('Exemple de démonstration')).toBe(true)
    expect(words.includes('Ce document n’est pas le DIC du fonds')).toBe(true)
    expect(/\d+([,.]\d+)?\s?%|€/.test(words)).toBe(false)
  })

  it('is rendered into the bucket at its first read or signed URL, and left as it is after', async () => {
    const memory = memoryStorage()
    const store = withStandIns(memory)
    expect((await store.read(key))?.length).toBe(files[k.isin]?.sizeBytes)
    expect(memory.objects.has(key)).toBe(true)
    const kept = Buffer.from('kept')
    memory.objects.set(key, kept)
    expect(await store.read(key)).toBe(kept)
    const other = withStandIns(memoryStorage())
    await other.signedUrl(key, 300)
    expect((await other.read(key))?.length).toBe(files[k.isin]?.sizeBytes)
  })

  it('never writes under a digest its bytes do not match, nor under a key it does not know', async () => {
    const memory = memoryStorage()
    const store = withStandIns(memory)
    expect(await store.read(demoKidKey(k.fund, k.isin, '0'.repeat(64)))).toBe(null)
    expect(await store.read(demoKidKey(k.fund, 'FR0000000000', sha))).toBe(null)
    expect(await store.read(`generic/${k.fund}/${sha}.pdf`)).toBe(null)
    expect(memory.objects.size).toBe(0)
  })

  it('serves two first reads at once, and never overwrites an object', async () => {
    const memory = memoryStorage()
    const writes: boolean[] = []
    const watched = {
      ...memory,
      write: (key: string, bytes: Buffer, mime?: string, replace?: boolean) => {
        writes.push(Boolean(replace))
        return memory.write(key, bytes, mime, replace)
      },
    }
    const store = withStandIns(watched)
    const both = await Promise.all([store.read(key), store.read(key)])
    expect(both.map((b) => b?.length)).toEqual([files[k.isin]?.sizeBytes, files[k.isin]?.sizeBytes])
    expect(writes.length > 0 && writes.every((r) => r === false)).toBe(true)
  })
})
