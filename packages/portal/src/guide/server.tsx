import { type Locale, t } from '@1vest/i18n'
import { type JourneyCardData, JourneyProgress } from '@1vest/ui'
import { cache } from 'react'
import { caller } from '../session'
import { type CatalogueJourney, guideApi, guideRuns, type RunLine } from './api'
import { SeenJourneysList } from './client'
import { progressOf } from './progress'

/**
 * The guide layer's data for a page, read once per request: the offered catalogue with this
 * browser's progress (none while the layer is dormant: then nothing of it shows).
 */
export const guideCatalogue = cache(
  async (): Promise<CatalogueJourney[]> => guideApi.journeys(await caller()),
)

const text = (key: string, locale: Locale) =>
  (t as (key: string, locale: Locale) => string | undefined)(key, locale) ?? ''

/** A journey of `core`'s catalogue as its card shows it, in the reader's language. */
export function cardOf(j: CatalogueJourney, locale: Locale): JourneyCardData {
  const several = j.entries.length > 1
  return {
    id: j.id,
    kind: j.kind,
    title: text(`demo.journey.${j.id}.title`, locale),
    minutes: j.minutes,
    spaces: j.spaces,
    who: text(`demo.journey.${j.id}.who`, locale),
    professions: j.professions,
    ...(several
      ? {
          entries: j.entries.map((e) => ({
            id: e.id,
            label: text(`demo.journey.${j.id}.entry.${e.id}`, locale),
            professions: e.professions,
          })),
          entryNames: text(`demo.journey.${j.id}.entries`, locale),
        }
      : { entries: j.entries.map((e) => ({ id: e.id, label: '', professions: e.professions })) }),
    progress:
      j.progress.state === 'doing'
        ? { state: 'doing', step: j.progress.step, steps: j.progress.steps }
        : { state: j.progress.state },
    availability: j.availability,
    // DL-16, PRD 6.7: the day's ceiling of a function it spends, said before « Commencer ».
    ...(j.capped?.includes('assistant')
      ? {
          limit: (
            <>
              <b>{text('assistant.cap.title', locale)}</b>{' '}
              {text('ui.guide.limit.assistant', locale)}
            </>
          ),
        }
      : {}),
    // D0 v130: the day's files to play used up.
    ...(j.full ? { full: j.full } : {}),
  }
}

/** The address of the presentation video, set in the CMS (`demo.video.url`), read in French. */
export function videoAddress() {
  return t('demo.video.url', 'fr')
}

const day = (at: string, locale: Locale) =>
  new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : 'fr-FR', {
    timeZone: 'Europe/Paris',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(new Date(at))

/**
 * DL-12's progress book and its three collections, from the catalogue; this browser's runs give
 * « Terminé le » while they last (a reset erases them, the progress stays).
 */
export async function guideProgress(catalogue: CatalogueJourney[]) {
  const runs = catalogue.length ? await guideRuns(await caller()) : []
  return { ...progressOf(catalogue), runs }
}

/**
 * « Ce que j'ai vu » (DL-12, D0 v120 `JourneyProgress`): the journeys played from this browser,
 * in progress then done, each with « Reprendre » or « Rejouer ». Each posts the journey to the
 * guide's route of the home's portal.
 */
export async function SeenJourneys({ locale }: { locale: Locale }) {
  const catalogue = await guideCatalogue()
  const { runs, ...book } = await guideProgress(catalogue)
  const last = (id: string) =>
    runs
      .filter((r: RunLine) => r.journey === id && r.state === 'ended' && r.endedAt)
      .map((r) => r.endedAt as string)
      .sort()
      .at(-1)
  return (
    <div className="iv-seen">
      <p className="iv-guidedemo__crumb">
        <a className="iv-link" href="/">
          {t('ui.guide.seen.home', locale)}
        </a>
        {' · '}
        {t('ui.guide.progress.seen', locale)}
      </p>
      <h1 className="iv-t-title-2">{t('ui.guide.progress.seen', locale)}</h1>
      <p className="iv-seen__lead">{t('ui.guide.seen.lead', locale)}</p>
      {catalogue.length > 0 && (
        <JourneyProgress
          done={book.done}
          total={book.total}
          collections={book.collections}
          locale={locale}
        />
      )}
      <SeenJourneysList
        doing={catalogue.flatMap((j) =>
          j.progress.state === 'doing'
            ? [
                {
                  id: j.id,
                  kind: j.kind,
                  title: text(`demo.journey.${j.id}.title`, locale),
                  step: j.progress.step,
                  steps: j.progress.steps,
                  action: '/parcours/reprendre',
                },
              ]
            : [],
        )}
        done={catalogue.flatMap((j) => {
          // Finished once, and not being played again: that run is « en cours » above.
          if (!j.ended || j.progress.state === 'doing') return []
          const on = last(j.id)
          return [
            {
              id: j.id,
              kind: j.kind,
              title: text(`demo.journey.${j.id}.title`, locale),
              ...(on ? { doneOn: day(on, locale) } : {}),
              action: '/parcours/rejouer',
            },
          ]
        })}
        locale={locale}
      />
    </div>
  )
}
