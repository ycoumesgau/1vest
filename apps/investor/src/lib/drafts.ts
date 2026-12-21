import type { Fund, Subscription } from './core'

/**
 * Her own drafts (D1 v236): opened from « Souscrire » (INV-31), sent to no one, which she
 * resumes or deletes. `core` shows a draft to its initiator only.
 */

/** The statuses in which « Continuer » on the declarations completes the order (`core`'s `complete`): her draft, and an order back to her. */
export const TO_COMPLETE = ['draft', 'awaiting_investor']

/** The day in Paris of a moment, as `YYYY-MM-DD`: the day the screens write (`x.day`). */
export const parisDay = (iso: string) =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Paris',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(iso))

/** Where « Supprimer le brouillon » lands (D1 `SouscriptionsBrouillonSupprime`). */
export const deletedHref = (sub: Pick<Subscription, 'fundId' | 'createdAt'>) =>
  `/souscriptions?supprime=${encodeURIComponent(sub.fundId)}&le=${parisDay(sub.createdAt)}`

/**
 * The draft just deleted, as INV-33 says it: its fund from the catalogue and the day it was
 * started. Nothing for a fund the catalogue does not hold or a day that is not one.
 */
export function deletedOf(
  query: { supprime?: string; le?: string },
  catalogue: Pick<Fund, 'id' | 'name'>[],
): { fund: string; day: string } | null {
  const fund = query.supprime ? catalogue.find((f) => f.id === query.supprime) : undefined
  const day = query.le
  if (!fund || !day || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return null
  const at = new Date(`${day}T12:00:00Z`)
  if (Number.isNaN(at.getTime()) || at.toISOString().slice(0, 10) !== day) return null
  return { fund: fund.name, day: `${day}T12:00:00Z` }
}

/** Her newest draft on a fund, for the holder she subscribes as (D1 `FondsBrouillonExistant`). */
export function draftOn(
  subs: Pick<Subscription, 'id' | 'status' | 'fundId' | 'holderId' | 'createdAt'>[],
  fundId: string,
  holder: string | null,
) {
  return subs
    .filter(
      (s) =>
        s.status === 'draft' &&
        s.fundId === fundId &&
        (!holder || !s.holderId || s.holderId === holder),
    )
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0]
}
