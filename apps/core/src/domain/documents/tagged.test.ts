import {
  decodePDFRawStream,
  PDFArray,
  PDFBool,
  PDFDict,
  PDFDocument,
  PDFHexString,
  PDFName,
  PDFNumber,
  PDFRawStream,
  PDFString,
} from 'pdf-lib'
import { describe, expect, it } from 'vitest'
import { type Block, type PageDocument, renderPdf } from './pdf'
import { appendTagged, tagBefore } from './tagged'

/** RGAA 13.3 (#1046): a generated document is a tagged PDF, read in order by a screen reader. */
const doc = (blocks: Block[]): PageDocument => ({
  title: 'Test',
  language: 'fr',
  at: new Date('2026-11-26T09:00:00Z'),
  header: { first: 'Première page', next: 'Page suivante' },
  footer: ['Mention légale.', 'Démonstration.'],
  pageLabel: (n, total) => `Page ${n} sur ${total}`,
  blocks,
})
const line: Block = { kind: 'text', runs: [{ text: 'Une ligne.' }] }

/** The decoded content of each page. */
function contents(pdf: PDFDocument) {
  return pdf.getPages().map((page) => {
    const c = page.node.Contents()
    const streams = c instanceof PDFArray ? c.asArray().map((ref) => pdf.context.lookup(ref)) : [c]
    return streams
      .map((s) =>
        s instanceof PDFRawStream
          ? Buffer.from(decodePDFRawStream(s).decode()).toString('latin1')
          : '',
      )
      .join('\n')
  })
}

/** The text-showing operators of `content` drawn outside any marked sequence; and the balance. */
function unmarked(content: string) {
  let depth = 0
  let outside = 0
  for (const token of content.split(/\s+/)) {
    if (token === 'BDC' || token === 'BMC') depth += 1
    else if (token === 'EMC') depth -= 1
    else if ((token === 'Tj' || token === 'TJ') && depth === 0) outside += 1
  }
  return { outside, depth }
}

/** The structure tree: the document's language, and its elements' roles in reading order. */
function tree(pdf: PDFDocument) {
  const root = pdf.catalog.lookup(PDFName.of('StructTreeRoot'), PDFDict)
  const document = root.lookup(PDFName.of('K'), PDFDict)
  const kids = document.lookup(PDFName.of('K'), PDFArray)
  const roles = kids
    .asArray()
    .map((ref) => (pdf.context.lookup(ref) as PDFDict).get(PDFName.of('S'))?.toString())
  const nums = root
    .lookup(PDFName.of('ParentTree'), PDFDict)
    .lookup(PDFName.of('Nums'), PDFArray)
    .asArray()
  return {
    lang: document.lookup(PDFName.of('Lang'), PDFString).decodeText(),
    roles,
    keys: nums.filter((_, i) => i % 2 === 0).map((n) => (n as PDFNumber).asNumber()),
    next: root.lookup(PDFName.of('ParentTreeNextKey'), PDFNumber).asNumber(),
  }
}

describe('a generated document, tagged (RGAA 13.3)', () => {
  it('says it is tagged, in its language, its headings as headings, every text marked', async () => {
    const { bytes } = await renderPdf(
      doc([{ kind: 'heading', text: 'Titre' }, ...Array.from({ length: 80 }, () => line)]),
    )
    const pdf = await PDFDocument.load(bytes)
    const markInfo = pdf.catalog.lookup(PDFName.of('MarkInfo'), PDFDict)
    expect(markInfo.get(PDFName.of('Marked')) === PDFBool.True).toBe(true)
    const t = tree(pdf)
    expect(t.lang).toBe('fr-FR')
    expect(t.roles.includes('/H2')).toBe(true)
    expect(t.roles.filter((r) => r === '/P').length).toBeGreaterThan(80)
    // One parent-tree entry per page, by the page's own key.
    const pages = pdf.getPages()
    expect(pages.length).toBeGreaterThan(1)
    expect(pages.map((p) => p.node.get(PDFName.of('StructParents'))?.toString())).toEqual(
      t.keys.map(String),
    )
    expect(t.next).toBe(pages.length)
    // The heading owns its text: its sequence shows the text, with no element nested in it.
    const heading = /\/H2 <<\/MCID \d+>> BDC([\s\S]*?)EMC/.exec(contents(pdf)[0] ?? '')?.[1] ?? ''
    expect([/\bT[jJ]\b/.test(heading), /\bBDC\b/.test(heading)]).toEqual([true, false])
    // The running header and footer of the pages after the first are artifacts: read once.
    expect(t.roles.filter((r) => r === '/P').length).toBe(80 + 2)
    for (const content of contents(pdf)) {
      expect(unmarked(content)).toEqual({ outside: 0, depth: 0 })
      // The rules and the band are artifacts, not content.
      expect(content.includes('/Artifact BMC')).toBe(true)
    }
  })

  it('reads a cover put before the pages first, and keys it in the parent tree (a pack)', async () => {
    const { bytes } = await renderPdf(doc([{ kind: 'heading', text: 'Titre' }, line]))
    const pdf = await PDFDocument.load(bytes, { updateMetadata: false })
    const before = tree(pdf)
    const cover = pdf.insertPage(0)
    const tags = tagBefore(pdf)
    tags?.page(cover)
    cover.drawRectangle({ x: 0, y: 0, width: 10, height: 10 })
    cover.drawText('Couverture', { x: 50, y: 500 })
    tags?.finish()
    const after = await PDFDocument.load(await pdf.save())
    const t = tree(after)
    expect(t.roles).toEqual(['/P', ...before.roles])
    expect(t.keys).toEqual([...before.keys, before.next])
    expect(t.next).toBe(before.next + 1)
    expect(after.getPage(0).node.get(PDFName.of('StructParents'))?.toString()).toBe(
      String(before.next),
    )
    expect(unmarked(contents(after)[0] ?? '')).toEqual({ outside: 0, depth: 0 })
  })

  describe('appendTagged: an attached document keeps its structure (RGAA 13.3, #1046)', () => {
    const tagged = async (text: string, language: 'fr' | 'en' = 'fr') =>
      PDFDocument.load((await renderPdf({ ...doc([line]), language, title: text })).bytes)
    const key = (page: { node: PDFDict }) =>
      (page.node.get(PDFName.of('StructParents')) as PDFNumber | undefined)?.asNumber()

    it('moves two attachments in a row past the keys before them, each under the Document', async () => {
      const pack = await tagged('Pack')
      const before = tree(pack)
      const first = await tagged('Un', 'en')
      const second = await tagged('Deux')
      expect(appendTagged(pack, first)).toBe(first.getPageCount())
      expect(appendTagged(pack, second)).toBe(second.getPageCount())
      const after = await PDFDocument.load(await pack.save())
      const t = tree(after)
      const keys = after.getPages().map(key)
      const n = before.next
      expect(keys).toEqual([
        ...Array.from({ length: n }, (_, i) => i),
        ...Array.from({ length: first.getPageCount() + second.getPageCount() }, (_, i) => n + i),
      ])
      expect(t.keys).toEqual(keys)
      expect(t.next).toBe(n + first.getPageCount() + second.getPageCount())
      // The first attachment's elements keep its language, the pack's stays French.
      const root = after.catalog.lookup(PDFName.of('StructTreeRoot'), PDFDict)
      const kids = root.lookup(PDFName.of('K'), PDFDict).lookup(PDFName.of('K'), PDFArray)
      const langs = kids
        .asArray()
        .map((r) => (after.context.lookup(r) as PDFDict).lookupMaybe(PDFName.of('Lang'), PDFString))
        .map((l) => l?.decodeText() ?? null)
      expect(langs.includes('en-GB')).toBe(true)
      expect(t.lang).toBe('fr-FR')
    })

    it('moves an annotation’s key too, and merges the custom roles the pack does not name', async () => {
      const pack = await tagged('Pack')
      const source = await tagged('Source')
      const root = source.catalog.lookup(PDFName.of('StructTreeRoot'), PDFDict)
      root.set(PDFName.of('RoleMap'), source.context.obj({ Para: 'P' }))
      const annot = source.context.obj({ Type: 'Annot', Subtype: 'Link', StructParent: 7 })
      source.getPage(0).node.set(PDFName.of('Annots'), source.context.obj([annot]))
      const next = tree(pack).next
      appendTagged(pack, source)
      const roles = pack.catalog
        .lookup(PDFName.of('StructTreeRoot'), PDFDict)
        .lookup(PDFName.of('RoleMap'), PDFDict)
      expect(roles.get(PDFName.of('Para'))?.toString()).toBe('/P')
      const copied = pack
        .getPage(pack.getPageCount() - source.getPageCount())
        .node.lookup(PDFName.of('Annots'), PDFArray)
        .lookup(0, PDFDict)
      expect(copied.lookup(PDFName.of('StructParent'), PDFNumber).asNumber()).toBe(next + 7)
    })

    /**
     * A tagged PDF as other tools write it (an office suite, a manager's KID): the root's `K` an
     * array of elements with no `Document`, its parent tree split into `Kids`, an XObject with
     * its own key, a hex-string language.
     */
    const foreign = async (withDocument: boolean) => {
      const source = await PDFDocument.create()
      const [one, two] = [source.addPage(), source.addPage()]
      const ctx = source.context
      const rootRef = ctx.nextRef()
      const documentRef = ctx.nextRef()
      const parent = withDocument ? documentRef : rootRef
      const p1 = ctx.register(ctx.obj({ Type: 'StructElem', S: 'P', P: parent, Pg: one.ref, K: 0 }))
      const p2 = ctx.register(ctx.obj({ Type: 'StructElem', S: 'P', P: parent, Pg: two.ref, K: 0 }))
      const figure = ctx.register(
        ctx.obj({ Type: 'StructElem', S: 'Figure', P: parent, Pg: two.ref, K: 0 }),
      )
      one.node.set(PDFName.of('StructParents'), PDFNumber.of(0))
      two.node.set(PDFName.of('StructParents'), PDFNumber.of(1))
      const image = ctx.register(ctx.obj({ Type: 'XObject', Subtype: 'Form', StructParent: 2 }))
      // Drawn on both pages: its key moves once.
      one.node.set(PDFName.of('Resources'), ctx.obj({ XObject: { Im1: image } }))
      two.node.set(PDFName.of('Resources'), ctx.obj({ XObject: { Im1: image } }))
      if (withDocument) {
        // An MCID straight under its `Document`: it stays an element of its own.
        ctx.assign(
          documentRef,
          ctx.obj({ Type: 'StructElem', S: 'Document', P: rootRef, K: [p1, p2, figure, 3] }),
        )
        ctx.lookup(documentRef, PDFDict).set(PDFName.of('Lang'), PDFHexString.fromText('de-DE'))
      }
      ctx.assign(
        rootRef,
        ctx.obj({
          Type: 'StructTreeRoot',
          K: withDocument ? documentRef : [p1, p2, figure],
          ParentTree: {
            Kids: [
              ctx.register(ctx.obj({ Nums: [0, [p1]], Limits: [0, 0] })),
              ctx.register(ctx.obj({ Nums: [1, [p2], 2, figure], Limits: [1, 2] })),
            ],
          },
          ParentTreeNextKey: 3,
        }),
      )
      source.catalog.set(PDFName.of('StructTreeRoot'), rootRef)
      return source
    }

    it('attaches a document whose root holds its elements and whose parent tree is split', async () => {
      const pack = await tagged('Pack')
      const next = tree(pack).next
      expect(appendTagged(pack, await foreign(false))).toBe(2)
      const after = await PDFDocument.load(await pack.save())
      const root = after.catalog.lookup(PDFName.of('StructTreeRoot'), PDFDict)
      const documentRef = root.get(PDFName.of('K'))
      const kids = root.lookup(PDFName.of('K'), PDFDict).lookup(PDFName.of('K'), PDFArray)
      const added = kids
        .asArray()
        .slice(-3)
        .map((r) => after.context.lookup(r) as PDFDict)
      // Its elements hang under the pack's Document: no second root comes in.
      expect(added.map((e) => e.get(PDFName.of('S'))?.toString())).toEqual(['/P', '/P', '/Figure'])
      expect(added.every((e) => e.get(PDFName.of('P')) === documentRef)).toBe(true)
      const pages = after.getPages()
      expect(pages.slice(-2).map(key)).toEqual([next, next + 1])
      const form = pages[pages.length - 1]?.node
        .lookup(PDFName.of('Resources'), PDFDict)
        .lookup(PDFName.of('XObject'), PDFDict)
        .lookup(PDFName.of('Im1'), PDFDict)
      expect(form?.lookup(PDFName.of('StructParent'), PDFNumber).asNumber()).toBe(next + 2)
      // Every key of its split tree is in the pack's, past the pack's own.
      const t = tree(after)
      expect([next, next + 1, next + 2].every((k) => t.keys.includes(k))).toBe(true)
      expect(t.next).toBe(next + 3)
    })

    it('keeps a Document that holds marked content, with its hex-string language', async () => {
      const pack = await tagged('Pack')
      expect(appendTagged(pack, await foreign(true))).toBe(2)
      const after = await PDFDocument.load(await pack.save())
      const kids = after.catalog
        .lookup(PDFName.of('StructTreeRoot'), PDFDict)
        .lookup(PDFName.of('K'), PDFDict)
        .lookup(PDFName.of('K'), PDFArray)
      const last = after.context.lookup(kids.get(kids.size() - 1)) as PDFDict
      expect(last.get(PDFName.of('S'))?.toString()).toBe('/Document')
      expect(last.get(PDFName.of('Lang'))).toBeInstanceOf(PDFHexString)
    })

    it('copies an encrypted document’s pages with no structure: its strings would be unreadable', async () => {
      const pack = await tagged('Pack')
      const before = tree(pack)
      const source = await foreign(true)
      Object.defineProperty(source, 'isEncrypted', { value: true })
      expect(appendTagged(pack, source)).toBe(2)
      const after = tree(pack)
      expect(after.roles.length).toBe(before.roles.length)
      expect(after.next).toBe(before.next)
      expect(key(pack.getPage(pack.getPageCount() - 1))).toBe(undefined)
    })

    it('copies an untagged document’s pages as they are, with no key into the pack’s tree', async () => {
      const pack = await tagged('Pack')
      const before = tree(pack)
      const plain = await PDFDocument.create()
      plain.addPage()
      plain.getPage(0).node.set(PDFName.of('StructParents'), PDFNumber.of(0))
      const link = plain.context.obj({ Type: 'Annot', Subtype: 'Link', StructParent: 0 })
      plain.getPage(0).node.set(PDFName.of('Annots'), plain.context.obj([link]))
      expect(appendTagged(pack, plain)).toBe(1)
      const copied = pack.getPage(pack.getPageCount() - 1)
      expect(key(copied)).toBe(undefined)
      const annot = copied.node.lookup(PDFName.of('Annots'), PDFArray).lookup(0, PDFDict)
      expect(annot.has(PDFName.of('StructParent'))).toBe(false)
      expect(tree(pack).next).toBe(before.next)
    })
  })
})
