'use client'

import type { Locale } from '@1vest/i18n'
import {
  Avatar,
  Badge,
  BottomSheet,
  Button,
  Check,
  type Column,
  Combobox,
  DataTable,
  DateField,
  Dialog,
  fill,
  formatDate,
  Icon,
  IconButton,
  type IconName,
  KeyValue,
  Menu,
  type MenuEntry,
  Note,
  OtpField,
  Select,
  type SelectOption,
  StatusBanner,
  TextButton,
  TextField,
  Toast,
  Toasts,
  WhoSees,
  WhoSeesObject,
} from '@1vest/ui'
import { useRouter } from 'next/navigation'
import { type ReactNode, useEffect, useRef, useState } from 'react'
import {
  askTeamCode,
  confirmReview,
  confirmTeamAct,
  type NewMember,
  type RightTo,
  resendInvitation,
  type TeamAct,
  type TeamRefusal,
} from '@/app/(espace)/equipe/actions'
import type { Team, TeamInvitationRow, TeamMemberRow, TeamRole, TeamScope } from '@/lib/team'
import './team.css'

/**
 * INV-72 « Équipe et droits » (D1 v269 `Equipe`; D1 suite v52 `EquipeActions`, `EquipeEtats`,
 * `MEquipe`): the team as a table (cards under 600 px), each row's menu (« Que voit … ? »,
 * « Modifier le droit », « Retirer l'accès »; on one's own row the reason they are off), the
 * invitations as rows, the review of access, the read-only view, the reminder 30 days before an
 * end, « Accès terminés », and « Inviter une personne ». Every change of a right asks a code at
 * the click, in the same window, and `core` checks it again; « Renvoyer l'invitation » and « Tout
 * est exact » change no right and ask none.
 */

type Say = (key: string, values?: Record<string, string | number>) => string

const ROLE_ICON: Record<TeamRole, IconName> = {
  viewer: 'visibility',
  preparer: 'edit',
  signatory: 'signature',
  team_admin: 'key',
}
const SCOPE_ICON: Record<TeamScope, IconName> = {
  client_group: 'graph',
  holder: 'entity',
  subscription: 'document',
}
/** The roles a scope takes (`core`'s `ROLES_ON`). */
const ROLES_ON: Record<TeamScope, TeamRole[]> = {
  client_group: ['viewer', 'preparer', 'team_admin'],
  holder: ['viewer', 'preparer', 'signatory', 'team_admin'],
  subscription: ['viewer', 'preparer'],
}
const REMIND_DAYS = 30
const DAY = 86_400_000

/** « 31/03/2027 » to « 2027-03-31 »; null when it is no day. */
export function isoOf(typed: string): string | null {
  const m = /^\s*(\d{1,2})\/(\d{1,2})\/(\d{4})\s*$/.exec(typed)
  if (!m) return null
  const [d, mo, y] = [Number(m[1]), Number(m[2]), Number(m[3])]
  const date = new Date(Date.UTC(y, mo - 1, d))
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== mo - 1 || date.getUTCDate() !== d)
    return null
  return date.toISOString().slice(0, 10)
}

/** The last day a right holds, typed back (`endsAt` is midnight after it). */
const lastDayOf = (endsAt: string) => new Date(new Date(endsAt).getTime() - DAY)

/** Midnight UTC of the day it is in Paris at `at`. */
export const parisToday = (at: Date) =>
  Date.parse(new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(at))

/** Below 600 px the row's menu is a sheet from the bottom (D1 suite v52 `MEquipe`). */
function usePhone() {
  const [phone, setPhone] = useState(false)
  useEffect(() => {
    const media = window.matchMedia('(max-width: 599.98px)')
    const set = () => setPhone(media.matches)
    set()
    media.addEventListener('change', set)
    return () => media.removeEventListener('change', set)
  }, [])
  return phone
}

type Row = { kind: 'member'; m: TeamMemberRow } | { kind: 'invitation'; i: TeamInvitationRow }

type Form = { role: TeamRole; scope: string; end: string }

type Pending = {
  act: TeamAct
  title: string
  facts: { key: string; label: string; value: ReactNode }[]
  confirm: string
  done: string
  /** The form behind « Retour », if any. */
  back?: () => void
}

type CodeStep = Pending & {
  to: string
  typed: string
  wrong: number
  refused?: 'attempts' | 'expired' | 'too_many'
  resentAt?: string
  /** `core` refused the change itself after the code (3 c). */
  changed?: 'last' | 'other'
}

type Open =
  | { kind: 'sees'; m: TeamMemberRow }
  | { kind: 'change'; m: TeamMemberRow; again: boolean }
  | { kind: 'end'; m: TeamMemberRow }
  | { kind: 'cancel'; i: TeamInvitationRow }
  | { kind: 'code'; step: CodeStep }
  | null

export function TeamScreen({
  team,
  me,
  today,
  texts,
  locale,
}: {
  team: Team
  /** The session's user. */
  me: string
  /** Today, from the server: the reminders and « Dans … jours » count from it. */
  today: string
  texts: Record<string, string>
  locale: Locale
}) {
  const say: Say = (key, values) => fill(texts[key] ?? key, values ?? {})
  const day = (at: string | Date) => formatDate(at, locale)
  const hour = (at: string) =>
    new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : 'fr-FR', {
      timeZone: 'Europe/Paris',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(at))
  const router = useRouter()
  const phone = usePhone()
  const now = new Date(today)
  const managing = team.reader.managesGroup || team.reader.managesHolders.length > 0
  const [menu, setMenu] = useState<string | null>(null)
  const [open, setOpen] = useState<Open>(null)
  const [busy, setBusy] = useState(false)
  const [toast, setToast] = useState<string | null>(null)
  const [reviewed, setReviewed] = useState<{
    at: string
    entity: string
    changes: number
  } | null>(null)
  const [reviewFailed, setReviewFailed] = useState(false)

  const admins = team.members.filter(
    (m) => m.role === 'team_admin' && m.scope.kind === 'client_group',
  )
  const otherAdmin = admins.find((m) => m.user.id !== me)
  const roleOf = (role: TeamRole) => say(`inv.team.role.${role}`)
  const scopeName = (kind: TeamScope, name: string) =>
    kind === 'subscription' ? say('inv.team.subscription', { fund: name }) : name
  const entityName = (id: string) => team.entities.find((e) => e.holderId === id)?.name ?? ''
  const fundOf = (id: string) =>
    team.entities.flatMap((e) => e.subscriptions).find((s) => s.id === id)?.fund ?? ''
  const rightLine = (role: TeamRole, kind: TeamScope, name: string, end: string | null) =>
    say(end ? 'inv.team.right.until' : 'inv.team.right.no_end', {
      role: roleOf(role),
      scope: scopeName(kind, name),
      ...(end ? { date: end } : {}),
    })
  /** « Lecteur, SC Montclar Patrimoine »: the role and the scope, with no end. */
  const rightShort = (role: TeamRole, kind: TeamScope, name: string) =>
    say('inv.team.right', { role: roleOf(role), scope: scopeName(kind, name) })
  const subOf = (m: TeamMemberRow) =>
    m.outside
      ? m.position
        ? say('inv.team.outside.position', { position: m.position })
        : say('inv.team.outside')
      : (m.position ?? undefined)
  // Whole days from today in Paris, where the project's dates are written, to the last day.
  const daysLeft = (endsAt: string) =>
    Math.round((Date.parse(lastDayOf(endsAt).toISOString().slice(0, 10)) - parisToday(now)) / DAY)
  // The reminder before an end is the outside adviser's (PRD, INV-72): a colleague's dated right
  // ends without one.
  const reminds = (m: TeamMemberRow) =>
    m.outside && !!m.endsAt && daysLeft(m.endsAt) >= 0 && daysLeft(m.endsAt) <= REMIND_DAYS
  const ending = managing ? team.members.filter(reminds) : []

  // ---- the code, asked then confirmed -------------------------------------------------------
  const failure = (refusal: TeamRefusal): string =>
    refusal.kind === 'field' ? fieldError(refusal, say, now, day) : say('inv.team.failed')

  const ask = async (pending: Pending, onRefused: (text: string) => void) => {
    setBusy(true)
    const answer = await askTeamCode(team.group.id, pending.act).catch(
      () => ({ ok: false, refusal: { kind: 'failed' } }) as const,
    )
    setBusy(false)
    if (answer.ok) {
      setOpen({ kind: 'code', step: { ...pending, to: answer.to, typed: '', wrong: 0 } })
      return
    }
    if (answer.refusal.kind === 'too_many') {
      setOpen({
        kind: 'code',
        step: { ...pending, to: '', typed: '', wrong: 0, refused: 'too_many' },
      })
      return
    }
    if (answer.refusal.kind === 'changed') {
      setOpen({ kind: 'code', step: { ...pending, to: '', typed: '', wrong: 0, changed: 'other' } })
      return
    }
    if (answer.refusal.kind === 'field' && answer.refusal.reason === 'last_team_admin') {
      setOpen({ kind: 'code', step: { ...pending, to: '', typed: '', wrong: 0, changed: 'last' } })
      return
    }
    onRefused(failure(answer.refusal))
  }

  const resend = async (step: CodeStep) => {
    setBusy(true)
    const answer = await askTeamCode(team.group.id, step.act).catch(
      () => ({ ok: false, refusal: { kind: 'failed' } }) as const,
    )
    setBusy(false)
    if (answer.ok) {
      setOpen({
        kind: 'code',
        step: {
          ...step,
          to: answer.to,
          typed: '',
          wrong: 0,
          refused: undefined,
          resentAt: answer.at,
        },
      })
    } else if (answer.refusal.kind === 'too_many') {
      setOpen({ kind: 'code', step: { ...step, refused: 'too_many' } })
    } else {
      setToast(say('inv.team.failed'))
    }
  }

  const confirm = async (step: CodeStep) => {
    setBusy(true)
    const answer = await confirmTeamAct(step.act, step.typed).catch(
      () => ({ ok: false, refusal: { kind: 'failed' } }) as const,
    )
    setBusy(false)
    if (answer.ok) {
      setOpen(null)
      setToast(step.done)
      router.refresh()
      return
    }
    const r = answer.refusal
    if (r.kind === 'code' && r.reason === 'invalid') {
      setOpen({ kind: 'code', step: { ...step, wrong: step.wrong + 1, typed: '' } })
    } else if (r.kind === 'code') {
      const refused = r.reason === 'expired' ? 'expired' : 'attempts'
      setOpen({ kind: 'code', step: { ...step, refused } })
    } else if (r.kind === 'field' && r.reason === 'last_team_admin') {
      setOpen({ kind: 'code', step: { ...step, changed: 'last' } })
    } else if (r.kind === 'changed') {
      setOpen({ kind: 'code', step: { ...step, changed: 'other' } })
    } else if (r.kind === 'field') {
      // A refusal of what was asked (outside the demo box, a date gone past): its own words,
      // never « La liste a changé » (`EquipeActions` 5 b).
      setOpen(null)
      setToast(fieldError(r, say, now, day))
    } else {
      setToast(say('inv.team.failed'))
    }
  }

  // ---- the row's menu ----------------------------------------------------------------------
  const memberMenu = (m: TeamMemberRow): MenuEntry[] => {
    const own = m.user.id === me
    const pick = (next: Open) => () => {
      setMenu(null)
      setOpen(next)
    }
    if (own) {
      const reason = (which: 'change' | 'end') =>
        otherAdmin
          ? say(`inv.team.menu.other_${which}`, { name: otherAdmin.user.name })
          : say('inv.team.menu.only')
      return [
        {
          label: say('inv.team.menu.own_sees'),
          icon: 'visibility',
          onSelect: pick({ kind: 'sees', m }),
        },
        ...(managing
          ? ([
              {
                label: say('inv.team.menu.own_change'),
                icon: 'edit',
                disabled: reason('change'),
              },
              {
                label: say('inv.team.menu.own_end'),
                icon: 'delete',
                disabled: reason('end'),
                danger: true,
              },
            ] as MenuEntry[])
          : []),
      ]
    }
    return [
      {
        label: say('inv.team.menu.sees', { name: m.user.name }),
        icon: 'visibility',
        onSelect: pick({ kind: 'sees', m }),
      },
      ...(m.manageable
        ? ([
            {
              label: say('inv.team.menu.change'),
              icon: 'edit',
              onSelect: pick({ kind: 'change', m, again: false }),
            },
            'separator',
            {
              label: say('inv.team.menu.end'),
              icon: 'delete',
              onSelect: pick({ kind: 'end', m }),
              danger: true,
            },
          ] as MenuEntry[])
        : []),
    ]
  }

  const invitationMenu = (i: TeamInvitationRow): MenuEntry[] => [
    {
      label: say('inv.team.menu.resend'),
      icon: 'send',
      hint: say('inv.team.menu.resend.hint'),
      onSelect: async () => {
        setMenu(null)
        setBusy(true)
        const answer = await resendInvitation(i.id).catch(() => ({ ok: false }) as const)
        setBusy(false)
        setToast(
          answer.ok
            ? say('inv.team.done.resend', { name: i.name ?? i.email })
            : say('inv.team.failed'),
        )
        if (answer.ok) router.refresh()
      },
    },
    'separator',
    {
      label: say('inv.team.menu.cancel'),
      icon: 'cancel',
      danger: true,
      onSelect: () => {
        setMenu(null)
        setOpen({ kind: 'cancel', i })
      },
    },
  ]

  const actionsCell = (key: string, name: string, items: MenuEntry[]) => (
    <RowMenu
      open={menu === key}
      onToggle={() => setMenu((now) => (now === key ? null : key))}
      onClose={() => setMenu(null)}
      label={say('inv.team.menu', { name })}
      title={name}
      items={items}
      phone={phone}
      locale={locale}
    />
  )

  // ---- the table ---------------------------------------------------------------------------
  const rows: Row[] = [
    ...team.members.map((m) => ({ kind: 'member', m }) as const),
    ...(managing ? team.invitations.map((i) => ({ kind: 'invitation', i }) as const) : []),
  ]
  const columns: Column<Row>[] = [
    {
      key: 'person',
      header: say('inv.team.col.person'),
      width: '216px',
      cell: (r) =>
        r.kind === 'member' ? (
          <span className="iv-who">
            <Avatar name={r.m.user.name} size="sm" decorative />
            <span>
              <b>{r.m.user.name}</b>
              {subOf(r.m) && <small>{subOf(r.m)}</small>}
              {r.m.user.id === me && (
                <span className="iv-tag iv-tag--grey">{say('inv.team.you')}</span>
              )}
            </span>
          </span>
        ) : (
          <span className="iv-who">
            <Avatar name={r.i.name ?? r.i.email} size="sm" decorative />
            <span>
              <b>{r.i.name ?? r.i.email}</b>
              {r.i.outside && <small>{say('inv.team.outside')}</small>}
              <Badge tone={r.i.state === 'open' ? 'info' : 'warning'}>
                {say(r.i.state === 'open' ? 'inv.team.invite.sent' : 'inv.team.invite.expired')}
              </Badge>
              <small>
                {say(
                  r.i.state === 'open' ? 'inv.team.invite.sent.on' : 'inv.team.invite.expired.on',
                  { date: day(r.i.sentAt), until: day(r.i.expiresAt) },
                )}
              </small>
            </span>
          </span>
        ),
    },
    {
      key: 'role',
      header: say('inv.team.col.role'),
      width: '200px',
      cell: (r) => {
        const role = r.kind === 'member' ? r.m.role : r.i.role
        return role ? (
          <span className="iv-role">
            <Icon name={ROLE_ICON[role]} />
            {roleOf(role)}
          </span>
        ) : null
      },
    },
    {
      key: 'scope',
      header: say('inv.team.col.scope'),
      cell: (r) => {
        const kind = r.kind === 'member' ? r.m.scope.kind : r.i.scope.kind
        const name =
          r.kind === 'member'
            ? r.m.scope.name
            : kind === 'client_group'
              ? team.group.name
              : kind === 'holder'
                ? entityName(r.i.scope.id)
                : fundOf(r.i.scope.id)
        return (
          <span className="iv-role iv-role--scope">
            <Icon name={SCOPE_ICON[kind]} />
            {scopeName(kind, name)}
          </span>
        )
      },
      sub: (r) =>
        r.kind === 'member'
          ? r.m.changed
            ? r.m.changed.by.kind === 'onevest'
              ? say('inv.team.changed.house', { date: day(r.m.changed.at) })
              : say('inv.team.changed.member', {
                  date: day(r.m.changed.at),
                  name: r.m.changed.by.name,
                })
            : r.m.grantedBy.kind === 'onevest'
              ? say('inv.team.since.house', { date: day(r.m.since) })
              : say('inv.team.since.member', { date: day(r.m.since), name: r.m.grantedBy.name })
          : r.i.invitedBy?.kind === 'onevest'
            ? say('inv.team.invite.by.house')
            : r.i.invitedBy
              ? say('inv.team.invite.by', { name: r.i.invitedBy.name })
              : null,
    },
    {
      key: 'end',
      header: say('inv.team.col.end'),
      width: '168px',
      cell: (r) => {
        const end =
          r.kind === 'member'
            ? r.m.endsAt
              ? lastDayOf(r.m.endsAt)
              : null
            : r.i.endsOn
              ? new Date(`${r.i.endsOn}T12:00:00Z`)
              : null
        if (!end) return <span className="iv-muted">{say('inv.team.no_end')}</span>
        const left = r.kind === 'member' && r.m.outside && r.m.endsAt ? daysLeft(r.m.endsAt) : null
        return (
          <span className="inv-team__end">
            <span className="iv-until">
              <Icon name="clock" />
              {say('inv.team.until', { date: day(end) })}
            </span>
            {/* Not on the last day itself: « Dans 0 jours » is no count (no frame draws it). */}
            {managing && left !== null && left >= 1 && left <= REMIND_DAYS && (
              <Badge tone="warning">
                {left === 1
                  ? say('inv.team.in_days.one')
                  : say('inv.team.in_days.many', { n: left })}
              </Badge>
            )}
          </span>
        )
      },
    },
    ...(managing
      ? [
          {
            key: 'actions',
            header: say('inv.team.col.actions'),
            hideHeader: true,
            width: '76px',
            cell: (r: Row) =>
              r.kind === 'member'
                ? actionsCell(r.m.grantId, r.m.user.name, memberMenu(r.m))
                : actionsCell(r.i.id, r.i.name ?? r.i.email, invitationMenu(r.i)),
          },
        ]
      : []),
  ]
  const people = team.members.length
  const invites = managing ? team.invitations.length : 0
  const note =
    invites > 0
      ? say(invites === 1 ? 'inv.team.count.invites.one' : 'inv.team.count.invites.many', {
          group: team.group.name,
          n: people,
          i: invites,
        })
      : say(people === 1 ? 'inv.team.count.one' : 'inv.team.count.many', {
          group: team.group.name,
          n: people,
        })
  const self = team.members.find((m) => m.user.id === me)

  return (
    <div className="inv-page inv-team">
      <p className="iv-t-footnote iv-muted">
        {self && self.scope.kind !== 'client_group'
          ? say('inv.team.eyebrow.scope', { group: team.group.name, scope: self.scope.name })
          : say('inv.team.eyebrow.group', { group: team.group.name })}
      </p>
      {!managing && (
        <StatusBanner
          tone="info"
          icon="visibility"
          title={say('inv.team.readonly.title')}
          wide
          locale={locale}
          actions={
            self && (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setOpen({ kind: 'sees', m: self })}
              >
                {say('inv.team.menu.own_sees')}
              </Button>
            )
          }
        >
          {admins[0]
            ? say('inv.team.readonly.body', { name: admins[0].user.name })
            : say('inv.team.readonly.body.anyone')}
        </StatusBanner>
      )}

      {ending.map((m) => (
        <StatusBanner
          key={m.grantId}
          tone="warning"
          icon="clock"
          title={say('inv.team.ending.title', {
            name: m.user.name,
            date: day(lastDayOf(m.endsAt as string)),
          })}
          wide
          locale={locale}
          actions={
            m.manageable && (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setOpen({ kind: 'change', m, again: false })}
              >
                {say('inv.team.menu.change')}
              </Button>
            )
          }
        >
          {say('inv.team.ending.body', {
            name: m.user.name,
            scope: scopeName(m.scope.kind, m.scope.name),
          })}
        </StatusBanner>
      ))}

      {managing && (team.review || reviewed) ? (
        <section className="iv-box inv-team__review" aria-labelledby="h-review">
          <div className="inv-team__review-text">
            <h2 className="iv-t-headline" id="h-review">
              {say('inv.team.review.title')}
              {reviewed && <Badge tone="success">{say('inv.team.review.done')}</Badge>}
            </h2>
            <p className="iv-t-footnote">
              {reviewed
                ? say(
                    reviewed.changes === 0
                      ? 'inv.team.review.done.body'
                      : reviewed.changes === 1
                        ? 'inv.team.review.done.body.one'
                        : 'inv.team.review.done.body.many',
                    {
                      date: day(reviewed.at),
                      time: hour(reviewed.at),
                      entity: reviewed.entity,
                      n: reviewed.changes,
                    },
                  )
                : say(
                    team.review?.updateSentAt
                      ? 'inv.team.review.body.updated'
                      : 'inv.team.review.body',
                    {
                      entity: team.review?.holderName ?? '',
                      date: day(team.review?.updateSentAt ?? team.review?.fileApprovedAt ?? today),
                    },
                  )}
            </p>
            {reviewFailed && (
              <p className="iv-field__error" role="alert">
                {say('inv.team.review.failed')}
              </p>
            )}
          </div>
          {!reviewed && team.reader.managesGroup && (
            <Button
              busy={busy}
              onClick={async () => {
                setBusy(true)
                const answer = await confirmReview(team.group.id).catch(() => ({ ok: false }))
                setBusy(false)
                if (!answer.ok) return setReviewFailed(true)
                setReviewFailed(false)
                setReviewed({
                  at: ('at' in answer && answer.at) || new Date().toISOString(),
                  entity: team.review?.holderName ?? '',
                  changes: team.review?.changes ?? 0,
                })
                setToast(say('inv.team.done.review'))
              }}
            >
              {say('inv.team.review.confirm')}
            </Button>
          )}
        </section>
      ) : (
        managing &&
        team.lastReview && (
          <p className="iv-t-footnote iv-muted">
            {say('inv.team.review.last', {
              date: day(team.lastReview.at),
              name: team.lastReview.by,
            })}
          </p>
        )
      )}

      <DataTable
        id="rt-team"
        caption={say('inv.team.caption')}
        note={note}
        columns={columns}
        rows={rows}
        rowKey={(r) => (r.kind === 'member' ? r.m.grantId : r.i.id)}
        selected={(r) => menu !== null && (r.kind === 'member' ? r.m.grantId : r.i.id) === menu}
        stack
        fixed
        density="dense"
        className="iv-rights"
        locale={locale}
      />

      {managing && team.ended.length > 0 && (
        <section className="iv-box inv-stack" aria-labelledby="h-ended">
          <h2 className="iv-t-headline" id="h-ended">
            {say('inv.team.ended.title')}
          </h2>
          <ul className="inv-team__ended">
            {team.ended.map((m) => (
              <li key={m.grantId}>
                <span className="iv-who">
                  <Avatar name={m.user.name} size="sm" decorative />
                  <span>
                    <b>{m.user.name}</b>
                    <small>
                      {(() => {
                        const who = m.outside ? say('inv.team.outside') : m.position
                        const values = {
                          who: who ?? '',
                          right: rightShort(m.role, m.scope.kind, m.scope.name),
                          date: day(lastDayOf(m.endsAt as string)),
                        }
                        return say(who ? 'inv.team.ended.row.who' : 'inv.team.ended.row', values)
                      })()}
                    </small>
                  </span>
                </span>
                {m.manageable && (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setOpen({ kind: 'change', m, again: true })}
                  >
                    {say('inv.team.ended.again')}
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {managing && (
        <InviteForm
          team={team}
          me={me}
          say={say}
          today={now}
          day={day}
          busy={busy}
          locale={locale}
          onSend={(member, setError) =>
            ask(
              {
                act: { act: 'invite', member },
                title: say('inv.team.code.title.invite'),
                facts: [
                  {
                    key: 'who',
                    label: say('inv.team.code.invitation'),
                    value: say('inv.team.code.invitation.value', {
                      name: member.name,
                      email: member.email,
                    }),
                  },
                  {
                    key: 'right',
                    label: say('inv.team.code.planned'),
                    value: rightLine(
                      member.role,
                      member.subscriptionId
                        ? 'subscription'
                        : member.holderId
                          ? 'holder'
                          : 'client_group',
                      member.subscriptionId
                        ? fundOf(member.subscriptionId)
                        : member.holderId
                          ? entityName(member.holderId)
                          : team.group.name,
                      member.endsOn ? day(`${member.endsOn}T12:00:00Z`) : null,
                    ),
                  },
                ],
                confirm: say('inv.team.code.confirm.invite'),
                done: say('inv.team.done.invite', { name: member.name }),
              },
              setError,
            )
          }
        />
      )}

      {managing && <Note icon="info">{say('inv.team.foot')}</Note>}

      {open?.kind === 'sees' && (
        <Dialog
          open
          wide
          onClose={() => setOpen(null)}
          title={
            open.m.user.id === me
              ? say('inv.team.sees.own')
              : say('inv.team.sees.title', { name: open.m.user.name })
          }
          actions={
            <Button variant="secondary" onClick={() => setOpen(null)}>
              {say('inv.team.close')}
            </Button>
          }
          locale={locale}
        >
          <SeesWhat m={open.m} team={team} say={say} day={day} roleOf={roleOf} locale={locale} />
        </Dialog>
      )}

      {open?.kind === 'change' && (
        <ChangeDialog
          m={open.m}
          again={open.again}
          team={team}
          say={say}
          today={now}
          day={day}
          busy={busy}
          locale={locale}
          onClose={() => setOpen(null)}
          onContinue={(to, setError) => {
            const before = rightLine(
              open.m.role,
              open.m.scope.kind,
              open.m.scope.name,
              open.m.endsAt ? day(lastDayOf(open.m.endsAt)) : null,
            )
            const kind: TeamScope = to.subscriptionId
              ? 'subscription'
              : to.holderId
                ? 'holder'
                : 'client_group'
            const after = rightLine(
              to.role,
              kind,
              kind === 'client_group'
                ? team.group.name
                : kind === 'holder'
                  ? entityName(to.holderId as string)
                  : fundOf(to.subscriptionId as string),
              to.endsOn ? day(`${to.endsOn}T12:00:00Z`) : null,
            )
            const m = open.m
            void ask(
              {
                act: { act: 'change', grantId: m.grantId, to },
                title: say('inv.team.code.title.change'),
                facts: [
                  { key: 'who', label: say('inv.team.code.person'), value: m.user.name },
                  { key: 'before', label: say('inv.team.code.before'), value: before },
                  { key: 'after', label: say('inv.team.code.after'), value: after },
                ],
                confirm: say('inv.team.code.confirm.change'),
                done: say('inv.team.done.change', { name: m.user.name }),
                back: () => setOpen({ kind: 'change', m, again: open.again }),
              },
              setError,
            )
          }}
        />
      )}

      {open?.kind === 'end' && (
        <Dialog
          open
          wide
          stack
          onClose={() => setOpen(null)}
          title={say('inv.team.end.title', { name: open.m.user.name })}
          actions={
            <>
              <Button variant="secondary" onClick={() => setOpen(null)}>
                {say('inv.team.cancel')}
              </Button>
              <Button
                variant="danger"
                busy={busy}
                onClick={() => {
                  const m = open.m
                  const right = rightShort(m.role, m.scope.kind, m.scope.name)
                  void ask(
                    {
                      act: { act: 'end', grantId: m.grantId },
                      title: say('inv.team.code.title.end'),
                      facts: [
                        { key: 'who', label: say('inv.team.code.person'), value: m.user.name },
                        { key: 'right', label: say('inv.team.code.removed'), value: right },
                      ],
                      confirm: say('inv.team.code.confirm.end'),
                      done: say('inv.team.done.end', { name: m.user.name }),
                      back: () => setOpen({ kind: 'end', m }),
                    },
                    (text) => setToast(text),
                  )
                }}
              >
                {say('inv.team.menu.end')}
              </Button>
            </>
          }
          locale={locale}
        >
          <span className="iv-who">
            <Avatar name={open.m.user.name} size="sm" decorative />
            <span>
              <b>{open.m.user.name}</b>
              <small>{rightShort(open.m.role, open.m.scope.kind, open.m.scope.name)}</small>
            </span>
          </span>
          <ul className="inv-team__lines">
            <li>
              {open.m.scope.kind === 'client_group'
                ? say('inv.team.end.line1.group', {
                    name: open.m.user.name,
                    group: team.group.name,
                  })
                : say('inv.team.end.line1', {
                    name: open.m.user.name,
                    scope: scopeName(open.m.scope.kind, open.m.scope.name),
                  })}
            </li>
            <li>{say('inv.team.end.line2')}</li>
            <li>{say('inv.team.end.line3')}</li>
          </ul>
          <p className="iv-t-footnote iv-muted">{say('inv.team.code.note.end')}</p>
        </Dialog>
      )}

      {open?.kind === 'cancel' && (
        <Dialog
          open
          wide
          stack
          onClose={() => setOpen(null)}
          title={say('inv.team.cancel.title', { name: open.i.name ?? open.i.email })}
          actions={
            <>
              <Button variant="secondary" onClick={() => setOpen(null)}>
                {say('inv.team.cancel.keep')}
              </Button>
              <Button
                variant="danger"
                busy={busy}
                onClick={() => {
                  const i = open.i
                  void ask(
                    {
                      act: { act: 'cancel_invitation', invitationId: i.id },
                      title: say('inv.team.code.title.cancel'),
                      facts: [
                        {
                          key: 'who',
                          label: say('inv.team.code.invitation'),
                          value: i.name
                            ? say('inv.team.code.invitation.value', {
                                name: i.name,
                                email: i.email,
                              })
                            : i.email,
                        },
                      ],
                      confirm: say('inv.team.code.confirm.cancel'),
                      done: say('inv.team.done.cancel', { name: i.name ?? i.email }),
                      back: () => setOpen({ kind: 'cancel', i }),
                    },
                    (text) => setToast(text),
                  )
                }}
              >
                {say('inv.team.menu.cancel')}
              </Button>
            </>
          }
          locale={locale}
        >
          <p>{say('inv.team.cancel.body', { date: day(open.i.sentAt) })}</p>
          <p className="iv-t-footnote iv-muted">{say('inv.team.code.note.cancel')}</p>
        </Dialog>
      )}

      {open?.kind === 'code' && (
        <CodeDialog
          step={open.step}
          say={say}
          hour={hour}
          busy={busy}
          phone={phone}
          locale={locale}
          onType={(typed) => setOpen({ kind: 'code', step: { ...open.step, typed } })}
          onResend={() => resend(open.step)}
          onConfirm={() => confirm(open.step)}
          onBack={open.step.back}
          onClose={() => {
            const changed = open.step.changed
            setOpen(null)
            if (changed) router.refresh()
          }}
        />
      )}

      {toast && (
        <Toasts>
          <Toast onClose={() => setToast(null)} locale={locale}>
            {toast}
          </Toast>
        </Toasts>
      )}
    </div>
  )
}

/** The words of a refusal on a field, as `EquipeEtats` 6 a to 6 i writes them. */
function fieldError(
  refusal: Extract<TeamRefusal, { kind: 'field' }>,
  say: Say,
  today: Date,
  day: (at: Date) => string,
): string {
  const { field, reason } = refusal
  if (field === 'email' && reason === 'outside_demo_mailbox') return say('inv.team.error.outside')
  if (field === 'email' && reason === 'yourself') return say('inv.team.error.yourself')
  if (field === 'email') return say('inv.team.error.email')
  if (field === 'endsOn' && reason === 'in_the_past')
    return say('inv.team.error.past', { date: day(today) })
  if (field === 'endsOn' && reason === 'required') return say('inv.team.error.end_required')
  if (field === 'endsOn') return say('inv.team.error.date')
  if (field === 'name') return say('inv.team.error.name')
  if (field === 'role' && reason === 'unchanged') return say('inv.team.error.unchanged')
  if (field === 'personId' || reason === 'powers_not_accepted')
    return say('inv.team.error.signatory')
  if (field === 'scope') return say('inv.team.error.scope')
  return say('inv.team.failed')
}

/** « ⋯ » and its menu: beside the button at desk width, a sheet from the bottom on a phone. */
function RowMenu({
  open,
  onToggle,
  onClose,
  label,
  title,
  items,
  phone,
  locale,
}: {
  open: boolean
  onToggle: () => void
  onClose: () => void
  label: string
  title: string
  items: MenuEntry[]
  phone: boolean
  locale: Locale
}) {
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open || phone) return
    const away = (event: MouseEvent | KeyboardEvent) => {
      if (event instanceof KeyboardEvent && event.key !== 'Escape') return
      if (event instanceof MouseEvent && box.current?.contains(event.target as Node)) return
      onClose()
      // Escape gives the focus back to « ⋯ » (a click away leaves it where it was clicked).
      if (event instanceof KeyboardEvent)
        box.current?.querySelector<HTMLElement>('button[aria-haspopup="menu"]')?.focus()
    }
    document.addEventListener('mousedown', away)
    document.addEventListener('keydown', away)
    return () => {
      document.removeEventListener('mousedown', away)
      document.removeEventListener('keydown', away)
    }
  }, [open, phone, onClose])
  useEffect(() => {
    if (open && !phone) box.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus()
  }, [open, phone])
  return (
    <div className="inv-team__more" ref={box}>
      <IconButton
        icon="more"
        label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={onToggle}
      />
      {open && !phone && (
        <div className="inv-team__menu">
          <Menu label={label} items={items} />
        </div>
      )}
      {phone && (
        <BottomSheet open={open} onClose={onClose} title={title} locale={locale}>
          <Menu label={label} items={items} />
        </BottomSheet>
      )}
    </div>
  )
}

/** « Que voit … ? » (D1 v269 `Equipe`): what the right reaches, how, and what it does not. */
function SeesWhat({
  m,
  team,
  say,
  day,
  roleOf,
  locale,
}: {
  m: TeamMemberRow
  team: Team
  say: Say
  day: (at: string | Date) => string
  roleOf: (role: TeamRole) => string
  locale: Locale
}) {
  const can = { icon: ROLE_ICON[m.role], text: say(`inv.team.sees.can.${m.role}`) }
  const rows =
    m.scope.kind === 'client_group'
      ? [
          {
            key: 'group',
            lead: (
              <WhoSeesObject
                icon="graph"
                title={team.group.name}
                sub={say('inv.team.sees.group')}
              />
            ),
            can,
            why: { icon: 'key' as IconName, text: say('inv.team.sees.why.group') },
          },
        ]
      : m.scope.kind === 'holder'
        ? [
            {
              key: m.scope.id,
              lead: (
                <WhoSeesObject
                  icon="entity"
                  title={m.scope.name}
                  sub={say('inv.team.sees.entity')}
                />
              ),
              can,
              why: { icon: 'key' as IconName, text: say('inv.team.sees.why.entity') },
            },
          ]
        : [
            {
              key: m.scope.id,
              lead: (
                <WhoSeesObject
                  icon="document"
                  title={say('inv.team.subscription', { fund: m.scope.name })}
                  sub={m.scope.holder?.name}
                />
              ),
              can,
              why: { icon: 'key' as IconName, text: say('inv.team.sees.why.sub') },
            },
          ]
  const others = team.entities
    .filter((e) => !m.reaches.holderIds.includes(e.holderId))
    .map((e) => e.name)
  const not = m.role === 'team_admin' ? others : [...others, say('inv.team.sees.not.team')]
  const until = m.endsAt ? day(lastDayOf(m.endsAt)) : null
  const list = new Intl.ListFormat(locale, { type: 'conjunction' }).format(not)
  return (
    <WhoSees
      id={`sees-${m.grantId}`}
      title={say('inv.team.sees.title', { name: m.user.name })}
      subject={{
        person: m.user.name,
        sub: (() => {
          const who = m.outside ? say('inv.team.outside') : m.position
          return who ? say('inv.team.sees.person', { who, role: roleOf(m.role) }) : roleOf(m.role)
        })(),
      }}
      rows={rows}
      not={
        not.length > 0 && until
          ? say('inv.team.sees.not.until', { list, date: until })
          : not.length > 0
            ? say('inv.team.sees.not', { list })
            : until
              ? say('inv.team.sees.until', { date: until })
              : undefined
      }
    />
  )
}

/** The scopes the reader may give: the group, the entities, a subscription for an outsider. */
function scopeOptions(team: Team, outside: boolean, say: Say): SelectOption[] {
  const managed = team.entities.filter((e) => team.reader.managesHolders.includes(e.holderId))
  if (outside)
    return managed.flatMap((e) =>
      e.subscriptions.map((s) => ({
        value: `subscription:${s.id}`,
        label: say('inv.team.field.scope.sub', { fund: s.fund, entity: e.name }),
      })),
    )
  return [
    ...(team.reader.managesGroup
      ? [
          {
            value: `client_group:${team.group.id}`,
            label: say('inv.team.field.scope.group', { group: team.group.name }),
          },
        ]
      : []),
    ...managed.map((e) => ({
      value: `holder:${e.holderId}`,
      label: say('inv.team.field.scope.entity', { entity: e.name }),
    })),
  ]
}

const targetOf = (
  scope: string,
): Pick<RightTo, 'clientGroupId' | 'holderId' | 'subscriptionId'> => {
  const [kind, id] = scope.split(':')
  if (kind === 'client_group') return { clientGroupId: id }
  if (kind === 'holder') return { holderId: id }
  return { subscriptionId: id }
}
const kindOf = (scope: string) => scope.split(':')[0] as TeamScope

/** The roles a scope takes; « Signataire » open only for a person whose powers are accepted. */
function roleOptions(
  scope: string,
  outside: boolean,
  powersOn: string[],
  say: Say,
  team: Team,
): SelectOption[] {
  const kind = kindOf(scope)
  const holder = kind === 'holder' ? scope.split(':')[1] : null
  return ROLES_ON[kind]
    .filter((r) => !outside || r === 'viewer' || r === 'preparer')
    .map((r) => {
      const closed = r === 'signatory' && !(holder && powersOn.includes(holder))
      return {
        value: r,
        label: say(`inv.team.role.${r}`),
        disabled: closed || undefined,
        // Each role's legend in the open list (`EquipeActions` 2 b, `EquipeEtats` 6 h, 6 i).
        reason:
          r === 'signatory' && !closed
            ? say('inv.team.role.signatory.open', {
                entity: team.entities.find((e) => e.holderId === holder)?.name ?? '',
              })
            : say(`inv.team.role.${r}.hint`),
      }
    })
}

/** The end typed, checked as `EquipeEtats` 6 d and 6 e write it; '' when none is typed. */
function endOf(
  typed: string,
  required: boolean,
  today: Date,
  say: Say,
  day: (at: Date) => string,
  again = false,
): { iso: string | null; error?: string } {
  if (!typed.trim()) {
    if (again) return { iso: null, error: say('inv.team.error.end_again') }
    return required ? { iso: null, error: say('inv.team.error.end_required') } : { iso: null }
  }
  const iso = isoOf(typed)
  if (!iso) return { iso: null, error: say('inv.team.error.date') }
  if (new Date(`${iso}T23:59:59Z`) <= today)
    return { iso: null, error: say('inv.team.error.past', { date: day(today) }) }
  return { iso }
}

/** « Modifier le droit de … » (2 a to 2 c), or « Accorder de nouveau » (9 c), prefilled. */
function ChangeDialog({
  m,
  again,
  team,
  say,
  today,
  day,
  busy,
  locale,
  onClose,
  onContinue,
}: {
  m: TeamMemberRow
  again: boolean
  team: Team
  say: Say
  today: Date
  day: (at: string | Date) => string
  busy: boolean
  locale: Locale
  onClose: () => void
  onContinue: (to: RightTo, setError: (text: string) => void) => void
}) {
  const outside = m.scope.kind === 'subscription'
  const [form, setForm] = useState<Form>({
    role: m.role,
    scope: `${m.scope.kind}:${m.scope.id}`,
    end: !again && m.endsAt ? day(lastDayOf(m.endsAt)) : '',
  })
  const [error, setError] = useState<{ end?: string; form?: string }>({})
  const powersOn = m.powers.map((p) => p.holderId)
  const scopes = scopeOptions(team, outside, say)
  const roles = roleOptions(form.scope, outside, powersOn, say, team)
  const required = outside || again
  const go = () => {
    const end = endOf(form.end, outside, today, say, day, again)
    if (end.error) return setError({ end: end.error })
    if (!roles.some((r) => r.value === form.role && !r.disabled))
      return setError({ form: say('inv.team.error.signatory') })
    setError({})
    onContinue({ role: form.role, ...targetOf(form.scope), endsOn: end.iso }, (text) =>
      setError({ form: text }),
    )
  }
  return (
    <Dialog
      open
      wide
      stack
      onClose={onClose}
      title={say('inv.team.change.title', { name: m.user.name })}
      actions={
        <>
          <Button variant="secondary" onClick={onClose}>
            {say('inv.team.cancel')}
          </Button>
          <Button busy={busy} onClick={go}>
            {say('inv.team.continue')}
          </Button>
        </>
      }
      locale={locale}
    >
      <span className="iv-who">
        <Avatar name={m.user.name} size="sm" decorative />
        <span>
          <b>{m.user.name}</b>
          {(m.outside || m.position) && (
            <small>
              {m.outside
                ? m.position
                  ? say('inv.team.outside.position', { position: m.position })
                  : say('inv.team.outside')
                : m.position}
            </small>
          )}
        </span>
      </span>
      <div className="inv-team__pair">
        <Select
          label={say('inv.team.field.role')}
          options={roles}
          value={form.role}
          onChange={(event) => setForm({ ...form, role: event.currentTarget.value as TeamRole })}
          locale={locale}
        />
        <Select
          label={say('inv.team.field.scope')}
          options={scopes}
          value={form.scope}
          onChange={(event) => {
            const scope = event.currentTarget.value
            const next = roleOptions(scope, outside, powersOn, say, team)
            setForm({
              ...form,
              scope,
              role: next.some((r) => r.value === form.role && !r.disabled) ? form.role : 'viewer',
            })
          }}
          help={say('inv.team.field.scope.help.short')}
          locale={locale}
        />
      </div>
      <DateField
        label={say(required ? 'inv.team.field.end' : 'inv.team.field.end.optional')}
        value={form.end}
        onChange={(event) => setForm({ ...form, end: event.currentTarget.value })}
        help={say(required ? 'inv.team.field.end.help' : 'inv.team.field.end.help.optional')}
        error={error.end}
        locale={locale}
      />
      {outside && <Note icon="info">{say('inv.team.outside.rule')}</Note>}
      {error.form && (
        <p className="iv-field__error" role="alert">
          {error.form}
        </p>
      )}
      <p className="iv-t-footnote iv-muted">{say('inv.team.code.note')}</p>
    </Dialog>
  )
}

/** « Inviter une personne » (D1 v269 `Equipe`, `EquipeEtats` 6 a to 6 i). */
function InviteForm({
  team,
  me,
  say,
  today,
  day,
  busy,
  locale,
  onSend,
}: {
  team: Team
  me: string
  say: Say
  today: Date
  day: (at: Date) => string
  busy: boolean
  locale: Locale
  onSend: (member: NewMember, setError: (text: string) => void) => void
}) {
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [outside, setOutside] = useState(false)
  const first = scopeOptions(team, false, say)[0]?.value ?? ''
  const [scope, setScope] = useState(first)
  const [role, setRole] = useState<TeamRole>('viewer')
  const [end, setEnd] = useState('')
  const [errors, setErrors] = useState<{
    name?: string
    email?: string
    end?: string
    form?: string
  }>({})
  const scopes = scopeOptions(team, outside, say)
  const entity =
    kindOf(scope) === 'holder'
      ? team.entities.find((e) => `holder:${e.holderId}` === scope)
      : undefined
  const chosen = entity?.people.find((p) => p.name === name.trim())
  const roles = roleOptions(
    scope,
    outside,
    chosen?.powersAccepted && entity ? [entity.holderId] : [],
    say,
    team,
  )
  const nameHelp = chosen
    ? chosen.powersAccepted
      ? say('inv.team.person.powers', { entity: entity?.name ?? '' })
      : say('inv.team.person.no_powers', { entity: entity?.name ?? '' })
    : undefined
  const known = (address: string) =>
    team.members.find((m) => m.user.email?.toLowerCase() === address.toLowerCase())
  const waiting = (address: string) =>
    team.invitations.find((i) => i.email.toLowerCase() === address.toLowerCase())

  const send = () => {
    const next: typeof errors = {}
    const address = email.trim()
    if (!name.trim()) next.name = say('inv.team.error.name')
    const mine = team.members.find((m) => m.user.id === me)?.user.email
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) next.email = say('inv.team.error.email')
    else if (mine && mine.toLowerCase() === address.toLowerCase())
      next.email = say('inv.team.error.yourself')
    else if (known(address))
      next.email = say('inv.team.error.member', { name: known(address)?.user.name ?? address })
    else if (waiting(address))
      next.email = say('inv.team.error.invited', { name: waiting(address)?.name ?? address })
    const ends = endOf(end, outside, today, say, day)
    if (ends.error) next.end = ends.error
    if (!scope) next.form = say('inv.team.error.scope')
    // The name may have changed since « Signataire » was chosen (6 h, 6 i).
    else if (!roles.some((o) => o.value === role && !o.disabled))
      next.form = say('inv.team.error.signatory')
    setErrors(next)
    if (Object.keys(next).length > 0) return
    onSend(
      {
        name: name.trim(),
        email: address,
        outside,
        role,
        ...targetOf(scope),
        endsOn: ends.iso,
        personId: chosen?.personId ?? null,
        locale: locale === 'en' ? 'en' : 'fr',
      },
      (text) =>
        setErrors(
          text === say('inv.team.error.outside') ||
            text === say('inv.team.error.yourself') ||
            text === say('inv.team.error.email')
            ? { email: text }
            : { form: text },
        ),
    )
  }

  return (
    <section className="iv-box inv-team__invite" aria-labelledby="h-invite">
      <h2 className="iv-t-headline" id="h-invite">
        {say('inv.team.invite.title')}
      </h2>
      <fieldset className="inv-team__person">
        <legend className="iv-field__label">{say('inv.team.field.person')}</legend>
        <div className="inv-team__pair">
          {entity && entity.people.length > 0 ? (
            <Combobox
              label={say('inv.team.field.name')}
              entries={entity.people.map((p) => ({
                value: p.name,
                label: p.name,
                meta: p.powersAccepted
                  ? say('inv.team.person.powers', { entity: entity.name })
                  : say('inv.team.person.no_powers', { entity: entity.name }),
              }))}
              free
              value={name || null}
              onChange={(value) => setName(value ?? '')}
              help={nameHelp}
              error={errors.name}
              locale={locale}
            />
          ) : (
            <TextField
              label={say('inv.team.field.name')}
              value={name}
              onChange={(event) => setName(event.currentTarget.value)}
              error={errors.name}
              locale={locale}
            />
          )}
          <div>
            <TextField
              label={say('inv.team.field.email')}
              type="email"
              value={email}
              onChange={(event) => setEmail(event.currentTarget.value)}
              help={say('inv.team.field.email.help')}
              error={errors.email}
              locale={locale}
            />
            {/* The kit shows the error in place of the help; the demo's rule stays (6 a). */}
            {errors.email && <p className="iv-field__help">{say('inv.team.field.email.help')}</p>}
          </div>
        </div>
      </fieldset>
      <Check
        label={say('inv.team.field.outside')}
        description={say('inv.team.field.outside.help')}
        checked={outside}
        onChange={(event) => {
          const next = event.currentTarget.checked
          setOutside(next)
          setScope(scopeOptions(team, next, say)[0]?.value ?? '')
          if (next && role !== 'viewer' && role !== 'preparer') setRole('viewer')
        }}
      />
      <Select
        label={say('inv.team.field.scope')}
        options={scopes}
        value={scope}
        onChange={(event) => {
          const next = event.currentTarget.value
          setScope(next)
          if (!ROLES_ON[kindOf(next)].includes(role)) setRole('viewer')
        }}
        help={say('inv.team.field.scope.help')}
        locale={locale}
      />
      <div className="inv-team__pair">
        <Select
          label={say('inv.team.field.role')}
          options={roles}
          value={role}
          onChange={(event) => setRole(event.currentTarget.value as TeamRole)}
          locale={locale}
        />
        <DateField
          label={say(outside ? 'inv.team.field.end' : 'inv.team.field.end.optional')}
          value={end}
          onChange={(event) => setEnd(event.currentTarget.value)}
          help={say('inv.team.field.end.help')}
          error={errors.end}
          locale={locale}
        />
      </div>
      <Note icon="info">{say('inv.team.invite.note')}</Note>
      {errors.form && (
        <p className="iv-field__error" role="alert">
          {errors.form}
        </p>
      )}
      <div className="iv-hstack inv-team__send">
        <Button variant="secondary" busy={busy} onClick={send}>
          {say('inv.team.invite.send')}
        </Button>
        <span className="iv-t-footnote iv-muted">{say('inv.team.invite.code')}</span>
      </div>
    </section>
  )
}

/** The code in the same window (4 a to 4 f; 3 b, 3 c; 5 b): what changes, the code, its states. */
function CodeDialog({
  step,
  say,
  hour,
  busy,
  phone,
  locale,
  onType,
  onResend,
  onConfirm,
  onBack,
  onClose,
}: {
  step: CodeStep
  say: Say
  hour: (at: string) => string
  busy: boolean
  phone: boolean
  locale: Locale
  onType: (typed: string) => void
  onResend: () => void
  onConfirm: () => void
  onBack?: () => void
  onClose: () => void
}) {
  const left = Math.max(0, 3 - step.wrong)
  const done = step.changed !== undefined
  return (
    // A sheet from the bottom on a phone, so that the six boxes hold at 390 px (`MEquipe` 10 g).
    <Dialog
      open
      wide={!phone}
      phoneSheet
      stack
      onClose={onClose}
      title={step.title}
      actions={
        done ? (
          <Button variant="secondary" onClick={onClose}>
            {say('inv.team.close')}
          </Button>
        ) : (
          <>
            {onBack && (
              <Button variant="secondary" block={phone} onClick={onBack} disabled={busy}>
                {say('inv.team.back')}
              </Button>
            )}
            <Button
              block={phone}
              busy={busy}
              variant={
                step.act.act === 'end' || step.act.act === 'cancel_invitation'
                  ? 'danger'
                  : 'primary'
              }
              disabled={step.typed.length < 6 || step.refused !== undefined}
              onClick={onConfirm}
            >
              {step.confirm}
            </Button>
          </>
        )
      }
      locale={locale}
    >
      <KeyValue items={step.facts} />
      {step.changed ? (
        <StatusBanner tone="error" title={say('inv.team.refused.title')} wide locale={locale}>
          {say(step.changed === 'last' ? 'inv.team.refused.last' : 'inv.team.refused.other')}
        </StatusBanner>
      ) : step.refused === 'too_many' ? (
        <StatusBanner
          tone="warning"
          icon="clock"
          title={say('inv.team.code.many.title')}
          wide
          locale={locale}
        >
          {say('inv.team.code.many.body')}
        </StatusBanner>
      ) : step.refused ? (
        <StatusBanner
          tone="warning"
          icon={step.refused === 'expired' ? 'clock' : undefined}
          title={say(
            step.refused === 'expired'
              ? 'inv.team.code.expired.title'
              : 'inv.team.code.attempts.title',
          )}
          wide
          locale={locale}
          actions={
            <TextButton onClick={onResend} disabled={busy}>
              {say('inv.team.code.new')}
            </TextButton>
          }
        >
          {say(
            step.refused === 'expired'
              ? 'inv.team.code.expired.body'
              : 'inv.team.code.attempts.body',
          )}
        </StatusBanner>
      ) : (
        <div className="iv-sign__code">
          <OtpField
            label={say('inv.team.code.label')}
            value={step.typed}
            onChange={onType}
            error={
              step.wrong > 0
                ? left === 1
                  ? say('inv.team.code.wrong.one')
                  : say('inv.team.code.wrong.many', { n: left })
                : undefined
            }
            locale={locale}
          />
          <p className="iv-sign__hint">
            {say('inv.team.code.sent', { to: step.to })}{' '}
            <TextButton onClick={onResend} disabled={busy}>
              {say('inv.team.code.resend')}
            </TextButton>
          </p>
          {step.resentAt && (
            <p className="iv-t-footnote" role="status">
              {say('inv.team.code.resent', { time: hour(step.resentAt) })}
            </p>
          )}
        </div>
      )}
    </Dialog>
  )
}
