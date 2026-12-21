'use client'

import type { Locale, MessageKey } from '@1vest/i18n'
import { failedText, isRefusal, saidFor } from '@1vest/portal/refusal'
import {
  AppTabsNav,
  Avatar,
  Badge,
  Button,
  Check,
  ChoiceGroup,
  DataTable,
  Dialog,
  FieldsNote,
  IconButton,
  List,
  ListItem,
  Menu,
  Note,
  Select,
  SidePanel,
  StatusBanner,
  TextField,
  Toast,
  Toasts,
} from '@1vest/ui'
import NextLink from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'
import {
  assignReferents,
  type FirmField,
  householdsOf,
  type InviteAnswer,
  inviteAdviser,
  manageInvitation,
  removeMember,
  saveFirmField,
} from '../app/(espace)/cabinet/actions'
import type { FirmHouseholds, FirmRole, FirmView } from '../lib/core'
import { counted, day, say, sayMaybe } from '../lib/format'

/** An invitation refused for no field of the form: said above it (#897 lot E). */
const general = (error: string) => error === 'failed' || isRefusal(error)

/**
 * PAR-60 « Cabinet » (D2 v144 « PAR-60 », « PAR-60 · États »; v145 « PAR-60 · Équipe, états »):
 * the parts of the page that change. Each change is one call of `core`, which checks that the
 * caller heads the firm; a refusal says so, never a silent click.
 */

export type Gender = 'f' | 'm'
type Genders = Record<string, Gender>

const roleLabel = (role: FirmRole, gender: Gender, locale: Locale) =>
  say(`partner.firm.role.${role}.${gender}` as MessageKey, locale)

// ---------- The tabs (the firm's head only) ----------

export function FirmTabs({ locale }: { locale: Locale }) {
  const path = usePathname()
  const tabs = [
    { href: '/cabinet', label: say('partner.firm.tab.firm', locale) },
    { href: '/cabinet/remuneration', label: say('partner.firm.tab.pay', locale) },
    { href: '/cabinet/personnalisation', label: say('partner.firm.tab.brand', locale) },
  ]
  return (
    <AppTabsNav
      label={say('partner.firm.tabs', locale)}
      linkAs={NextLink}
      tabs={tabs.map((tab) => ({ ...tab, current: path === tab.href }))}
      locale={locale}
    />
  )
}

// ---------- « Statut réglementaire » and « Coordonnées »: saved as each field is left ----------

type FieldSpec = {
  field: FirmField
  label: MessageKey
  value: string | null
  type?: 'tel' | 'url'
  placeholder?: MessageKey
  /** « (fictif) » after the value: the number is the seed's, not a real one. */
  fictitious?: boolean
}

const ERRORS: Record<string, MessageKey> = {
  phone: 'partner.firm.error.phone',
  website: 'partner.firm.error.website',
  too_long: 'partner.firm.error.too_long',
}

export function FirmFields({
  title,
  id,
  fields,
  note,
  locale,
}: {
  title: MessageKey
  id: string
  fields: FieldSpec[]
  note?: MessageKey
  locale: Locale
}) {
  const [saved, setSaved] = useState<Record<string, string>>(() =>
    Object.fromEntries(fields.map((f) => [f.field, f.value ?? ''])),
  )
  const [values, setValues] = useState(saved)
  const [errors, setErrors] = useState<Record<string, string | undefined>>({})
  const [toast, setToast] = useState<string | null>(null)
  const leave = async (field: FirmField) => {
    const value = (values[field] ?? '').trim()
    if (value === (saved[field] ?? '')) return
    const answer = await saveFirmField(field, value)
    if (answer.ok) {
      setSaved((s) => ({ ...s, [field]: value }))
      setValues((v) => ({ ...v, [field]: value }))
      setErrors((e) => ({ ...e, [field]: undefined }))
      setToast(say('partner.firm.saved', locale))
      return
    }
    const key = answer.error ? ERRORS[answer.error] : undefined
    if (key) setErrors((e) => ({ ...e, [field]: say(key, locale) }))
    else {
      setErrors((e) => ({ ...e, [field]: undefined }))
      setToast(failedText(answer.status, say('partner.firm.save_failed', locale), locale))
    }
  }
  return (
    <section className="iv-box iv-vstack par-firm__box" aria-labelledby={id}>
      <h2 id={id} className="iv-box__title">
        {say(title, locale)}
      </h2>
      {fields.map((f) => (
        <TextField
          key={f.field}
          label={say(f.label, locale)}
          className="par-firm__field"
          type={f.type ?? 'text'}
          value={values[f.field] ?? ''}
          placeholder={f.placeholder ? say(f.placeholder, locale) : undefined}
          suffix={
            f.fictitious && values[f.field]
              ? say('partner.firm.fictitious.mark', locale)
              : undefined
          }
          error={errors[f.field]}
          onChange={(event) => setValues((v) => ({ ...v, [f.field]: event.target.value }))}
          onBlur={() => leave(f.field)}
          locale={locale}
        />
      ))}
      {note && <Note>{say(note, locale)}</Note>}
      {toast && (
        <Toasts>
          <Toast icon="check-circle" onClose={() => setToast(null)} locale={locale}>
            {toast}
          </Toast>
        </Toasts>
      )}
    </section>
  )
}

// ---------- « Équipe » ----------

type Member = FirmView['team'][number]
type Invitation = FirmView['invitations'][number]
type Row =
  | { kind: 'member'; key: string; member: Member }
  | { kind: 'invitation'; key: string; invitation: Invitation }

/** A row's « ⋮ » at phone width (D2 v145, state 2 d): its actions in a menu. */
function RowMenu({
  label,
  items,
}: {
  label: string
  items: { label: string; onSelect: () => void; danger?: boolean }[]
}) {
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const away = (event: MouseEvent | KeyboardEvent) => {
      if (event instanceof KeyboardEvent && event.key !== 'Escape') return
      if (event instanceof MouseEvent && box.current?.contains(event.target as Node)) return
      setOpen(false)
    }
    document.addEventListener('mousedown', away)
    document.addEventListener('keydown', away)
    return () => {
      document.removeEventListener('mousedown', away)
      document.removeEventListener('keydown', away)
    }
  }, [open])
  useEffect(() => {
    if (open) box.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus()
  }, [open])
  return (
    <div className="par-more" ref={box}>
      <IconButton
        icon="more"
        label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      />
      {open && (
        <div className="par-more__menu">
          <Menu
            label={label}
            items={items.map((item) => ({
              label: item.label,
              danger: item.danger,
              onSelect: () => {
                setOpen(false)
                item.onSelect()
              },
            }))}
          />
        </div>
      )}
    </div>
  )
}

/** « Action en cours » of a household (« Souscription VCE 3, élément demandé »). */
function actionOf(h: FirmHouseholds['households'][number], locale: Locale) {
  if (!h.action) return say('partner.firm.action.none', locale)
  if (h.action.kind === 'file')
    return (
      sayMaybe(`partner.firm.file.${h.action.status}`, locale) ??
      say('partner.firm.action.none', locale)
    )
  const status = sayMaybe(`status.partner.${h.action.status}`, locale) ?? h.action.status
  return say('partner.firm.action.subscription', locale, {
    fund: h.action.fund,
    status: locale === 'fr' ? status.charAt(0).toLowerCase() + status.slice(1) : status,
  })
}

/**
 * A choice of referent for each household: « Retirer » (PAR-60 · États, state 1) and « Choisir
 * son conseiller » (v145, state 4) share it.
 */
function ReferentsPanel({
  open,
  mode,
  member,
  data,
  failed,
  busy,
  onClose,
  onRetry,
  onSubmit,
  genders,
  locale,
}: {
  open: boolean
  mode: 'remove' | 'assign'
  member: Member | null
  data: FirmHouseholds | null
  failed: boolean
  busy: boolean
  onClose: () => void
  onRetry: () => void
  onSubmit: (referents: Record<string, string>) => unknown
  genders: Genders
  locale: Locale
}) {
  // « Choisir un conseiller référent » proposes the first adviser for each household (D2 v145,
  // state 4); a removal starts with none chosen (PAR-60 · États, state 1).
  const initial = (): Record<string, string> => {
    const first = data?.candidates[0]?.userId
    return mode === 'assign' && first
      ? Object.fromEntries((data?.households ?? []).map((h) => [h.holderId, first]))
      : {}
  }
  const [chosen, setChosen] = useState<Record<string, string>>({})
  const [all, setAll] = useState('')
  // biome-ignore lint/correctness/useExhaustiveDependencies: reset on each opening and its data only
  useEffect(() => {
    setChosen(initial())
    setAll('')
  }, [open, member?.userId, data])
  const households = data?.households ?? []
  const options = (data?.candidates ?? []).map((c) => ({ value: c.userId, label: c.name }))
  const left = households.filter((h) => !chosen[h.holderId]).length
  const start = initial()
  const changed =
    Object.keys(chosen).length !== Object.keys(start).length ||
    Object.entries(chosen).some(([k, v]) => start[k] !== v)
  const count = households.length
  const title =
    mode === 'remove' && member
      ? say('partner.firm.remove.title', locale, { name: member.name })
      : say('partner.firm.assign.title', locale)
  const sub =
    mode === 'remove' && member
      ? say('partner.firm.remove.sub', locale, {
          role: roleLabel(member.role, genders[member.userId] ?? 'm', locale),
          // What is to move, once read: a company the member refers counts, as in the list below.
          households: counted(
            'partner.firm.remove.households',
            data ? count : member.households,
            locale,
          ),
        })
      : data
        ? counted('partner.firm.assign.sub', count, locale)
        : undefined
  const submit =
    mode === 'remove'
      ? {
          label: say('partner.firm.remove.confirm', locale),
          danger: true,
          busy,
          disabled: !data || left > 0,
          onClick: () => onSubmit(chosen),
        }
      : {
          label: say('partner.firm.assign.save', locale),
          busy,
          disabled: Object.keys(chosen).length === 0,
          onClick: () => onSubmit(chosen),
        }
  return (
    <SidePanel
      open={open}
      onClose={onClose}
      title={title}
      sub={sub}
      size="wide"
      state={failed ? 'failed' : data ? 'ready' : 'loading'}
      onRetry={onRetry}
      submit={submit}
      unsaved={
        changed
          ? {
              onSave: () => (submit.disabled ? false : onSubmit(chosen)),
              onDiscard: () => setChosen(initial()),
            }
          : undefined
      }
      locale={locale}
    >
      {data && (
        <>
          <section className="iv-sidepanel__sec">
            <p>
              {mode === 'remove'
                ? counted('partner.firm.remove.lead', count, locale)
                : say('partner.firm.assign.lead', locale)}
            </p>
          </section>
          <section className="iv-sidepanel__sec">
            <h3>
              {mode === 'remove'
                ? counted('partner.firm.remove.list', count, locale)
                : say('partner.firm.assign.list', locale)}
            </h3>
            {mode === 'remove' && count > 1 && (
              <div className="par-firm__all">
                <Select
                  label={say('partner.firm.remove.all', locale)}
                  placeholder={say('partner.firm.remove.all.placeholder', locale)}
                  options={options}
                  value={all}
                  onChange={(event) => setAll(event.target.value)}
                  locale={locale}
                />
                <Button
                  variant="secondary"
                  // Drawn active (PAR-60 · États, state 1): with no adviser chosen it changes nothing.
                  onClick={() => {
                    if (all) setChosen(Object.fromEntries(households.map((h) => [h.holderId, all])))
                  }}
                >
                  {say('partner.firm.remove.apply', locale)}
                </Button>
              </div>
            )}
            <DataTable
              id={`par-firm-${mode}`}
              caption={say(
                mode === 'remove' ? 'partner.firm.remove.caption' : 'partner.firm.assign.caption',
                locale,
              )}
              hideCaption
              stack
              className="par-firm__referents"
              density="compact"
              rowKey={(h) => h.holderId}
              rows={households}
              columns={[
                {
                  key: 'name',
                  header: say('partner.firm.remove.household', locale),
                  cell: (h) => h.name,
                },
                {
                  ...(mode === 'assign'
                    ? {
                        key: 'since',
                        header: say('partner.firm.assign.since', locale),
                        cell: (h: FirmHouseholds['households'][number]) =>
                          h.since ? day(h.since, locale) : '—',
                      }
                    : {
                        key: 'action',
                        header: say('partner.firm.remove.action', locale),
                        cell: (h: FirmHouseholds['households'][number]) => actionOf(h, locale),
                      }),
                },
                {
                  key: 'referent',
                  header: say('partner.firm.remove.referent', locale),
                  cell: (h) => (
                    <Select
                      label={say('partner.firm.remove.referent.of', locale, { name: h.name })}
                      hideLabel
                      placeholder={say('partner.firm.remove.choose', locale)}
                      options={options}
                      value={chosen[h.holderId] ?? ''}
                      onChange={(event) =>
                        setChosen((c) => {
                          const next = { ...c }
                          if (event.target.value) next[h.holderId] = event.target.value
                          else delete next[h.holderId]
                          return next
                        })
                      }
                      locale={locale}
                    />
                  ),
                },
              ]}
              locale={locale}
            />
            {mode === 'remove' && (
              <p className="iv-t-footnote iv-muted" aria-live="polite">
                {left === 0
                  ? say('partner.firm.remove.left.zero', locale)
                  : counted('partner.firm.remove.left', left, locale)}
              </p>
            )}
          </section>
        </>
      )}
    </SidePanel>
  )
}

export function Team({
  firm,
  genders,
  locale,
}: {
  firm: FirmView
  genders: Genders
  locale: Locale
}) {
  const head = firm.role === 'firm_admin'
  const heads = firm.team.filter((m) => m.role === 'firm_admin').length
  const [toast, setToast] = useState<string | null>(null)
  // « Inviter un conseiller » (PAR-60 · États, state 5).
  const [inviting, setInviting] = useState(false)
  const [invite, setInvite] = useState({ name: '', email: '', role: 'adviser' as FirmRole })
  const [inviteError, setInviteError] = useState<(InviteAnswer & { ok: false }) | null>(null)
  const [busy, setBusy] = useState(false)
  // « Annuler l'invitation » (v145, state 2 b).
  const [revoking, setRevoking] = useState<Invitation | null>(null)
  // « Retirer » (PAR-60 · États, state 1; v145, state 1 b) and the last head (state 2).
  const [quick, setQuick] = useState<Member | null>(null)
  const [lastHead, setLastHead] = useState(false)
  const [panel, setPanel] = useState<{ mode: 'remove' | 'assign'; member: Member | null } | null>(
    null,
  )
  const [data, setData] = useState<FirmHouseholds | null>(null)
  const [failed, setFailed] = useState(false)

  const gender = (userId: string) => genders[userId] ?? 'm'
  const load = async (member: Member | null) => {
    setData(null)
    setFailed(false)
    const answer = await householdsOf(member ? member.userId : null)
    if (answer) setData(answer)
    else setFailed(true)
  }
  const [opening, setOpening] = useState<string | null>(null)
  const startRemove = async (member: Member) => {
    // « Foyers suivis » counts persons; a company the member refers is reassigned too, so the
    // dialog with nothing to move opens only when the member refers no client at all.
    if (member.households === 0) {
      if (opening) return
      setOpening(member.userId)
      const answer = await householdsOf(member.userId).finally(() => setOpening(null))
      if (!answer) {
        setToast(say('partner.firm.households.failed', locale))
        return
      }
      if (answer.households.length === 0) {
        setQuick(member)
        return
      }
      setFailed(false)
      setData(answer)
      setPanel({ mode: 'remove', member })
      return
    }
    setPanel({ mode: 'remove', member })
    void load(member)
  }
  const startAssign = () => {
    setPanel({ mode: 'assign', member: null })
    void load(null)
  }
  const remove = async (member: Member, referents: Record<string, string>) => {
    setBusy(true)
    const answer = await removeMember(member.userId, referents)
    setBusy(false)
    setQuick(null)
    setPanel(null)
    if (answer.ok) setToast(say('partner.firm.remove.done', locale, { name: member.name }))
    else if (answer.error === 'last_head') setLastHead(true)
    else setToast(saidFor(answer.error, say('partner.firm.remove.failed', locale), locale))
  }
  const assign = async (referents: Record<string, string>) => {
    setBusy(true)
    const answer = await assignReferents(referents)
    setBusy(false)
    if (!answer.ok) {
      setToast(failedText(answer.status, say('partner.firm.save_failed', locale), locale))
      return
    }
    const entries = Object.entries(referents)
    const first = entries[0]
    const one = entries.length === 1 && first
    const household = one ? data?.households.find((h) => h.holderId === first[0]) : undefined
    const adviser = one ? data?.candidates.find((c) => c.userId === first[1]) : undefined
    setToast(
      household && adviser
        ? say(`partner.firm.assign.done.one.${gender(adviser.userId)}` as MessageKey, locale, {
            adviser: adviser.name,
            household: household.name,
          })
        : say('partner.firm.assign.done.many', locale),
    )
    setPanel(null)
  }
  const sendInvite = async () => {
    setBusy(true)
    const answer = await inviteAdviser(invite.name, invite.email, invite.role, locale)
    setBusy(false)
    if (!answer.ok) {
      setInviteError(answer)
      return
    }
    setInviting(false)
    setToast(say('partner.firm.invite.sent', locale, { email: invite.email.trim() }))
    setInvite({ name: '', email: '', role: 'adviser' })
    setInviteError(null)
  }
  const resend = async (invitation: Invitation) => {
    const answer = await manageInvitation(invitation.id, 'resend')
    setToast(
      answer.ok
        ? say('partner.firm.invite.resent', locale, { email: invitation.email })
        : failedText(answer.status, say('partner.firm.invite.error.failed', locale), locale),
    )
  }
  const revoke = async (invitation: Invitation) => {
    setBusy(true)
    const answer = await manageInvitation(invitation.id, 'revoke')
    setBusy(false)
    setRevoking(null)
    setToast(
      answer.ok
        ? say('partner.firm.invite.revoked', locale)
        : failedText(answer.status, say('partner.firm.invite.error.failed', locale), locale),
    )
  }

  /** Why « Retirer » is off, or null when it may be used. */
  const blocked = (m: Member) => {
    if (m.role === 'firm_admin' && heads <= 1)
      return say(`partner.firm.team.only_head.${gender(m.userId)}` as MessageKey, locale)
    if (m.demoProfile) return say('partner.firm.team.demo', locale)
    return null
  }
  const nameOf = (m: Member) =>
    m.me ? say('partner.firm.team.you', locale, { name: m.name }) : m.name
  const invitee = (i: Invitation) => i.name ?? i.email
  const sentOn = (i: Invitation) =>
    say('partner.firm.team.sent', locale, { date: day(i.sentAt, locale) })

  const rows: Row[] = [
    ...firm.team.map((member) => ({ kind: 'member' as const, key: member.userId, member })),
    ...firm.invitations.map((invitation) => ({
      kind: 'invitation' as const,
      key: invitation.id,
      invitation,
    })),
  ]
  const count = [
    counted('partner.firm.team.people', firm.team.length, locale),
    ...(firm.invitations.length
      ? [counted('partner.firm.team.pending', firm.invitations.length, locale)]
      : []),
  ].join(' · ')
  const showFoot = head && firm.unassigned.length > 0
  // « …depuis le départ d'un conseiller, le 18/11/2026 » when every client lost its referent on
  // that same day; otherwise the sentence with no date.
  const days = new Set(firm.unassigned.map((u) => (u.since ? u.since.slice(0, 10) : null)))
  const [only] = days
  const dated = days.size === 1 && only ? (firm.unassigned[0]?.since ?? null) : null
  const emailError =
    inviteError && inviteError.error !== 'name' && !general(inviteError.error)
      ? say(`partner.firm.invite.error.${inviteError.error}` as MessageKey, locale)
      : undefined

  return (
    <section className="iv-box par-firm__team" aria-labelledby="par-firm-team">
      <div className="iv-box__head">
        <h2 id="par-firm-team" className="iv-box__title">
          {say('partner.firm.team', locale)}
        </h2>
        <span className="iv-t-footnote iv-muted par-firm__count">{count}</span>
        {head && (
          <Button
            variant="secondary"
            size="sm"
            icon="add"
            onClick={() => {
              setInviteError(null)
              setInviting(true)
            }}
          >
            <span className="par-firm__wide">{say('partner.firm.team.invite', locale)}</span>
            <span className="par-firm__narrow">
              {say('partner.firm.team.invite.short', locale)}
            </span>
          </Button>
        )}
      </div>

      <div className="par-firm__table">
        <DataTable<Row>
          id="par-firm-members"
          caption={say('partner.firm.team.caption', locale)}
          hideCaption
          rowKey={(row) => row.key}
          rows={rows}
          open={panel?.member ? panel.member.userId : undefined}
          columns={[
            {
              key: 'name',
              header: say('partner.firm.team.name', locale),
              cell: (row) =>
                row.kind === 'member' ? (
                  <span className="iv-assignee">
                    <Avatar name={row.member.name} size="sm" decorative />
                    {nameOf(row.member)}
                  </span>
                ) : (
                  <>
                    <span className="iv-assignee">
                      <Avatar name={invitee(row.invitation)} size="sm" decorative />
                      {invitee(row.invitation)}
                    </span>
                    <br />
                    <Badge tone="info" className="par-firm__sent">
                      {sentOn(row.invitation)}
                    </Badge>
                  </>
                ),
            },
            {
              key: 'email',
              header: say('partner.firm.team.email', locale),
              cell: (row) => (row.kind === 'member' ? row.member.email : row.invitation.email),
            },
            {
              key: 'role',
              header: say('partner.firm.team.role', locale),
              cell: (row) =>
                row.kind === 'member'
                  ? roleLabel(row.member.role, gender(row.member.userId), locale)
                  : roleLabel(row.invitation.role, 'm', locale),
            },
            {
              key: 'households',
              header: say('partner.firm.team.households', locale),
              numeric: true,
              cell: (row) => (row.kind === 'member' ? row.member.households : '—'),
            },
            ...(head
              ? [
                  {
                    key: 'actions',
                    header: say('partner.firm.team.actions', locale),
                    cell: (row: Row) => {
                      if (row.kind === 'invitation')
                        return (
                          <div className="par-firm__acts">
                            <Button
                              variant="tertiary"
                              size="sm"
                              onClick={() => resend(row.invitation)}
                            >
                              {say('partner.firm.team.resend', locale)}
                            </Button>
                            <Button
                              variant="tertiary"
                              size="sm"
                              className="par-firm__nowrap"
                              onClick={() => setRevoking(row.invitation)}
                            >
                              {say('partner.firm.team.cancel', locale)}
                            </Button>
                          </div>
                        )
                      const why = blocked(row.member)
                      const reason = `par-firm-why-${row.member.userId}`
                      return why ? (
                        <>
                          <Button variant="tertiary" size="sm" disabled aria-describedby={reason}>
                            {say('partner.firm.team.remove', locale)}
                          </Button>
                          <br />
                          <small id={reason}>{why}</small>
                        </>
                      ) : (
                        <Button
                          variant="tertiary"
                          size="sm"
                          aria-expanded={panel?.member?.userId === row.member.userId}
                          busy={opening === row.member.userId}
                          onClick={() => startRemove(row.member)}
                        >
                          {say('partner.firm.team.remove', locale)}
                        </Button>
                      )
                    },
                  },
                ]
              : []),
          ]}
          locale={locale}
        />
      </div>

      {/* At phone width (v145, state 2 d): a list, the actions in each row's menu. */}
      <List className="par-firm__list">
        {rows.map((row) => {
          if (row.kind === 'member') {
            const m = row.member
            const meta = [
              roleLabel(m.role, gender(m.userId), locale),
              counted('partner.firm.team.households.meta', m.households, locale),
              ...(m.demoProfile && !m.me ? [say('partner.firm.team.demo.meta', locale)] : []),
            ].join(' · ')
            return (
              <ListItem
                key={row.key}
                title={nameOf(m)}
                meta={meta}
                lead={<Avatar name={m.name} size="sm" decorative />}
                trail={
                  head && !blocked(m) ? (
                    <RowMenu
                      label={`${say('partner.firm.team.remove', locale)} ${m.name}`}
                      items={[
                        {
                          label: say('partner.firm.team.remove', locale),
                          danger: true,
                          onSelect: () => startRemove(m),
                        },
                      ]}
                    />
                  ) : undefined
                }
              />
            )
          }
          const i = row.invitation
          return (
            <ListItem
              key={row.key}
              title={invitee(i)}
              meta={sentOn(i)}
              lead={<Avatar name={invitee(i)} size="sm" decorative />}
              trail={
                head ? (
                  <RowMenu
                    label={say('partner.firm.team.more', locale, { name: invitee(i) })}
                    items={[
                      { label: say('partner.firm.team.resend', locale), onSelect: () => resend(i) },
                      {
                        label: say('partner.firm.team.cancel', locale),
                        danger: true,
                        onSelect: () => setRevoking(i),
                      },
                    ]}
                  />
                ) : undefined
              }
            />
          )
        })}
      </List>

      {showFoot && (
        <div className="iv-box__foot">
          <span className="iv-t-subhead">
            {counted(
              dated ? 'partner.firm.unassigned.dated' : 'partner.firm.unassigned',
              firm.unassigned.length,
              locale,
              {
                names: firm.unassigned.map((u) => u.name).join(', '),
                ...(dated ? { date: day(dated, locale) } : {}),
              },
            )}
          </span>
          <Button variant="tertiary" size="sm" onClick={startAssign}>
            {say('partner.firm.unassigned.choose', locale)}
          </Button>
        </div>
      )}

      {head && (
        <>
          <Dialog
            open={inviting}
            onClose={() => setInviting(false)}
            title={say('partner.firm.invite.title', locale)}
            actions={
              <>
                <Button variant="secondary" onClick={() => setInviting(false)}>
                  {say('partner.firm.invite.cancel', locale)}
                </Button>
                <Button variant="primary" icon="send" busy={busy} onClick={sendInvite}>
                  {say('partner.firm.invite.send', locale)}
                </Button>
              </>
            }
            locale={locale}
          >
            <div className="iv-vstack par-firm__form">
              <p>{say('partner.firm.invite.lead', locale)}</p>
              {inviteError && general(inviteError.error) && (
                <StatusBanner tone="error" locale={locale}>
                  {saidFor(
                    inviteError.error,
                    say('partner.firm.invite.error.failed', locale),
                    locale,
                  )}
                </StatusBanner>
              )}
              <FieldsNote locale={locale} />
              <TextField
                label={say('partner.firm.invite.name', locale)}
                placeholder={say('partner.firm.invite.name.placeholder', locale)}
                autoComplete="off"
                value={invite.name}
                error={
                  inviteError?.error === 'name'
                    ? say('partner.firm.invite.error.name', locale)
                    : undefined
                }
                onChange={(event) => setInvite((v) => ({ ...v, name: event.target.value }))}
                locale={locale}
              />
              <TextField
                label={say('partner.firm.invite.email', locale)}
                type="email"
                autoComplete="off"
                placeholder={say('partner.firm.invite.email.placeholder', locale)}
                value={invite.email}
                error={emailError}
                onChange={(event) => setInvite((v) => ({ ...v, email: event.target.value }))}
                locale={locale}
              />
              <ChoiceGroup
                legend={say('partner.firm.invite.role', locale)}
                className="par-firm__roles"
              >
                {(['adviser', 'firm_admin'] as const).map((role) => (
                  <Check
                    key={role}
                    type="radio"
                    name="par-firm-role"
                    value={role}
                    checked={invite.role === role}
                    onChange={() => setInvite((v) => ({ ...v, role }))}
                    label={say(`partner.firm.invite.role.${role}` as MessageKey, locale)}
                  />
                ))}
              </ChoiceGroup>
            </div>
          </Dialog>

          <Dialog
            open={revoking !== null}
            onClose={() => setRevoking(null)}
            role="alertdialog"
            title={say('partner.firm.revoke.title', locale)}
            actions={
              <>
                <Button variant="secondary" onClick={() => setRevoking(null)}>
                  {say('partner.firm.revoke.keep', locale)}
                </Button>
                <Button variant="danger" busy={busy} onClick={() => revoking && revoke(revoking)}>
                  {say('partner.firm.revoke.confirm', locale)}
                </Button>
              </>
            }
            locale={locale}
          >
            <p>
              {say('partner.firm.revoke.body', locale, { name: revoking ? invitee(revoking) : '' })}
            </p>
          </Dialog>

          <Dialog
            open={quick !== null}
            onClose={() => setQuick(null)}
            role="alertdialog"
            title={say('partner.firm.remove.quick.title', locale, { name: quick?.name ?? '' })}
            actions={
              <>
                <Button variant="secondary" onClick={() => setQuick(null)}>
                  {say('partner.firm.remove.cancel', locale)}
                </Button>
                <Button variant="danger" busy={busy} onClick={() => quick && remove(quick, {})}>
                  {say('partner.firm.remove.confirm', locale)}
                </Button>
              </>
            }
            locale={locale}
          >
            <p>{say('partner.firm.remove.quick.body', locale)}</p>
          </Dialog>

          <Dialog
            open={lastHead}
            onClose={() => setLastHead(false)}
            title={say('partner.firm.last.title', locale)}
            actions={
              <Button variant="primary" onClick={() => setLastHead(false)}>
                {say('partner.firm.last.ok', locale)}
              </Button>
            }
            locale={locale}
          >
            <p>{say('partner.firm.last.body', locale)}</p>
          </Dialog>

          <ReferentsPanel
            open={panel !== null}
            mode={panel?.mode ?? 'remove'}
            member={panel?.member ?? null}
            data={data}
            failed={failed}
            busy={busy}
            onClose={() => setPanel(null)}
            onRetry={() => void load(panel?.member ?? null)}
            onSubmit={(referents) =>
              panel?.mode === 'remove' && panel.member
                ? remove(panel.member, referents)
                : assign(referents)
            }
            genders={genders}
            locale={locale}
          />
        </>
      )}

      {toast && (
        <Toasts>
          <Toast icon="check-circle" onClose={() => setToast(null)} locale={locale}>
            {toast}
          </Toast>
        </Toasts>
      )}
    </section>
  )
}
