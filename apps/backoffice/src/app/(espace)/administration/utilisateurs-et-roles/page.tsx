import './staff.css'
import { ButtonLink, EmptyState, Icon } from '@1vest/ui'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { bo } from '../../../../lib/core'
import { short, type Words, words } from '../../../../lib/say'
import {
  adminLock,
  permits,
  ROLES,
  rolesSaid,
  type StaffAccount,
  teamCount,
  teamNote,
} from '../../../../lib/staff'
import { RecordTabs } from '../../_parts/client'
import { EnterDone } from '../../_parts/enter'
import { Outcome, one, Page, type Query } from '../../_parts/frame'
import { StayLink } from '../../_parts/refusal'
import { Region } from '../../_parts/region'
import { adminTabs, isAdmin } from '../tabs'
import { saveRoles } from './actions'
import { RolesPanel } from './modifier'

const HERE = '/administration/utilisateurs-et-roles'
/** « Motif »: as `core`'s `REASON_MAX`. */
const REASON_MAX = 1000

export const dynamic = 'force-dynamic'

function Row({ account, w }: { account: StaffAccount; w: Words }) {
  const { say } = w
  const col = (key: string) => say(`bo.staff.col.${key}`)
  return (
    <tr>
      <td data-label={col('person')}>
        <b>{short(account.name)}</b>
        {account.you && <span className="bo-sub">{say('bo.staff.you')}</span>}
      </td>
      <td data-label={col('role')}>
        {account.roles.map((role) => (
          <span key={role} className="bo90-role-name">
            {say(`bo.staff.role.${role}`)}
          </span>
        ))}
      </td>
      <td data-label={col('can')}>{permits(account, say)}</td>
      <td data-label={col('last')}>
        {account.lastSignInAt ? (
          say('bo.staff.when', {
            date: w.date(account.lastSignInAt),
            time: w.time(account.lastSignInAt),
          })
        ) : (
          <span className="iv-muted">{say('bo.staff.never')}</span>
        )}
      </td>
      <td>
        <ButtonLink
          as={StayLink}
          variant="tertiary"
          size="sm"
          href={`${HERE}?modifier=${encodeURIComponent(account.id)}`}
        >
          {say('bo.staff.edit')}
          <span className="iv-sr">{` ${short(account.name)}`}</span>
        </ButtonLink>
      </td>
    </tr>
  )
}

/** « Modifier » an account (D3 v167): the panel's texts, from the account and the team. */
function Edit({
  account,
  accounts,
  refused,
  w,
}: {
  account: StaffAccount
  accounts: StaffAccount[]
  /** `core`'s refusal of the last « Enregistrer » (`?erreur=`), said in the panel. */
  refused: string | undefined
  w: Words
}) {
  const { say, locale } = w
  const name = short(account.name)
  const sub = [
    // One's own account (D3 v167 `BO-90-modifier-vous`): « Votre compte. Administration. ».
    account.you
      ? say('bo.staff.edit.you', { roles: rolesSaid(account.roles, say) })
      : account.since
        ? say('bo.staff.edit.since', {
            roles: rolesSaid(account.roles, say),
            date: w.date(account.since),
          })
        : '',
    account.lastSignInAt
      ? say('bo.staff.edit.last', {
          date: w.date(account.lastSignInAt),
          time: w.time(account.lastSignInAt),
        })
      : say('bo.staff.edit.never'),
  ]
    .filter(Boolean)
    .join(' ')
  const lock = adminLock(account, accounts)
  return (
    <RolesPanel
      id="bo90-edit"
      account={account.id}
      close={HERE}
      held={account.roles}
      secondHeld={account.secondApproval}
      max={REASON_MAX}
      action={saveRoles}
      locale={locale}
      texts={{
        title: say('bo.staff.edit.title', { name }),
        sub,
        legend: say('bo.staff.edit.roles'),
        legendHelp: say('bo.staff.edit.roles.help'),
        roles: Object.fromEntries(
          ROLES.map((role) => [
            role,
            { label: say(`bo.staff.role.${role}`), can: say(`bo.staff.role.${role}.can`) },
          ]),
        ) as Record<(typeof ROLES)[number], { label: string; can: string }>,
        second: say('bo.staff.edit.second'),
        secondHelp: say('bo.staff.edit.second.help'),
        lock: lock ? say(`bo.staff.edit.lock.${lock}`) : null,
        reason: say('bo.staff.edit.reason'),
        reasonHelp: say('bo.staff.edit.reason.help'),
        note: say('bo.staff.edit.note'),
        submit: say('bo.staff.edit.submit'),
        noRole: say('bo.staff.edit.error.roles'),
        noReason: say('bo.staff.edit.error.reason'),
        lead: account.you ? say('bo.staff.edit.you.lead') : null,
        // As the page's banner says it (`Outcome`): the code, its family, or a failure.
        refused: refused
          ? say(`bo.error.${refused}`) ||
            say(`bo.error.${refused.split('.')[0]}`) ||
            say('bo.error.failed')
          : null,
      }}
    />
  )
}

/**
 * BO-90 « Utilisateurs et rôles » (D3 `BO-90-utilisateurs`): the team's accounts, their roles,
 * what each role permits and their last sign-in, for the administrator; « Modifier » opens the
 * account's panel (D3 v167, `?modifier=`), a saved change says so in a toast (`?enregistre=`).
 */
export default async function StaffAccounts({ searchParams }: { searchParams: Query }) {
  const query = await searchParams
  const w = await words()
  const { say, locale } = w
  if (!isAdmin(w)) notFound()
  const read = await bo.staffAccounts()
  const accounts = read?.items ?? []
  const editing = accounts.find((a) => a.id === one(query.modifier))
  const saved = accounts.find((a) => a.id === one(query.enregistre))
  return (
    <Page>
      <RecordTabs label={say('bo.admin.tabs')} locale={locale} tabs={await adminTabs(w, 'users')} />
      {/* With the panel open, `core`'s refusal is said in it, above the roles. */}
      {one(query.erreur) && !editing && <Outcome query={query} w={w} />}
      {read === null ? (
        // D3 v168 `BO-90-etats`, state 10: in place of the table and its note.
        <div className="iv-box">
          <EmptyState
            icon="error"
            title={say('bo.staff.unavailable')}
            action={
              <ButtonLink
                as={Link}
                variant="secondary"
                href="/administration/utilisateurs-et-roles"
              >
                {say('bo.staff.retry')}
              </ButtonLink>
            }
          >
            {say('bo.staff.unavailable.text')}
          </EmptyState>
        </div>
      ) : (
        <>
          <Region cls="iv-datatable-wrap" by="bo90-comptes">
            <table className="iv-datatable iv-datatable--stack bo90-table">
              <caption id="bo90-comptes">
                {say('bo.staff.caption')}
                <small>
                  {say('bo.staff.caption.text', { count: teamCount(accounts, say, locale) })}
                </small>
              </caption>
              <thead>
                <tr>
                  <th scope="col" className="bo90-person">
                    {say('bo.staff.col.person')}
                  </th>
                  <th scope="col" className="bo90-role">
                    {say('bo.staff.col.role')}
                  </th>
                  <th scope="col">{say('bo.staff.col.can')}</th>
                  <th scope="col" className="bo90-last">
                    {say('bo.staff.col.last')}
                  </th>
                  <th scope="col" className="bo90-actions">
                    <span className="iv-sr">{say('bo.staff.col.actions')}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {accounts.map((account) => (
                  <Row key={account.id} account={account} w={w} />
                ))}
              </tbody>
            </table>
          </Region>
          <p className="iv-note">
            <Icon name="info" />
            <span>{teamNote(accounts, say)}</span>
          </p>
        </>
      )}
      {editing && <Edit account={editing} accounts={accounts} refused={one(query.erreur)} w={w} />}
      {saved && (
        <EnterDone
          title={say('bo.staff.saved.title', { name: short(saved.name) })}
          text={say('bo.staff.saved.text', { roles: rolesSaid(saved.roles, say) })}
          close={HERE}
          locale={locale}
        />
      )}
    </Page>
  )
}
