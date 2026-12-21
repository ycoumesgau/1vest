import { type Locale, type MessageKey, t } from '@1vest/i18n'
import type { EntryJourney, EntrySpace, EntryView } from '@1vest/ui'
import type { Audience, DemoProfile } from '../core'
import type { CatalogueJourney } from './api'

/**
 * The demonstration's entry (D0 v138) from `core`'s data, in the reader's language: the people of
 * the three spaces (EntryHome, PeopleBySpace) and the guided journeys as their list and detail
 * show them (JourneyRows, JourneyDetail). Plain data: the home's page and the portals'
 * `/parcours/catalogue` serve it alike.
 */

/** A journey as a page or the catalogue's route hands it to the browser: its limit as words. */
export type EntryJourneyData = Omit<EntryJourney, 'limit'> & {
  limit?: { title: string; text: string }
}

/** `{{name}}` filled as the kit's `fill` does: this module serves a route too, outside React. */
const fill = (text: string, values: Record<string, string>) =>
  text.replace(/\{\{(\w+)\}\}/g, (_, name: string) => values[name] ?? `{{${name}}}`)

const say = (key: string, locale: Locale, values: Record<string, string> = {}) => {
  const text = t(key as MessageKey, locale)
  return text === undefined ? '' : fill(text, values)
}
const gender = (p: Pick<DemoProfile, 'civility'>) => (p.civility === 'Mme' ? 'f' : 'm')

/** J7, J8 and J9: one run for everyone, joined where it stands (PRD 6.6). */
const SHARED = new Set(['J7', 'J8', 'J9'])

/** « Avec Julien Abadie, conseiller · Espace partenaires ». */
function whoOf(
  profile: string | undefined,
  space: EntryView['steps'][number]['space'] | undefined,
  profiles: readonly DemoProfile[],
  locale: Locale,
) {
  const p = profiles.find((x) => x.key === profile)
  const who = p
    ? // The role alone (« conseiller »): the space follows, the firm is the profile's own.
      `${p.name}, ${say(`portal.who.${p.role}.${gender(p)}`, locale, { place: '' }).replace(/\s*·\s*$/, '')}`
    : t('ui.entry.who.client', locale)
  return fill(t('ui.entry.who', locale), {
    who,
    space: space ? say(`ui.entry.space.${space}`, locale) : '',
  })
}

/**
 * The offered journeys as the entry shows them. A journey's ways to start are its entries that
 * start at step 1 (D0 v138: the owner retired the starts further on, 8 December 2026); each lists
 * its own steps, from `core`'s path.
 */
export function entryJourneysOf(
  catalogue: readonly CatalogueJourney[],
  profiles: readonly DemoProfile[],
  locale: Locale,
): EntryJourneyData[] {
  return catalogue.map((j) => {
    const firsts = j.entries.filter((e) => (e.step ?? 1) === 1)
    const views: EntryView[] = (firsts.length ? firsts : j.entries.slice(0, 1)).map((e) => {
      const path = e.path ?? []
      const purpose = say(`demo.journey.${j.id}.${e.id}.purpose`, locale)
      return {
        id: e.id,
        label: say(`ui.entry.view.${e.id}`, locale) || e.id,
        who: whoOf(path[0]?.profile ?? e.profile, path[0]?.app ?? e.app, profiles, locale),
        steps: path.map((s) => ({
          text: say(`demo.journey.${j.id}.${s.text}.label`, locale),
          space: s.app,
        })),
        ...(purpose ? { purpose } : {}),
      }
    })
    return {
      id: j.id,
      kind: j.kind,
      title: say(`demo.journey.${j.id}.title`, locale),
      minutes: j.minutes,
      purpose: say(`demo.journey.${j.id}.purpose`, locale),
      roles: say(`demo.journey.${j.id}.roles`, locale),
      views,
      choice: j.kind === 'play' ? 'start' : 'view',
      progress:
        j.progress.state === 'doing'
          ? { state: 'doing', step: j.progress.step, steps: j.progress.steps }
          : { state: j.progress.state },
      ...(j.progress.state === 'doing' && j.progress.entry ? { entry: j.progress.entry } : {}),
      availability: j.availability,
      ...(j.capped?.includes('assistant')
        ? {
            limit: {
              title: t('assistant.cap.title', locale),
              text: t('ui.guide.limit.assistant', locale),
            },
          }
        : {}),
      ...(j.full ? { full: j.full } : {}),
      ...(SHARED.has(j.id) ? { shared: true } : {}),
    }
  })
}

/** The three spaces in the tabs' order, each with its people (`core`'s profiles). */
export function entrySpacesOf(
  profiles: readonly DemoProfile[],
  hosts: Record<Audience, string>,
  locale: Locale,
): EntrySpace[] {
  return (['investor', 'partner', 'backoffice'] as const).map((audience) => ({
    id: audience,
    name: t(`app.${audience}.name`, locale),
    sub: t(`portal.profiles.sub.${audience}`, locale),
    href: hosts[audience],
    ...(/^https?:\/\//.test(hosts[audience])
      ? { host: hosts[audience].replace(/^https?:\/\//, '').replace(/\/$/, '') }
      : {}),
    tab: t(`portal.entry.tab.${audience}`, locale),
    people: profiles
      .filter((p) => p.audience === audience)
      .map((p) => ({
        id: p.key,
        name: p.name,
        role: say(`portal.role.${p.role}.${gender(p)}`, locale, { place: p.place ?? '' }),
        story: say(`portal.story.${p.key}`, locale),
      })),
  }))
}

/** The home's and the banner's count: the journeys done, those in progress. */
export function entryProgressOf(catalogue: readonly CatalogueJourney[]) {
  return {
    done: catalogue.filter((j) => j.ended || j.progress.state === 'done').length,
    doing: catalogue.filter((j) => j.progress.state === 'doing').length,
    /** Begun once at least, done or under way, each counted once (the panel's « 2 sur 13 »). */
    begun: catalogue.filter((j) => j.ended || j.progress.state !== 'new').length,
    total: catalogue.length,
  }
}
