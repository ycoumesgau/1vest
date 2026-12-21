import { EntitySwitcher } from '@1vest/ui'
import { groupId, readGroup } from '@/lib/group'
import type { Texts } from '@/lib/text'

/**
 * The perimeter under the menu's logo, in the institutional mode (D1 v261 `Navigation`,
 * `perimetre="seule"`): a group the session reads as one entity shows it as a fixed label, « SC
 * Montclar Patrimoine », « Seule entité de votre espace », with no menu. A group of several
 * entities gets the selector with #582's screens narrowed to one entity; until then, nothing.
 * The element itself, or null: the menu draws its scope's frame only around one.
 */
export async function groupScope(x: Texts) {
  // The menu stays drawn when the session or the group cannot be read: no perimeter then, and
  // the page itself says what failed or sends to sign-in.
  const view = await groupId()
    .then((id) => (id ? readGroup(id) : null))
    .catch(() => null)
  const only = view?.entities.length === 1 ? view.entities[0] : undefined
  if (!view || !only) return null
  return (
    <EntitySwitcher
      label={x.say('inv.scope.label')}
      perimeters={[
        {
          id: only.holderId,
          icon: 'entity',
          name: only.name,
          sub: x.say('inv.scope.single'),
          group: view.group.name,
        },
      ]}
      value={only.holderId}
      locale={x.l}
    />
  )
}
