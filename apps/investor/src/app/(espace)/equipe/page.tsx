import { keys, t } from '@1vest/i18n'
import { notFound } from 'next/navigation'
import { TeamScreen } from '@/components/team'
import { api } from '@/lib/core'
import { groupId } from '@/lib/group'
import { readTeam } from '@/lib/team'
import { lang } from '@/lib/text'

/**
 * INV-72 « Équipe et droits » (D1 v269 `Equipe`; D1 suite v52 `EquipeActions`, `EquipeEtats`,
 * `MEquipe`): the team of the session's client group as `core` reads it (`GET
 * client-groups/{id}/team`). `core` decides what the session sees and may change; the screen
 * writes it and asks the codes. A session with no group right has no team page.
 */
export default async function TeamPage() {
  const l = await lang()
  const id = await groupId()
  const [team, me] = await Promise.all([id ? readTeam(id) : null, api.me()])
  if (!team || !me) notFound()
  const texts = Object.fromEntries(
    keys.filter((k) => k.startsWith('inv.team.')).map((k) => [k, t(k, l)]),
  )
  return (
    <TeamScreen
      team={team}
      me={me.user.id}
      today={new Date().toISOString()}
      texts={texts}
      locale={l}
    />
  )
}
