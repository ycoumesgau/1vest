/**
 * PAR-71 « Dossier de rendez-vous »: the shapes of `core`'s meeting pack
 * (`docs/adr/2026-12-02-meeting-pack.md`) and its limits, without the server's calls, for the
 * page's client components. A field the screens do not use is left out of the types.
 */

export type Purpose = 'annual_review' | 'fund_presentation' | 'file_update' | 'other'
export const PURPOSES: readonly Purpose[] = [
  'annual_review',
  'fund_presentation',
  'file_update',
  'other',
]
export const PURPOSE_TEXT_MAX = 120
export const FUNDS_MAX = 3
export const TEXT_MAX = 2000

export type SectionKind =
  | 'portfolio'
  | 'look_through'
  | 'fund_life'
  | 'fund_presented'
  | 'file'
  | 'next_steps'

/** A run of text, a table's cell: what `core`'s PDF prints (`documents/pdf.ts`). */
export type Run = { text: string; bold?: boolean }
export type Cell = { text: string; bold?: boolean; muted?: boolean; indent?: number }

/** The blocks of a section's figures, as the PDF prints them (D2 v164, item 8). */
export type Figure =
  | { kind: 'figures'; items: { label: string; value: string; note?: string | null }[] }
  | {
      kind: 'table'
      columns: { label: string; width: number; align?: 'left' | 'right' }[]
      rows: Cell[][]
    }
  | { kind: 'subheading'; text: string }
  | { kind: 'bars'; items: { label: string; value: number; text: string }[] }
  | { kind: 'note'; text: string }
  | { kind: 'bullets'; items: string[] }
  | { kind: 'text'; runs: Run[] }

export type PackSection = {
  key: string
  kind: SectionKind
  shareClassId: string | null
  kept: boolean
  text: string | null
  textByHand: boolean
  textFactsOn: string | null
  factsChanged: boolean
  figures: Figure[]
}

export type ShareMember = {
  personId: string
  name: string
  firstNames: string
  lastName: string
  civility: string | null
  holderId: string | null
  companies: string[]
}

export type Pack = {
  id: string
  for: { kind: 'client' | 'household'; id: string; name: string }
  purpose: Purpose
  purposeText: string | null
  language: 'fr' | 'en'
  funds: { shareClassId: string; fundId: string; fund: string; shortName: string | null }[]
  sections: PackSection[]
  note: string | null
  noteByHand: boolean
  assembly: 'running' | 'done' | 'failed'
  assembledAt: string | null
  assembledBy: { id: string; name: string } | null
  assemblyFailedAt: string | null
  regenerated: boolean
  meetingChangedAt: string | null
  needsRegeneration: boolean
  holdersChanged: boolean
  validatedAt: string | null
  validatedBy: { id: string; name: string } | null
  /**
   * « Date du rendez-vous » (D2 v182), `YYYY-MM-DD`: null until written or read (absent from an
   * older answer: none).
   */
  meetingOn?: string | null
  /** The annual review recorded from the pack: its date, and whether it follows the meeting's. */
  review?: { on: string; follows: boolean } | null
  createdBy: { id: string; name: string }
  shared: { at: string; with: string[] } | null
  /**
   * A household's sharing: its members, and the companies whose holdings the pack reads (absent
   * from an older answer: none).
   */
  share: { members: ShareMember[]; companies?: string[] }
  version: string
  /** The PDF's cover, as `core` prints it, in the pack's language (D2 v153). */
  cover: PackCover
  /** Page 2's head, as the PDF prints it: whom it is for, who prepared it and when. */
  head: { title: string; by: string }
}

/** The cover's words, each line as the PDF draws it. */
export type PackCover = {
  firm: string
  firmColor: string | null
  kicker: string
  title: string
  forLine: string
  adviserLabel: string
  adviser: string[]
  statusLabel: string
  status: string[]
  risk: string
  footer: string[]
}

/** A line of « Dossiers de rendez-vous » (D2 v164, item 7). */
export type PackLine = {
  id: string
  purpose: Purpose
  purposeText: string | null
  funds: string[]
  assembly: 'running' | 'done' | 'failed'
  assembledAt: string
  assembledBy: { id: string; name: string }
  validatedAt: string | null
  sharedAt: string | null
  needsRegeneration: boolean
}

/** What a write of `core` answers, its refusal read into the codes the page shows. */
export type Refusal = {
  status: number
  error?: string
  gate?: string
  fields?: Record<string, string>
  feature?: string
}

export type Answer<T> = { ok: true; value: T } | { ok: false; refusal: Refusal }
