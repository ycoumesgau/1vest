import '../client-file.css'
import '../prefill.css'
import { NewClientForm } from '../../../../components/new-client'
import { partner } from '../../../../lib/core'
import { say } from '../../../../lib/format'
import { session } from '../../../../lib/session'
import { partFrom } from '../../../../lib/start'
import { createClient } from '../actions'
import { preparePrefill, readPrefill, savePrefilled } from '../prefill-actions'

/**
 * PAR-22 « Nouveau client » (D2 v118 and v153): « Déposer un document existant » and its review
 * (PAR-23, lot 4), « Saisir les informations » and « Inviter le client à remplir ». The « Foyer »
 * group the frame draws is not built (#794): a client joins a household from it (`?foyer=`).
 */
export default async function NewClient({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const query = await searchParams
  const asked = query.foyer
  // From step 1's « Créer un nouveau client » (D2 v211 PAR-31-revue 5): the way back to the new
  // subscription, with its part when it had one and the firm may still take it.
  const back = query.souscription === '1'
  const part =
    back && typeof query.part === 'string' && /^[0-9a-f-]{36}$/i.test(query.part)
      ? partFrom(await partner.funds(), query.part)
      : null
  // « Ajouter une personne au foyer »: a household of the firm, read by `core`; another is ignored.
  const household =
    typeof asked === 'string' && /^[0-9a-f-]{36}$/i.test(asked)
      ? await partner.household(asked)
      : null
  const { me, locale } = await session()
  // One firm only: an adviser of two names the one, which PAR-22 does not draw; `core` then
  // refuses, and the form says it failed, rather than creating the client in the first firm.
  const firm = me.firms.length === 1 ? (me.firms[0] ?? null) : null
  // The firm's advisers as its clients name them, the signed-in adviser first: `core` keeps no
  // list of a firm's members for the portal yet.
  const all = (await partner.holders({ scope: 'firm' })) ?? { inScope: 0, items: [] }
  const others = [
    ...new Map(
      all.items.flatMap((l) =>
        l.referent && l.referent.id !== me.user.id ? [[l.referent.id, l.referent.name]] : [],
      ),
    ).entries(),
  ]
    .sort((a, b) => a[1].localeCompare(b[1], locale))
    .map(([id, name]) => ({ id, name }))
  const mine = { id: me.user.id, name: me.user.displayName }
  const choices = await partner.fileChoices()
  return (
    <NewClientForm
      action={createClient}
      referents={[mine, ...others]}
      me={mine}
      firm={firm ? { id: firm.adviserFirmId, name: firm.name } : null}
      householdId={household?.id ?? null}
      prefill={{ prepare: preparePrefill, read: readPrefill, save: savePrefilled }}
      bands={choices.bands}
      back={
        back
          ? {
              part: part?.id ?? null,
              label: part
                ? say('partner.journey.from_fund.part', locale, {
                    fund: part.fund,
                    code: part.code,
                  })
                : null,
            }
          : null
      }
      locale={locale}
    />
  )
}
