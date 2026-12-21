import { inArray } from 'drizzle-orm'
import type { Database } from '../db/client'
import * as t from '../db/schema'

/**
 * The investor portal's card of the mobile app (investor PRD 1.13; section 7, « Mobile app card:
 * delay before it is shown again; installation link », BO-94; #603): the days a closed card stays
 * away, and the page « Obtenir l'application » opens on a phone. House parameters, changed by an
 * administrator and logged as the other BO-94 parameters are.
 */
export const APP_CARD_RESHOW_PARAMETER = 'app_card.reshow_days'
export const APP_CARD_INSTALL_PARAMETER = 'app_card.install_url'
/** 30 days (investor PRD, section 7). */
export const APP_CARD_RESHOW_DEFAULT = 30
/** A year at most: a longer delay is a card turned off, which the PRD does not offer. */
export const APP_CARD_RESHOW_MAX = 365

export const validReshow = (v: unknown): v is number =>
  Number.isInteger(v) && (v as number) >= 1 && (v as number) <= APP_CARD_RESHOW_MAX

/** An `https` address, or empty: without a link, the phone's button shows the code. */
export function validInstall(v: unknown): v is string {
  if (v === '') return true
  if (typeof v !== 'string' || v.length > 500) return false
  try {
    const url = new URL(v)
    return url.protocol === 'https:' && url.username === '' && url.password === ''
  } catch {
    return false
  }
}

export const invalidReshow = (v: unknown) => (validReshow(v) ? null : { value: 'days_1_to_365' })
export const invalidInstall = (v: unknown) => (validInstall(v) ? null : { value: 'https_or_empty' })

export type AppCardSettings = { reshowDays: number; installUrl: string | null }

/** What the rows say, a missing or invalid row read as its default. */
export function appCardFrom(rows: { key: string; value: unknown }[]): AppCardSettings {
  const value = (key: string) => rows.find((r) => r.key === key)?.value
  const days = value(APP_CARD_RESHOW_PARAMETER)
  const url = value(APP_CARD_INSTALL_PARAMETER)
  return {
    reshowDays: validReshow(days) ? days : APP_CARD_RESHOW_DEFAULT,
    installUrl: validInstall(url) && url !== '' ? url : null,
  }
}

export async function appCardSettings(db: Database): Promise<AppCardSettings> {
  const rows = await db
    .select({ key: t.parameter.key, value: t.parameter.value })
    .from(t.parameter)
    .where(inArray(t.parameter.key, [APP_CARD_RESHOW_PARAMETER, APP_CARD_INSTALL_PARAMETER]))
  return appCardFrom(rows)
}

/**
 * The settings for an audience: only the investor portal shows the card (PRD 1.13), so another
 * audience's session reads nothing (null, a 404).
 */
export async function appCardFor(
  audience: string | null,
  load: () => Promise<AppCardSettings>,
): Promise<AppCardSettings | null> {
  return audience === 'investor' ? load() : null
}
