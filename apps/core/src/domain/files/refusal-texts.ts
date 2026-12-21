import { inArray } from 'drizzle-orm'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import type { Tx } from '../write'
import type { RefusalReason } from './refusal'

/**
 * BO-94 « Conformité », its second part (D3 v189 `BO-94-motif`, `-partageable`, v190's states):
 * the text the client reads for each reason a piece is refused for, in French and in English, and
 * the reasons compliance may share when it refuses a file (BO-41, BO-42). A stored value its check
 * refuses is never read: the default stands.
 */
export const REFUSAL_TEXTS_PARAMETER = 'compliance.refusal_texts'
export const SHAREABLE_REASONS_PARAMETER = 'compliance.shareable_reasons'

/** The longest text a client reads, and the longest label compliance picks (D3 v189). */
export const TEXT_MAX = 300
export const LABEL_MAX = 60

/** The reasons with a text of their own: « Autre » has none, its text is typed at each refusal. */
export const TEXTED_REASONS = [
  'illegible',
  'incomplete',
  'expired',
  'too_old',
  'wrong_person',
  'declaration_mismatch',
  'wrong_type',
] as const satisfies readonly Exclude<RefusalReason, 'other'>[]
export type TextedReason = (typeof TEXTED_REASONS)[number]
export type Texts = { fr: string; en: string }

/** The canvas's texts (D3 v189 `BO-94-parametres`, « Textes d'exemple »), English beside them. */
export const REFUSAL_TEXTS_DEFAULT: Record<TextedReason, Texts> = {
  illegible: {
    fr: 'Ce document n’est pas lisible. Merci d’en déposer une version nette, en entier.',
    en: 'This document is not legible. Please upload a clear copy of the whole document.',
  },
  incomplete: {
    fr: 'Il manque une partie de ce document. Merci de le déposer en entier.',
    en: 'Part of this document is missing. Please upload the whole document.',
  },
  expired: {
    fr: 'Ce document n’est plus valide. Merci d’en déposer un en cours de validité.',
    en: 'This document is no longer valid. Please upload one that is still valid.',
  },
  too_old: {
    fr: 'Ce document est trop ancien. Merci d’en déposer un plus récent.',
    en: 'This document is too old. Please upload a more recent one.',
  },
  wrong_person: {
    fr: 'Ce document n’est pas à votre nom. Merci d’en déposer un à votre nom.',
    en: 'This document is not in your name. Please upload one in your name.',
  },
  declaration_mismatch: {
    fr: 'Ce document ne correspond pas à votre déclaration. Merci de vérifier votre déclaration ou de déposer un autre document.',
    en: 'This document does not match what you declared. Please check your declaration or upload another document.',
  },
  wrong_type: {
    fr: 'Ce n’est pas le document attendu. Merci de déposer le document demandé.',
    en: 'This is not the document expected. Please upload the document requested.',
  },
}

export type ShareableReason = { label: string } & Texts

/**
 * The reasons a refused file may share (D3 v191 `BO-41-refus-motifs-etats`, « Textes
 * d'exemple »). The canvas's reading starts empty, « La liste est à établir avec la conformité
 * de 1vest »; the demo seeds the three it draws for a file. With none, a file is refused
 * without one (`rejectFile`).
 */
export const SHAREABLE_REASONS_DEFAULT: readonly ShareableReason[] = [
  {
    label: 'Dossier incomplet',
    fr: 'Votre dossier est resté incomplet malgré nos demandes. Vous pouvez en ouvrir un nouveau à tout moment.',
    en: 'Your file remained incomplete despite our requests. You can open a new one at any time.',
  },
  {
    label: 'Identité non vérifiée',
    fr: 'Nous n’avons pas pu vérifier votre identité avec les pièces déposées. Vous pouvez ouvrir un nouveau dossier avec d’autres pièces.',
    en: 'We could not verify your identity with the documents uploaded. You can open a new file with other documents.',
  },
  {
    label: 'Résidence hors du périmètre',
    fr: 'Nous ne pouvons pas ouvrir de dossier pour une personne qui réside dans ce pays.',
    en: 'We cannot open a file for a person who lives in this country.',
  },
]

/** A text a client reads: not blank, at most 300 characters, as typed. */
const text = (v: unknown, max: number) =>
  typeof v === 'string' && v.trim().length > 0 && v.length <= max && v === v.trim()

const texts = (v: unknown) => {
  const o = v as Record<string, unknown> | null
  return (
    typeof o === 'object' &&
    o !== null &&
    Object.keys(o).length === 2 &&
    text(o.fr, TEXT_MAX) &&
    text(o.en, TEXT_MAX)
  )
}

/** A label as compliance compares them: case, accents and spaces aside. */
export const labelKey = (label: string) =>
  label.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim()

export const TEXT_CHECKS: Record<string, (v: unknown) => Record<string, string> | null> = {
  // Every reason but « Autre », each in both languages: the client's space exists in both.
  [REFUSAL_TEXTS_PARAMETER]: (v) => {
    const o = v as Record<string, unknown> | null
    return typeof o === 'object' &&
      o !== null &&
      Object.keys(o).length === TEXTED_REASONS.length &&
      TEXTED_REASONS.every((r) => texts(o[r]))
      ? null
      : { value: 'texts_fr_en_per_reason' }
  },
  // A list of reasons, each its label (once) and its two texts; at most 30.
  [SHAREABLE_REASONS_PARAMETER]: (v) => {
    if (!Array.isArray(v) || v.length > 30) return { value: 'reasons_with_texts' }
    const ok = v.every((r) => {
      const o = r as Record<string, unknown> | null
      return (
        typeof o === 'object' &&
        o !== null &&
        Object.keys(o).length === 3 &&
        text(o.label, LABEL_MAX) &&
        text(o.fr, TEXT_MAX) &&
        text(o.en, TEXT_MAX)
      )
    })
    if (!ok) return { value: 'reasons_with_texts' }
    const labels = v.map((r) => labelKey((r as ShareableReason).label))
    return new Set(labels).size === labels.length ? null : { value: 'labels_once' }
  },
}

/** The texts and the reasons as stored, each checked, the default where none is valid. */
export async function refusalSettings(db: Database | Tx) {
  const rows = await db
    .select({ key: t.parameter.key, value: t.parameter.value })
    .from(t.parameter)
    .where(inArray(t.parameter.key, Object.keys(TEXT_CHECKS)))
  const valid = (key: string) => {
    const row = rows.find((r) => r.key === key)
    return row && TEXT_CHECKS[key]?.(row.value) === null ? row.value : undefined
  }
  return {
    texts:
      (valid(REFUSAL_TEXTS_PARAMETER) as Record<TextedReason, Texts> | undefined) ??
      REFUSAL_TEXTS_DEFAULT,
    shareable:
      (valid(SHAREABLE_REASONS_PARAMETER) as ShareableReason[] | undefined) ??
      SHAREABLE_REASONS_DEFAULT,
  }
}
