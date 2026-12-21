// A PDF page's text, read in place of its picture in the viewer (RGAA 1.1, #1046).
import { describe, expect, it } from 'vitest'
import { textOf } from './pdf'

describe("a page's text", () => {
  it('joins the runs in order, keeps the ends of lines, and drops what is no text', () => {
    const content = {
      items: [
        { str: 'Document', hasEOL: false },
        { str: ' ', hasEOL: false },
        { str: "d'informations clés", hasEOL: true },
        { type: 'beginMarkedContent' },
        { str: 'Objectif   du produit', hasEOL: false },
      ],
    }
    expect(textOf(content)).toBe("Document d'informations clés\nObjectif du produit")
  })
  it('gives nothing for a page that is only a picture', () => {
    expect(textOf({ items: [] })).toBe('')
    expect(textOf({ items: [{ str: '  ', hasEOL: true }] })).toBe('')
  })
})
