'use server'

import { redirect } from 'next/navigation'
import { api, holderId, write } from '@/lib/core'
import { FILE_OPEN } from '@/lib/file-context'
import { institutionalPath } from '@/lib/tunnel'
import { resumeOf } from '@/lib/welcome'

/**
 * INV-04's « J'ai lu et j'accepte »: the notice accepted once, with the language chosen
 * (`core`'s `me/welcome`), then INV-40 « Avant de commencer » for a client on her own whose
 * file is still to make (D1 `Bienvenue`, frames 6.23), else the space: an invited client's
 * adviser prepares her order, and the home leads her to it. A failure stays on the card and
 * says so.
 */
export async function acceptWelcome(
  locale: 'fr' | 'en',
): Promise<{ failed: true; status: number }> {
  const answer = await write('me/welcome', { locale })
  if (answer.status !== 200 && answer.status !== 201) return { failed: true, status: answer.status }
  const holder = await holderId()
  const [owner, file] = holder ? await Promise.all([api.holder(holder), api.file(holder)]) : []
  if (owner && !owner.adviserFirmId && file && FILE_OPEN.includes(file.status))
    redirect('/dossier/avant-de-commencer')
  redirect('/')
}

/**
 * « Continuer » for a member of an LP team (D1 v270 `BienvenueInstit`, #721 point 16): the same
 * gate passed without the retail-client notice, which does not apply to them, then where they were
 * going (`resume`, checked again here: phase 1 of a subscription), else an outside adviser's
 * subscription at its current step, else the space.
 */
export async function continueWelcome(
  resume: string | null,
  locale: 'fr' | 'en',
): Promise<{ failed: true; status: number }> {
  const answer = await write('me/welcome', { locale, notice: false })
  if (answer.status !== 200 && answer.status !== 201) return { failed: true, status: answer.status }
  const next = resumeOf(resume)
  if (next) redirect(next)
  // An outside adviser: their subscription, at its current step (D1 (suite) v4, « Continuer »).
  const scope = await api.welcome().catch(() => null)
  redirect(
    scope?.scope === 'subscription'
      ? await institutionalPath(scope.subscriptionId).catch(() => '/')
      : '/',
  )
}
