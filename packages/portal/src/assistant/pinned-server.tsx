import type { Locale } from '@1vest/i18n'
import { Suspense } from 'react'
import { callCore } from '../core'
import { caller } from '../session'
import { type PinItem, PinnedViews } from './pinned'
import { maxOf, PINS_TIMEOUT_MS } from './pins'

type Audience = 'investor' | 'partner'

/** A home's pins and the most it holds (#510). */
export type Pins = { items: PinItem[]; max: number | null }

/**
 * The session's pins of this home (`GET …/assistant/pins`, #447, #491, #510): each filled now by
 * core, or their titles alone before the figures (`fill: false`). No pin when core holds none for
 * this person or refuses her the assistant (4xx); null when they could not be read (core failing or
 * out of reach), which both homes draw with « Réessayer » (D2 state 5, D1 v242).
 */
export async function readPins(
  audience: Audience,
  locale: Locale,
  fill = true,
): Promise<Pins | null> {
  const answer = await callCore(`${audience}/assistant/pins`, {
    ...(await caller()),
    query: fill ? { locale } : { locale, fill: 'false' },
    signal: AbortSignal.timeout(PINS_TIMEOUT_MS),
  }).catch(() => null)
  if (!answer) return null
  if (answer.status >= 400 && answer.status < 500) return { items: [], max: null }
  if (answer.status !== 200) return null
  const body = (await answer.json().catch(() => null)) as { items?: unknown } | null
  if (!Array.isArray(body?.items)) return null
  return { items: body.items as PinItem[], max: maxOf(body) ?? null }
}

/**
 * The views filled now, in place of their titles; when they could not be read, each title known
 * keeps its place with its own « Réessayer » (D2 v159 `PAR-10-vues` state 5).
 */
async function Filled({
  audience,
  locale,
  titles = null,
}: {
  audience: Audience
  locale: Locale
  titles?: Pins | null
}) {
  const pins = await readPins(audience, locale)
  if (!pins && titles) {
    return (
      <PinnedViews
        audience={audience}
        items={titles.items}
        max={titles.max}
        failed
        locale={locale}
      />
    )
  }
  return (
    <PinnedViews audience={audience} items={pins?.items ?? null} max={pins?.max} locale={locale} />
  )
}

/**
 * « Vues épinglées » of a home (INV-10, PAR-10), read on the server when the home opens: the
 * titles first, each view waiting for its figures (D2 v159 `PAR-10-vues` state 3), on both homes
 * (the owner, 8 December 2026: the investor's home showed nothing while its views were filled,
 * as if a second pin had taken the first away).
 */
export async function PinnedViewsSection({
  audience,
  locale,
}: {
  audience: Audience
  locale: Locale
}) {
  const titles = await readPins(audience, locale, false)
  if (!titles || titles.items.length === 0) {
    return <PinnedViews audience={audience} items={titles?.items ?? null} locale={locale} />
  }
  return (
    <Suspense
      fallback={
        <PinnedViews
          audience={audience}
          items={titles.items}
          max={titles.max}
          loading
          locale={locale}
        />
      }
    >
      <Filled audience={audience} locale={locale} titles={titles} />
    </Suspense>
  )
}
