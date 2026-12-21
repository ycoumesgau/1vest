'use client'

import type { Locale } from '@1vest/i18n'
import { sendToCore, type Uploaded } from '@1vest/portal/upload'
import {
  AiTag,
  DateField,
  FileDrop,
  FileRow,
  Icon,
  Proposal,
  SegmentedControl,
  Select,
  type SelectOption,
  StatusBanner,
  TextArea,
  TextField,
} from '@1vest/ui'
import Link from 'next/link'
import { type ReactNode, useRef, useState } from 'react'
import { dayOfInput } from '../../../../../../lib/events'
import { formatsOf, type Words } from '../../../../../../lib/formats'
import { ROLES_ON, scopeRows, widens } from '../../../../../../lib/group-rules'
import type {
  GrantRole,
  RequestProposal,
  ScopeKind,
  Team,
  TeamMember,
} from '../../../../../../lib/groups'
import { typedDay } from '../../../../../../lib/paper'
import { type AccessEntry, prepareRequest, readRequest, saveAccess } from '../actions'
import { groupHref, lastDay, roleWords } from '../head'
import { fromMember, parisDay, type Start, typeable } from './start'

type Action = Start['action']
type Field = 'person' | 'name' | 'email' | 'scope' | 'role' | 'end' | 'reason' | 'request'

type Piece =
  | { phase: 'sending'; name: string; pct: number; stop: AbortController }
  | { phase: 'reading'; name: string; uploaded: Uploaded }
  | { phase: 'error'; name: string; message: string }
  | { phase: 'done'; name: string; uploaded: Uploaded; read: RequestProposal | null }

/** The order of the design's role list (D3 v174 `BO-34-modification`). */
const ROLE_ORDER: GrantRole[] = ['team_admin', 'preparer', 'viewer', 'signatory']
const ACTIONS: Action[] = ['invite', 'change', 'revoke']

const kindOf = (scope: string) => scope.split(':')[0] as ScopeKind
const idOf = (scope: string) => scope.split(':')[1] ?? ''

/** A sentence with one part marked (`<mark>`, the role in « Avant, après »). */
function marked(text: string, part: string): ReactNode {
  const at = part ? text.indexOf(part) : -1
  if (at < 0) return text
  return (
    <>
      {text.slice(0, at)}
      <mark>{part}</mark>
      {text.slice(at + part.length)}
    </>
  )
}

/** Whether a member's powers on an entity are accepted, which « Signataire » needs (BO-34 rule 1). */
const signsFor = (m: TeamMember | undefined, holderId: string) =>
  !!m?.signing?.some((s) => s.holderId === holderId && s.state === 'accepted')

/**
 * BO-34 « Modifier un accès » (D3 v174 `BO-34-modification`, v226 `BO-34-acces-etats` 1 to 4):
 * the LP's written request first, read to fill the fields, each marked « IA » for the person to
 * check; then « Inviter », « Modifier » or « Révoquer », the scope, the role, the end and the
 * reason. « Avant, après » says what changes; a change that widens a right needs the request, and
 * « Enregistrer » says so until it is joined. Every refusal of `core` comes back under its field.
 */
export function AccessForm({
  team,
  start,
  locale,
  today,
}: {
  team: Team
  start: Start
  locale: Locale
  /** Paris, `2026-12-15`: the day an end must follow. */
  today: string
}) {
  const w: Words = { ...formatsOf(locale), me: null }
  const { say } = w
  const [action, setAction] = useState<Action>(start.action)
  const [person, setPerson] = useState(start.person)
  const [name, setName] = useState(start.name)
  const [email, setEmail] = useState(start.email)
  const [position, setPosition] = useState(start.position)
  const [outside, setOutside] = useState(start.outside)
  const [scope, setScope] = useState(start.scope)
  const [role, setRole] = useState<GrantRole | ''>(start.role)
  const [end, setEnd] = useState(start.end)
  const [reason, setReason] = useState('')
  const [piece, setPiece] = useState<Piece | null>(null)
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({})
  const [refusal, setRefusal] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const sent = useRef<{ file: File; uploaded: Uploaded } | null>(null)
  const dropZone = useRef<HTMLDivElement>(null)

  const everyone = [...team.members, ...team.ended]
  const member = person.startsWith('g:')
    ? everyone.find((m) => m.grantId === person.slice(2))
    : undefined
  const invitation = person.startsWith('i:')
    ? team.invitations.find((i) => i.id === person.slice(2))
    : undefined
  const read = piece?.phase === 'done' ? piece.read : null
  const request = piece?.phase === 'done' ? piece.uploaded : null
  const isOutside = action === 'invite' ? outside : !!member?.outside
  const kind = kindOf(scope)
  const holderId =
    kind === 'holder'
      ? idOf(scope)
      : kind === 'subscription'
        ? (team.entities.find((e) => e.subscriptions.some((s) => s.id === idOf(scope)))?.holderId ??
          '')
        : ''
  const endsOn = end.trim() ? dayOfInput(end.trim()) : null
  const forget = (...fields: Field[]) =>
    setErrors((e) => {
      const next = { ...e }
      for (const f of fields) delete next[f]
      return next
    })

  // ---- The lists ----
  const rows = scopeRows(team).filter((r) => !isOutside || r.kind === 'subscription')
  const holderOf = (subscriptionId: string) =>
    team.entities.find((e) => e.subscriptions.some((s) => s.id === subscriptionId))?.name
  const scopeOptions: SelectOption[] = rows.map((r) => ({
    value: `${r.kind}:${r.id}`,
    label: say(`bo.grp.edit.scope.${r.kind}`, { name: r.name }),
    ...(r.kind === 'subscription' ? { meta: holderOf(r.id) } : {}),
  }))
  const scopeName = (s: string) => {
    const k = kindOf(s)
    const row = scopeRows(team).find((r) => `${r.kind}:${r.id}` === s)
    return say(`bo.grp.edit.compare.of.${k}`, { name: row?.name ?? '' })
  }
  const powers = action === 'change' && signsFor(member, holderId)
  const roleOptions: SelectOption[] = ROLE_ORDER.filter((r) => ROLES_ON[kind]?.includes(r)).map(
    (r) => ({
      value: r,
      label: roleWords(r, w),
      ...(r === 'signatory' && !powers
        ? { disabled: true, reason: say('bo.grp.edit.role.noPowers') }
        : {}),
    }),
  )
  const sameName = (m: TeamMember) => everyone.filter((x) => x.user.name === m.user.name).length > 1
  const memberOption = (m: TeamMember): SelectOption => ({
    value: `g:${m.grantId}`,
    label: m.user.name,
    ...(team.ended.includes(m) && m.endsAt
      ? { meta: say('bo.grp.who.meta.ended', { date: w.date(lastDay(m.endsAt)) }) }
      : sameName(m)
        ? {
            meta: say('bo.grp.who.meta', {
              role: roleWords(m.role, w),
              scope: scopeName(`${m.scope.kind}:${m.scope.id}`),
            }),
          }
        : {}),
  })
  const personOptions: SelectOption[] =
    action === 'revoke'
      ? [
          ...team.members.map(memberOption),
          ...team.invitations
            .filter((i) => i.state === 'open')
            .map((i) => ({
              value: `i:${i.id}`,
              label: i.name ?? i.email,
              meta: say('bo.grp.acc.state.sent'),
            })),
        ]
      : [...team.members, ...team.ended].map(memberOption)

  // ---- What changes ----
  const target = role ? { role, scope: { kind, id: idOf(scope) }, endsOn: endsOn ?? null } : null
  const widening =
    action === 'invite'
      ? true
      : action === 'change' && member && target
        ? widens(
            { role: member.role, scope: member.scope, endsAt: member.endsAt },
            target,
            team.entities,
          )
        : false
  // Nothing chosen differs from the right yet: neither widened nor narrowed.
  const same =
    action === 'change' &&
    !!member &&
    team.members.includes(member) &&
    role === member.role &&
    scope === `${member.scope.kind}:${member.scope.id}` &&
    end === fromMember(member).end
  const blocked = widening && !request
  const reading = piece?.phase === 'sending' || piece?.phase === 'reading'

  const pick = (to: Action) => {
    setAction(to)
    setErrors({})
    setRefusal(null)
    if (to === 'invite') {
      setPerson('')
      setRole('')
      setEnd('')
      setScope(`client_group:${team.group.id}`)
      return
    }
    const keep =
      to === 'revoke'
        ? person.startsWith('g:') && member && team.members.includes(member)
        : !!member
    const m = keep ? member : team.members[0]
    if (!m) return setPerson('')
    setPerson(`g:${m.grantId}`)
    const right = fromMember(m)
    setScope(right.scope)
    setRole(right.role)
    setEnd(right.end)
  }
  const choosePerson = (value: string) => {
    setPerson(value)
    forget('person', 'role', 'scope', 'end')
    const m = value.startsWith('g:')
      ? everyone.find((x) => x.grantId === value.slice(2))
      : undefined
    if (!m) return
    const right = fromMember(m)
    setScope(right.scope)
    setRole(right.role)
    setEnd(right.end)
  }
  const chooseScope = (value: string) => {
    setScope(value)
    forget('scope', 'role')
    if (role && !ROLES_ON[kindOf(value)]?.includes(role)) setRole('')
  }
  const chooseSide = (value: 'inside' | 'outside') => {
    setOutside(value === 'outside')
    forget('scope', 'end')
    if (value === 'outside' && kindOf(scope) !== 'subscription') {
      setScope('')
      setRole('')
    }
  }

  // ---- The request ----
  const fill = (p: RequestProposal) => {
    const to = p.action ?? action
    setAction(to)
    if (to === 'invite') {
      setPerson('')
      if (p.name) setName(p.name)
      if (typeable(p.email)) setEmail(typeable(p.email))
      if (p.jobTitle) setPosition(p.jobTitle)
      if (p.external !== null) setOutside(p.external)
    } else if (to === 'revoke' && p.invitationId) {
      setPerson(`i:${p.invitationId}`)
    } else if (p.grantId) {
      choosePerson(`g:${p.grantId}`)
    }
    if (p.scope) setScope(`${p.scope.kind}:${p.scope.id}`)
    if (p.role) setRole(p.role)
    if (p.endsOn) setEnd(typedDay(p.endsOn))
    if (p.reason) setReason(p.reason)
    setErrors({})
  }
  const drop = async (files: File[]) => {
    const file = files[0]
    if (!file) return
    const stop = new AbortController()
    sent.current = null
    setRefusal(null)
    forget('request')
    setPiece({ phase: 'sending', name: file.name, pct: 0, stop })
    const uploaded = await sendToCore(file, team.group.id, prepareRequest, sent, {
      progress: (pct) =>
        setPiece((p) => (p?.phase === 'sending' && p.stop === stop ? { ...p, pct } : p)),
      signal: stop.signal,
    })
    if ('error' in uploaded) {
      if (uploaded.error === 'cancelled') return setPiece(null)
      const message = say(
        uploaded.error === 'daily_cap'
          ? 'bo.grp.edit.request.cap'
          : uploaded.error === 'content'
            ? 'bo.grp.edit.request.unreadable'
            : 'bo.grp.edit.request.failed',
      )
      return setPiece({ phase: 'error', name: file.name, message })
    }
    setPiece({ phase: 'reading', name: file.name, uploaded })
    const answer = await readRequest(team.group.id, uploaded).catch(() => null)
    if (answer && 'error' in answer && answer.error === 'content') {
      // D3 v226 `BO-34-acces-etats` 4: a file that does not open is not kept.
      sent.current = null
      return setPiece({
        phase: 'error',
        name: file.name,
        message: say('bo.grp.edit.request.unreadable'),
      })
    }
    const proposal = answer && !('error' in answer) ? answer : null
    setPiece({ phase: 'done', name: file.name, uploaded, read: proposal })
    if (proposal && proposal.filled > 0) fill(proposal)
  }
  const removed = () => {
    sent.current = null
    setPiece(null)
  }

  // ---- Saving ----
  const errorOf = (code: string): string => {
    const who = member?.user.name
    if (code === 'lastAdmin')
      return who
        ? say('bo.grp.edit.err.lastAdmin', { name: who })
        : say('bo.grp.edit.err.lastAdmin.anon')
    if (code === 'role.signatory')
      return who
        ? say('bo.grp.edit.err.role.signatory', { name: who })
        : say('bo.grp.edit.err.role.signatory.anon')
    if (code === 'end.past') return say('bo.grp.edit.err.end.past', { date: typedDay(today) })
    if (code === 'end.required' && !isOutside) return say('bo.grp.edit.err.end.again')
    return say(`bo.grp.edit.err.${code}`) || say('bo.grp.edit.err.failed')
  }
  const submit = async () => {
    if (busy || reading) return
    if (blocked) {
      dropZone.current?.querySelector<HTMLElement>('button, input, [tabindex]')?.focus()
      return
    }
    const missing: Partial<Record<Field, string>> = {}
    if (action === 'invite') {
      if (!name.trim()) missing.name = errorOf('name')
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) missing.email = errorOf('email')
    } else if (!member && !invitation) missing.person = errorOf('person')
    if (action !== 'revoke') {
      if (!scope) missing.scope = errorOf('scope')
      if (!role) missing.role = errorOf('role')
      if (end.trim() && !endsOn) missing.end = errorOf('end.format')
      else if (endsOn && endsOn <= today) missing.end = errorOf('end.past')
      else if (isOutside && !endsOn) missing.end = errorOf('end.required')
    }
    if (!reason.trim()) missing.reason = errorOf('reason')
    setErrors(missing)
    setRefusal(null)
    if (Object.keys(missing).length > 0) return
    setBusy(true)
    const entry: AccessEntry = {
      groupId: team.group.id,
      action,
      grantId: member?.grantId ?? null,
      invitationId: invitation?.id ?? null,
      name,
      email,
      position,
      outside,
      scope,
      role,
      endsOn: end,
      reason,
      request:
        request && action !== 'revoke'
          ? { key: request.key, mimeType: request.mimeType, title: request.title }
          : null,
    }
    const refused = await saveAccess(entry).catch(() => ({ field: null, code: 'failed' }))
    // A redirect leaves the page; a refusal comes back under its field, or above the form.
    if (refused) {
      const field: Field | null =
        refused.code === 'lastAdmin'
          ? action === 'revoke'
            ? 'person'
            : 'role'
          : (refused.field as Field | null)
      if (field) setErrors({ [field]: errorOf(refused.code) })
      else setRefusal(errorOf(refused.code))
    }
    setBusy(false)
  }

  // ---- The reading's marks ----
  const ai = (said: string): ReactNode => (
    <>
      <AiTag locale={locale} /> {said}
    </>
  )
  const lu = say('bo.grp.edit.read.lu')
  const readPerson =
    read &&
    ((read.grantId && person === `g:${read.grantId}`) ||
      (read.invitationId && person === `i:${read.invitationId}`))
  const readScope = read?.scope && scope === `${read.scope.kind}:${read.scope.id}`
  const readRole = read?.role && role === read.role
  const readReason = read?.reason && reason === read.reason
  const readEnd = read?.endsOn && end === typedDay(read.endsOn)
  const list = new Intl.ListFormat(locale === 'en' ? 'en-GB' : 'fr-FR', { type: 'conjunction' })
  const missingWords = (read?.missing ?? []).map((f) => say(`bo.grp.edit.read.field.${f}`))
  const missingSaid = missingWords.length
    ? (() => {
        const said = list.format(missingWords)
        return say(
          missingWords.length === 1 ? 'bo.grp.edit.read.missing.one' : 'bo.grp.edit.read.missing',
          { fields: said.charAt(0).toUpperCase() + said.slice(1) },
        )
      })()
    : ''
  const signer = read?.signer
    ? read.signerTitle
      ? say('bo.grp.edit.read.signedAs', { signer: read.signer, title: read.signerTitle })
      : say('bo.grp.edit.read.signed', { signer: read.signer })
    : ''

  // ---- Avant, après ----
  const right = (who: string, r: GrantRole, s: string) => {
    const roleSaid = roleWords(r, w).toLowerCase()
    return marked(
      say('bo.grp.edit.compare.right', { name: who, role: roleSaid, scope: scopeName(s) }),
      roleSaid,
    )
  }
  const endSaid = (day: string | null) =>
    day
      ? say('bo.grp.edit.compare.end', { date: w.date(`${day}T12:00:00Z`) })
      : say('bo.grp.edit.compare.noEnd')
  const before: ReactNode =
    action === 'invite' ? (
      say('bo.grp.edit.compare.none')
    ) : member ? (
      <>
        {right(member.user.name, member.role, `${member.scope.kind}:${member.scope.id}`)}
        {say('bo.grp.edit.compare.since', { date: w.date(member.since) })}
        {endSaid(member.endsAt ? parisDay(lastDay(member.endsAt)) : null)}
      </>
    ) : invitation?.role ? (
      say('bo.grp.edit.compare.invitation', {
        name: invitation.name ?? invitation.email,
        role: roleWords(invitation.role, w).toLowerCase(),
        scope: scopeName(`${invitation.scope.kind}:${invitation.scope.id}`),
      })
    ) : (
      say('bo.grp.edit.compare.choose')
    )
  const who = action === 'invite' ? name.trim() || email.trim() : (member?.user.name ?? '')
  const after: ReactNode =
    action === 'revoke' ? (
      say('bo.grp.edit.compare.gone')
    ) : who && role && scope ? (
      <>
        {right(who, role, scope)}
        {endSaid(endsOn)}
        {action === 'invite' && say('bo.grp.edit.compare.onAccept')}
      </>
    ) : (
      say('bo.grp.edit.compare.choose')
    )
  const note =
    action === 'revoke'
      ? say('bo.grp.edit.note.revoke')
      : action === 'invite'
        ? say('bo.grp.edit.note.add')
        : same
          ? say('bo.grp.edit.note.same')
          : widening
            ? request
              ? say('bo.grp.edit.note.widens')
              : say('bo.grp.edit.widens')
            : say('bo.grp.edit.note.narrows')
  const admins = team.members.filter((m) => m.role === 'team_admin').map((m) => m.user.name)
  const save = say(
    action === 'invite'
      ? 'bo.grp.edit.save.invite'
      : action === 'change'
        ? 'bo.grp.edit.save.change'
        : invitation
          ? 'bo.grp.edit.save.revokeInvitation'
          : 'bo.grp.edit.save.revoke',
  )
  const endHelp = readEnd
    ? ai(lu)
    : read && !read.endsOn
      ? say('bo.grp.edit.end.absent')
      : isOutside
        ? say('bo.grp.edit.role.outside')
        : say('bo.grp.edit.end.help')
  const roleHelp: ReactNode = readRole
    ? ai(
        [
          lu,
          ...(roleOptions.some((o) => o.value === 'signatory' && o.disabled)
            ? [errorOf('role.signatory')]
            : []),
        ].join(' '),
      )
    : kind === 'subscription'
      ? say('bo.grp.edit.role.subscription')
      : roleOptions.some((o) => o.value === 'signatory' && o.disabled)
        ? errorOf('role.signatory')
        : undefined

  const compare = (where: 'side' | 'in') => (
    <div className={`iv-box bo-grp-compare--${where}`}>
      <div className="iv-box__head">
        <h2 className="iv-box__title" id={`bo34-avant-${where}`}>
          {say('bo.grp.edit.compare')}
        </h2>
      </div>
      <div className="iv-compare">
        <div>
          <span className="iv-compare__src">
            <Icon name="clock" />
            {say('bo.grp.edit.compare.now')}
          </span>
          <span className="iv-compare__val">{before}</span>
        </div>
        <div>
          <span className="iv-compare__src">
            <Icon name="edit" />
            {say('bo.grp.edit.compare.after')}
          </span>
          <span className="iv-compare__val">{after}</span>
        </div>
      </div>
      <p className="iv-note bo-grp-compare-note">
        <Icon name={widening ? 'warning' : 'info'} />
        <span>{note}</span>
      </p>
    </div>
  )

  return (
    <div className="bo-cols bo-cols--form">
      <form
        className="iv-box"
        aria-labelledby="bo34-titre"
        onSubmit={(event) => {
          event.preventDefault()
          void submit()
        }}
        noValidate
      >
        <div className="iv-box__head">
          <h2 className="iv-box__title" id="bo34-titre">
            {say('bo.grp.edit.title')}
          </h2>
          <span className="iv-muted">{team.group.name}</span>
        </div>
        <div className="bo-stack bo-stack--lg">
          {refusal && (
            <StatusBanner tone="error" locale={locale}>
              {refusal}
            </StatusBanner>
          )}
          <SegmentedControl
            className="bo-start"
            label={say('bo.grp.edit.action')}
            options={ACTIONS.map((a) => ({
              value: a,
              label: say(`bo.grp.edit.action.${a}`),
              disabled:
                (a === 'change' && everyone.length === 0) ||
                (a === 'revoke' &&
                  team.members.length === 0 &&
                  !team.invitations.some((i) => i.state === 'open')),
            }))}
            value={action}
            onChange={pick}
          />

          {action !== 'revoke' && (
            <div className="bo-stack">
              <div
                ref={dropZone}
                className={errors.request ? 'iv-field iv-field--error' : 'iv-field'}
              >
                <span className="iv-field__label" id="bo34-preuve">
                  {say('bo.grp.edit.request')}
                </span>
                {piece === null ? (
                  <FileDrop
                    title={say('bo.grp.edit.request.drop')}
                    overTitle={say('bo.grp.edit.request.over')}
                    hint={say('bo.grp.edit.request.hint')}
                    accept="application/pdf,image/jpeg,image/png"
                    maxBytes={20 * 1024 * 1024}
                    onFiles={(files) => void drop(files)}
                    locale={locale}
                  />
                ) : piece.phase === 'sending' ? (
                  <FileRow
                    name={piece.name}
                    state="sending"
                    progress={piece.pct}
                    onCancel={() => piece.stop.abort()}
                    locale={locale}
                  />
                ) : piece.phase === 'reading' ? (
                  <FileRow name={piece.name} state="reading" locale={locale} />
                ) : piece.phase === 'error' ? (
                  <FileRow
                    name={piece.name}
                    state="error"
                    message={piece.message}
                    onReplace={removed}
                    locale={locale}
                  />
                ) : (
                  <div className="iv-file iv-file--ok">
                    <span className="iv-file__thumb">
                      <Icon name="document" />
                    </span>
                    <span className="iv-file__text">
                      <span className="iv-file__name">{piece.name}</span>
                      <span className="iv-file__meta">
                        {read?.signedOn
                          ? say('bo.grp.edit.request.signed', { date: typedDay(read.signedOn) })
                          : say('bo.grp.edit.request.dropped')}
                      </span>
                    </span>
                    <button
                      type="button"
                      className="iv-button iv-button--tertiary iv-button--sm"
                      onClick={removed}
                    >
                      {say('bo.grp.edit.request.replace')}
                    </button>
                  </div>
                )}
                {errors.request ? (
                  <span className="iv-field__error" role="alert">
                    {errors.request}
                  </span>
                ) : (
                  <span className="iv-field__help">{say('bo.grp.edit.request.help')}</span>
                )}
              </div>
              {piece?.phase === 'done' &&
                (read && read.filled > 0 ? (
                  <Proposal
                    title={
                      read.missing.length === 0
                        ? say(
                            read.filled === 1
                              ? 'bo.grp.edit.read.head.one'
                              : 'bo.grp.edit.read.head',
                            { n: read.filled },
                          )
                        : say(
                            read.filled === 1
                              ? 'bo.grp.edit.read.partial.one'
                              : 'bo.grp.edit.read.partial',
                            { n: read.filled },
                          )
                    }
                    source={say('bo.grp.edit.read.check')}
                    locale={locale}
                  >
                    {[signer, missingSaid, read.endsOn ? '' : say('bo.grp.edit.read.noEnd')]
                      .filter(Boolean)
                      .join(' ')}
                  </Proposal>
                ) : (
                  <p className="iv-note">
                    <AiTag locale={locale} />
                    <span>{say('bo.grp.edit.read.failed')}</span>
                  </p>
                ))}
            </div>
          )}

          {action === 'invite' ? (
            <>
              <TextField
                label={say('bo.grp.edit.name')}
                name="name"
                value={name}
                onChange={(event) => {
                  setName(event.target.value)
                  forget('name')
                }}
                autoComplete="off"
                help={read?.name && name === read.name ? ai(lu) : undefined}
                error={errors.name}
                locale={locale}
              />
              <TextField
                label={say('bo.grp.edit.email')}
                name="email"
                type="email"
                value={email}
                onChange={(event) => {
                  setEmail(event.target.value)
                  forget('email')
                }}
                autoComplete="off"
                help={read?.email && email === read.email ? ai(lu) : undefined}
                error={errors.email}
                locale={locale}
              />
              <TextField
                label={say('bo.grp.edit.position')}
                name="position"
                value={position}
                optional
                onChange={(event) => setPosition(event.target.value)}
                autoComplete="off"
                locale={locale}
              />
              <SegmentedControl
                className="bo-start"
                label={say('bo.grp.edit.side')}
                options={[
                  { value: 'inside' as const, label: say('bo.grp.edit.side.inside') },
                  { value: 'outside' as const, label: say('bo.grp.edit.side.outside') },
                ]}
                value={outside ? 'outside' : 'inside'}
                onChange={chooseSide}
              />
            </>
          ) : (
            <Select
              label={say('bo.grp.edit.person')}
              name="person"
              placeholder={say('bo.grp.edit.person.choose')}
              value={personOptions.some((o) => o.value === person) ? person : ''}
              onChange={(event) => choosePerson(event.target.value)}
              options={personOptions}
              help={readPerson ? ai(lu) : undefined}
              error={errors.person}
              locale={locale}
            />
          )}

          {action !== 'revoke' && (
            <>
              <Select
                label={say('bo.grp.edit.scope')}
                name="scope"
                placeholder={say('bo.grp.edit.scope')}
                value={scopeOptions.some((o) => o.value === scope) ? scope : ''}
                onChange={(event) => chooseScope(event.target.value)}
                options={scopeOptions}
                help={readScope ? ai(lu) : undefined}
                error={errors.scope}
                locale={locale}
              />
              <Select
                label={say('bo.grp.edit.role')}
                name="role"
                placeholder={say('bo.grp.edit.role')}
                value={roleOptions.some((o) => o.value === role) ? role : ''}
                onChange={(event) => {
                  setRole(event.target.value as GrantRole)
                  forget('role')
                }}
                options={roleOptions}
                help={roleHelp}
                error={errors.role}
                locale={locale}
              />
              <DateField
                label={say('bo.grp.edit.end')}
                name="end"
                optional={!isOutside}
                value={end}
                onChange={(event) => {
                  setEnd(event.target.value)
                  forget('end')
                }}
                autoComplete="off"
                help={endHelp}
                error={errors.end}
                locale={locale}
              />
            </>
          )}

          <TextArea
            className="bo-fill"
            label={say('bo.grp.edit.reason')}
            name="reason"
            value={reason}
            onChange={(value) => {
              setReason(value)
              forget('reason')
            }}
            rows={3}
            maxLength={500}
            help={
              readReason
                ? ai(`${say('bo.grp.edit.read.proposed')} ${say('bo.grp.edit.reason.help')}`)
                : say('bo.grp.edit.reason.help')
            }
            error={errors.reason}
            locale={locale}
          />

          {blocked && action === 'change' && (
            <StatusBanner
              tone="warning"
              title={say('bo.grp.edit.widens')}
              actions={
                <button
                  type="button"
                  className="iv-button iv-button--secondary iv-button--sm"
                  onClick={() =>
                    dropZone.current
                      ?.querySelector<HTMLElement>('button, input, [tabindex]')
                      ?.focus()
                  }
                >
                  {say('bo.grp.edit.request.join')}
                </button>
              }
              locale={locale}
            >
              {say('bo.grp.edit.widens.join')}
            </StatusBanner>
          )}
          {compare('in')}
        </div>
        <div className="iv-box__foot">
          <button
            type="submit"
            className="iv-button iv-button--primary"
            aria-disabled={blocked || busy || reading || undefined}
            aria-busy={busy || undefined}
            aria-describedby={blocked ? 'bo34-requise' : undefined}
          >
            {busy ? say('bo.grp.edit.saving') : save}
          </button>
          {blocked && (
            <span className="iv-sr" id="bo34-requise">
              {say('bo.grp.edit.widens.sr')}
            </span>
          )}
          <Link
            className="iv-button iv-button--tertiary"
            href={`${groupHref(team.group.id)}?onglet=acces`}
          >
            {say('bo.grp.edit.cancel')}
          </Link>
        </div>
      </form>

      <div className="bo-stack bo-stack--lg">
        {compare('side')}
        <div className="iv-box">
          <div className="iv-box__head">
            <h2 className="iv-box__title">{say('bo.grp.edit.next')}</h2>
          </div>
          <div className="bo-stack">
            <p className="iv-note">
              <Icon name="notifications" />
              <span>
                {admins.length
                  ? say('bo.grp.edit.next.told', { names: list.format(admins) })
                  : say('bo.grp.edit.next.told.none')}
              </span>
            </p>
            <p className="iv-note">
              <Icon name="document" />
              <span>{say('bo.grp.edit.next.audit')}</span>
            </p>
            <p className="iv-note">
              <Icon name="info" />
              <span>{say('bo.grp.edit.next.normal')}</span>
            </p>
          </div>
        </div>
      </div>
    </div>
  )
}
