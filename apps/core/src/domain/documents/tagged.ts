import {
  PDFOperatorNames as Ops,
  PDFArray,
  PDFBool,
  PDFDict,
  type PDFDocument,
  PDFHexString,
  PDFName,
  PDFNumber,
  type PDFObject,
  PDFObjectCopier,
  PDFOperator,
  PDFPage,
  type PDFPageLeaf,
  PDFRef,
  PDFString,
} from 'pdf-lib'

/**
 * A tagged PDF (RGAA 13.3, #1046; PDF 1.7 section 14.8): what the demonstration writes is read
 * in order by a screen reader, its headings as headings, its decorations left aside. Every text
 * drawn is marked content of one structure element (`P` unless the drawing names another role);
 * every other drawing (rules, boxes, shapes, the watermark) is an artifact. The catalog says the
 * document is tagged (`MarkInfo`), and the structure tree is its reading order: the order the
 * texts are drawn in.
 *
 * pdf-lib writes no structure: this adds it around the page's own drawing calls, which keep their
 * arguments, so a document drawn before tagging is drawn the same way.
 */
export type Role = 'H1' | 'H2' | 'H3' | 'P' | 'Lbl' | 'Caption'

type PageState = {
  ref: PDFRef
  /** The page's index in the parent tree (`StructParents`). */
  key: number
  /** By MCID: the structure element of each marked sequence of the page. */
  elements: PDFRef[]
  /** Inside a marked sequence (a text block, or an artifact): nested drawings add no mark. */
  depth: number
  /** Opens a marked sequence of a new structure element of `role`; `close` ends it. */
  open: (role: Role) => void
  close: () => void
}

const states = new WeakMap<PDFPage, PageState>()

const GRAPHICS = [
  'drawLine',
  'drawRectangle',
  'drawSvgPath',
  'drawCircle',
  'drawEllipse',
  'drawSquare',
  'drawImage',
] as const

export type Tagging = {
  /** Draws on `page` with every drawing marked (a page added by the document is marked already). */
  page: (page: PDFPage) => PDFPage
  /** Writes the structure tree in the catalog; once, after the last page is drawn. */
  finish: () => void
}

type Tree = {
  /** The `Document` structure element, parent of every element written. */
  documentRef: PDFRef
  kids: PDFArray
  /** The first `StructParents` key free. */
  firstKey: number
  /** Where in `kids` the elements go: at the end, or from an index on (pages put before). */
  insertAt: number | null
}

/** Marks pages against `tree`; the page states, for the parent tree. */
function tagger(pdf: PDFDocument, tree: Tree) {
  const context = pdf.context
  const pages: PageState[] = []
  let insertAt = tree.insertAt

  const element = (page: PDFPage, state: PageState, role: Role) => {
    const mcid = state.elements.length
    const ref = context.register(
      context.obj({ Type: 'StructElem', S: role, P: tree.documentRef, Pg: state.ref, K: mcid }),
    )
    state.elements.push(ref)
    if (insertAt === null) tree.kids.push(ref)
    else tree.kids.insert(insertAt++, ref)
    page.pushOperators(
      PDFOperator.of(Ops.BeginMarkedContentSequence, [
        PDFName.of(role),
        // An inline property list: pdf-lib writes a string argument as it is.
        `<</MCID ${mcid}>>`,
      ]),
    )
  }
  const end = (page: PDFPage) => page.pushOperators(PDFOperator.of(Ops.EndMarkedContent))

  const mark = (page: PDFPage): PDFPage => {
    if (states.has(page)) return page
    const state: PageState = {
      ref: page.ref,
      key: tree.firstKey + pages.length,
      elements: [],
      depth: 0,
      open: (role) => element(page, state, role),
      close: () => end(page),
    }
    pages.push(state)
    states.set(page, state)
    page.node.set(PDFName.of('StructParents'), PDFNumber.of(state.key))
    page.node.set(PDFName.of('Tabs'), PDFName.of('S'))
    const drawText = page.drawText.bind(page)
    page.drawText = (...args: Parameters<PDFPage['drawText']>) => {
      if (state.depth > 0) return drawText(...args)
      element(page, state, 'P')
      drawText(...args)
      end(page)
    }
    for (const name of GRAPHICS) {
      const draw = (page[name] as (...a: unknown[]) => void).bind(page)
      ;(page as unknown as Record<string, (...a: unknown[]) => void>)[name] = (...args) => {
        if (state.depth > 0) return draw(...args)
        page.pushOperators(PDFOperator.of(Ops.BeginMarkedContent, [PDFName.of('Artifact')]))
        draw(...args)
        end(page)
      }
    }
    return page
  }

  /** The parent tree's entries of the pages marked, as `Nums` pairs. */
  const nums = (into: PDFArray) => {
    for (const state of pages) {
      into.push(PDFNumber.of(state.key))
      into.push(context.obj(state.elements))
    }
    return tree.firstKey + pages.length
  }
  return { mark, nums }
}

/** Starts the tagging of `pdf` in `language` (« fr-FR »): each page added after is marked. */
export function tagPdf(pdf: PDFDocument, language: string): Tagging {
  const context = pdf.context
  const rootRef = context.nextRef()
  const kids = PDFArray.withContext(context)
  const documentElement = context.obj({ Type: 'StructElem', S: 'Document', P: rootRef })
  documentElement.set(PDFName.of('K'), kids)
  documentElement.set(PDFName.of('Lang'), PDFString.of(language))
  const documentRef = context.register(documentElement)
  const { mark, nums } = tagger(pdf, { documentRef, kids, firstKey: 0, insertAt: null })

  const addPage = pdf.addPage.bind(pdf)
  pdf.addPage = (...args: Parameters<PDFDocument['addPage']>) => mark(addPage(...args))

  return {
    page: mark,
    finish: () => {
      const entries = PDFArray.withContext(context)
      const next = nums(entries)
      context.assign(
        rootRef,
        context.obj({
          Type: 'StructTreeRoot',
          K: documentRef,
          ParentTree: context.register(context.obj({ Nums: entries })),
          ParentTreeNextKey: next,
        }),
      )
      const markInfo = PDFDict.withContext(context)
      markInfo.set(PDFName.of('Marked'), PDFBool.True)
      pdf.catalog.set(PDFName.of('MarkInfo'), markInfo)
      pdf.catalog.set(PDFName.of('StructTreeRoot'), rootRef)
    },
  }
}

/**
 * Tags pages put before the pages of a document `tagPdf` tagged (a pack's cover): their elements
 * come first in the reading order. A document with no structure tree stays untagged.
 */
export function tagBefore(pdf: PDFDocument): Tagging | null {
  const root = pdf.catalog.lookupMaybe(PDFName.of('StructTreeRoot'), PDFDict)
  const documentRef = root?.get(PDFName.of('K'))
  const documentElement = root?.lookupMaybe(PDFName.of('K'), PDFDict)
  const kids = documentElement?.lookupMaybe(PDFName.of('K'), PDFArray)
  const parentTree = root?.lookupMaybe(PDFName.of('ParentTree'), PDFDict)
  const entries = parentTree?.lookupMaybe(PDFName.of('Nums'), PDFArray)
  const next = root?.lookupMaybe(PDFName.of('ParentTreeNextKey'), PDFNumber)
  if (!root || !kids || !entries || !next || !(documentRef instanceof PDFRef)) return null
  const { mark, nums } = tagger(pdf, {
    documentRef,
    kids,
    firstKey: next.asNumber(),
    insertAt: 0,
  })
  return {
    page: mark,
    finish: () => root.set(PDFName.of('ParentTreeNextKey'), PDFNumber.of(nums(entries))),
  }
}

/**
 * Draws what `draw` draws on `page` as one structure element of `role`: the lines of a heading,
 * of a paragraph, are one element, not one per run; graphics inside it are part of it. An
 * untagged page draws as it would.
 */
export function asBlock(page: PDFPage, role: Role, draw: () => void) {
  const state = states.get(page)
  if (!state || state.depth > 0) return draw()
  state.open(role)
  state.depth += 1
  try {
    draw()
  } finally {
    state.depth -= 1
    state.close()
  }
}

/** Draws what `draw` draws on `page` as an artifact: a watermark, a decoration. */
export function asArtifact(page: PDFPage, draw: () => void) {
  const state = states.get(page)
  if (!state || state.depth > 0) return draw()
  page.pushOperators(PDFOperator.of(Ops.BeginMarkedContent, [PDFName.of('Artifact')]))
  state.depth += 1
  try {
    draw()
  } finally {
    state.depth -= 1
    page.pushOperators(PDFOperator.of(Ops.EndMarkedContent))
  }
}

/** `object`, or the object `ref` names, when it is a dictionary; never a throw on another type. */
function dictOf(pdf: PDFDocument, object: PDFObject | undefined): PDFDict | undefined {
  const value = object instanceof PDFRef ? pdf.context.lookup(object) : object
  return value instanceof PDFDict ? value : undefined
}

/** `object`, or the object `ref` names, as a list: one entry when it is not an array. */
function listOf(pdf: PDFDocument, object: PDFObject | undefined): PDFObject[] {
  if (object === undefined) return []
  const value = object instanceof PDFRef ? pdf.context.lookup(object) : object
  return value instanceof PDFArray ? value.asArray() : [object]
}

/** The entries of a number tree (`Nums`, and the `Kids` under it), by key. */
function numberTree(
  pdf: PDFDocument,
  dict: PDFDict | undefined,
  into = new Map<number, PDFObject>(),
  seen = new Set<PDFDict>(),
) {
  if (!dict || seen.has(dict)) return into
  seen.add(dict)
  const nums = listOf(pdf, dict.get(PDFName.of('Nums')))
  for (let i = 0; i + 1 < nums.length; i += 2) {
    const key = nums[i]
    const value = nums[i + 1]
    if (key instanceof PDFNumber && value !== undefined) into.set(key.asNumber(), value)
  }
  for (const kid of listOf(pdf, dict.get(PDFName.of('Kids'))))
    numberTree(pdf, dictOf(pdf, kid), into, seen)
  return into
}

const KEYS = ['StructParents', 'StructParent'] as const

/**
 * The parent-tree keys a copied page holds: its own `StructParents`, its annotations'
 * `StructParent`, and those of the XObjects it draws (an image, a form and the forms inside it),
 * each moved by `by`, or deleted when `by` is null (no tree to point into). `seen` spans every
 * page of one attachment: an XObject two pages draw is moved once.
 */
function moveKeys(pdf: PDFDocument, page: PDFDict, by: number | null, seen: Set<PDFDict>) {
  const move = (dict: PDFDict | undefined) => {
    if (!dict || seen.has(dict)) return
    seen.add(dict)
    for (const name of KEYS) {
      const key = dict.get(PDFName.of(name))
      if (key === undefined) continue
      const value = key instanceof PDFRef ? pdf.context.lookup(key) : key
      if (by !== null && value instanceof PDFNumber)
        dict.set(PDFName.of(name), PDFNumber.of(value.asNumber() + by))
      else dict.delete(PDFName.of(name))
    }
  }
  const resources = (dict: PDFDict) => {
    const objects = dictOf(
      pdf,
      dictOf(pdf, dict.get(PDFName.of('Resources')))?.get(PDFName.of('XObject')),
    )
    for (const [, ref] of objects?.entries() ?? []) {
      const object = ref instanceof PDFRef ? pdf.context.lookup(ref) : ref
      const xobject = object instanceof PDFDict ? object : (object as { dict?: unknown })?.dict
      if (xobject instanceof PDFDict && !seen.has(xobject)) {
        move(xobject)
        resources(xobject)
      }
    }
  }
  move(page)
  for (const annot of listOf(pdf, page.get(PDFName.of('Annots')))) move(dictOf(pdf, annot))
  resources(page)
}

/** The language of a structure element, a text or hex string. */
function languageOf(dict: PDFDict | undefined) {
  const lang = dict?.get(PDFName.of('Lang'))
  return lang instanceof PDFString || lang instanceof PDFHexString ? lang : undefined
}

/**
 * What of `source`'s structure tree is copied, read before anything is copied: its top
 * elements (under its root, or under its own `Document`, which becomes this document's), their
 * language, its custom roles and its parent tree. Undefined when it has none, or one this cannot
 * read: its pages are then copied as they are, never the pack refused for a third party's file.
 */
function sourceStructure(source: PDFDocument) {
  // An encrypted source's strings (a language, an alternative text) would come in unreadable.
  if (source.isEncrypted) return undefined
  // Defensive: the reads below do not throw on a type they do not expect; anything else a
  // third party's file holds falls back to the untagged copy.
  try {
    const rootRef = source.catalog.get(PDFName.of('StructTreeRoot'))
    const root = dictOf(source, rootRef)
    if (!root || !(rootRef instanceof PDFRef)) return undefined
    const top = root.get(PDFName.of('K'))
    const tops = listOf(source, top)
    // Its one `Document` is unwrapped when everything under it is an element: a marked content
    // (an MCID, an MCR) directly under it keeps it, copied as an element of its own.
    const only = tops.length === 1 ? tops[0] : undefined
    const document = dictOf(source, only)
    const inner = document ? listOf(source, document.get(PDFName.of('K'))) : []
    const unwrap =
      only instanceof PDFRef &&
      document?.get(PDFName.of('S'))?.toString() === '/Document' &&
      inner.every((kid) => kid instanceof PDFRef && !dictOf(source, kid)?.get(PDFName.of('MCID')))
    const next = dictOf(source, root)?.get(PDFName.of('ParentTreeNextKey'))
    const nextValue = next instanceof PDFRef ? source.context.lookup(next) : next
    return {
      rootRef,
      documentRef: unwrap ? (only as PDFRef) : undefined,
      elements: unwrap ? inner : tops,
      language: unwrap ? languageOf(document) : undefined,
      roles: dictOf(source, root.get(PDFName.of('RoleMap'))),
      classes: dictOf(source, root.get(PDFName.of('ClassMap'))),
      entries: numberTree(source, dictOf(source, root.get(PDFName.of('ParentTree')))),
      next: nextValue instanceof PDFNumber ? nextValue.asNumber() : 0,
    }
  } catch {
    return undefined
  }
}

/**
 * Appends every page of `source` to `pdf` (a tagged document, after `finish`), its structure
 * with it (RGAA 13.3): `copyPages` leaves the source's structure tree behind, so its pages
 * would be read as nothing. Its elements come after `pdf`'s in the reading order, under its
 * `Document`, in their own language; their keys into the parent tree (pages, annotations,
 * XObjects) move past `pdf`'s. A source with no structure tree, one this cannot read, or a
 * `pdf` with none, gets its pages copied as they are, with no key left into a tree that is not
 * there.
 */
export function appendTagged(pdf: PDFDocument, source: PDFDocument): number {
  const root = dictOf(pdf, pdf.catalog.get(PDFName.of('StructTreeRoot')))
  const documentRef = root?.get(PDFName.of('K'))
  const kids = dictOf(pdf, documentRef)?.get(PDFName.of('K'))
  const parentTree = dictOf(pdf, root?.get(PDFName.of('ParentTree')))
  const entries = parentTree?.get(PDFName.of('Nums'))
  const next = root?.get(PDFName.of('ParentTreeNextKey'))
  const read = sourceStructure(source)
  const tagged =
    root &&
    kids instanceof PDFArray &&
    entries instanceof PDFArray &&
    next instanceof PDFNumber &&
    documentRef instanceof PDFRef &&
    read
      ? { root, kids, entries, next: next.asNumber(), documentRef, structure: read }
      : null

  const copier = PDFObjectCopier.for(source.context, pdf.context)
  // pdf-lib's copier keeps its map in a field it does not export: read through the pinned version
  // (1.17.1, `tests/structure/dependencies.test.ts`); `tagged.test.ts` fails if it moves.
  // The source's root, and its own `Document`, are this document's `Document`: an element whose
  // parent is either hangs under it, and neither is copied.
  const traversed = (copier as unknown as { traversedObjects: Map<PDFObject, PDFObject> })
    .traversedObjects
  if (tagged) {
    traversed.set(tagged.structure.rootRef, tagged.documentRef)
    if (tagged.structure.documentRef)
      traversed.set(tagged.structure.documentRef, tagged.documentRef)
  }

  let added = 0
  const moved = new Set<PDFDict>()
  for (const page of source.getPages()) {
    const ref = copier.copy(page.ref) as PDFRef
    const node = pdf.context.lookup(ref, PDFDict)
    moveKeys(pdf, node, tagged ? tagged.next : null, moved)
    pdf.addPage(PDFPage.of(node as PDFPageLeaf, ref, pdf))
    added += 1
  }
  if (!tagged) return added
  const { structure } = tagged

  for (const element of structure.elements) {
    const copied = copier.copy(element)
    const dict = dictOf(pdf, copied)
    if (dict && structure.language && !dict.has(PDFName.of('Lang')))
      dict.set(PDFName.of('Lang'), copier.copy(structure.language))
    tagged.kids.push(copied)
  }
  // The source's custom roles and attribute classes, where this document names none the same.
  for (const [map, theirs] of [
    ['RoleMap', structure.roles],
    ['ClassMap', structure.classes],
  ] as const) {
    if (!theirs) continue
    const own = dictOf(pdf, tagged.root.get(PDFName.of(map))) ?? pdf.context.obj({})
    for (const [name, value] of theirs.entries())
      if (!own.has(name)) own.set(name, copier.copy(value))
    tagged.root.set(PDFName.of(map), own)
  }
  let last = -1
  for (const [key, value] of [...structure.entries].sort(([a], [b]) => a - b)) {
    tagged.entries.push(PDFNumber.of(key + tagged.next))
    tagged.entries.push(copier.copy(value))
    last = Math.max(last, key)
  }
  const span = Math.max(structure.next, last + 1)
  tagged.root.set(PDFName.of('ParentTreeNextKey'), PDFNumber.of(tagged.next + span))
  return added
}
