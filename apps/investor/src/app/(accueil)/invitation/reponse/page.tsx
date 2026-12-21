import { PATHS, PublicFrame, viewer } from '@1vest/portal/server'
import { ButtonLink, Icon } from '@1vest/ui'
import { redirect } from 'next/navigation'
import './reponse.css'
import { answeredKeys, fundLine, managers, oneLine } from '@/lib/invitation'
import { sayer } from '@/lib/text'
import { phasePath, readTunnel } from '@/lib/tunnel'
import { throughWelcome } from '@/lib/welcome'

type Query = { choix?: string; souscription?: string; a?: string }

/**
 * INV-03 after the LP's answer (D1 v275 `InvitationEtats`, `InvitationAdministrateur`), signed in:
 * « Invitation envoyée à … » after « Je passe la main », « Le dossier est à vous » after « Je m'en
 * occupe », whose « Commencer » opens phase 1 of that subscription. The fund is read through the
 * tunnel, under the session's rights (the person holds a grant on it from the answer), which
 * also says whether the file is now theirs; without it, or when it says not, the space. Before
 * INV-04's gate is passed, « Commencer » goes through « Bienvenue » on to phase 1, and « Ouvrir
 * l'espace » through it to the home (D1 v270, answer point 7).
 */
export default async function Page({ searchParams }: { searchParams: Promise<Query> }) {
  const me = await viewer('investor')
  if (!me) redirect(PATHS.signIn)
  const query = await searchParams
  const choice = query.choix === 'take' || query.choix === 'hand_over' ? query.choix : null
  const tunnel = choice && query.souscription ? await readTunnel(query.souscription) : null
  const name = query.a?.trim().slice(0, 120)
  if (!choice || !tunnel || (choice === 'hand_over' && !name)) redirect(PATHS.home)
  // The address is a hint, the tunnel the fact: « à vous » only to whom core expects to act. A
  // handover is not checked so: who handed it over may still prepare (a preparer of the group).
  if (choice === 'take' && tunnel.expected.party !== 'you') redirect(PATHS.home)
  const { say } = await sayer()
  const fund = tunnel.fund.name
  const taken = choice === 'take'
  // Who manages the team now (D1 v275 `InvitationAdministrateur`), from the tunnel.
  const keys = answeredKeys(choice, tunnel.administrators)
  // Phase 1, through « Bienvenue » until its gate is passed; the space passes it by itself.
  const vehicle = taken ? phasePath(tunnel.subscriptionId, 'vehicle') : null
  const start = vehicle
    ? me.user.noticeAcceptedAt
      ? vehicle
      : throughWelcome(vehicle)
    : PATHS.home
  const back = `${PATHS.invitationAnswered}?${new URLSearchParams(query as Record<string, string>)}`
  return (
    <PublicFrame audience="investor" back={back}>
      <div className="inv-invite-ended inv-lp-answered">
        <section className="iv-box inv-stack inv-gap16" aria-labelledby="inv-lp-answered">
          <div className="iv-illuhead">
            <span className="iv-empty__icon">
              <Icon name={taken ? 'check-circle' : 'send'} />
            </span>
            <h1 className="iv-t-title-2" id="inv-lp-answered">
              {taken
                ? say('inv.lp.taken.title')
                : say('inv.lp.handed.title', { name: oneLine(name ?? '') })}
            </h1>
            <p>{say(keys.body, { name: oneLine(name ?? ''), fund: fundLine(fund) })}</p>
          </div>
          <div className="inv-stack inv-gap8">
            <ButtonLink href={start}>
              {taken ? say('inv.lp.taken.go') : say('inv.lp.handed.go')}
            </ButtonLink>
            <p className="iv-t-caption iv-muted">
              {say(keys.note, managers(tunnel.administrators))}
            </p>
          </div>
        </section>
      </div>
    </PublicFrame>
  )
}
