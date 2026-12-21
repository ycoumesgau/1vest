import { type Locale, t } from '@1vest/i18n'
import { fill, type JourneyStep } from '@1vest/ui'

/** The kit's since the client enters her own amount too (INV-52). */
export { parseEuros } from '@1vest/ui'

export type StepKey = 'client' | 'amount' | 'send' | 'attest'

/**
 * The rail of PAR-31 (D2 v115): « Client et fonds », « Montant et règlement », « Envoi à la
 * cliente », « Parcours de la cliente » (hers), « Attestation d'adéquation » (before or after
 * her). A step done is a link back to it, once the order exists.
 */
export function journeySteps(
  current: StepKey,
  {
    id,
    female,
    attested,
    clientDone,
    changedOn,
    draft,
  }: {
    id: string | null
    female: boolean
    attested?: boolean
    clientDone?: boolean
    /** The day the client asked a change (D2 v116, PAR-32 state 5): said under her step. */
    changedOn?: string
    /**
     * The order is still a draft: « Client et fonds » is a link back to it, to change the client
     * or the fund (D2 PAR-31 « Modifier le client ou le fonds »).
     */
    draft?: boolean
  },
  locale: Locale,
): JourneyStep[] {
  const f = female ? '.f' : ''
  const order: StepKey[] = ['client', 'amount', 'send']
  // On the attestation, the adviser's three steps are behind.
  const at = current === 'attest' ? order.length : order.indexOf(current)
  const state = (key: StepKey, index: number): JourneyStep['state'] =>
    key === current ? 'current' : index < at ? 'done' : 'todo'
  const href = (path: string) => (id ? `/souscriptions/${id}/${path}` : undefined)
  return [
    {
      label: t('partner.journey.step.client', locale),
      state: state('client', 0),
      href: draft && current !== 'client' ? href('client') : undefined,
    },
    {
      label: t('partner.journey.step.amount', locale),
      state: state('amount', 1),
      href: at > 1 ? href('montant') : undefined,
    },
    {
      label: t(`partner.journey.step.send${f}` as 'partner.journey.step.send', locale),
      state: current === 'attest' ? 'done' : state('send', 2),
      href: current === 'attest' ? href('envoi') : undefined,
    },
    {
      label: t(
        `partner.journey.step.client_journey${f}` as 'partner.journey.step.client_journey',
        locale,
      ),
      state: clientDone ? 'done' : 'todo',
      meta: changedOn
        ? fill(t('partner.journey.step.client_journey.changed', locale), { date: changedOn })
        : t(
            `partner.journey.step.client_journey.meta${f}` as 'partner.journey.step.client_journey.meta',
            locale,
          ),
    },
    {
      label: t('partner.journey.step.attest', locale),
      state: current === 'attest' ? 'current' : attested ? 'done' : 'todo',
      meta: t(`partner.journey.step.attest.meta${f}` as 'partner.journey.step.attest.meta', locale),
    },
  ].map((s) => (s.state === 'done' ? s : { ...s, href: undefined })) as JourneyStep[]
}

/** « 3,00 » % to basis points; null when empty. */
export function parsePercent(text: string | null): number | null {
  if (!text?.trim()) return null
  const clean = text.replace(/[\s %]/g, '').replace(',', '.')
  if (!/^\d+(\.\d{1,2})?$/.test(clean)) return Number.NaN
  return Math.round(Number(clean) * 100)
}

/**
 * Where « Montant et règlement » leads once saved: the next step of a draft (« Envoi »), or the
 * attestation of an order back with the adviser (a change the client asked, D2 v116 PAR-32 state
 * 5), which is attested again before it goes back to the client's signature.
 */
export function afterAmount(id: string, status: string | undefined): string {
  const base = `/souscriptions/${id}`
  return status === 'awaiting_adviser' ? `${base}/attestation` : `${base}/envoi`
}

/**
 * A class's minimum in units when it has no NAV yet to read it at: the order cannot be taken
 * (#617; D2 v170 `PAR-31-minimum`, state 3 g). Null for a minimum in euros, or once a NAV exists.
 */
export const unitsWithoutNav = (
  cls: { minimumUnits?: number | null; nav?: { value: string } | null } | undefined,
) => (cls?.minimumUnits && !cls.nav ? cls.minimumUnits : null)
