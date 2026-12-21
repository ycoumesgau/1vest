import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import type { FileRegisters, RegisterGap, RegistryReport } from '../../../../../lib/core'
import { formatsOf } from '../../../../../lib/formats'
import { RegistersBlock } from './registers'
import { CorrectedBanner, ReportPanels, reportOnRow } from './registry-reports'
import { capitalCents, reportBody } from './report-body'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {} }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => '/conformite/entites/f1',
}))

/**
 * BO-42 « 3. Registres », the team's report of an error of the register (D3 v219
 * `BO-42-signalement-etats`, #1078): the point, its gestures, the panels, the body sent to `core`.
 */
const w = {
  ...formatsOf('fr'),
  me: { user: { id: 'isabelle' }, staffRoles: ['compliance'] },
} as unknown as Parameters<typeof RegistersBlock>[0]['w']
const report = (over: Partial<RegistryReport> = {}): RegistryReport => ({
  id: 'r1',
  lines: ['share_capital'],
  text: 'Le capital a été porté à 2 500 000 € le 2 octobre.',
  document: { id: 'd1', title: 'PV d’AGE du 02/10/2026' },
  by: { id: 'h', name: 'Hugues Montclar', role: 'preparer' },
  at: '2026-11-04T10:15:00.000Z',
  state: 'open',
  request: null,
  corrections: [],
  answer: null,
  closed: null,
  ...over,
})
const registers: FileRegisters = {
  consultedAt: '2026-11-03T09:00:00.000Z',
  registrationNumber: '900000017',
  found: true,
  rows: [
    { element: 'share_capital', declared: 200_000_000, registered: 200_000_000, result: 'same' },
  ],
  gaps: [],
  open: 0,
}
const flat = (html: string) => html.replace(/[  ]/g, ' ')
const block = (reports: RegistryReport[], decidable = true) =>
  flat(
    renderToStaticMarkup(
      createElement(RegistersBlock, {
        registers,
        fileId: 'f1',
        reports,
        entity: 'Corbélie Participations SAS',
        decidable,
        w,
      }),
    ),
  )
const panel = (gesture: string, reports = [report()], pieces = [{ id: 'd2', title: 'Kbis' }]) =>
  flat(
    renderToStaticMarkup(
      createElement(ReportPanels, {
        reports,
        registers,
        gesture,
        reportId: 'r1',
        fileId: 'f1',
        entity: 'Corbélie Participations SAS',
        pieces,
        decidable: true,
        w,
      }),
    ),
  )

describe('a report of the register in « 3. Registres »', () => {
  it('opens a point with the team’s words, its piece and the three gestures', () => {
    const html = block([report()])
    expect(html).toContain('1 signalement à traiter')
    expect(html).toContain('Le capital a été porté à 2 500 000 € le 2 octobre.')
    expect(html).toContain('href="/piece/d1"')
    expect(html).toContain('href="/conformite/entites/f1?signalement=r1&amp;geste=corriger"')
    expect(html).toContain('href="/conformite/dossiers/f1/demande?signalement=r1"')
    expect(html).toContain('href="/conformite/entites/f1?signalement=r1&amp;geste=registre"')
  })

  it('offers no gesture outside review; a request sent leaves the three, its subject a link', () => {
    expect(block([report()], false)).not.toContain('geste=')
    const asked = report({
      request: {
        id: 'q1',
        status: 'open',
        subject: '3. Registres, Capital',
        at: '2026-11-05T09:00:00.000Z',
        by: { id: 'isabelle', name: 'Isabelle Kerval' },
        // A piece given since does not end a register point's wait (v219): only a person's.
        given: true,
      },
    })
    const html = block([asked])
    // « Pièce demandée le 05/11/2026 par vous : [3. Registres, Capital]. En attente de l'équipe. »
    expect(html.replace(/<[^>]+>/g, '')).toContain(
      'Pièce demandée le 05/11/2026 par vous : 3. Registres, Capital. En attente de l’équipe.',
    )
    expect(html).toContain(
      'href="/conformite/dossiers/f1/demande?signalement=r1&amp;demande=q1">3. Registres, Capital</a>',
    )
    expect(html).toContain('href="/conformite/dossiers/f1/demande?signalement=r1"')
    expect(html).toContain('geste=corriger')
  })

  it('says the value retained by hand, in euros, and on which piece', () => {
    const corrected = report({
      state: 'corrected',
      corrections: [
        { line: 'share_capital', value: 250_000_000, documentId: 'd1', documentTitle: 'PV' },
      ],
      closed: { by: 'isabelle', name: 'Isabelle Kerval', at: '2026-11-06T09:00:00.000Z' },
    })
    const html = block([corrected])
    expect(html).toContain('2 500 000,00 €, sur la pièce « PV »')
    // Who reported it, by full name (v219 state 3).
    expect(html).toContain('Signalée par Hugues Montclar le 04/11/2026')
    expect(html).not.toContain('geste=')
    expect(reportOnRow([corrected], 'share_capital')?.id).toBe('r1')
    expect(reportOnRow([corrected], 'legal_name')).toBeNull()
  })
})

describe('the panels of a report', () => {
  it('« Corriger à la main »: a value and a piece per line, the report’s piece first', () => {
    const html = panel('corriger')
    expect(html).toContain('name="value.share_capital"')
    expect(html).toContain('name="piece.share_capital"')
    expect(html.indexOf('PV d’AGE du 02/10/2026')).toBeLessThan(html.indexOf('Kbis'))
    expect(html).toContain('role="combobox"')
  })

  it('says a refusal of `core` under its field, never atop', () => {
    const html = flat(
      renderToStaticMarkup(
        createElement(ReportPanels, {
          reports: [report()],
          registers,
          gesture: 'corriger',
          reportId: 'r1',
          fileId: 'f1',
          entity: 'Corbélie Participations SAS',
          pieces: [],
          decidable: true,
          error: 'invalid.corrections.share_capital.documentId.unknown',
          w,
        }),
      ),
    )
    expect(html).toContain('Choisissez la pièce du signalement ou une pièce acceptée du dossier.')
    expect(html).not.toContain('Saisissez un montant')
  })

  it('« Le registre fait foi »: an answer required', () => {
    const html = panel('registre')
    expect(html).toContain('name="answer"')
    expect(html).toContain('value="retain_registry"')
  })

  it('opens nothing for a closed report or an unknown gesture', () => {
    expect(panel('corriger', [report({ state: 'retained' })])).toBe('')
    expect(panel('autre')).toBe('')
  })
})

describe('the body of a report’s gesture', () => {
  it('reads a capital as typed, in cents', () => {
    expect(capitalCents('2 500 000')).toBe(250_000_000)
    expect(capitalCents('2 500 000,5 €')).toBe(250_000_050)
    expect(capitalCents('2500000.00')).toBe(250_000_000)
    expect(capitalCents('deux millions')).toBeNull()
    expect(capitalCents('1,234')).toBeNull()
  })

  it('sends one correction per line named, and the answer alone for the register', () => {
    const form = new FormData()
    form.set('reportId', 'r1')
    form.set('lines', 'share_capital,legal_name,bogus')
    form.set('value.share_capital', '2 500 000')
    form.set('piece.share_capital', 'd1')
    form.set('value.legal_name', ' Corbélie ')
    form.set('piece.legal_name', 'd2')
    form.set('answer', ' Le Kbis fait foi. ')
    expect(reportBody('correct_registry_report', form)).toEqual({
      reportId: 'r1',
      corrections: [
        { line: 'share_capital', value: 250_000_000, documentId: 'd1' },
        { line: 'legal_name', value: 'Corbélie', documentId: 'd2' },
      ],
    })
    expect(reportBody('retain_registry', form)).toEqual({
      reportId: 'r1',
      answer: 'Le Kbis fait foi.',
    })
    expect(reportBody('approve', form)).toBeNull()
  })

  it('corrects the lines INV-62 added with the frame’s nine (#1078)', () => {
    const form = new FormData()
    form.set('reportId', 'r1')
    form.set('lines', 'legal_form,siren,registered_on')
    for (const [line, value] of [
      ['legal_form', 'SAS'],
      ['siren', '912 345 678'],
      ['registered_on', '12/03/2019'],
    ]) {
      form.set(`value.${line}`, value as string)
      form.set(`piece.${line}`, 'd1')
    }
    expect(reportBody('correct_registry_report', form)).toEqual({
      reportId: 'r1',
      corrections: [
        { line: 'legal_form', value: 'SAS', documentId: 'd1' },
        { line: 'siren', value: '912 345 678', documentId: 'd1' },
        { line: 'registered_on', value: '12/03/2019', documentId: 'd1' },
      ],
    })
  })
})

describe('the banner of a correction', () => {
  it('says each value retained, the capital in euros (v219 state 3)', () => {
    const html = flat(
      renderToStaticMarkup(
        createElement(CorrectedBanner, {
          report: report({
            state: 'corrected',
            corrections: [
              { line: 'share_capital', value: 250_000_000, documentId: 'd1', documentTitle: 'PV' },
            ],
          }),
          w,
        }),
      ),
    )
    expect(html.replace(/<[^>]+>/g, '')).toContain(
      'Ligne corrigée. Capital : 2 500 000,00 € retenus au dossier.',
    )
  })
})

describe('the head of « 3. Registres » with both kinds of point (D3 v220, #1085)', () => {
  const gap: RegisterGap = {
    id: 'g1',
    element: 'beneficial_owners',
    outcome: null,
    reason: null,
    closedAt: null,
    closedBy: null,
    closedByName: null,
    requestId: null,
    requestStatus: null,
    requestCreatedAt: null,
  }
  const withGap = { ...registers, gaps: [gap], open: 1 }
  const head = (reports: RegistryReport[]) =>
    flat(
      renderToStaticMarkup(
        createElement(RegistersBlock, { registers: withGap, fileId: 'f1', reports, w }),
      ),
    )
  const text = (html: string) => html.replace(/<[^>]+>/g, '')

  it('counts both kinds in one badge, says each kind left, the gap before the report', () => {
    const html = head([report()])
    expect(html).toContain('2 points à clore')
    expect(text(html)).toContain('Restent 1 écart et 1 signalement.')
    const gapAt = html.indexOf('Bénéficiaires effectifs')
    expect(gapAt >= 0 && gapAt < html.indexOf('Le capital a été porté')).toBe(true)
  })

  it('keeps v187’s badge once every report is closed and a gap stays open', () => {
    const html = head([report({ state: 'corrected' })])
    expect(html).toContain('1 écart à clore')
    expect(html.includes('points à clore')).toBe(false)
    expect(text(html).includes('Restent')).toBe(false)
  })
})
