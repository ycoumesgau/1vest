import { describe, expect, it } from 'vitest'
import type { AttestationContent } from '../db/schema'
import { type Block, renderPdf } from '../documents/pdf'
import { type AttestationFacts, attestationDocument, attestationFileName } from './pdf'

/** D2 v148 `PAR-62-attestation` and `PAR-62-liste`, on three of the households. */
const line = (
  name: string,
  over: Partial<AttestationContent['list'][number]['lines'][number]> = {},
) => ({
  name,
  company: false,
  outcome: 'done',
  reviewedOn: '2026-09-18',
  channel: 'meeting',
  report: false,
  ...over,
})
const household = (
  name: string,
  sortName: string,
  lines: AttestationContent['list'][number]['lines'],
): AttestationContent['list'][number] => ({
  householdId: name,
  name,
  sortName,
  grouped: lines.length > 1,
  clients: [],
  subscribers: lines.length,
  referent: null,
  lines,
})
const content: AttestationContent = {
  households: 3,
  clients: 4,
  subscribers: 5,
  done: 2,
  declined: 0,
  noAnswer: 1,
  computedOn: '2026-11-28',
  list: [
    household('Thibault Lescure', 'Lescure', [
      line('Thibault Lescure', {
        outcome: 'offered_no_answer',
        reviewedOn: '2026-10-02',
        channel: 'mail',
      }),
    ]),
    household('Foyer Santerre', 'Santerre', [
      line('Olivier Santerre', { reviewedOn: '2026-06-23', channel: 'video', report: true }),
      line('Alcyon Invest SAS', {
        company: true,
        reviewedOn: '2026-06-23',
        channel: 'video',
        report: true,
      }),
    ]),
    household('Foyer Mercadier', 'Mercadier', [
      line('Antoine Mercadier'),
      line('Corentin Mercadier'),
    ]),
  ],
}
const facts = (over: Partial<AttestationFacts> = {}): AttestationFacts => ({
  locale: 'fr',
  firm: {
    name: 'Hélianthe Patrimoine',
    legalForm: 'SAS',
    regulatedStatus: 'Conseiller en investissements financiers (CIF)',
    regulatoryNumber: '00 000 000',
    registrationNumber: '000000042',
    address: '1 rue de la Démonstration, 69000 Lyon',
  },
  number: 'ATT-2026-HEL',
  year: 2026,
  version: 1,
  signed: { at: '2026-11-28T15:42:00.000Z', to: 'n•••••@helianthe-patrimoine.example' },
  signedBy: 'Nadia Ferrand',
  gender: 'f',
  services: { statement: true, range: true, other: null },
  correction: null,
  content,
  part: 'all',
  ...over,
})

const plain = (s: string) => s.replace(/[  ]/g, ' ')
const of = <K extends Block['kind']>(blocks: Block[], kind: K) =>
  blocks.filter((b): b is Extract<Block, { kind: K }> => b.kind === kind)
const texts = (blocks: Block[]) =>
  of(blocks, 'text').map((b) => plain(b.runs.map((r) => r.text).join('')))
const boxes = (blocks: Block[]) =>
  of(blocks, 'box').map((b) =>
    plain(b.paragraphs.map((p) => p.map((r) => r.text).join('')).join('\n')),
  )

describe('the attestation (D2 v148 `PAR-62-attestation`)', () => {
  it('heads with its number and version, and signs with the time and the code’s address', () => {
    const doc = attestationDocument(facts({ listPages: 1 }))
    expect(plain(doc.header.first)).toBe(
      'Attestation n° ATT-2026-HEL (fictive)\nVersion 1 · signée le 28/11/2026',
    )
    const box = boxes(doc.blocks).join('\n')
    expect(box).toContain("Je soussignée, Nadia Ferrand, dirigeante d'Hélianthe Patrimoine")
    // « Signature » | « Pièce jointe », side by side (D2 v148 `.sig`).
    const columns = of(doc.blocks, 'columns')[0]?.columns.map((c) => [
      c.label,
      plain(c.paragraphs.map((p) => p.map((r) => r.text).join('')).join(' ')),
    ])
    expect(columns).toEqual([
      [
        'Signature',
        'Signée électroniquement par Nadia Ferrand, dirigeante du cabinet, le 28/11/2026 à 16:42, avec un code à usage unique envoyé à n•••••@helianthe-patrimoine.example. Reçue par 1vest le 28/11/2026 à 16:42.',
      ],
      [
        'Pièce jointe',
        'Liste des foyers et de leurs revues, version 1 : 3 foyers, 5 souscripteurs, 1 page.',
      ],
    ])
    const pairs = of(doc.blocks, 'pairs')[0]?.rows.map((r) => [
      r.label,
      plain(r.value.map((v) => v.text).join('')),
    ])
    expect(pairs).toContainEqual(['Sans revue enregistrée', 'Aucun'])
    expect(of(doc.blocks, 'bullets')[0]?.items).toEqual([
      'La revue annuelle de sa situation, proposée à chaque client',
      'Un relevé périodique de ses positions, commenté',
      "L'accès à une gamme de fonds, avec des outils de suivi",
    ])
  })

  it('names what a correction replaces, and why', () => {
    const doc = attestationDocument(
      facts({
        version: 2,
        correction: { reason: 'Revue au mauvais foyer', replaces: 1, replacesOn: '2026-11-28' },
      }),
    )
    const pairs = of(doc.blocks, 'pairs')[0]?.rows.map((r) => r.label)
    expect(pairs?.slice(0, 2)).toEqual(['Remplace', 'Raison'])
    expect(boxes(doc.blocks).join('\n')).toContain('Cette version remplace celle du 28/11/2026.')
  })

  it('is a preview before the signature', () => {
    const doc = attestationDocument(facts({ signed: null }))
    expect(plain(doc.header.first)).toContain('aperçu, pas encore signée')
    expect(boxes(doc.blocks).join('\n')).toContain('Aperçu, pas encore signée')
  })
})

describe('the joined list (D2 v148 `PAR-62-liste`)', () => {
  it('has one line per subscriber, grouped by household in the order of names', async () => {
    const doc = attestationDocument(facts({ part: 'list' }))
    expect(plain(doc.header.first)).toBe(
      "Pièce jointe à l'attestation n° ATT-2026-HEL (fictive)\nVersion 1 · signée le 28/11/2026",
    )
    const table = of(doc.blocks, 'table')[0]
    expect(table?.rows.map((r) => [r[0]?.text, r[1]?.text, r[2]?.text, r[5]?.text])).toEqual([
      ['Thibault Lescure', 'En nom propre', 'Revue proposée, sans réponse', '—'],
      ['Foyer Mercadier', '', '', ''],
      ['Antoine Mercadier', 'En nom propre', 'Revue faite', '—'],
      ['Corentin Mercadier', 'En nom propre', 'Revue faite', '—'],
      ['Foyer Santerre', '', '', ''],
      ['Olivier Santerre', 'En nom propre', 'Revue faite', 'Gardé au cabinet'],
      ['Alcyon Invest SAS', 'Société', 'Revue faite', 'Gardé au cabinet'],
    ])
    expect(table?.rows[1]?.[0]?.note).toBe('2 souscripteurs')
    // The heading of a household of several, in bold, its members under it, indented; a
    // household of one, in bold (D2 v148 `PAR-62-liste`, `tr.grp`).
    expect(table?.rows.map((r) => [Boolean(r[0]?.bold), r[0]?.indent ?? 0])).toEqual([
      [true, 0],
      [true, 0],
      [false, 14],
      [false, 14],
      [true, 0],
      [false, 14],
      [false, 14],
    ])
    expect(texts(doc.blocks)[0]).toBe(
      'Hélianthe Patrimoine · année 2026 · 3 foyers, 5 souscripteurs',
    )
    expect(of(doc.blocks, 'title').every((b) => !b.breakBefore)).toBe(true)
    const { bytes } = await renderPdf(doc)
    expect(Buffer.from(bytes).subarray(0, 5).toString()).toBe('%PDF-')
  })

  it('closes the line of a client who left, with his review or his departure (D2 v149)', () => {
    const left = (over: Partial<AttestationContent['list'][number]['lines'][number]>) => ({
      ...household('Gaspard Lemaréchal', 'Lemaréchal', [line('Gaspard Lemaréchal', over)]),
      left: '2026-09-15',
    })
    const withLeft = (h: AttestationContent['list'][number]) =>
      attestationDocument(
        facts({ part: 'list', content: { ...content, households: 4, list: [...content.list, h] } }),
      )
    const reviewed = of(
      withLeft(left({ reviewedOn: '2026-03-12', channel: 'phone' })).blocks,
      'table',
    )[0]
    expect(reviewed?.rows.find((r) => r[0]?.text === 'Gaspard Lemaréchal')?.[2]?.text).toBe(
      'Revue faite',
    )
    const gone = withLeft(left({ outcome: '', reviewedOn: '', channel: '' }))
    expect(
      of(gone.blocks, 'table')[0]?.rows.find((r) => r[0]?.text === 'Gaspard Lemaréchal')?.[2]?.text,
    ).toBe('A quitté le cabinet le 15/09/2026')
  })

  it('starts the list on its own page after the attestation, in English too', () => {
    const doc = attestationDocument(facts({ locale: 'en' }))
    const titles = of(doc.blocks, 'title')
    expect(titles.map((b) => [b.text, Boolean(b.breakBefore)])).toEqual([
      ['Yearly attestation 2026', false],
      ['List of the households and their reviews', true],
    ])
    expect(attestationFileName(2026, 'list', 'en')).toBe('Attestation-2026-households.pdf')
    expect(boxes(doc.blocks).join('\n')).toContain('Nadia Ferrand, head of Hélianthe Patrimoine,')
  })
})
