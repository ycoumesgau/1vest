import { PageHead } from '@1vest/portal/client'
import { notFound } from 'next/navigation'
import { EntityCard } from '@/components/entity-card'
import { readEntityFiles } from '@/lib/entities'
import { groupId, readGroup } from '@/lib/group'
import { sayer } from '@/lib/text'
import './entites.css'

/**
 * INV-71 « Entités » (D1 v249 `Entites`; D1 suite v52 `EntitesEtats` 11 a-e, 12 e, `MEntites`):
 * one card per entity of the group the session reads, with where its file stands, its next
 * review, its subscriptions and the people who reach it. The group's read gives who the entity
 * is, its subscriptions and its people (`GET client-groups/{id}`); `core`'s entity files give the
 * file's own words (`GET client-groups/{id}/entity-files`). « Mettre à jour » exists only for an
 * approved file, and only for a session that may fill it. « Voir le dossier » (any file sent),
 * « Reprendre le dossier » (a draft) and « Corriger » (information asked) lead to the entity's
 * file by its holder (`/entites/{holderId}/dossier`, #1231); the last two only for a session
 * that may fill it, at the next section to fill (`?section=next`).
 */
export default async function EntitiesPage() {
  const x = await sayer()
  const id = await groupId()
  const [view, files] = id ? await Promise.all([readGroup(id), readEntityFiles(id)]) : [null, null]
  if (!view) notFound()
  const fileOf = new Map((files ?? []).map((f) => [f.holderId, f]))
  return (
    <div className="inv-page inv-entities">
      <PageHead
        title={x.say('portal.nav.investor.entities')}
        overline={
          // One entity's reader sees that entity's name, as « Portefeuille » (D1 v261).
          view.entities.length === 1 && view.reader.groupRole === null
            ? (view.entities[0]?.name ?? '')
            : x.say('inv.scope.group', { group: view.group.name })
        }
      />
      <p className="iv-t-subhead">{x.say('inv.entities.lead', { group: view.group.name })}</p>
      {view.entities.map((entity) => (
        <EntityCard
          key={entity.holderId}
          entity={entity}
          file={fileOf.get(entity.holderId) ?? null}
          view={view}
          x={x}
        />
      ))}
    </div>
  )
}
