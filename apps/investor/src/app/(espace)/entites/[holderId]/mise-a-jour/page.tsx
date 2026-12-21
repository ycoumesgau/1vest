import { keys, t } from '@1vest/i18n'
import { redirect } from 'next/navigation'
import { EntityUpdateScreen, type ShownCard } from '@/components/entity-update'
import { readEntityUpdate, type UpdateCard, type UpdateCardKey } from '@/lib/entities'
import { countryName } from '@/lib/entity-tax'
import { groupId } from '@/lib/group'
import { readTeam } from '@/lib/team'
import { sayer, type Texts } from '@/lib/text'
import './mise-a-jour.css'

/**
 * INV-71 « Mettre à jour le dossier de … » (D1 v249 `EntitesMiseAJour`; D1 suite v52
 * `EntitesEtats` 12 a-c, `MEntites` 13 c-e): the cards of the entity's open update as `core`
 * reads them (`GET holders/{id}/entity-file/update`), each confirmed as it stands, then the
 * update signed by a code and sent. No update open (never opened, or sent) leads back to
 * « Entités ». « Modifier » and « Fournir » open the card's section outside any order, back to
 * the update (D1 (suite) v61 4, #1224); « Enregistrer » there lands here with `?enregistre=` and
 * the card's toast (4 d).
 */
export default async function EntityUpdatePage({
  params,
  searchParams,
}: {
  params: Promise<{ holderId: string }>
  searchParams: Promise<{ enregistre?: string | string[] }>
}) {
  const { holderId } = await params
  const { enregistre } = await searchParams
  const x = await sayer()
  const update = await readEntityUpdate(holderId)
  // No frame draws a reader on the update: one who may not fill it stays on « Entités ».
  if (!update || !update.mayAct) redirect('/entites')
  const group = await groupId()
  const team = group ? await readTeam(group) : null
  // Who confirms the team's access once the update is sent (v52 12 b, 12 c).
  const manages =
    !!team && (team.reader.managesGroup || team.reader.managesHolders.includes(update.holderId))
  const managers = (team?.members ?? [])
    .filter(
      (m) =>
        m.role === 'team_admin' &&
        (m.scope.kind === 'client_group' ||
          (m.scope.kind === 'holder' && m.scope.id === update.holderId)),
    )
    .map((m) => m.user.name)
  const texts = Object.fromEntries(
    keys.filter((k) => k.startsWith('inv.entities.u.')).map((k) => [k, t(k, x.l)]),
  )
  return (
    <EntityUpdateScreen
      holderId={update.holderId}
      name={update.name}
      mayAct={update.mayAct}
      cards={update.cards.map((card) => shown(card, update.holderId, x))}
      manages={manages}
      saved={
        typeof enregistre === 'string' &&
        update.cards.some((c) => c.key === enregistre && c.state === 'changed')
          ? (enregistre as UpdateCardKey)
          : null
      }
      managers={[...new Set(managers)]}
      texts={texts}
      locale={x.l}
    />
  )
}

/** Each card's section outside any order (INV-62 to INV-66, #1176), as its page's address. */
const SECTION: Record<UpdateCardKey, string> = {
  identity: 'identite',
  ownership: 'detention',
  people: 'personnes',
  tax: 'fiscalite',
  funds_and_account: 'origine',
}

/** A card as the screen draws it: its title, its lines, what it owes, its done sentence. */
function shown(card: UpdateCard, holderId: string, x: Texts): ShownCard {
  const none = x.say('inv.entities.u.none')
  const s = card.summary
  const items: { label: string; value: string }[] = []
  switch (s.card) {
    case 'identity': {
      const a = s.address
      const seat = a
        ? [a.line1, [a.postalCode, a.city].filter(Boolean).join(' ')].filter(Boolean).join(', ')
        : ''
      items.push(
        { label: x.say('inv.entities.u.name'), value: s.legalName ?? none },
        { label: x.say('inv.entities.u.seat'), value: seat || none },
      )
      if (s.purpose) items.push({ label: x.say('inv.entities.u.purpose'), value: s.purpose })
      break
    }
    case 'ownership':
      items.push({
        label: x.say('inv.entities.u.owners'),
        value: s.owners
          ? s.owners
              .map((o) =>
                o.shareBp === null
                  ? o.name
                  : x.say('inv.entities.u.owner.share', { name: o.name, share: x.rate(o.shareBp) }),
              )
              .join('. ')
          : x.say('inv.entities.u.owners.pending'),
      })
      break
    case 'people':
      // The pieces the card owes say themselves (v249: « Pièce d'identité d'Hugues Montclar »).
      if (!card.owed.some((o) => o.kind === 'person_id_document'))
        items.push({
          label: x.say('inv.entities.u.persons'),
          value:
            s.persons === 1
              ? x.say('inv.entities.u.persons.one')
              : x.say('inv.entities.u.persons.many', { n: s.persons }),
        })
      break
    case 'tax':
      items.push(
        {
          label: x.say('inv.entities.u.residence'),
          value: s.country ? countryName(s.country, x) : none,
        },
        {
          label: x.say('inv.entities.u.status'),
          value:
            s.crs && STATUSES.includes(s.crs)
              ? x.say(`inv.et.status.${s.crs}` as 'inv.et.status.passive_nfe')
              : none,
        },
      )
      break
    case 'funds_and_account':
      items.push({ label: x.say('inv.entities.u.iban'), value: s.iban ?? none })
      break
  }
  for (const owed of card.owed)
    items.push(
      owed.kind === 'person_id_document'
        ? {
            label: x.say('inv.entities.u.piece', { name: owed.name }),
            value: x.say('inv.entities.u.piece.expired', { date: x.day(owed.expiresOn) }),
          }
        : {
            label: x.say('inv.entities.u.item'),
            value:
              owed.status === 'rejected'
                ? x.say('inv.entities.u.item.rejected')
                : owed.status === 'expired' && owed.expiresOn
                  ? x.say('inv.entities.u.item.expired', { date: x.day(owed.expiresOn) })
                  : x.say('inv.entities.u.item.requested'),
          },
    )
  const person = card.owed.find((o) => o.kind === 'person_id_document')
  const renewed = card.renewed[0]
  const done =
    card.state === 'changed' && card.at
      ? x.say(card.byYou ? 'inv.entities.u.changed.you' : 'inv.entities.u.changed.other', {
          date: x.day(card.at),
        })
      : card.state === 'confirmed' && renewed && card.at === renewed.at
        ? renewed.what.kind === 'person_piece'
          ? x.say('inv.entities.u.renewed.person', {
              name: renewed.what.name,
              date: x.day(renewed.at),
            })
          : x.say('inv.entities.u.renewed.item', { date: x.day(renewed.at) })
        : card.state === 'confirmed' && card.at
          ? x.say(card.byYou ? 'inv.entities.u.confirmed.you' : 'inv.entities.u.confirmed.other', {
              date: x.day(card.at),
            })
          : null
  return {
    key: card.key,
    title: x.say(`inv.entities.u.card.${card.key}`),
    state: card.state,
    items,
    href: `/entites/${holderId}/dossier/${SECTION[card.key]}?retour=mise-a-jour`,
    started: card.edit
      ? x.say('inv.entities.u.started', { date: x.day(card.edit.startedAt) })
      : null,
    owed:
      card.owed.length === 0
        ? null
        : {
            title: x.say(
              person || card.owed.some((o) => o.kind === 'item' && o.status === 'expired')
                ? 'inv.entities.u.expired.title'
                : 'inv.entities.u.asked.title',
            ),
            body:
              person?.kind === 'person_id_document'
                ? x.say('inv.entities.u.expired.person', { name: person.name })
                : x.say('inv.entities.u.expired.item'),
          },
    done,
  }
}

const STATUSES: readonly string[] = ['financial_institution', 'active_nfe', 'passive_nfe']
