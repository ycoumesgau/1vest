// The investor file's status in the banner (PAR-31) once the adviser sent it (PAR-24).
import { describe, expect, it } from 'vitest'
import { fileStatusOf } from './format'

describe('fileStatusOf', () => {
  it('says a draft sent to the client waits for the client, in the client’s gender', () => {
    const sent = { status: 'draft', sentToHolderAt: '2026-11-30T13:25:00Z' }
    expect(fileStatusOf(sent, false, 'fr')).toBe('En attente du client')
    expect(fileStatusOf(sent, true, 'fr')).toBe('En attente de la cliente')
    expect(fileStatusOf(sent, false, 'en')).toBe('Waiting for the client')
  })

  it('keeps the status otherwise: a draft not sent, a file the client confirmed, no file', () => {
    expect(fileStatusOf({ status: 'draft', sentToHolderAt: null }, false, 'fr')).toBe('Brouillon')
    expect(fileStatusOf({ status: 'draft' }, false, 'fr')).toBe('Brouillon')
    expect(
      fileStatusOf({ status: 'submitted', sentToHolderAt: '2026-11-30T13:25:00Z' }, false, 'fr'),
    ).toBe('Transmis à 1vest')
    expect(fileStatusOf(null, false, 'fr')).toBe('En cours de constitution')
  })
})
