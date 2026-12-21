import { ShellSignedIn } from '@1vest/portal/native/mount'
import { PATHS, PublicFrame, viewer } from '@1vest/portal/server'
import { Icon, Note, SignIn, StatusBanner } from '@1vest/ui'
import { redirect } from 'next/navigation'
import { WelcomeForm, WelcomeLanguageForm } from '@/components/welcome'
import { institutional } from '@/lib/calendar'
import { api } from '@/lib/core'
import { relayDevice } from '@/lib/face-id-actions'
import { groupId, readGroup } from '@/lib/group'
import { sayer } from '@/lib/text'
import { RESUME_PARAM, resumeOf, scopeWelcome } from '@/lib/welcome'
import { acceptWelcome, continueWelcome } from './actions'

/**
 * INV-04 « Bienvenue » (D1 `Bienvenue`): shown once, after the first code, until the notice R3
 * is accepted (`core`'s `noticeAcceptedAt`); then the space. Signed out, the sign-in. After a
 * good code whose invitation could not be taken, a warning says so, naming nobody (D1 v198
 * `BienvenueInvitationEchec`). A member of an LP team (a grant on the group) sees D1 v270
 * `BienvenueInstit` instead; an outside adviser or a member of entities only (`core`'s
 * `me/welcome`, #721 point 19), D1 (suite) `BienvenueInstitPerimetre`.
 */
export default async function Page({
  searchParams,
}: {
  searchParams?: Promise<{ invitation?: string; [RESUME_PARAM]?: string }>
} = {}) {
  const me = await viewer('investor')
  if (!me) redirect(PATHS.signIn)
  const query = (await searchParams) ?? {}
  const resume = resumeOf(query[RESUME_PARAM])
  if (me.user.noticeAcceptedAt) redirect(resume ?? PATHS.home)
  const { say, l } = await sayer()
  const first = me.user.displayName.split(' ')[0] ?? me.user.displayName
  const scope = await api.welcome()
  if (scope?.scope === 'entities' || scope?.scope === 'subscription')
    return ScopeWelcome({ first, resume, welcome: scope })
  if (scope?.scope === 'group' || (await institutional())) return TeamWelcome({ first, resume })
  const untaken = query.invitation === 'echec'
  return (
    <PublicFrame audience="investor" back="/bienvenue" account>
      <ShellSignedIn onDevice={relayDevice} />
      <SignIn wide mark={null} title={say('inv.welcome.title', { name: first })} locale={l}>
        {untaken && (
          <StatusBanner tone="warning" title={say('inv.welcome.invite.failed.title')} locale={l}>
            {say('inv.welcome.invite.failed')}
          </StatusBanner>
        )}
        <p className="iv-t-subhead iv-muted">{say('inv.welcome.lead')}</p>
        <ul className="inv-invite-needs">
          {(
            [
              ['folder', 'inv.welcome.file'],
              ['add', 'inv.welcome.funds'],
              ['document', 'inv.welcome.follow'],
            ] as const
          ).map(([icon, key]) => (
            <li key={key} className="iv-hstack">
              <Icon name={icon} />
              <span className="iv-t-subhead">{say(key)}</span>
            </li>
          ))}
        </ul>
        <WelcomeForm
          accept={acceptWelcome}
          back={untaken ? '/bienvenue?invitation=echec' : '/bienvenue'}
          texts={{
            language: say('inv.welcome.language'),
            french: say('portal.language.fr'),
            english: say('portal.language.en'),
            noticeTitle: say('inv.welcome.notice.title'),
            notice: say('inv.welcome.notice'),
            accept: say('inv.welcome.accept'),
            once: say('inv.welcome.once'),
            failed: say('inv.welcome.failed'),
          }}
          locale={l}
        />
      </SignIn>
      <WelcomeLanguageForm />
    </PublicFrame>
  )
}

/**
 * D1 v270 `BienvenueInstit` (#723 point 7): INV-04 for a member of an LP team, without the
 * retail-client notice, which does not apply to professional clients (D1's answer, point 7; still
 * so with a non-professional entity in the group, D1 on #723 point 16). What the group's space
 * holds, the language, and « Continuer », which leads where the person was going: phase 1 after
 * INV-03's « Commencer », else the space. The caption says so only when it is phase 1.
 */
async function TeamWelcome({ first, resume }: { first: string; resume: string | null }) {
  const { say, l } = await sayer()
  const group = await groupId()
    .then((id) => (id ? readGroup(id) : null))
    .catch(() => null)
  const back = resume
    ? `/bienvenue?${new URLSearchParams({ [RESUME_PARAM]: resume })}`
    : '/bienvenue'
  return (
    // The account alone, no bell (D1 v270, v284 `BienvenueInstit`, #688).
    <PublicFrame audience="investor" back={back} account bell={false}>
      <ShellSignedIn onDevice={relayDevice} />
      <SignIn wide mark={null} title={say('inv.welcome.title', { name: first })} locale={l}>
        <p className="iv-t-subhead iv-muted">
          {group
            ? say('inv.welcome.lp.lead', { group: group.group.name })
            : say('inv.welcome.lead')}
        </p>
        <ul className="inv-invite-needs">
          {(
            [
              ['entity', 'inv.welcome.lp.entities'],
              ['signature', 'inv.welcome.lp.subscriptions'],
              ['calendar', 'inv.welcome.lp.commitments'],
            ] as const
          ).map(([icon, key]) => (
            <li key={key} className="iv-hstack">
              <Icon name={icon} />
              <span className="iv-t-subhead">{say(key)}</span>
            </li>
          ))}
        </ul>
        <WelcomeForm
          accept={continueWelcome.bind(null, resume)}
          back={back}
          texts={{
            language: say('inv.welcome.language'),
            french: say('portal.language.fr'),
            english: say('portal.language.en'),
            accept: say('inv.welcome.lp.continue'),
            once: resume ? say('inv.welcome.lp.resumes') : undefined,
            failed: say('inv.welcome.failed'),
          }}
          locale={l}
        />
      </SignIn>
      <WelcomeLanguageForm />
    </PublicFrame>
  )
}

/**
 * D1 (suite) v4, v6, v11 `BienvenueInstitPerimetre`: INV-04 for an outside adviser on one order,
 * or a member of entities of a group only. `BienvenueInstit`'s screen, lead, lines and note by
 * scope; never the retail-client notice, nothing accepted. « Continuer » opens the subscription at
 * its current step (the adviser) or the space's home; INV-03's « Commencer » still leads to phase 1.
 */
async function ScopeWelcome({
  first,
  resume,
  welcome,
}: {
  first: string
  resume: string | null
  welcome: Parameters<typeof scopeWelcome>[0]
}) {
  const x = await sayer()
  const { say, l } = x
  const shown = scopeWelcome(welcome, x)
  const back = resume
    ? `/bienvenue?${new URLSearchParams({ [RESUME_PARAM]: resume })}`
    : '/bienvenue'
  return (
    <PublicFrame audience="investor" back={back} account bell={false}>
      <ShellSignedIn onDevice={relayDevice} />
      <SignIn wide mark={null} title={say('inv.welcome.title', { name: first })} locale={l}>
        <p className="iv-t-subhead iv-muted">{shown.lead}</p>
        <ul className="inv-invite-needs">
          {shown.lines.map(({ icon, text }) => (
            <li key={icon} className="iv-hstack">
              <Icon name={icon} />
              <span className="iv-t-subhead">{text}</span>
            </li>
          ))}
        </ul>
        {shown.note && <Note>{shown.note}</Note>}
        <WelcomeForm
          accept={continueWelcome.bind(null, resume)}
          back={back}
          texts={{
            language: say('inv.welcome.language'),
            french: say('portal.language.fr'),
            english: say('portal.language.en'),
            accept: say('inv.welcome.lp.continue'),
            once: resume ? say('inv.welcome.lp.resumes') : shown.caption,
            failed: say('inv.welcome.failed'),
          }}
          locale={l}
        />
      </SignIn>
      <WelcomeLanguageForm />
    </PublicFrame>
  )
}
