import { type MessageKey, ofFirmKey } from '@1vest/i18n'
import {
  core,
  INVITATION_ANSWER_COOKIE,
  INVITATION_COOKIE,
  type InvitationAnswer,
  type Landing,
  PATHS,
  PublicFrame,
} from '@1vest/portal/server'
import {
  AdviserCard,
  Button,
  ButtonLink,
  Icon,
  IllustrationSlot,
  Link,
  PageColumns,
  StatusBanner,
  TextField,
} from '@1vest/ui'
import type { Metadata } from 'next'
import { cookies } from 'next/headers'
import { notFound } from 'next/navigation'
import { adviserOfLanding, invitationView, lostInvitation, refusedOf } from '@/lib/invitation'
import { sayer } from '@/lib/text'
import { LpLanding, LpSpent } from './lp'
import { SignatureLanding, SignatureSpent } from './signature'

// The token is in the address: the page's Referer is its origin only, as the e-mail's link page.
export const metadata: Metadata = { referrer: 'strict-origin' }

type Query = { token?: string; erreur?: string; reprendre?: string; champs?: string }

/** The LP's answer kept beside the token, back from a refusal; anything else is none. */
function answerIn(raw: string | undefined): InvitationAnswer | null {
  if (!raw) return null
  try {
    const value = JSON.parse(raw) as InvitationAnswer
    return value?.choice === 'take' || value?.choice === 'hand_over' ? value : null
  } catch {
    return null
  }
}

const ERRORS: Record<string, MessageKey> = {
  codes: 'portal.signin.error.codes',
  indisponible: 'portal.signin.error.unavailable',
}

/**
 * INV-03 for a client invited by the adviser (D1 v180 `InvitationConseiller`, v182, v196 and v197
 * `InvitationConseillerPerimee`), or by 1vest's team for the client's firm (v197
 * `InvitationOnevest`): who invites, their message, the person and the address as the invitation
 * names them (the address masked by `core`), and « C'est bien moi, recevoir mon code ». The token
 * comes from the e-mail's link, or from its cookie once a code was asked. A link that no longer
 * works says why; an unknown one names no one; one the portal lost, or `core` did not read, is
 * opened again.
 */
export default async function Page({ searchParams }: { searchParams: Promise<Query> }) {
  const query = await searchParams
  const jar = await cookies()
  const token = query.token ?? jar.get(INVITATION_COOKIE)?.value ?? ''
  const x = await sayer()
  const { say, l: locale } = x
  let status: number | null = null
  let landing: Landing | null = null
  if (/^[A-Za-z0-9_-]{20,100}$/.test(token)) {
    try {
      const answer = await core.invitation(token)
      status = answer.status
      if (answer.status === 200) landing = answer.body as Landing
    } catch {
      status = 0
    }
  }
  // Never « aucune invitation » for a link the portal lost (past its hour) or `core` did not read.
  const stale = lostInvitation(token, query.reprendre === '1', status)
  const view = invitationView(landing, stale)
  const house = Boolean(landing?.byHouse)
  // The language chosen comes back to this invitation, not to « aucune invitation ».
  const back = query.token ? `/invitation?token=${encodeURIComponent(query.token)}` : '/invitation'
  // A colleague's link (E4) has screens of its own (INV-72), not drawn for this lot: as before.
  if (view === 'other') notFound()
  // The legal representative invited with the tax form (E4, #1152, D1 (suite) v51 4).
  if (view === 'signature' && landing)
    return (
      <PublicFrame audience="investor" back={back}>
        <SignatureLanding
          token={token}
          landing={landing}
          error={query.erreur ? ERRORS[query.erreur] : undefined}
          x={x}
        />
      </PublicFrame>
    )
  if (view === 'signature_taken' || view === 'signature_signed' || view === 'signature_ended')
    return (
      <PublicFrame audience="investor" back={back}>
        <SignatureSpent
          x={x}
          state={
            view === 'signature_taken' ? 'taken' : view === 'signature_signed' ? 'signed' : 'ended'
          }
        />
      </PublicFrame>
    )
  // An LP's start link (E3, D1 v252 `Invitation`, `InvitationEtats`).
  if (view === 'lp' && landing)
    return (
      <PublicFrame audience="investor" back={back}>
        <LpLanding
          token={token}
          landing={landing}
          given={answerIn(jar.get(INVITATION_ANSWER_COOKIE)?.value)}
          refused={query.erreur === 'reponse' ? refusedOf(query.champs) : null}
          error={query.erreur && query.erreur !== 'reponse' ? ERRORS[query.erreur] : undefined}
          x={x}
        />
      </PublicFrame>
    )
  if (view === 'lp_spent' || view === 'lp_ended')
    return (
      <PublicFrame audience="investor" back={back}>
        <LpSpent x={x} ended={view === 'lp_ended'} />
      </PublicFrame>
    )
  const adviser = adviserOfLanding(landing, say('inv.invite.house'))
  const card =
    landing?.firm &&
    (house ? (
      // Sent by 1vest's team: the card holds the client's firm (D1 v197 `InvitationOnevest`).
      <AdviserCard
        label={say('inv.invite.house.card')}
        name={landing.firm.name}
        title={
          landing.firm.city
            ? say('inv.invite.house.card.title.city', { city: landing.firm.city })
            : say('inv.invite.house.card.title')
        }
        firm=""
        locale={locale}
      />
    ) : (
      adviser && (
        <AdviserCard
          name={adviser}
          title={
            landing.firm.city
              ? say('inv.adviser.title.city', { city: landing.firm.city })
              : say('inv.adviser.title')
          }
          firm={landing.firm.name}
          locale={locale}
        />
      )
    ))
  const r12 = <p className="iv-t-caption iv-muted">{say('inv.r12')}</p>

  if (view !== 'open' || !landing) {
    // D1 v196 and v197: withdrawn, closed, ended for no reason given, or expired when 1vest's
    // team sent it, in the compact card of « taken ».
    const firm = landing?.firm?.name
    const fromHouse = house && (view === 'expired' || view === 'revoked' || view === 'closed')
    const ended = fromHouse
      ? firm
        ? say(`inv.invite.ended.${view}.house`, { firm })
        : say(`inv.invite.ended.${view}.house.nofirm`)
      : view === 'revoked' || view === 'closed' || view === 'ended'
        ? say(`inv.invite.ended.${view === 'ended' ? 'other' : view}`, { adviser })
        : null
    // No firm to ask (D1 v198): the person may open their account alone.
    const create = fromHouse && !firm
    const account = (
      <div className="iv-signin__links">
        {create && (
          <Link alone className="iv-t-footnote" href="/inscription">
            {say('inv.signup.submit')}
          </Link>
        )}
        <Link alone className="iv-t-footnote" href={PATHS.signIn}>
          {say('inv.invite.ended.account')}
        </Link>
      </div>
    )
    return (
      <PublicFrame audience="investor" back={back}>
        <div className="inv-invite-ended">
          <section className="iv-signin" aria-labelledby="inv-invite-state">
            {view === 'expired' && !house && (
              <>
                <div className="iv-illuhead">
                  <IllustrationSlot size="md" />
                  <h1 id="inv-invite-state">{say('inv.invite.ended.title')}</h1>
                  <p>{say('inv.invite.ended.expired', { adviser })}</p>
                </div>
                {card}
                {account}
              </>
            )}
            {ended && (
              <>
                <h1 className="iv-t-headline" id="inv-invite-state">
                  {say('inv.invite.ended.title')}
                </h1>
                <p className="iv-t-subhead">{ended}</p>
                {account}
              </>
            )}
            {view === 'stale' && (
              <>
                <h1 className="iv-t-headline" id="inv-invite-state">
                  {say('inv.invite.stale.title')}
                </h1>
                <p className="iv-t-subhead">{say('inv.invite.stale.body')}</p>
                {account}
              </>
            )}
            {view === 'taken' && (
              <>
                <h1 className="iv-t-headline" id="inv-invite-state">
                  {say('inv.invite.taken.title')}
                </h1>
                <p className="iv-t-subhead">{say('inv.invite.taken.body')}</p>
                <ButtonLink href={PATHS.signIn} block>
                  {say('inv.invite.taken.go')}
                </ButtonLink>
              </>
            )}
            {view === 'unknown' && (
              <>
                <h1 className="iv-t-headline" id="inv-invite-state">
                  {say('inv.invite.unknown.title')}
                </h1>
                <p className="iv-t-subhead">{say('inv.invite.unknown.body')}</p>
                <ButtonLink href={PATHS.signIn} variant="secondary" block>
                  {say('inv.invite.unknown.go')}
                </ButtonLink>
              </>
            )}
          </section>
          {r12}
        </div>
      </PublicFrame>
    )
  }

  const civility = landing.civility === 'Mme' || landing.civility === 'M.' ? landing.civility : null
  const name = civility
    ? say('inv.invite.name.value', {
        civility: say(`inv.invite.civility.${civility}` as MessageKey),
        name: landing.name ?? '',
      })
    : (landing.name ?? '')
  const error = query.erreur ? ERRORS[query.erreur] : undefined
  const needs = [
    ['id-card', 'inv.invite.needs.id'],
    ['home', 'inv.invite.needs.home'],
    ['bank', 'inv.invite.needs.bank'],
    ['document', 'inv.invite.needs.tax'],
  ] as const
  const main = (
    <>
      <div className="iv-illuhead inv-invite-head">
        <IllustrationSlot size="md" />
        <h1 className="iv-t-title-1">
          {say(house ? 'inv.invite.house.title' : 'inv.invite.title')}
        </h1>
        <p>
          {house
            ? landing.firm
              ? say('inv.invite.house.lead', { firm: landing.firm.name })
              : say('inv.invite.house.lead.nofirm')
            : landing.firm
              ? say('inv.invite.lead', {
                  adviser,
                  ofFirm: say(ofFirmKey(landing.firm.name), { firm: landing.firm.name }),
                })
              : say('inv.invite.lead.nofirm', { adviser })}
        </p>
      </div>
      {error && (
        <StatusBanner tone="error" wide locale={locale}>
          {say(error)}
        </StatusBanner>
      )}
      {landing.message && (
        <section className="iv-box inv-stack inv-gap12" aria-labelledby="inv-invite-msg">
          <h2 className="iv-t-headline" id="inv-invite-msg">
            {say('inv.invite.message')}
          </h2>
          <blockquote className="iv-t-subhead inv-invite-quote">
            {landing.message.split(/\n+/).map((line, i) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: the message's lines, in order.
              <p key={i}>{line}</p>
            ))}
          </blockquote>
        </section>
      )}
      <form
        className="iv-box inv-stack inv-gap16"
        method="post"
        action="/auth/invitation/code"
        aria-labelledby="inv-invite-you"
      >
        <h2 className="iv-t-headline" id="inv-invite-you">
          {say('inv.invite.you')}
        </h2>
        <input type="hidden" name="token" value={token} />
        <TextField label={say('inv.invite.name')} value={name} readOnly locale={locale} />
        <TextField label={say('inv.invite.email')} value={landing.email} readOnly locale={locale} />
        <p className="iv-t-footnote iv-muted">
          {say(
            house
              ? landing.firm
                ? 'inv.invite.house.from'
                : 'inv.invite.house.from.nofirm'
              : 'inv.invite.from',
          )}
        </p>
        <div className="iv-hstack inv-invite-go">
          <Button type="submit" size="lg">
            {say('inv.invite.go')}
          </Button>
          <span className="iv-t-footnote iv-muted">{say('inv.invite.go.note')}</span>
        </div>
        <p className="iv-t-footnote">
          {house ? say('inv.invite.house.notyou') : say('inv.invite.notyou', { adviser })}
        </p>
      </form>
      <div className="inv-invite-r12--wide">{r12}</div>
    </>
  )
  const side = (
    <>
      {card}
      <section className="iv-box inv-stack inv-gap12" aria-labelledby="inv-invite-needs">
        <h2 className="iv-t-headline" id="inv-invite-needs">
          {say('inv.invite.needs')}
        </h2>
        <ul className="inv-invite-needs">
          {needs.map(([icon, key]) => (
            <li key={key} className="iv-hstack">
              <Icon name={icon} />
              <span className="iv-t-subhead">
                <b>{say(key)}</b>
                {say(`${key}.text` as MessageKey)}
              </span>
            </li>
          ))}
        </ul>
        <p className="iv-t-footnote iv-muted">
          {say(
            house
              ? landing.firm
                ? 'inv.invite.house.needs.time'
                : 'inv.invite.house.needs.time.nofirm'
              : 'inv.invite.needs.time',
          )}
        </p>
      </section>
      <div className="inv-invite-r12--narrow">{r12}</div>
      <p className="iv-t-caption iv-muted">{say('inv.risk')}</p>
    </>
  )
  return (
    <PublicFrame audience="investor" back={back}>
      <div className="inv-invite">
        <PageColumns main={main} side={side} stay />
      </div>
    </PublicFrame>
  )
}
