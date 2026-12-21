// The lines of a firm's company in his space (D1 (suite) v64 1, v70 1 a to 3 c, #1330): the
// profile's « Vos sociétés » says who acted last and what is left; the home's line of a report
// answered without a change is « Confirmer le dossier de … ».

import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { MyCompany } from '@/lib/company-file'
import { texts } from '@/lib/text'
import { CompaniesSection, companyHomeLines, profileMeta } from './company-lines'

const x = texts('fr')
const nb = /[  ]/g
const ROUVIERE: MyCompany = {
  holderId: 'h-co',
  name: 'Rouvière Participations SAS',
  fileId: 'f-co',
  state: 'to_sign',
  preparedBy: 'Julien Abadie',
  sentAt: '2026-11-28T09:00:00Z',
  approvedAt: null,
  role: 'legal_representative',
  office: 'president',
  changed: [],
  corrected: null,
  answered: null,
  checking: 0,
  signedAt: null,
  updated: false,
}
const meta = (c: Partial<MyCompany>) => profileMeta({ ...ROUVIERE, ...c }, x).replace(nb, ' ')
const badge = (c: Partial<MyCompany>) => {
  const host = document.createElement('div')
  host.innerHTML = renderToStaticMarkup(
    <CompaniesSection companies={[{ ...ROUVIERE, ...c }]} x={x} where="wide" />,
  )
  return host.querySelector('.iv-badge')?.textContent
}

describe('« Vos sociétés » (D1 (suite) v70 1)', () => {
  it('a correction: who corrected and when, and the blocks to confirm again', () => {
    const c = {
      state: 'correction' as const,
      corrected: { by: 'Julien Abadie', at: '2026-12-16T09:00:00Z', blocks: 1 },
    }
    expect(badge(c)).toBe('Correction à confirmer')
    expect(meta(c)).toBe(
      'Corrigé par Julien Abadie le 16/12/2026 · 1 bloc à confirmer de nouveau, puis à signer',
    )
  })

  it('an update: the piece, who entered it, his function', () => {
    const c = {
      state: 'update' as const,
      changed: [{ section: 'identity' as const, at: '2026-12-02T09:00:00Z', by: 'Nadia Ferrand' }],
    }
    expect(badge(c)).toBe('Mise à jour à confirmer')
    expect(meta(c)).toBe(
      'Extrait Kbis, saisi par Nadia Ferrand le 02/12/2026 · vous en avez la présidence',
    )
  })

  it('in review: what he did and when, signed or an update confirmed', () => {
    const c = { state: 'in_review' as const, signedAt: '2026-12-15T09:00:00Z' }
    expect(badge(c)).toBe('En revue par 1vest')
    expect(meta(c)).toBe(
      'Signé par vous pour la société le 15/12/2026 · rien à faire d’ici la décision de 1vest',
    )
    expect(meta({ ...c, updated: true })).toBe(
      'Mise à jour confirmée par vous le 15/12/2026 · rien à faire d’ici la décision de 1vest',
    )
  })

  it('a value in 1vest’s check, and an answer without a change, keep « À confirmer et signer »', () => {
    expect(meta({ checking: 1 })).toContain('· 1 valeur en vérification chez 1vest')
    // After another line too: a correction of another block, or two values in the check.
    expect(
      meta({
        state: 'correction',
        corrected: { by: 'Julien Abadie', at: '2026-12-16T09:00:00Z', blocks: 1 },
        checking: 2,
      }),
    ).toBe(
      'Corrigé par Julien Abadie le 16/12/2026 · 1 bloc à confirmer de nouveau, puis à signer · 2 valeurs en vérification chez 1vest',
    )
    const answered = {
      state: 'correction' as const,
      answered: { by: 'Julien Abadie', at: '2026-12-16T09:00:00Z', blocks: 1, onevest: false },
    }
    expect(badge(answered)).toBe('À confirmer et signer')
  })

  it('up to date: the success badge, validated on', () => {
    expect(badge({ state: 'up_to_date', approvedAt: '2026-12-17T09:00:00Z' })).toBe('À jour')
  })
})

describe('the home’s line of a report answered without a change (D1 (suite) v70 3 c)', () => {
  it('« Confirmer le dossier de … », who answered and when', () => {
    const host = document.createElement('div')
    host.innerHTML = renderToStaticMarkup(
      <ul>
        {companyHomeLines(
          [
            {
              ...ROUVIERE,
              state: 'correction',
              answered: {
                by: 'Julien Abadie',
                at: '2026-12-16T09:00:00Z',
                blocks: 1,
                onevest: false,
              },
            },
          ],
          x,
        )}
      </ul>,
    )
    expect(host.querySelector('.iv-listitem__title')?.textContent).toBe(
      'Confirmer le dossier de Rouvière Participations SAS',
    )
    expect(host.querySelector('.iv-listitem__meta')?.textContent?.replace(nb, ' ')).toBe(
      'Julien Abadie a répondu à votre signalement le 16/12/2026 · 1 bloc à confirmer',
    )
  })
})
