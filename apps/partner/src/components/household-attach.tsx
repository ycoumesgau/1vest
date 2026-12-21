'use client'

import type { Locale } from '@1vest/i18n'
import {
  Button,
  Check,
  ChoiceGroup,
  Combobox,
  Dialog,
  FieldsNote,
  TextField,
  Toast,
  Toasts,
} from '@1vest/ui'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { attachToHousehold } from '../app/(espace)/clients/foyers/actions'

/** A line of « Ce qui change »: a start, its bold part, then the rest. */
export type ChangeLine = { before?: string; strong?: string; rest: string }

export type AttachTarget = {
  id: string
  label: string
  meta: string
  aliases: string[]
  /** A household of one gets a name (D2 v150 state 3), prefilled. */
  single: { name: string; help: string } | null
  contacts: { personId: string; name: string }[]
  main: string | null
  lines: ChangeLine[]
  /** « Margaux Delorme est rattachée au foyer Lescure. », the name to come in place of {{household}}. */
  done: string
  /** How the toast names the household when it is named here: `foyer {{name}}`. */
  doneNamed: string | null
}

export type AttachProps = {
  personId: string
  targets: AttachTarget[]
  labels: {
    title: string
    current: string
    field: string
    help: string
    name: string
    contact: string
    contactHelp: string
    changes: string
    cancel: string
    submit: string
    choose: string
    failed: string
    nameRequired: string
  }
}

/**
 * « Rattacher à un foyer » (D2 v150 states 3 to 6): the household to join among the firm's, by a
 * client's or the household's name; its name when it was a household of one; its main contact;
 * what changes; then a short message and a line of activity.
 */
export function AttachDialog({
  attach: a,
  open,
  onClose,
  locale,
}: {
  attach: AttachProps
  open: boolean
  onClose: () => void
  locale: Locale
}) {
  const router = useRouter()
  const [chosen, setChosen] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [main, setMain] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<'choose' | 'name' | 'failed' | null>(null)
  const [toast, setToast] = useState<string | null>(null)
  const target = a.targets.find((x) => x.id === chosen) ?? null

  const close = () => {
    setChosen(null)
    setName('')
    setMain(null)
    setError(null)
    onClose()
  }
  const submit = async () => {
    if (!target) return setError('choose')
    if (target.single && !name.trim()) return setError('name')
    setBusy(true)
    const answer = await attachToHousehold({
      householdId: target.id,
      personId: a.personId,
      ...(target.single ? { name: name.trim() } : {}),
      ...(main ? { mainContactPersonId: main } : {}),
    }).catch(() => null)
    setBusy(false)
    if (!answer?.ok) return setError('failed')
    const done =
      target.single && target.doneNamed
        ? target.doneNamed.replace(
            '{{household}}',
            locale === 'fr'
              ? name.trim().charAt(0).toLocaleLowerCase('fr') + name.trim().slice(1)
              : name.trim(),
          )
        : target.done
    close()
    setToast(done)
    router.refresh()
  }

  return (
    <>
      <Dialog
        open={open}
        onClose={close}
        title={a.labels.title}
        wide
        actions={
          <>
            <Button variant="secondary" onClick={close}>
              {a.labels.cancel}
            </Button>
            <Button variant="primary" busy={busy} onClick={() => void submit()}>
              {a.labels.submit}
            </Button>
          </>
        }
        locale={locale}
      >
        <p>{a.labels.current}</p>
        <FieldsNote locale={locale} />
        <Combobox
          label={a.labels.field}
          entries={a.targets.map((x) => ({
            value: x.id,
            label: x.label,
            meta: x.meta,
            aliases: x.aliases,
          }))}
          value={chosen}
          onChange={(v) => {
            setChosen(v)
            const t = a.targets.find((x) => x.id === v)
            setName(t?.single?.name ?? '')
            setMain(t?.main ?? null)
            setError(null)
          }}
          help={a.labels.help}
          error={error === 'choose' ? a.labels.choose : undefined}
          locale={locale}
        />
        {target?.single && (
          <TextField
            label={a.labels.name}
            value={name}
            onChange={(e) => {
              setName(e.target.value)
              setError(null)
            }}
            help={target.single.help}
            error={error === 'name' ? a.labels.nameRequired : undefined}
            maxLength={120}
          />
        )}
        {target && (
          <ChoiceGroup legend={a.labels.contact}>
            {target.contacts.map((c) => (
              <Check
                key={c.personId}
                type="radio"
                name="household-main"
                label={c.name}
                checked={main === c.personId}
                onChange={() => setMain(c.personId)}
              />
            ))}
            <p className="iv-t-footnote iv-muted">{a.labels.contactHelp}</p>
          </ChoiceGroup>
        )}
        {target && (
          <div>
            <p className="iv-field__label">{a.labels.changes}</p>
            <ul className="par-household__changes">
              {target.lines.map((l) => (
                <li key={`${l.before ?? ''}${l.strong ?? ''}${l.rest}`}>
                  {l.before}
                  {l.strong && <b>{l.strong}</b>}
                  {l.rest}
                </li>
              ))}
            </ul>
          </div>
        )}
        {error === 'failed' && (
          <p className="iv-field__error" role="alert">
            {a.labels.failed}
          </p>
        )}
      </Dialog>
      {toast && (
        <Toasts>
          <Toast onClose={() => setToast(null)} locale={locale}>
            {toast}
          </Toast>
        </Toasts>
      )}
    </>
  )
}
