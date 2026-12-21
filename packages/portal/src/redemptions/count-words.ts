import { type Locale, type MessageKey, t } from '@1vest/i18n'
import { fill } from '@1vest/ui'

/**
 * What `core` counts under the investor's « Portefeuille », by kind, and the words of each; for
 * an LP team, the capital calls to pay its « Portefeuille » carries (D1 v286 `Navigation`, #573),
 * and the votes its signatory can give (D1 (suite) v57, INV-28).
 */
const NAMED: readonly [kinds: readonly string[], words: string][] = [
  // D1 v282 (#774): a direct order not yet sent, then the orders to read and sign (one prepared
  // by the adviser, one awaiting signatures, a team's included), grouped as one kind.
  [['subscription.to_complete'], 'inv.rach.count.complete'],
  [['subscription.awaiting_investor', 'subscription.awaiting_signature'], 'inv.rach.count.sign'],
  [['redemption.awaiting_confirmation'], 'inv.rach.count.confirm'],
  [['capital_call.to_pay'], 'portal.count.pay'],
  [['consultation.to_vote'], 'portal.count.vote'],
]

const plural = (base: string, count: number, values: Record<string, string>, locale: Locale) =>
  fill(t(`${base}.${count === 1 ? 'one' : 'many'}` as MessageKey, locale), {
    count: String(count),
    ...values,
  })

/**
 * What « Portefeuille »'s count says after its name, and the « Opérations » tab's (D1 v276, v282
 * `NavigationRachatEtats`, #774): « , 1 action à faire : 1 demande de rachat à confirmer »; with
 * a subscription, « , 2 actions à faire : 1 souscription à signer, 1 demande de rachat à
 * confirmer »; an LP team's, « , 1 action à faire : 1 appel de fonds à payer » (D1 v286). Subscriptions first, then redemptions. Undefined when it holds what these words do
 * not name (another kind or another level): the kit's words say the count then.
 */
export function portfolioWords(
  section: { kinds: Record<string, number>; block?: number; info?: number; unread?: number },
  locale: Locale,
): string | undefined {
  if ((section.block ?? 0) + (section.info ?? 0) + (section.unread ?? 0) > 0) return undefined
  const known = new Set(NAMED.flatMap(([kinds]) => kinds))
  if (Object.entries(section.kinds).some(([kind, n]) => n > 0 && !known.has(kind))) return undefined
  const counted = (kinds: readonly string[]) =>
    kinds.reduce((sum, kind) => sum + (section.kinds[kind] ?? 0), 0)
  const parts = NAMED.flatMap(([kinds, words]) => {
    const n = counted(kinds)
    return n > 0 ? [plural(words, n, {}, locale)] : []
  })
  if (parts.length === 0) return undefined
  const total = NAMED.reduce((sum, [kinds]) => sum + counted(kinds), 0)
  return `${t('ui.tabs.points.and', locale)}${plural(
    'inv.rach.count.head',
    total,
    { parts: parts.join(t('ui.tabs.points.and', locale)) },
    locale,
  )}`
}

/**
 * An LP team's « Portefeuille » holds both `core` sections (D1 v286 `Navigation`): the capital
 * calls under `commitments`, and what `core` still counts under `portfolio` for the team's
 * holders (a redemption to confirm, a retail subscription to sign), summed level by level and
 * kind by kind. Undefined when `core` counts neither.
 */
export function lpSection<S extends { kinds: Record<string, number> } & Record<string, unknown>>(
  ...sections: (S | undefined)[]
): S | undefined {
  const present = sections.filter((s): s is S => Boolean(s))
  if (present.length === 0) return undefined
  const out: Record<string, unknown> = { kinds: {} }
  const kinds = out.kinds as Record<string, number>
  for (const s of present)
    for (const [key, v] of Object.entries(s)) {
      if (key === 'kinds')
        for (const [kind, n] of Object.entries(s.kinds)) kinds[kind] = (kinds[kind] ?? 0) + n
      else if (typeof v === 'number') out[key] = ((out[key] as number | undefined) ?? 0) + v
    }
  return out as S
}
