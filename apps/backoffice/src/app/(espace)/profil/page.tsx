import './account.css'
import { Avatar, Badge, KeyValue, List, ListItem, Note } from '@1vest/ui'
import NextLink from 'next/link'
import { account } from '../../../lib/account'
import { short } from '../../../lib/formats'
import { words } from '../../../lib/say'

const USERS = '/administration/utilisateurs-et-roles'
const LINES = [1, 2, 3, 4] as const

/**
 * BO-10 « Profil » (D3 v238 `BO-10-profil` and state 2 of `BO-10-compte-pages-etats`, #1244):
 * who the staff member is, which the administration holds; what each role permits, one list per
 * role; the two pages of settings. Nothing here is edited: the administration changes it in
 * « Utilisateurs et rôles », and an administrator is led there.
 */
export default async function Profile() {
  const { say, me } = await words()
  const preferences = await account.preferences()
  const name = me?.user.displayName ?? ''
  const roles = me?.staffRoles ?? []
  const staff = preferences?.staff
  const held =
    staff?.admin === 'self' ? (
      <>
        {say('bo.acc.held.self.before')}{' '}
        <NextLink className="iv-link" href={USERS}>
          {say('bo.acc.held.self.link')}
        </NextLink>
        {say('bo.acc.held.self.after')}
      </>
    ) : staff?.admin ? (
      say('bo.acc.held', { admin: short(staff.admin) })
    ) : (
      say('bo.acc.held.team')
    )
  return (
    <div className="bo-acc-cols">
      <div className="bo-stack">
        <section className="iv-box" aria-labelledby="h-identity">
          <div className="iv-box__head">
            <h2 className="iv-box__title" id="h-identity">
              {say('bo.acc.identity')}
            </h2>
          </div>
          <div className="bo-row bo-acc-who">
            <Avatar name={name} decorative />
            <span>
              <b className="iv-t-headline">{short(name)}</b>
              <span className="bo-sub bo-acc-block">{say('bo.acc.team')}</span>
            </span>
          </div>
          <KeyValue
            items={[
              { label: say('bo.acc.name'), value: short(name) },
              {
                label: say(roles.length > 1 ? 'bo.acc.roles' : 'bo.acc.role'),
                value: (
                  <span className="bo-row">
                    {roles.map((role) => (
                      <Badge key={role} tone="plain">
                        {say(`bo.staff.role.${role}`)}
                      </Badge>
                    ))}
                  </span>
                ),
              },
              ...(staff
                ? [
                    {
                      label: say('bo.acc.email'),
                      value: (
                        <>
                          {staff.email}
                          {preferences?.demoProfile && (
                            <span className="bo-sub bo-acc-block">{say('bo.acc.email.demo')}</span>
                          )}
                        </>
                      ),
                    },
                  ]
                : []),
            ]}
          />
          <Note>{held}</Note>
        </section>
        <section className="iv-box" aria-labelledby="h-can">
          <div className="iv-box__head">
            <h2 className="iv-box__title" id="h-can">
              {say('bo.acc.can')}
            </h2>
          </div>
          {roles.map((role) => (
            <div key={role} className="bo-acc-can">
              {roles.length > 1 && (
                <h3 className="iv-t-headline">{say(`bo.staff.role.${role}`)}</h3>
              )}
              <ul>
                {LINES.map((i) => (
                  <li key={i}>{say(`bo.acc.can.${role}.${i}`)}</li>
                ))}
              </ul>
            </div>
          ))}
          <p className="bo-sub bo-acc-server">{say('bo.acc.can.server')}</p>
        </section>
      </div>
      <div className="bo-stack">
        <section className="iv-box" aria-labelledby="h-settings">
          <div className="iv-box__head">
            <h2 className="iv-box__title" id="h-settings">
              {say('bo.acc.settings')}
            </h2>
          </div>
          <List>
            <ListItem
              icon="shield-check"
              title={
                <NextLink className="iv-link" href="/profil/securite">
                  {say('bo.acc.settings.security')}
                </NextLink>
              }
              meta={say('bo.acc.settings.security.meta')}
            />
            <ListItem
              icon="notifications"
              title={
                <NextLink className="iv-link" href="/notifications">
                  {say('bo.acc.settings.notifications')}
                </NextLink>
              }
              meta={say('bo.acc.settings.notifications.meta')}
            />
          </List>
        </section>
      </div>
    </div>
  )
}
