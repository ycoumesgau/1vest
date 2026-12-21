import { sql } from 'drizzle-orm'
import {
  boolean,
  check,
  date,
  foreignKey,
  index,
  integer,
  jsonb,
  primaryKey,
  text,
  uuid,
} from 'drizzle-orm/pg-core'
import { app, at, createdAt, id, updatedAt, visitorMark } from './_schema'
import { locale } from './enums'
import { shareClass } from './funds'
import { household } from './households'
import { appUser, holder, organisation } from './parties'

/** PAR-71's six sections, the closed list of components (« Contenu »). */
export const PACK_SECTION_KINDS = [
  'portfolio',
  'look_through',
  'fund_life',
  'fund_presented',
  'file',
  'next_steps',
] as const
export type PackSectionKind = (typeof PACK_SECTION_KINDS)[number]

/**
 * A section of a pack, in the adviser's order. `facts` are read from the assistant's tools with
 * their dates, never written by the model; `text` is the section's short commentary, the model's
 * until the adviser writes it (`textByHand`), with the facts it was written with (`textFacts`, a
 * digest, and `textFactsOn`, the day they were read: D2 v163 `PAR-71-regenerer`).
 */
export type PackSection = {
  kind: PackSectionKind
  /** « Fonds présenté »: the share class it presents. */
  shareClassId?: string
  kept: boolean
  text: string | null
  textByHand: boolean
  textFacts: string | null
  textFactsOn: string | null
  facts: Record<string, unknown>
  /** The digest of `facts`, to tell a kept text whose figures changed. */
  factsDigest: string
}

/**
 * PAR-71 « Dossier de rendez-vous » (#437 step 3, agreed on #558): one row per pack, for a client
 * or a household of the adviser's firm. A regeneration rewrites the row; the timeline keeps each
 * step. No PDF is kept for a download: a shared pack is filed as a document per client.
 */
export const meetingPack = app.table(
  'meeting_pack',
  {
    id: id(),
    /** The visitor whose request made it (PRD 50, 6.2): the display filter's key. */
    visitorId: visitorMark(),
    adviserFirmId: uuid('adviser_firm_id')
      .notNull()
      .references(() => organisation.id),
    holderId: uuid('holder_id').references(() => holder.id),
    /** A household of the pack's firm (`household_firm_key`). */
    householdId: uuid('household_id'),
    /** « Objet du rendez-vous »: point annuel, présentation d'un fonds, mise à jour, autre. */
    purpose: text('purpose').notNull(),
    purposeText: text('purpose_text'),
    language: locale('language').notNull().default('fr'),
    sections: jsonb('sections').$type<PackSection[]>().notNull().default(sql`'[]'::jsonb`),
    /** « Mot du conseiller »: a draft proposed, the adviser's once written. */
    note: text('note'),
    noteByHand: boolean('note_by_hand').notNull().default(false),
    /** The last assembly asked; it runs while neither `assembled_at` nor the failure is later. */
    assemblyRequestedAt: at('assembly_requested_at').notNull(),
    assembledAt: at('assembled_at'),
    /** Who asked the assembly that succeeded last (« Assemblé le … par … »). */
    assembledBy: uuid('assembled_by').references(() => appUser.id),
    assemblyFailedAt: at('assembly_failed_at'),
    /**
     * « Le rendez-vous » changed (its purpose or its funds, D2 v164 state 3): while later than
     * `assembled_at`, the pack is read, exported and shared only once regenerated.
     */
    meetingChangedAt: at('meeting_changed_at'),
    /** « J'ai relu ce document »; cleared by any change and by a regeneration. */
    validatedAt: at('validated_at'),
    validatedBy: uuid('validated_by').references(() => appUser.id),
    /**
     * « Date du rendez-vous » (D2 v182 `PAR-71-date-partage`, #761): the adviser's, else the day
     * « J'ai relu » was ticked (the last tick once emptied); never after today in Paris. It dates
     * the annual review recorded from the pack and the cover, never a figure: a change asks no
     * regeneration.
     */
    meetingOn: date('meeting_on'),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => appUser.id),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    check('meeting_pack_for', sql`(${t.holderId} IS NULL) <> (${t.householdId} IS NULL)`),
    check(
      'meeting_pack_purpose',
      sql`${t.purpose} IN ('annual_review', 'fund_presentation', 'file_update', 'other')`,
    ),
    check(
      'meeting_pack_purpose_text',
      sql`(${t.purpose} = 'other') = (${t.purposeText} IS NOT NULL)
        AND (${t.purposeText} IS NULL OR char_length(${t.purposeText}) BETWEEN 1 AND 120)`,
    ),
    check('meeting_pack_validated', sql`(${t.validatedAt} IS NULL) = (${t.validatedBy} IS NULL)`),
    check('meeting_pack_assembled', sql`(${t.assembledAt} IS NULL) = (${t.assembledBy} IS NULL)`),
    foreignKey({
      name: 'meeting_pack_household_fk',
      columns: [t.householdId, t.adviserFirmId],
      foreignColumns: [household.id, household.adviserFirmId],
    }),
    index('meeting_pack_holder_idx').on(t.holderId, t.createdAt),
    index('meeting_pack_household_idx').on(t.householdId, t.createdAt),
  ],
)

/** « Fonds à présenter »: open classes of the firm's agreements, in the adviser's order. */
export const meetingPackFund = app.table(
  'meeting_pack_fund',
  {
    meetingPackId: uuid('meeting_pack_id')
      .notNull()
      .references(() => meetingPack.id, { onDelete: 'cascade' }),
    shareClassId: uuid('share_class_id')
      .notNull()
      .references(() => shareClass.id),
    position: integer('position').notNull(),
  },
  (t) => [
    primaryKey({ name: 'meeting_pack_fund_pk', columns: [t.meetingPackId, t.shareClassId] }),
    check('meeting_pack_fund_position', sql`${t.position} >= 0`),
  ],
)
